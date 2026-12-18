// The room of the scene in the Research section, drawn with WebGL.
// The planning, the answers and the input are in demo.js. This file only draws the state
// that it is given, and tells demo.js what lies under the pointer.
// A point of the room has x and y on the floor and z upwards. In three.js the height is
// the second coordinate, so a point (x, y, z) of the room is placed at (x, z, y).
import * as THREE from "./vendor/three.module.min.js";

export function create(canvas, sim) {
  const COLS = sim.COLS, ROWS = sim.ROWS, WALL = sim.WALL, PLACES = sim.PLACES, DOCK = sim.DOCK, noise = sim.noise;
  let C = sim.palette();

  const gl = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
  gl.shadowMap.enabled = true;
  gl.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 648 / 476, 1, 120);
  const centre = new THREE.Vector3(COLS / 2, 0.55, ROWS / 2);

  // ---------------------------------------------------------------- materials and textures

  const paints = [];      // materials whose colour follows the theme of the page
  const repaints = [];    // textures that are drawn again when the theme changes
  const cache = {};
  function paint(key, options) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ color: C[key] || key, roughness: 0.82, metalness: 0 }, options));
    if (C[key]) paints.push([m, key]);
    return m;
  }
  function mat(key, options) { return cache[key] || (cache[key] = paint(key, options)); }
  // A colour that is shown as it is, without light and shadow: for lamps, marks and signs.
  function glow(key, options) {
    const m = new THREE.MeshBasicMaterial(Object.assign({ color: C[key] || key, toneMapped: false }, options));
    if (C[key]) paints.push([m, key]);
    return m;
  }
  function mark(key, opacity) {
    return glow(key, { transparent: true, opacity: opacity, depthWrite: false, side: THREE.DoubleSide });
  }
  function texture(w, h, drawing) {
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = gl.capabilities.getMaxAnisotropy();
    const again = function () { const g = c.getContext("2d"); g.clearRect(0, 0, w, h); drawing(g, w, h); t.needsUpdate = true; };
    again();
    repaints.push(again);
    return t;
  }
  function tint(a, b, f) { return "#" + new THREE.Color(a).lerp(new THREE.Color(b), f).getHexString(); }

  // ---------------------------------------------------------------- shapes

  function add(parent, geometry, material, x, y, z, shadow) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, z, y);
    mesh.castShadow = shadow !== false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  // A box with rounded edges: w along x, h upwards, d along y.
  function rounded(w, h, d, r) {
    r = Math.max(0.004, Math.min(r, w / 2 - 0.004, h / 2 - 0.004, d / 2 - 0.004));
    const a = w / 2 - r, b = d / 2 - r, q = Math.min(r * 0.6, a, b), s = new THREE.Shape();
    s.moveTo(-a + q, -b); s.lineTo(a - q, -b); s.quadraticCurveTo(a, -b, a, -b + q);
    s.lineTo(a, b - q); s.quadraticCurveTo(a, b, a - q, b);
    s.lineTo(-a + q, b); s.quadraticCurveTo(-a, b, -a, b - q);
    s.lineTo(-a, -b + q); s.quadraticCurveTo(-a, -b, -a + q, -b);
    const g = new THREE.ExtrudeGeometry(s, { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 4 });
    g.rotateX(-Math.PI / 2);
    g.center();
    return g;
  }
  // A box between two corners of the room.
  function box(parent, x0, y0, x1, y1, z0, z1, material, round) {
    const w = x1 - x0, d = y1 - y0, h = z1 - z0;
    return add(parent, round ? rounded(w, h, d, round) : new THREE.BoxGeometry(w, h, d), material, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }
  function cyl(parent, x, y, r, z0, z1, material, top) {
    return add(parent, new THREE.CylinderGeometry(top === undefined ? r : top, r, z1 - z0, 32), material, x, y, (z0 + z1) / 2);
  }
  // A part of the side of an upright cylinder around the origin of its parent, between two directions.
  // The direction 0 is the front of the parent, which is its x axis.
  function band(parent, r, z0, z1, from, to, material) {
    const g = new THREE.CylinderGeometry(r, r, z1 - z0, 24, 1, true, Math.PI / 2 - to, to - from);
    return add(parent, g, material, 0, 0, (z0 + z1) / 2, false);
  }
  // A point in the frame of a figure: forwards, to the side, upwards.
  function L(f, s, z) { return new THREE.Vector3(f, z, s); }
  function limb(parent, a, b, r, material) {
    const dir = b.clone().sub(a), length = dir.length();
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, length, 16), material);
    mesh.position.copy(a).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function ball(parent, p, r, material) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), material);
    mesh.position.copy(p);
    mesh.castShadow = true; mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }
  function lying(geometry) { return geometry.rotateX(-Math.PI / 2); }      // a flat shape, laid on the floor
  function onFloor(parent, geometry, material, x, y, z) {
    const mesh = add(parent, lying(geometry), material, x, y, z, false);
    mesh.receiveShadow = false;
    return mesh;
  }
  // A ring on the floor that is made of separate arcs.
  function dashed(inner, outer, parts, material) {
    const group = new THREE.Group();
    for (let i = 0; i < parts; i++) {
      onFloor(group, new THREE.RingGeometry(inner, outer, 6, 1, i * 2 * Math.PI / parts, Math.PI / parts * 1.15), material, 0, 0, 0);
    }
    return group;
  }
  // A small round sign that always faces the viewer.
  function sign(letter, back, front) {
    const map = texture(96, 96, function (g) {
      g.beginPath(); g.arc(48, 48, 42, 0, 2 * Math.PI);
      g.fillStyle = C[back] || back; g.fill();
      g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,.18)"; g.stroke();
      g.fillStyle = C[front] || front; g.font = "700 58px Inter, system-ui, sans-serif";
      g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(letter, 48, 52);
    });
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: map, depthTest: false, transparent: true, toneMapped: false }));
    sprite.scale.set(0.42, 0.42, 1);
    sprite.renderOrder = 20;
    sprite.visible = false;
    return sprite;
  }

  // ---------------------------------------------------------------- light

  const sky = new THREE.HemisphereLight(0xffffff, 0x9a8a72, 1.5);
  const sun = new THREE.DirectionalLight(0xfff3df, 2.5);
  sun.position.set(centre.x - 4, 11, centre.z + 6);
  sun.target.position.set(centre.x, 0, centre.z);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -7.5; sun.shadow.camera.right = 7.5;
  sun.shadow.camera.top = 7.5; sun.shadow.camera.bottom = -7.5;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 5;
  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.8);       // a second light from the other side, without shadows
  fill.position.set(centre.x + 5, 6, centre.z - 6);
  const lampLight = new THREE.PointLight(0xffd39a, 0, 11, 1.5);
  lampLight.position.set(8.5, 1.95, 0.5);
  scene.add(sky, sun, sun.target, fill, lampLight);

  // ---------------------------------------------------------------- the room

  const solids = [];      // what the pointer can hit: each has "pick" in its userData
  function solid(group, pick) { group.userData.pick = pick; solids.push(group); return group; }
  function group(parent) { const g = new THREE.Group(); (parent || scene).add(g); return g; }

  const room = group();
  box(room, -0.15, -0.15, COLS + 0.15, ROWS + 0.15, -0.2, -0.002, mat("slab")).castShadow = false;
  const planks = texture(1152, 768, function (g, w, h) {
    const rows = ROWS * 4, high = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -noise(r) * 300;
      let n = 0;
      while (x < w) {
        const long = 190 + noise(r * 13 + n) * 230;
        g.fillStyle = tint(C.floor, C.plank, noise(r * 7 + n * 3) * 0.2);
        g.fillRect(x, r * high, long, high);
        g.fillStyle = tint(C.floor, C.plank, 0.75);
        g.globalAlpha = 0.5; g.fillRect(x + long - 1, r * high, 1.5, high); g.globalAlpha = 1;
        x += long; n += 1;
      }
      g.fillStyle = tint(C.floor, C.plank, 0.75);
      g.globalAlpha = 0.45; g.fillRect(0, r * high, w, 1.5); g.globalAlpha = 1;
    }
    // the grain of the wood
    for (let i = 0; i < 520; i++) {
      g.fillStyle = tint(C.floor, C.plank, 0.6);
      g.globalAlpha = 0.05 + noise(i) * 0.07;
      g.fillRect(noise(i + 600) * w, noise(i + 1200) * h, 30 + noise(i + 99) * 90, 1);
    }
    g.globalAlpha = 1;
  });
  const floor = add(room, lying(new THREE.PlaneGeometry(COLS, ROWS)), new THREE.MeshStandardMaterial({ map: planks, roughness: 0.62 }), COLS / 2, ROWS / 2, 0, false);

  // the rug under the table
  const rugMap = texture(420, 360, function (g, w, h) {
    g.fillStyle = C.rug; g.fillRect(0, 0, w, h);
    g.strokeStyle = C.rugLine; g.lineWidth = 5; g.strokeRect(24, 24, w - 48, h - 48);
    g.lineWidth = 2; g.globalAlpha = 0.6; g.strokeRect(40, 40, w - 80, h - 80); g.globalAlpha = 1;
  });
  add(room, lying(new THREE.PlaneGeometry(2.8, 2.4)), new THREE.MeshStandardMaterial({ map: rugMap, roughness: 0.95 }), 4, 4.1, 0.012, false);

  // The four walls. A wall is shown only while the viewer looks at its inner side, so that the room stays open.
  const T = 0.15;
  const walls = {
    a: solid(group(room), { none: true }),     // along x = 0, with the door
    b: solid(group(room), { none: true }),     // along y = 0, with the window
    c: solid(group(room), { none: true }),     // along x = COLS
    d: solid(group(room), { none: true })      // along y = ROWS
  };
  function plain(parent, x0, y0, x1, y1, z0, z1, material) { const m = box(parent, x0, y0, x1, y1, z0, z1, material); m.castShadow = false; return m; }
  plain(walls.a, -T, -T, 0, ROWS + T, 0, WALL, mat("wallL"));
  plain(walls.a, 0, 0, 0.03, ROWS, 0, 0.13, mat("skirting"));
  plain(walls.b, 0, -T, COLS, 0, 0, WALL, mat("wallR"));
  plain(walls.b, 0, 0, COLS, 0.03, 0, 0.13, mat("skirting"));
  plain(walls.c, COLS, -T, COLS + T, ROWS + T, 0, WALL, mat("wallL"));
  plain(walls.c, COLS - 0.03, 0, COLS, ROWS, 0, 0.13, mat("skirting"));
  plain(walls.d, 0, ROWS, COLS, ROWS + T, 0, WALL, mat("wallR"));
  plain(walls.d, 0, ROWS - 0.03, COLS, ROWS, 0, 0.13, mat("skirting"));

  // the window, with the view behind the glass
  const outside = texture(560, 290, function (g, w, h) {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, C.sky1); grad.addColorStop(1, C.sky2);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    if (C.night) {
      g.fillStyle = "#f4f1dc"; g.beginPath(); g.arc(430, 70, 22, 0, 2 * Math.PI); g.fill();
      for (let i = 0; i < 40; i++) {
        g.fillStyle = "rgba(255,255,255," + (0.3 + noise(i) * 0.6) + ")";
        g.fillRect(noise(i + 50) * w, noise(i + 90) * h * 0.8, 2, 2);
      }
    } else {
      g.fillStyle = "#9fcf9a";
      g.beginPath(); g.moveTo(0, 230); g.quadraticCurveTo(150, 150, 320, 225); g.quadraticCurveTo(450, 180, w, 215); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = "#7a5a3a"; g.fillRect(414, 170, 8, 62);
      g.fillStyle = "#5fae6f"; g.beginPath(); g.arc(418, 150, 36, 0, 2 * Math.PI); g.fill();
      g.fillStyle = "rgba(255,255,255,.75)";
      g.beginPath(); g.ellipse(140, 70, 52, 15, 0, 0, 2 * Math.PI); g.ellipse(180, 58, 36, 14, 0, 0, 2 * Math.PI); g.fill();
    }
  });
  (function () {
    const x0 = 1.5, x1 = 4.3, z0 = 1.05, z1 = 2.5, f = mat("frame", { roughness: 0.6 });
    add(walls.b, new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshBasicMaterial({ map: outside, toneMapped: false }), (x0 + x1) / 2, 0.004, (z0 + z1) / 2, false);
    plain(walls.b, x0 - 0.07, 0, x1 + 0.07, 0.06, z1, z1 + 0.07, f);
    plain(walls.b, x0 - 0.07, 0, x1 + 0.07, 0.06, z0 - 0.07, z0, f);
    plain(walls.b, x0 - 0.07, 0, x0, 0.06, z0, z1, f);
    plain(walls.b, x1, 0, x1 + 0.07, 0.06, z0, z1, f);
    plain(walls.b, (x0 + x1) / 2 - 0.02, 0, (x0 + x1) / 2 + 0.02, 0.04, z0, z1, f);
    plain(walls.b, x0, 0, x1, 0.04, 1.75, 1.79, f);
    plain(walls.b, x0 - 0.12, 0, x1 + 0.12, 0.15, z0 - 0.11, z0 - 0.07, f);
  })();

  // a picture above the sofa: a route on a map
  const route = texture(390, 240, function (g, w, h) {
    g.fillStyle = C.paper; g.fillRect(0, 0, w, h);
    g.strokeStyle = C.accent2; g.lineWidth = 5; g.lineJoin = "round"; g.setLineDash([9, 9]);
    g.beginPath(); g.moveTo(50, 190); g.lineTo(140, 190); g.lineTo(140, 90); g.lineTo(270, 90); g.lineTo(270, 160); g.lineTo(340, 160); g.stroke();
    g.setLineDash([]);
    g.fillStyle = C.accent; g.beginPath(); g.arc(50, 190, 9, 0, 2 * Math.PI); g.fill();
    g.fillStyle = C.warn; g.beginPath(); g.arc(340, 160, 9, 0, 2 * Math.PI); g.fill();
  });
  plain(walls.b, 5.3, 0, 6.7, 0.035, 1.55, 2.45, mat("woodDark"));
  add(walls.b, new THREE.PlaneGeometry(1.3, 0.8), new THREE.MeshStandardMaterial({ map: route, roughness: 0.9 }), 6, 0.037, 2, false);

  // the door
  (function () {
    const y0 = 4.45, y1 = 5.55, high = 2.3, f = mat("frame", { roughness: 0.6 });
    plain(walls.a, 0, y0, 0.035, y1, 0, high, mat("door"));
    plain(walls.a, 0, y0 - 0.07, 0.05, y0, 0, high + 0.07, f);
    plain(walls.a, 0, y1, 0.05, y1 + 0.07, 0, high + 0.07, f);
    plain(walls.a, 0, y0, 0.05, y1, high, high + 0.07, f);
    plain(walls.a, 0.035, y0 + 0.16, 0.045, y1 - 0.16, 0.25, 1.0, mat("skirting"));
    plain(walls.a, 0.035, y0 + 0.16, 0.045, y1 - 0.16, 1.2, 2.1, mat("skirting"));
    ball(walls.a, new THREE.Vector3(0.08, 1.08, y0 + 0.13), 0.035, mat("metal", { metalness: 0.25, roughness: 0.4 }));
  })();

  // ---------------------------------------------------------------- furniture

  const shelf = solid(group(), { place: "shelf" });
  (function () {
    const x0 = 0.04, x1 = 0.5, y0 = 1.05, y1 = 3.95, top = 2.5, wood = mat("wood"), books = C.books.map(function (c) { return paint(c, { roughness: 0.7 }); });
    box(shelf, x0, y0, x0 + 0.03, y1, 0, top, mat("woodDark"));
    box(shelf, x0, y0, x1, y0 + 0.045, 0, top, wood);
    box(shelf, x0, y1 - 0.045, x1, y1, 0, top, wood);
    box(shelf, x0, y0, x1, y1, top - 0.045, top, wood);
    box(shelf, x0, y0, x1, y1, 0, 0.1, wood);
    for (let b = 0; b < 4; b++) {
      const z = 0.1 + b * 0.6;
      if (b) box(shelf, x0, y0, x1, y1, z - 0.04, z, wood);
      let i = 0, y = y0 + 0.07;
      while (y < y1 - 0.2) {
        const wide = 0.06 + noise(b * 31 + i) * 0.07, high = 0.33 + noise(b * 17 + i * 3) * 0.17, deep = 0.3 + noise(b * 3 + i * 5) * 0.08;
        i += 1;
        if (noise(b * 5 + i * 11) < 0.13) { y += 0.14; continue; }      // a gap between the books
        const book = box(shelf, x0 + 0.04, y, x0 + 0.04 + deep, y + wide, z, z + high, books[Math.floor(noise(b * 13 + i * 7) * books.length)]);
        book.castShadow = false;
        y += wide + 0.008;
      }
    }
  })();

  const table = solid(group(), { place: "table" });
  (function () {
    const a = 3.14, b = 4.86, t = 0.08, top = 0.78;
    [[a, a], [b - t, a], [a, b - t], [b - t, b - t]].forEach(function (c) { box(table, c[0], c[1], c[0] + t, c[1] + t, 0, top - 0.06, mat("woodDark")); });
    box(table, a - 0.06, a - 0.06, b + 0.06, b + 0.06, top - 0.06, top, mat("wood"), 0.02);
    // a laptop, a mug and two books
    box(table, 3.5, 3.6, 4.1, 4.0, top, top + 0.022, mat("metal", { metalness: 0.25, roughness: 0.4 }), 0.008);
    const lid = group(table);
    lid.position.set(3.8, top + 0.02, 3.6);
    lid.rotation.x = -0.28;
    add(lid, new THREE.BoxGeometry(0.6, 0.4, 0.016), mat("metal"), 0, 0, 0.2);
    add(lid, new THREE.PlaneGeometry(0.54, 0.33), glow("screen"), 0, 0.0085, 0.205, false);
    cyl(table, 4.45, 3.62, 0.06, top, top + 0.13, paint("#d9d2c0", { roughness: 0.4 }));
    box(table, 3.55, 4.32, 4.02, 4.62, top, top + 0.05, paint("#3d5f8f"), 0.008);
    box(table, 3.6, 4.35, 3.99, 4.6, top + 0.05, top + 0.09, paint("#b5451b"), 0.008).rotation.y = 0.2;
  })();

  const sofa = solid(group(), { place: "sofa" });
  (function () {
    const x0 = 5.05, x1 = 6.95, s = mat("sofa", { roughness: 0.95 });
    [[x0 + 0.1, 0.14], [x1 - 0.1, 0.14], [x0 + 0.1, 0.87], [x1 - 0.1, 0.87]].forEach(function (c) { cyl(sofa, c[0], c[1], 0.04, 0, 0.09, mat("woodDark")); });
    box(sofa, x0, 0.06, x1, 0.95, 0.08, 0.34, s, 0.05);
    box(sofa, x0, 0.06, x1, 0.34, 0.26, 1.0, s, 0.08);
    box(sofa, x0, 0.18, x0 + 0.22, 0.95, 0.26, 0.68, s, 0.08);
    box(sofa, x1 - 0.22, 0.18, x1, 0.95, 0.26, 0.68, s, 0.08);
    box(sofa, x0 + 0.23, 0.32, 5.995, 0.96, 0.32, 0.5, s, 0.06);
    box(sofa, 6.005, 0.32, x1 - 0.23, 0.96, 0.32, 0.5, s, 0.06);
    box(sofa, x0 + 0.25, 0.3, 5.98, 0.5, 0.48, 0.92, s, 0.07).rotation.x = -0.12;
    box(sofa, 6.02, 0.3, x1 - 0.25, 0.5, 0.48, 0.92, s, 0.07).rotation.x = -0.12;
    const cushion = box(sofa, 5.33, 0.44, 5.71, 0.56, 0.5, 0.86, mat("cushion", { roughness: 0.95 }), 0.05);
    cushion.rotation.x = -0.35; cushion.rotation.y = 0.15;
  })();

  const plant = solid(group(), { none: true });
  const foliage = group(plant);
  (function () {
    cyl(plant, 0.5, 0.5, 0.15, 0, 0.36, mat("pot"), 0.2);
    cyl(plant, 0.5, 0.5, 0.18, 0.33, 0.35, paint("#3a2a1e"));
    foliage.position.set(0.5, 0.35, 0.5);
    const leaf = new THREE.SphereGeometry(1, 12, 8);
    for (let i = 0; i < 11; i++) {
      const angle = i * 0.61 + 0.3, reach = 0.16 + noise(i) * 0.24, high = 0.55 + noise(i + 20) * 0.8;
      const tip = new THREE.Vector3(Math.cos(angle) * reach, high, Math.sin(angle) * reach);
      limb(foliage, new THREE.Vector3(0, 0, 0), tip, 0.008, mat("plantDark"));
      const mesh = new THREE.Mesh(leaf, mat(i % 2 ? "plant" : "plantDark"));
      mesh.scale.set(0.17, 0.014, 0.075);
      mesh.position.copy(tip);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), new THREE.Vector3(Math.cos(angle), 0.45, Math.sin(angle)).normalize());
      mesh.castShadow = true;
      foliage.add(mesh);
    }
  })();

  const lamp = solid(group(), { none: true });
  const shadeGlow = new THREE.MeshStandardMaterial({ color: C.shade, emissive: 0xffc56e, emissiveIntensity: 0.1, roughness: 0.9, side: THREE.DoubleSide });
  paints.push([shadeGlow, "shade"]);
  (function () {
    cyl(lamp, 8.5, 0.5, 0.16, 0, 0.04, mat("robotDark"));
    cyl(lamp, 8.5, 0.5, 0.014, 0.04, 1.9, mat("metal", { metalness: 0.25, roughness: 0.4 })).castShadow = false;
    const shade = add(lamp, new THREE.CylinderGeometry(0.16, 0.25, 0.4, 28, 1, true), shadeGlow, 8.5, 0.5, 2.03);
    shade.castShadow = false;
  })();

  const dock = solid(group(), { place: "dock" });
  const dockLight = glow("accent2");
  (function () {
    box(dock, DOCK[0], DOCK[1], DOCK[2], DOCK[3], 0, 0.42, mat("robotDark", { roughness: 0.5 }), 0.03);
    box(dock, DOCK[0] - 0.14, DOCK[1] + 0.12, DOCK[0], DOCK[3] - 0.12, 0, 0.016, mat("metal", { metalness: 0.25, roughness: 0.4 }));
    add(dock, new THREE.SphereGeometry(0.03, 12, 8), dockLight, DOCK[0] - 0.005, (DOCK[1] + DOCK[3]) / 2, 0.32, false);
    // the place of the robot in front of the dock
    const c = PLACES.dock.cell;
    onFloor(room, new THREE.RingGeometry(0.36, 0.4, 48), mark("accent", 0.4), c[0] + 0.5, c[1] + 0.5, 0.014);
  })();

  // The person stands near the sofa and looks at the robot.
  const person = solid(group(), { place: "person" });
  const asks = sign("?", "#ffffff", "accent");
  (function () {
    person.position.set(sim.PERSON[0], 0, sim.PERSON[1]);
    const skin = mat("skin", { roughness: 0.7 }), shirt = mat("shirt", { roughness: 0.9 }), cloth = mat("trousers", { roughness: 0.9 });
    [-1, 1].forEach(function (side) {
      const shoe = new THREE.Mesh(rounded(0.25, 0.08, 0.1, 0.035), mat("hair"));
      shoe.position.copy(L(0.04, side * 0.09, 0.04)); shoe.castShadow = true; person.add(shoe);
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.076, 0.76, 6, 14), cloth);
      leg.position.copy(L(0, side * 0.09, 0.52)); leg.castShadow = true; person.add(leg);
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.5, 6, 12), shirt);
      arm.position.copy(L(0.01, side * 0.245, 1.22)); arm.rotation.x = side * 0.09; arm.castShadow = true; person.add(arm);
      ball(person, L(0.02, side * 0.275, 0.9), 0.05, skin);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), paint("#2a2018"));
      eye.position.copy(L(0.108, side * 0.045, 1.815)); person.add(eye);
    });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.36, 8, 18), shirt);
    body.position.copy(L(0, 0, 1.27)); body.scale.set(0.7, 1, 1.14); body.castShadow = true; person.add(body);
    limb(person, L(0, 0, 1.56), L(0, 0, 1.7), 0.05, skin);
    const headShape = new THREE.SphereGeometry(0.12, 24, 18);
    const face = new THREE.Mesh(headShape, skin);
    face.position.copy(L(0, 0, 1.8)); face.scale.set(1, 1.12, 0.95); face.castShadow = true; person.add(face);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.127, 24, 14, 0, 2 * Math.PI, 0, 1.8), mat("hair", { roughness: 0.95 }));
    hair.position.copy(L(-0.004, 0, 1.805)); hair.scale.set(1, 1.12, 0.97); hair.rotation.z = 0.62; person.add(hair);
    asks.position.set(0.1, 2.3, 0);
    person.add(asks);
  })();

  // ---------------------------------------------------------------- the robot

  // A mobile manipulator: a round base with a laser scanner, a torso, one arm that is folded
  // in front of it, and a head with two cameras. Its front is the x axis of the group.
  const robot = solid(group(), { robot: true });
  const headPart = group(robot);
  const ledPaint = glow("led"), eyePaint = glow("eye");
  const halo = onFloor(scene, new THREE.RingGeometry(0.47, 0.53, 56), mark("warn", 0.7), 0, 0, 0.03);
  const stopped = sign("!", "warn", "#ffffff");
  const speaks = sign("…", "#ffffff", "accent");
  let book;
  (function () {
    const white = mat("robot", { roughness: 0.42 }), grey = mat("robotGrey", { roughness: 0.5 }), black = mat("robotDark", { roughness: 0.45 });
    [-1, 1].forEach(function (side) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.05, 20).rotateX(Math.PI / 2), black);
      wheel.position.copy(L(0, side * 0.27, 0.09)); wheel.castShadow = true; robot.add(wheel);
    });
    cyl(robot, 0, 0, 0.355, 0.045, 0.13, black);
    cyl(robot, 0, 0, 0.36, 0.13, 0.3, white);
    cyl(robot, 0, 0, 0.36, 0.3, 0.35, white, 0.3);
    band(robot, 0.3625, 0.14, 0.18, -1.5, 1.5, black);                      // the slot of the laser scanner
    band(robot, 0.363, 0.205, 0.265, 0.45, 1.25, ledPaint);
    band(robot, 0.363, 0.205, 0.265, -1.25, -0.45, ledPaint);
    band(robot, 0.3625, 0.2, 0.27, Math.PI - 0.5, Math.PI + 0.5, grey);
    // the torso stands a little behind the middle of the base
    const torso = new THREE.Mesh(rounded(0.36, 0.7, 0.38, 0.07), white);
    torso.position.copy(L(-0.06, 0, 0.68)); torso.castShadow = true; robot.add(torso);
    const panel = new THREE.Mesh(rounded(0.03, 0.46, 0.24, 0.012), grey);
    panel.position.copy(L(0.118, 0, 0.66)); robot.add(panel);
    const collar = new THREE.Mesh(rounded(0.38, 0.06, 0.4, 0.02), grey);
    collar.position.copy(L(-0.06, 0, 0.95)); robot.add(collar);
    // the arm, at the right side of the robot
    const S = L(-0.06, -0.24, 0.88), E = L(0.14, -0.275, 0.56), W = L(0.26, -0.13, 0.78);
    ball(robot, S, 0.078, grey);
    limb(robot, S, E, 0.055, black);
    ball(robot, E, 0.063, grey);
    limb(robot, E, W, 0.05, black);
    ball(robot, W, 0.056, grey);
    limb(robot, W, L(0.33, -0.165, 0.9), 0.016, black);
    limb(robot, W, L(0.33, -0.095, 0.9), 0.016, black);
    book = new THREE.Mesh(rounded(0.05, 0.24, 0.17, 0.008), paint("#b5451b", { roughness: 0.7 }));
    book.position.copy(L(0.33, -0.13, 0.94)); book.castShadow = true; robot.add(book);
    // the neck and the head
    limb(robot, L(-0.06, 0, 1.0), L(-0.06, 0, 1.12), 0.07, black);
    headPart.position.copy(L(-0.06, 0, 1.1));
    const shell = new THREE.Mesh(rounded(0.3, 0.3, 0.36, 0.1), white);
    shell.position.copy(L(0, 0, 0.15)); shell.castShadow = true; headPart.add(shell);
    const visor = new THREE.Mesh(rounded(0.07, 0.16, 0.31, 0.03), black);
    visor.position.copy(L(0.125, 0, 0.155)); headPart.add(visor);
    [-1, 1].forEach(function (side) {
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.02, 20).rotateZ(Math.PI / 2), eyePaint);
      lens.position.copy(L(0.156, side * 0.075, 0.155)); headPart.add(lens);
    });
    stopped.position.set(0, 1.78, 0);
    speaks.position.set(0, 1.74, 0);
    robot.add(stopped, speaks);
  })();

  // ---------------------------------------------------------------- chairs

  const chairPaint = { plain: mat("chair", { roughness: 0.7 }), cause: paint("warn", { roughness: 0.7 }), advice: paint("accent2", { roughness: 0.7 }) };
  const chairParts = {
    leg: new THREE.CylinderGeometry(0.02, 0.02, 0.44, 10), post: new THREE.CylinderGeometry(0.018, 0.018, 0.5, 10),
    seat: rounded(0.48, 0.07, 0.48, 0.025), back: rounded(0.48, 0.3, 0.05, 0.02)
  };
  const causeRing = mark("warn", 0.9), causeDisc = mark("warn", 0.2), adviceLine = mark("accent2", 1), arrowPaint = glow("accent2");
  // A chair around the origin of its group. Its back is at the far side.
  function makeChair(material, shadow) {
    const body = new THREE.Group(), metal = material === chairPaint.plain ? mat("metal", { metalness: 0.25, roughness: 0.4 }) : material;
    const coloured = [];
    function part(geometry, m, f, s, z) {
      const mesh = new THREE.Mesh(geometry, m);
      mesh.position.set(f, z, s);
      mesh.castShadow = shadow; mesh.receiveShadow = shadow;
      body.add(mesh);
      return mesh;
    }
    [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].forEach(function (c) { part(chairParts.leg, metal, c[0], c[1], 0.22); });
    part(chairParts.post, metal, -0.2, -0.215, 0.72); part(chairParts.post, metal, 0.2, -0.215, 0.72);
    coloured.push(part(chairParts.seat, material, 0, 0, 0.465), part(chairParts.back, material, 0, -0.215, 0.84));
    body.userData.coloured = coloured;
    return body;
  }
  const chairsGroup = group();
  solids.push(chairsGroup);
  const chairs = {};
  function chairFor(k) {
    if (chairs[k]) return chairs[k];
    const c = k.split(",").map(Number), g = group(chairsGroup), body = makeChair(chairPaint.plain, true);
    g.position.set(c[0] + 0.5, 0, c[1] + 0.5);
    g.userData.pick = { chair: c };
    body.rotation.y = (noise(c[0] * 9 + c[1] * 31) - 0.5) * 0.7;
    g.add(body);
    const cause = group(g), advice = group(g);
    onFloor(cause, new THREE.CircleGeometry(0.47, 40), causeDisc, 0, 0, 0.02);
    onFloor(cause, new THREE.RingGeometry(0.44, 0.47, 48), causeRing, 0, 0, 0.022);
    const ring = dashed(0.43, 0.47, 10, adviceLine);
    ring.position.y = 0.022;
    advice.add(ring);
    // an arrow above a chair that the robot asks the person to move
    const arrow = group(advice);
    const point = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.17, 20), arrowPaint);
    point.rotation.x = Math.PI; point.position.y = 0.085;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.17, 14), arrowPaint);
    stem.position.y = 0.25;
    arrow.add(point, stem);
    chairs[k] = { group: g, body: body, cause: cause, advice: advice, ring: ring, arrow: arrow, look: "plain" };
    return chairs[k];
  }

  // ---------------------------------------------------------------- what the robot detects and plans

  const RAYS = 73, DOTS = 220;
  const robotView = group();
  const fanShape = new THREE.BufferGeometry();
  const fanAt = new Float32Array((RAYS + 1) * 3), fanUv = new Float32Array((RAYS + 1) * 2), fanIndex = [];
  for (let i = 0; i < RAYS - 1; i++) fanIndex.push(0, i + 1, i + 2);
  fanShape.setAttribute("position", new THREE.BufferAttribute(fanAt, 3));
  fanShape.setAttribute("uv", new THREE.BufferAttribute(fanUv, 2));
  fanShape.setIndex(fanIndex);
  const fade = texture(64, 4, function (g, w, h) {
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(1, "rgba(255,255,255,.18)");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  const fanPaint = mark("scan", 0.3);
  fanPaint.map = fade;
  const fan = new THREE.Mesh(fanShape, fanPaint);
  fan.frustumCulled = false;
  const hits = new THREE.InstancedMesh(lying(new THREE.CircleGeometry(0.028, 10)), mark("scan", 0.95), RAYS);
  const dots = new THREE.InstancedMesh(lying(new THREE.CircleGeometry(0.05, 14)), mark("accent", 0.95), DOTS);
  hits.frustumCulled = false; dots.frustumCulled = false;
  const goalRing = dashed(0.36, 0.41, 12, mark("accent", 0.85));
  robotView.add(fan, hits, dots, goalRing);

  // the cell under the pointer, with a chair that shows where one would be put
  const tile = group();
  const framePaint = mark("accent", 0.9);
  (function () {
    const outer = new THREE.Shape(), hole = new THREE.Path(), a = 0.45, b = 0.41;
    outer.moveTo(-a, -a); outer.lineTo(a, -a); outer.lineTo(a, a); outer.lineTo(-a, a); outer.closePath();
    hole.moveTo(-b, -b); hole.lineTo(-b, b); hole.lineTo(b, b); hole.lineTo(b, -b); hole.closePath();
    outer.holes.push(hole);
    onFloor(tile, new THREE.ShapeGeometry(outer), framePaint, 0, 0, 0.026);
  })();
  const ghost = makeChair(new THREE.MeshStandardMaterial({ color: C.chair, transparent: true, opacity: 0.42, depthWrite: false }), false);
  paints.push([ghost.userData.coloured[0].material, "chair"]);
  tile.add(ghost);
  const placeRing = dashed(0.36, 0.41, 12, mark("accent2", 1));
  scene.add(placeRing);

  // ---------------------------------------------------------------- the view

  const HOME = { turn: 1.02, tilt: 0.6 };        // where the viewer stands: the direction around the room, and the height
  let turn = HOME.turn, tilt = HOME.tilt, turnTo = turn, tiltTo = tilt, far = 0, last = 0;
  const corner = new THREE.Vector3(), away = new THREE.Vector3();
  function shown() {
    walls.a.visible = camera.position.x > 0.4;
    walls.c.visible = camera.position.x < COLS - 0.4;
    walls.b.visible = camera.position.z > 0.4;
    walls.d.visible = camera.position.z < ROWS - 0.4;
  }
  // The viewer stands at the distance from which the floor and the walls that are shown fill the picture.
  function place(ease) {
    away.set(Math.cos(tilt) * Math.cos(turn), Math.sin(tilt), Math.cos(tilt) * Math.sin(turn));
    camera.position.copy(centre).addScaledVector(away, 30);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    shown();
    const tv = Math.tan(camera.fov * Math.PI / 360), th = tv * camera.aspect;
    let need = 0;
    for (let i = 0; i < 8; i++) {
      const low = i < 4, x = i % 2 ? COLS + T : -T, y = (i >> 1) % 2 ? ROWS + T : -T;
      if (!low && !((x < 0 ? walls.a : walls.c).visible || (y < 0 ? walls.b : walls.d).visible)) continue;
      corner.set(x, low ? -0.2 : WALL, y).applyMatrix4(camera.matrixWorldInverse);
      need = Math.max(need, 30 + corner.z + Math.max(Math.abs(corner.x) / th, Math.abs(corner.y) / tv));
    }
    need *= 1.03;
    far = far && ease < 1 ? far + (need - far) * ease : need;
    camera.position.copy(centre).addScaledVector(away, far);
    camera.lookAt(centre);
    camera.updateMatrixWorld();
    shown();
    return Math.abs(need - far) > 0.01;
  }

  // ---------------------------------------------------------------- one picture

  const move = new THREE.Matrix4();
  function draw(v) {
    const dt = last ? Math.min(0.1, (v.now - last) / 1000) : 0;
    last = v.now;
    const ease = v.calm || !dt ? 1 : 1 - Math.exp(-dt * 9);
    turn += (turnTo - turn) * ease; tilt += (tiltTo - tilt) * ease;
    if (Math.abs(turnTo - turn) < 0.0015) turn = turnTo;
    if (Math.abs(tiltTo - tilt) < 0.0015) tilt = tiltTo;
    const moving = place(ease) || turn !== turnTo || tilt !== tiltTo;
    const pulse = v.calm ? 1 : 0.5 + 0.5 * Math.sin(v.now / 240), t = v.calm ? 0 : v.now / 1000;
    let i, k;

    // the robot
    robot.position.set(v.robot[0], 0, v.robot[1]);
    robot.rotation.y = -v.heading;
    headPart.rotation.y = -v.head;
    ledPaint.color.set(v.blocked ? C.warn : C.led).multiplyScalar(v.blocked ? 0.55 + 0.45 * pulse : 1);
    eyePaint.color.set(v.blocked ? C.warn : C.eye).multiplyScalar(v.talking && !v.calm ? 0.7 + 0.3 * Math.sin(v.now / 90) : 1);
    book.visible = v.carrying;
    halo.visible = v.blocked;
    halo.position.set(v.robot[0], 0.03, v.robot[1]);
    halo.scale.setScalar(1 + 0.1 * pulse);
    stopped.visible = v.blocked;
    stopped.position.y = 1.8 + (v.calm ? 0 : 0.04 * Math.sin(v.now / 260));
    speaks.visible = v.talking && !v.blocked && !v.calm;
    speaks.scale.setScalar(0.36 + 0.05 * Math.sin(v.now / 140));
    dockLight.color.set(v.docked ? "#57e08a" : C.accent2);

    // the person
    person.rotation.y = -Math.atan2(v.robot[1] - sim.PERSON[1], v.robot[0] - sim.PERSON[0]);
    asks.visible = v.ask >= 0;
    asks.scale.setScalar(0.42 * Math.min(1, 0.3 + v.ask / 260));
    foliage.rotation.z = Math.sin(t * 0.8) * 0.02;

    // the chairs
    for (k in chairs) {
      if (!v.chairs[k]) { chairsGroup.remove(chairs[k].group); delete chairs[k]; }
    }
    for (k in v.chairs) {
      const chair = chairFor(k), age = (v.now - v.chairs[k]) / 280;
      const look = v.cause[k] ? "cause" : v.advice[k] ? "advice" : "plain";
      if (look !== chair.look) {
        chair.look = look;
        chair.body.userData.coloured.forEach(function (mesh) { mesh.material = chairPaint[look]; });
      }
      chair.body.position.y = v.calm || age >= 1 ? 0 : (1 - age) * (1 - age) * 0.9;
      chair.cause.visible = look === "cause";
      chair.advice.visible = look === "advice";
      chair.ring.rotation.y = t * 0.9;
      chair.arrow.position.y = 1.28 + 0.06 * Math.sin(t * 4);
    }

    // what the robot detects and plans
    robotView.visible = v.showView;
    if (v.showView && v.scan) {
      fanAt[0] = v.robot[0]; fanAt[1] = 0.03; fanAt[2] = v.robot[1];
      fanUv[0] = 0; fanUv[1] = 0.5;
      for (i = 0; i < RAYS && i < v.scan.ends.length; i++) {
        fanAt[(i + 1) * 3] = v.scan.ends[i][0]; fanAt[(i + 1) * 3 + 1] = 0.03; fanAt[(i + 1) * 3 + 2] = v.scan.ends[i][1];
        fanUv[(i + 1) * 2] = v.scan.ends[i][2]; fanUv[(i + 1) * 2 + 1] = 0.5;
      }
      fanShape.attributes.position.needsUpdate = true;
      fanShape.attributes.uv.needsUpdate = true;
      for (i = 0; i < v.scan.hits.length && i < RAYS; i++) hits.setMatrixAt(i, move.makeTranslation(v.scan.hits[i][0], 0.036, v.scan.hits[i][1]));
      hits.count = i;
      hits.instanceMatrix.needsUpdate = true;
    }
    let n = 0;
    if (v.showView && v.path && v.path.length > 1) {
      // dots along the planned way, which move towards the place
      const line = [v.robot].concat(v.path.map(function (c) { return [c[0] + 0.5, c[1] + 0.5]; }));
      const gap = 0.27;
      let d = v.calm ? 0.1 : (t * 0.5) % gap, done = 0;
      for (i = 0; i < line.length - 1; i++) {
        const ax = line[i][0], ay = line[i][1], bx = line[i + 1][0], by = line[i + 1][1], long = Math.hypot(bx - ax, by - ay);
        while (d < long && n < DOTS) {
          if (done + d > 0.46) { dots.setMatrixAt(n, move.makeTranslation(ax + (bx - ax) * d / long, 0.034, ay + (by - ay) * d / long)); n += 1; }
          d += gap;
        }
        d -= long; done += long;
      }
    }
    dots.count = n;
    dots.instanceMatrix.needsUpdate = true;
    goalRing.visible = v.state !== "arrived";
    goalRing.position.set(v.target[0] + 0.5, 0.028, v.target[1] + 0.5);
    goalRing.rotation.y = t * 0.7;

    // the cell under the pointer
    tile.visible = Boolean(v.mark);
    if (v.mark) {
      tile.position.set(v.mark[0] + 0.5, 0, v.mark[1] + 0.5);
      framePaint.color.set(v.markKind === "remove" ? C.warn : C.accent);
      framePaint.opacity = v.markKind === "none" ? 0.35 : 0.9;
      ghost.visible = v.markKind === "add";
    }
    placeRing.visible = Boolean(v.place);
    if (v.place) {
      placeRing.position.set(PLACES[v.place].cell[0] + 0.5, 0.03, PLACES[v.place].cell[1] + 0.5);
      placeRing.rotation.y = -t * 1.2;
    }

    gl.render(scene, camera);
    return moving;
  }

  // ---------------------------------------------------------------- pointer

  const ray = new THREE.Raycaster(), spot = new THREE.Vector2(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), point = new THREE.Vector3();
  // What lies under a point of the picture. The point is given as two fractions of its width and height.
  function pick(u, w) {
    spot.set(u * 2 - 1, 1 - w * 2);
    ray.setFromCamera(spot, camera);
    const found = ray.intersectObjects(solids.filter(function (s) { return s.visible; }), true);
    if (found.length) {
      let o = found[0].object;
      while (o && !o.userData.pick) o = o.parent;
      if (!o || o.userData.pick.none) return null;
      const p = o.userData.pick;
      return p.chair ? { chair: p.chair.slice() } : p.place ? { place: p.place } : { robot: true };
    }
    if (!ray.ray.intersectPlane(ground, point)) return null;
    const c = [Math.floor(point.x), Math.floor(point.z)];
    return c[0] < 0 || c[1] < 0 || c[0] >= COLS || c[1] >= ROWS ? null : { cell: c };
  }

  // ---------------------------------------------------------------- theme and size

  function theme() {
    C = sim.palette();
    paints.forEach(function (p) { p[0].color.set(C[p[1]]); });
    repaints.forEach(function (again) { again(); });
    if (C.night) {
      sky.color.set(0x9fb4e0); sky.groundColor.set(0x3a342c); sky.intensity = 2.4;
      sun.color.set(0xa9bcff); sun.intensity = 1.8;
      fill.intensity = 0.4;
      lampLight.intensity = 26;
      shadeGlow.emissiveIntensity = 1.1;
    } else {
      sky.color.set(0xffffff); sky.groundColor.set(0x9a8a72); sky.intensity = 1.5;
      sun.color.set(0xfff3df); sun.intensity = 2.5;
      fill.intensity = 0.8;
      lampLight.intensity = 0;
      shadeGlow.emissiveIntensity = 0.1;
    }
  }
  function resize() {
    const size = canvas.getBoundingClientRect();
    if (size.width < 2 || size.height < 2) return;
    gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    gl.setSize(size.width, size.height, false);
    camera.aspect = size.width / size.height;
    camera.updateProjectionMatrix();
  }

  theme();
  place(1);

  return {
    draw: draw,
    pick: pick,
    theme: theme,
    resize: resize,
    // The pointer has been dragged by this many pixels.
    orbit: function (dx, dy) {
      turnTo += dx * 0.008;
      tiltTo = Math.max(0.3, Math.min(1.2, tiltTo + dy * 0.006));
      turn = turnTo; tilt = tiltTo;
    },
    turn: function (side) { turnTo += side * Math.PI / 4; },
    reset: function () {
      turnTo = HOME.turn + 2 * Math.PI * Math.round((turn - HOME.turn) / (2 * Math.PI));
      tiltTo = HOME.tilt;
    },
    // The step on the floor that leads away from the viewer, for the arrow keys.
    forward: function () {
      const x = -Math.cos(turn), y = -Math.sin(turn);
      return Math.abs(x) > Math.abs(y) ? [Math.sign(x), 0] : [0, Math.sign(y)];
    }
  };
}
