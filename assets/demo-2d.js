// The room of the scene in the Research section, as a drawing on a canvas.
// It is used where the browser cannot show the room with WebGL (demo-3d.js): the view is fixed,
// from above and from the side. The planning, the answers and the input are in demo.js.
// This file only draws the state that it is given, and tells demo.js what lies under the pointer.
window.demoRoom2d = function (canvas, sim) {
  "use strict";
  var ctx = canvas.getContext("2d");
  var COLS = sim.COLS, ROWS = sim.ROWS, WALL = sim.WALL, PLACES = sim.PLACES, PERSON = sim.PERSON, DOCK = sim.DOCK, noise = sim.noise;
  var C = sim.palette();
  var seen = null;                      // the state that was drawn last, for the pointer

  var W = 648, H = 476;                 // the size of the picture, in its own units
  var TW = 80, TH = 40, ZH = 45;        // a cell is drawn TW wide and TH high, and one cell of height is ZH
  var OX = 264, OY = 146;               // where the far corner of the floor is drawn

  // ---------------------------------------------------------------- colours

  function rgb(hex) {
    var h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  // A colour made lighter (f above 0) or darker (f below 0).
  function shade(hex, f) {
    var c = rgb(hex), to = f > 0 ? 255 : 0, a = Math.abs(f);
    return "#" + c.map(function (x) { return ("0" + Math.round(x + (to - x) * a).toString(16)).slice(-2); }).join("");
  }
  function alpha(hex, a) { return "rgba(" + rgb(hex).join(",") + "," + a + ")"; }
  function mix(a, b, f) {
    var x = rgb(a), y = rgb(b);
    return "#" + x.map(function (v, i) { return ("0" + Math.round(v + (y[i] - v) * f).toString(16)).slice(-2); }).join("");
  }

  // ---------------------------------------------------------------- shapes

  // A point of the room, as a point of the picture. x runs to the lower right, y to the lower left, z up.
  function P(x, y, z) { return [OX + (x - y) * TW / 2, OY + (x + y) * TH / 2 - (z || 0) * ZH]; }
  function trace(points) {
    ctx.beginPath();
    points.forEach(function (p, i) { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
    ctx.closePath();
  }
  function fill(points, colour) { trace(points); ctx.fillStyle = colour; ctx.fill(); }
  function outline(points, colour, width) { trace(points); ctx.strokeStyle = colour; ctx.lineWidth = width || 1; ctx.stroke(); }
  function flat(x0, y0, x1, y1, z) { return [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)]; }
  function line(a, b, width, colour) {
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
    ctx.lineWidth = width; ctx.strokeStyle = colour; ctx.lineCap = "round"; ctx.stroke();
  }
  function dot(p, r, colour) { ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, 2 * Math.PI); ctx.fillStyle = colour; ctx.fill(); }
  // A box with its three faces that can be seen: the top, the one to the lower left and the one to the lower right.
  function box(x0, y0, x1, y1, z0, z1, colour) {
    fill([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], colour);
    fill([P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), P(x1, y0, z0)], shade(colour, -0.17));
    fill(flat(x0, y0, x1, y1, z1), shade(colour, 0.12));
  }
  // A circle on the floor is drawn as an ellipse with these two half axes.
  function axes(r) { return [r * TW / Math.SQRT2, r * TH / Math.SQRT2]; }
  function disc(x, y, z, r, colour) {
    var p = P(x, y, z), a = axes(r);
    ctx.beginPath(); ctx.ellipse(p[0], p[1], a[0], a[1], 0, 0, 2 * Math.PI); ctx.fillStyle = colour; ctx.fill();
  }
  function ring(x, y, z, r, colour, width, dash, offset) {
    var p = P(x, y, z), a = axes(r);
    ctx.beginPath(); ctx.ellipse(p[0], p[1], a[0], a[1], 0, 0, 2 * Math.PI);
    ctx.setLineDash(dash || []); ctx.lineDashOffset = offset || 0;
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke(); ctx.setLineDash([]);
  }
  // An upright cylinder, lit from the left.
  function cylinder(x, y, r, z0, z1, colour) {
    var p0 = P(x, y, z0), p1 = P(x, y, z1), a = axes(r);
    var g = ctx.createLinearGradient(p0[0] - a[0], 0, p0[0] + a[0], 0);
    g.addColorStop(0, shade(colour, -0.04)); g.addColorStop(0.3, shade(colour, 0.08)); g.addColorStop(1, shade(colour, -0.26));
    ctx.beginPath();
    ctx.moveTo(p1[0] - a[0], p1[1]);
    ctx.lineTo(p0[0] - a[0], p0[1]);
    ctx.ellipse(p0[0], p0[1], a[0], a[1], 0, Math.PI, 0, true);
    ctx.lineTo(p1[0] + a[0], p1[1]);
    ctx.ellipse(p1[0], p1[1], a[0], a[1], 0, 0, Math.PI, false);
    ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    disc(x, y, z1, r, shade(colour, 0.14));
  }
  // A part of the side of a cylinder, between two directions, as far as it faces the viewer.
  function band(x, y, r, z0, z1, from, to, colour) {
    var top = [], bottom = [], n = 14, i, t;
    for (i = 0; i <= n; i++) {
      t = from + (to - from) * i / n;
      if (Math.cos(t) + Math.sin(t) < 0.02) continue;
      top.push(P(x + r * Math.cos(t), y + r * Math.sin(t), z1));
      bottom.unshift(P(x + r * Math.cos(t), y + r * Math.sin(t), z0));
    }
    if (top.length > 1) fill(top.concat(bottom), colour);
  }
  function faces(t) { return Math.cos(t) + Math.sin(t); }   // above 0: this direction faces the viewer
  function sign(p, letter, back, front) {
    dot(p, 9.5, back);
    ctx.fillStyle = front; ctx.font = "700 12px Inter, system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(letter, p[0], p[1] + 0.5);
  }

  // ---------------------------------------------------------------- the room and its furniture

  function drawWalls(v) {
    fill([P(0, 0, 0), P(0, ROWS, 0), P(0, ROWS, WALL), P(0, 0, WALL)], C.wallL);
    fill([P(0, 0, 0), P(COLS, 0, 0), P(COLS, 0, WALL), P(0, 0, WALL)], C.wallR);
    fill([P(0, 0, WALL), P(0, ROWS, WALL), P(-0.16, ROWS, WALL), P(-0.16, -0.16, WALL), P(COLS, -0.16, WALL), P(COLS, 0, WALL)], C.wallTop);
    line(P(0, 0, 0), P(0, 0, WALL), 1, C.night ? "rgba(0,0,0,.3)" : "rgba(0,0,0,.08)");
    fill([P(0, 0, 0), P(0, ROWS, 0), P(0, ROWS, 0.13), P(0, 0, 0.13)], C.skirting);
    fill([P(0, 0, 0), P(COLS, 0, 0), P(COLS, 0, 0.13), P(0, 0, 0.13)], shade(C.skirting, -0.06));

    // the window, in the wall to the right
    var wx0 = 1.5, wx1 = 4.3, wz0 = 1.05, wz1 = 2.5;
    var pane = [P(wx0, 0, wz0), P(wx1, 0, wz0), P(wx1, 0, wz1), P(wx0, 0, wz1)];
    var sky = ctx.createLinearGradient(0, P(wx0, 0, wz1)[1], 0, P(wx1, 0, wz0)[1] + 40);
    sky.addColorStop(0, C.sky1); sky.addColorStop(1, C.sky2);
    fill(pane, sky);
    if (C.night) {
      dot(P(3.6, 0, 2.2), 6, "#f4f1dc");
      [[1.9, 2.3], [2.5, 1.9], [3.0, 2.35], [2.2, 1.5], [3.9, 1.7]].forEach(function (s, i) {
        dot(P(s[0], 0, s[1]), 0.9, "rgba(255,255,255," + (0.45 + 0.35 * Math.sin(v.now / 900 + i * 2)) + ")");
      });
    } else {
      // a hill and a tree behind the glass
      ctx.save(); trace(pane); ctx.clip();
      fill([P(wx0, 0, 1.35), P(2.4, 0, 1.6), P(3.3, 0, 1.38), P(wx1, 0, 1.55), P(wx1, 0, wz0), P(wx0, 0, wz0)], "#9fcf9a");
      line(P(3.6, 0, 1.45), P(3.6, 0, 1.75), 2.2, "#7a5a3a");
      dot(P(3.6, 0, 1.9), 9, "#5fae6f");
      ctx.restore();
    }
    fill([P(wx0, 0, wz0), P(2.6, 0, wz0), P(2.2, 0, wz1), P(wx0, 0, wz1)], C.night ? "rgba(140,180,255,.1)" : "rgba(255,255,255,.3)");
    outline(pane, C.frame, 3.5);
    line(P((wx0 + wx1) / 2, 0, wz0), P((wx0 + wx1) / 2, 0, wz1), 2.5, C.frame);
    line(P(wx0, 0, 1.75), P(wx1, 0, 1.75), 2.5, C.frame);
    fill([P(wx0 - 0.08, 0, wz0), P(wx1 + 0.08, 0, wz0), P(wx1 + 0.08, 0.12, wz0), P(wx0 - 0.08, 0.12, wz0)], shade(C.frame, -0.06));

    // a picture above the sofa: a route on a map
    var paper = [P(5.35, 0, 1.6), P(6.65, 0, 1.6), P(6.65, 0, 2.4), P(5.35, 0, 2.4)];
    fill(paper, C.paper);
    outline(paper, C.woodDark, 3);
    ctx.beginPath();
    [[5.5, 1.75], [5.8, 1.75], [5.8, 2.1], [6.25, 2.1], [6.25, 1.85], [6.5, 1.85]].forEach(function (q, i) {
      var p = P(q[0], 0, q[1]); if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]);
    });
    ctx.strokeStyle = C.accent2; ctx.lineWidth = 2; ctx.lineJoin = "round"; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]);
    dot(P(5.5, 0, 1.75), 2.6, C.accent); dot(P(6.5, 0, 1.85), 2.6, C.warn);

    // the door, in the wall to the left
    var dy0 = 4.45, dy1 = 5.55, dz = 2.3, edge = shade(C.door, C.night ? 0.12 : -0.14);
    fill([P(0, dy0, 0), P(0, dy1, 0), P(0, dy1, dz), P(0, dy0, dz)], C.door);
    outline([P(0, dy0, 0), P(0, dy1, 0), P(0, dy1, dz), P(0, dy0, dz)], edge, 2);
    outline([P(0, dy0 + 0.16, 0.25), P(0, dy1 - 0.16, 0.25), P(0, dy1 - 0.16, 1.0), P(0, dy0 + 0.16, 1.0)], edge, 1);
    outline([P(0, dy0 + 0.16, 1.2), P(0, dy1 - 0.16, 1.2), P(0, dy1 - 0.16, 2.1), P(0, dy0 + 0.16, 2.1)], edge, 1);
    dot(P(0, dy0 + 0.13, 1.08), 2.4, C.metal);
  }

  function drawFloor(v) {
    var i, y, x, dock = PLACES.dock.cell;
    // the slab under the room, with a soft shadow
    ctx.save();
    ctx.shadowColor = C.night ? "rgba(0,0,0,.6)" : "rgba(30,50,35,.22)"; ctx.shadowBlur = 26; ctx.shadowOffsetY = 12;
    fill([P(0, ROWS, -0.16), P(COLS, ROWS, -0.16), P(COLS, 0, -0.16), P(COLS, 0, 0), P(0, 0, 0), P(0, ROWS, 0)], C.slab);
    ctx.restore();
    fill([P(0, ROWS, 0), P(COLS, ROWS, 0), P(COLS, ROWS, -0.16), P(0, ROWS, -0.16)], C.slab);
    fill([P(COLS, 0, 0), P(COLS, ROWS, 0), P(COLS, ROWS, -0.16), P(COLS, 0, -0.16)], shade(C.slab, -0.16));
    fill(flat(0, 0, COLS, ROWS, 0), C.floor);

    // planks
    ctx.save(); trace(flat(0, 0, COLS, ROWS, 0)); ctx.clip();
    for (i = 1; i < ROWS * 2; i++) {
      y = i / 2;
      line(P(0, y, 0), P(COLS, y, 0), 1, alpha(C.plank, 0.3));
      for (x = noise(i) * 2.4; x < COLS; x += 2.1 + noise(i * 7 + x) * 1.4) line(P(x, y - 0.5, 0), P(x, y, 0), 1, alpha(C.plank, 0.3));
    }
    // the light that falls through the window, by day, and the light of the lamp, by night
    if (C.night) {
      var lp = P(7.6, 1.0, 0), glow = ctx.createRadialGradient(lp[0], lp[1], 4, lp[0], lp[1], 190);
      glow.addColorStop(0, "rgba(255,214,140,.3)"); glow.addColorStop(1, "rgba(255,214,140,0)");
      ctx.save(); ctx.translate(lp[0], lp[1]); ctx.scale(1, 0.5); ctx.translate(-lp[0], -lp[1]);
      ctx.fillStyle = glow; ctx.fillRect(lp[0] - 200, lp[1] - 200, 400, 400); ctx.restore();
    } else {
      fill([P(1.7, 0.25, 0), P(4.5, 0.25, 0), P(5.3, 2.35, 0), P(2.5, 2.35, 0)], "rgba(255,255,255,.26)");
      line(P(3.1, 0.25, 0), P(3.9, 2.35, 0), 3, alpha(C.floor, 0.55));
    }
    ctx.restore();

    // the rug under the table
    fill(flat(2.6, 2.9, 5.4, 5.3, 0), C.rug);
    outline(flat(2.78, 3.06, 5.22, 5.14, 0), C.rugLine, 1.5);
    outline(flat(2.9, 3.17, 5.1, 5.03, 0), alpha(C.rugLine, 0.5), 1);

    // the place of the robot in front of the dock
    ring(dock[0] + 0.5, dock[1] + 0.5, 0, 0.4, alpha(C.accent, 0.4), 1.6);
  }

  function drawShelf() {
    var x0 = 0.04, x1 = 0.5, y0 = 1.05, y1 = 3.95, top = 2.5, i, y, b, w, h, z;
    box(x0, y0, x1, y1, 0, top, C.wood);
    // the open front, with boards and books
    fill([P(x1, y0 + 0.05, 0.1), P(x1, y1 - 0.05, 0.1), P(x1, y1 - 0.05, top - 0.06), P(x1, y0 + 0.05, top - 0.06)], shade(C.woodDark, -0.25));
    for (b = 0; b < 4; b++) {
      z = 0.1 + b * 0.6;
      i = 0;
      for (y = y0 + 0.1; y < y1 - 0.16; y += w + 0.012) {
        w = 0.07 + noise(b * 31 + i) * 0.075;
        h = 0.34 + noise(b * 17 + i * 3) * 0.17;
        i += 1;
        if (noise(b * 5 + i * 11) < 0.12) { y += 0.12; continue; }      // a gap between the books
        if (y + w > y1 - 0.08) break;
        fill([P(x1, y, z + 0.02), P(x1, y + w, z + 0.02), P(x1, y + w, z + 0.02 + h), P(x1, y, z + 0.02 + h)],
          shade(C.books[Math.floor(noise(b * 13 + i * 7) * C.books.length)], C.night ? -0.3 : -0.05));
      }
      fill([P(x1, y0, z + 0.58), P(x1, y1, z + 0.58), P(x1, y1, z + 0.62), P(x1, y0, z + 0.62)], shade(C.wood, -0.12));
    }
    fill([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, 0.1), P(x1, y0, 0.1)], shade(C.wood, -0.2));
  }

  function drawTable() {
    var a = 3.14, b = 4.86, t = 0.07, top = 0.78;
    [[a, a], [b - t, a], [a, b - t], [b - t, b - t]].forEach(function (c) { box(c[0], c[1], c[0] + t, c[1] + t, 0, top - 0.07, C.woodDark); });
    box(a - 0.06, a - 0.06, b + 0.06, b + 0.06, top - 0.07, top, C.wood);
    // a laptop, a mug and two books
    box(3.5, 3.55, 4.1, 3.95, top, top + 0.025, C.metal);
    fill([P(3.5, 3.55, top + 0.02), P(4.1, 3.55, top + 0.02), P(4.1, 3.55, top + 0.42), P(3.5, 3.55, top + 0.42)], C.robotDark);
    fill([P(3.55, 3.55, top + 0.06), P(4.05, 3.55, top + 0.06), P(4.05, 3.55, top + 0.38), P(3.55, 3.55, top + 0.38)], C.screen);
    cylinder(4.45, 3.6, 0.07, top, top + 0.13, "#d9d2c0");
    box(3.6, 4.3, 4.05, 4.6, top, top + 0.05, "#3d5f8f");
    box(3.65, 4.33, 4.02, 4.58, top + 0.05, top + 0.09, "#b5451b");
  }

  function drawSofa() {
    var x0 = 5.05, x1 = 6.95;
    box(x0, 0.06, x1, 0.32, 0, 0.98, C.sofa);                               // the back
    box(x0 + 0.17, 0.3, x1 - 0.17, 0.95, 0, 0.44, shade(C.sofa, 0.06));     // the seat
    box(x0, 0.2, x0 + 0.19, 0.95, 0, 0.64, C.sofa);                         // the arms
    box(x1 - 0.19, 0.2, x1, 0.95, 0, 0.64, C.sofa);
    line(P(6.0, 0.32, 0.44), P(6.0, 0.95, 0.44), 1, shade(C.sofa, -0.3));
    line(P(6.0, 0.95, 0.44), P(6.0, 0.95, 0.05), 1, shade(C.sofa, -0.3));
    box(5.32, 0.32, 5.7, 0.44, 0.44, 0.78, C.cushion);
  }

  function drawPlant(v) {
    var x = 0.5, y = 0.5, i, sway;
    disc(x, y, 0, 0.3, C.shadow);
    cylinder(x, y, 0.2, 0, 0.36, C.pot);
    disc(x, y, 0.36, 0.17, shade(C.pot, -0.5));
    for (i = 0; i < 9; i++) {
      sway = v.calm ? 0 : Math.sin(v.now / 1300 + i * 1.7) * 0.025;
      var ang = i * 0.7 + 0.3, reach = 0.2 + noise(i) * 0.2, high = 0.95 + noise(i + 20) * 0.75;
      var tip = P(x + Math.cos(ang) * reach + sway, y + Math.sin(ang) * reach + sway, high);
      var stem = P(x, y, 0.36), midp = P(x + Math.cos(ang) * reach * 0.5, y + Math.sin(ang) * reach * 0.5, high * 0.78);
      ctx.beginPath(); ctx.moveTo(stem[0], stem[1]); ctx.quadraticCurveTo(midp[0], midp[1] - 6, tip[0], tip[1]);
      ctx.strokeStyle = C.plantDark; ctx.lineWidth = 1.6; ctx.lineCap = "round"; ctx.stroke();
      ctx.save(); ctx.translate(tip[0], tip[1]); ctx.rotate(Math.atan2(tip[1] - midp[1], tip[0] - midp[0]));
      ctx.beginPath(); ctx.ellipse(-5, 0, 11, 4.6, 0, 0, 2 * Math.PI);
      ctx.fillStyle = i % 2 ? C.plant : C.plantDark; ctx.fill(); ctx.restore();
    }
  }

  function drawLamp() {
    var x = 8.5, y = 0.5;
    disc(x, y, 0, 0.22, C.shadow);
    cylinder(x, y, 0.15, 0, 0.04, C.robotDark);
    line(P(x, y, 0.04), P(x, y, 1.95), 2.6, C.metal);
    if (C.night) {
      var p = P(x, y, 2.05), g = ctx.createRadialGradient(p[0], p[1], 2, p[0], p[1], 70);
      g.addColorStop(0, "rgba(255,220,150,.55)"); g.addColorStop(1, "rgba(255,220,150,0)");
      ctx.fillStyle = g; ctx.fillRect(p[0] - 70, p[1] - 70, 140, 140);
    }
    cylinder(x, y, 0.23, 1.85, 2.25, C.shade);
  }

  function drawDock(v) {
    box(DOCK[0], DOCK[1], DOCK[2], DOCK[3], 0, 0.42, C.robotDark);
    fill(flat(DOCK[0] - 0.1, DOCK[1] + 0.12, DOCK[0], DOCK[3] - 0.12, 0.01), C.metal);
    dot(P(DOCK[0], (DOCK[1] + DOCK[3]) / 2, 0.3), 2.2, v.docked ? "#57e08a" : C.accent2);
  }

  function drawChair(c, v) {
    var k = c[0] + "," + c[1], x = c[0], y = c[1], now = v.now;
    var age = (now - v.chairs[k]) / 260, drop = v.calm || age >= 1 ? 0 : (1 - age) * (1 - age) * 0.7;
    var colour = v.cause[k] ? mix(C.chair, C.warn, 0.75) : v.advice[k] ? mix(C.chair, C.accent2, 0.7) : C.chair;
    disc(x + 0.5, y + 0.5, 0, 0.36 - drop * 0.2, C.shadow);
    ctx.save();
    ctx.translate(0, -drop * ZH);
    if (!v.calm && age < 1) ctx.globalAlpha = Math.min(1, 0.3 + age);
    var a = 0.25, b = 0.75, t = 0.05;
    [[a, a], [b - t, a], [a, b - t], [b - t, b - t]].forEach(function (q) { box(x + q[0], y + q[1], x + q[0] + t, y + q[1] + t, 0, 0.43, C.metal); });
    box(x + a - 0.02, y + a - 0.02, x + b + 0.02, y + b + 0.02, 0.43, 0.51, colour);
    box(x + a - 0.02, y + a - 0.02, x + b + 0.02, y + a + 0.05, 0.51, 1.02, shade(colour, 0.05));
    ctx.restore();
    if (v.advice[k]) {
      // an arrow above a chair that the robot asks the person to move
      var bob = v.calm ? 0 : Math.sin(now / 260) * 3, p = P(x + 0.5, y + 0.5, 1.5);
      ctx.beginPath(); ctx.moveTo(p[0], p[1] + bob + 9); ctx.lineTo(p[0] - 7, p[1] + bob); ctx.lineTo(p[0] - 2.5, p[1] + bob);
      ctx.lineTo(p[0] - 2.5, p[1] + bob - 9); ctx.lineTo(p[0] + 2.5, p[1] + bob - 9); ctx.lineTo(p[0] + 2.5, p[1] + bob); ctx.lineTo(p[0] + 7, p[1] + bob);
      ctx.closePath(); ctx.fillStyle = C.accent2; ctx.fill();
    }
  }

  // The person stands near the sofa and looks at the robot.
  function drawPerson(v) {
    var x = PERSON[0], y = PERSON[1];
    var look = Math.atan2(v.robot[1] - y, v.robot[0] - x);
    var fx = Math.cos(look), fy = Math.sin(look), sx = -fy, sy = fx;     // forwards, and to the side
    disc(x, y, 0, 0.3, C.shadow);
    var legs = [[x + sx * 0.085, y + sy * 0.085], [x - sx * 0.085, y - sy * 0.085]];
    legs.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    legs.forEach(function (l) { cylinder(l[0], l[1], 0.075, 0, 0.98, C.trousers); });
    var arms = [[x + sx * 0.21, y + sy * 0.21], [x - sx * 0.21, y - sy * 0.21]];
    function arm(a) {
      line(P(a[0], a[1], 1.6), P(a[0] + fx * 0.05, a[1] + fy * 0.05, 1.05), 7, shade(C.shirt, -0.12));
      dot(P(a[0] + fx * 0.05, a[1] + fy * 0.05, 1.0), 3.2, C.skin);
    }
    arms.sort(function (a, b) { return (a[0] + a[1]) - (b[0] + b[1]); });
    arm(arms[0]);
    cylinder(x, y, 0.18, 0.95, 1.66, C.shirt);
    arm(arms[1]);
    cylinder(x, y, 0.06, 1.66, 1.74, C.skin);
    // the head: hair at the back, a face where it can be seen
    var h = P(x, y, 1.92), r = 10.5;
    var back = [(-fx + fy) * TW / 2, (-fx - fy) * TH / 2], bl = Math.sqrt(back[0] * back[0] + back[1] * back[1]) || 1;
    dot(h, r, C.skin);
    ctx.save(); ctx.beginPath(); ctx.arc(h[0], h[1], r + 0.6, 0, 2 * Math.PI); ctx.clip();
    dot([h[0] + back[0] / bl * 5.5, h[1] + back[1] / bl * 3 - 6.5], r + 1.5, C.hair);
    ctx.restore();
    if (faces(look) > 0.1) {
      [-1, 1].forEach(function (s) { dot(P(x + fx * 0.14 + sx * 0.062 * s, y + fy * 0.14 + sy * 0.062 * s, 1.92), 1.25, "#2a2018"); });
    }
    if (v.ask >= 0) {
      // a small sign with a question mark, while the person asks
      var q = P(x, y, 2.45), pop = Math.min(1, 0.3 + v.ask / 260);
      ctx.save(); ctx.translate(q[0] + 14, q[1]); ctx.scale(pop, pop);
      sign([0, 0], "?", C.night ? "#e6ece6" : "#ffffff", C.night ? "#0a1510" : C.accent);
      ctx.restore();
    }
  }

  // ---------------------------------------------------------------- the robot

  // A mobile manipulator: a round base with a laser scanner, a torso, one arm that is
  // folded in front of it, and a head with two cameras.
  function drawRobot(v) {
    var now = v.now, x = v.robot[0], y = v.robot[1];
    var h = v.heading, fx = Math.cos(h), fy = Math.sin(h), sx = -fy, sy = fx;
    var pulse = v.calm ? 1 : 0.5 + 0.5 * Math.sin(now / 240);
    var led = v.blocked ? C.warn : C.led;

    disc(x, y, 0, 0.44, C.shadow);
    if (v.blocked) ring(x, y, 0.01, 0.5 + (v.calm ? 0 : pulse * 0.08), alpha(C.warn, 0.35 + 0.4 * pulse), 2.2);

    // the base
    cylinder(x, y, 0.36, 0.03, 0.12, C.robotDark);
    cylinder(x, y, 0.36, 0.12, 0.31, C.robot);
    band(x, y, 0.362, 0.125, 0.165, h - 1.5, h + 1.5, C.robotDark);                 // the slot of the laser scanner
    band(x, y, 0.362, 0.19, 0.27, h + 0.42, h + 1.2, alpha(led, v.blocked ? 0.55 + 0.45 * pulse : 1));
    band(x, y, 0.362, 0.19, 0.27, h - 1.2, h - 0.42, alpha(led, v.blocked ? 0.55 + 0.45 * pulse : 1));
    band(x, y, 0.362, 0.19, 0.27, h + Math.PI - 0.5, h + Math.PI + 0.5, shade(C.robotGrey, -0.1));

    // the arm is at the right side of the robot. It is drawn before the torso when it is behind it.
    var tx = x - fx * 0.05, ty = y - fy * 0.05;                                      // the torso stands a little back
    var S = [tx - sx * 0.2, ty - sy * 0.2, 0.98], E = [tx - sx * 0.25 + fx * 0.17, ty - sy * 0.25 + fy * 0.17, 0.6];
    var Wr = [tx - sx * 0.1 + fx * 0.27, ty - sy * 0.1 + fy * 0.27, 0.8];
    function arm() {
      var s = P(S[0], S[1], S[2]), e = P(E[0], E[1], E[2]), w = P(Wr[0], Wr[1], Wr[2]);
      dot(s, 6.5, C.robotGrey);
      line(s, e, 8.5, C.robotDark);
      line(e, w, 7.5, C.robotDark);
      dot(e, 4.6, shade(C.robotDark, 0.22));
      dot(w, 4.2, C.robotGrey);
      line(w, P(Wr[0] + fx * 0.07 + sx * 0.03, Wr[1] + fy * 0.07 + sy * 0.03, Wr[2] + 0.09), 3, C.robotDark);
      line(w, P(Wr[0] + fx * 0.07 - sx * 0.03, Wr[1] + fy * 0.07 - sy * 0.03, Wr[2] + 0.09), 3, C.robotDark);
      if (v.carrying) {
        var bx = Wr[0] + fx * 0.07, by = Wr[1] + fy * 0.07;
        box(bx - 0.07, by - 0.05, bx + 0.07, by + 0.05, Wr[2] + 0.05, Wr[2] + 0.27, "#b5451b");
      }
    }
    var armBehind = (E[0] + E[1]) < (tx + ty);
    if (armBehind) arm();

    // the torso
    cylinder(tx, ty, 0.21, 0.31, 1.04, C.robot);
    band(tx, ty, 0.212, 0.42, 0.9, h - 0.55, h + 0.55, C.robotGrey);
    band(tx, ty, 0.213, 0.93, 0.99, h - 2.6, h + 2.6, shade(C.robotGrey, -0.12));
    if (!armBehind) arm();

    // the neck and the head, which turns to the person while the robot answers
    var hh = h + v.head;
    cylinder(tx, ty, 0.07, 1.04, 1.1, C.robotDark);
    cylinder(tx, ty, 0.2, 1.1, 1.4, C.robot);
    band(tx, ty, 0.202, 1.15, 1.35, hh - 1.05, hh + 1.05, C.robotDark);
    var eye = v.blocked ? C.warn : C.eye;
    [-0.4, 0.4].forEach(function (o) {
      if (faces(hh + o) < 0.12) return;
      var e = P(tx + 0.204 * Math.cos(hh + o), ty + 0.204 * Math.sin(hh + o), 1.25);
      dot(e, 4.2, alpha(eye, 0.28));
      dot(e, 2.5, eye);
    });

    var head = P(tx, ty, 1.5);
    if (v.talking && !v.calm && !v.blocked) {
      // short arcs beside the head, while the robot speaks
      [0, 1, 2].forEach(function (i) {
        var f = ((now / 420) + i / 3) % 1;
        ctx.beginPath(); ctx.arc(head[0] + 16, head[1] + 8, 5 + f * 13, -0.75, 0.75);
        ctx.strokeStyle = alpha(C.accent2, (1 - f) * 0.85); ctx.lineWidth = 1.8; ctx.lineCap = "round"; ctx.stroke();
      });
    }
    if (v.blocked) sign([head[0], head[1] - 12 + (v.calm ? 0 : Math.sin(now / 260) * 2.5)], "!", C.warn, "#ffffff");
  }

  // ---------------------------------------------------------------- one picture

  function tile(c, colour, width, dash) {
    trace(flat(c[0] + 0.06, c[1] + 0.06, c[0] + 0.94, c[1] + 0.94, 0));
    ctx.setLineDash(dash || []); ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.stroke(); ctx.setLineDash([]);
  }
  function cellOf(k) { return k.split(",").map(Number); }

  function draw(v) {
    var k = canvas.width / W, now = v.now, r = v.robot, turning = v.calm ? 0 : now;
    seen = v;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineJoin = "round";
    drawWalls(v);
    drawFloor(v);

    // marks on the floor under the chairs that an answer names
    Object.keys(v.chairs).forEach(function (key) {
      var c = cellOf(key);
      if (v.cause[key]) { disc(c[0] + 0.5, c[1] + 0.5, 0, 0.47, alpha(C.warn, 0.2)); ring(c[0] + 0.5, c[1] + 0.5, 0, 0.47, alpha(C.warn, 0.9), 1.8); }
      if (v.advice[key]) ring(c[0] + 0.5, c[1] + 0.5, 0, 0.47, C.accent2, 2, [5, 4], -turning / 70);
    });

    if (v.showView) {
      // what the laser scanner detects
      if (v.scan) {
        var c0 = P(r[0], r[1], 0), g = ctx.createRadialGradient(c0[0], c0[1], 6, c0[0], c0[1], sim.RANGE * TW / 1.5);
        g.addColorStop(0, alpha(C.scan, C.night ? 0.26 : 0.2)); g.addColorStop(1, alpha(C.scan, C.night ? 0.05 : 0.03));
        fill([c0].concat(v.scan.ends.map(function (e) { return P(e[0], e[1], 0); })), g);
        v.scan.hits.forEach(function (p) { dot(P(p[0], p[1], 0), 1.5, alpha(C.scan, C.night ? 0.95 : 0.8)); });
      }
      // the way that the robot has planned, and the place it leads to
      if (v.path && v.path.length > 1) {
        ctx.beginPath(); ctx.moveTo(P(r[0], r[1], 0)[0], P(r[0], r[1], 0)[1]);
        v.path.forEach(function (c) { var p = P(c[0] + 0.5, c[1] + 0.5, 0); ctx.lineTo(p[0], p[1]); });
        ctx.strokeStyle = C.accent; ctx.lineWidth = 3.2; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.setLineDash([0.1, 9]); ctx.lineDashOffset = -turning / 60; ctx.stroke(); ctx.setLineDash([]);
      }
      if (v.state !== "arrived") ring(v.target[0] + 0.5, v.target[1] + 0.5, 0, 0.4, alpha(C.accent, 0.8), 1.8, [4, 5], -turning / 90);
    }

    // the cell under the pointer, or the marker of the keyboard
    if (v.mark) {
      tile(v.mark, v.markKind === "remove" ? alpha(C.warn, 0.9) : alpha(C.accent, v.markKind === "add" ? 0.85 : 0.4), 1.8, v.markKind === "remove" ? [] : [5, 4]);
      if (v.markKind === "add") fill(flat(v.mark[0] + 0.06, v.mark[1] + 0.06, v.mark[0] + 0.94, v.mark[1] + 0.94, 0), alpha(C.accent, 0.08));
    }
    if (v.place) ring(PLACES[v.place].cell[0] + 0.5, PLACES[v.place].cell[1] + 0.5, 0, 0.4, C.accent2, 2.2, [5, 4], turning / 60);

    // everything that stands in the room, from the back to the front
    var things = [
      { at: [0.04, 1.05, 0.5, 3.95], draw: drawShelf },
      { at: [3.12, 3.12, 4.88, 4.88], draw: drawTable },
      { at: [5.05, 0.05, 6.95, 0.95], draw: drawSofa },
      { at: [0.3, 0.3, 0.7, 0.7], draw: function () { drawPlant(v); } },
      { at: [8.3, 0.3, 8.7, 0.7], draw: drawLamp },
      { at: [7.3, 1.3, 7.7, 1.7], draw: function () { drawPerson(v); } },
      { at: DOCK, draw: function () { drawDock(v); } },
      { at: [r[0] - 0.36, r[1] - 0.36, r[0] + 0.36, r[1] + 0.36], draw: function () { drawRobot(v); } }
    ];
    Object.keys(v.chairs).forEach(function (key) {
      var c = cellOf(key);
      things.push({ at: [c[0] + 0.23, c[1] + 0.23, c[0] + 0.77, c[1] + 0.77], draw: function () { drawChair(c, v); } });
    });
    things.sort(function (a, b) {
      var aFirst = a.at[2] <= b.at[0] + 0.01 || a.at[3] <= b.at[1] + 0.01;
      var bFirst = b.at[2] <= a.at[0] + 0.01 || b.at[3] <= a.at[1] + 0.01;
      if (aFirst !== bFirst) return aFirst ? -1 : 1;
      return (a.at[0] + a.at[2] + a.at[1] + a.at[3]) - (b.at[0] + b.at[2] + b.at[1] + b.at[3]);
    });
    things.forEach(function (t) { t.draw(); });
    return false;
  }

  // ---------------------------------------------------------------- pointer

  // What lies under a point of the picture. The point is given as two fractions of its width and height.
  // A chair and the robot are found by their whole figure, everything else by its cell of the floor.
  function pick(u, w) {
    var px = u * W, py = w * H, best = null, p;
    if (seen) {
      Object.keys(seen.chairs).forEach(function (k) {
        var c = cellOf(k);
        p = P(c[0] + 0.5, c[1] + 0.5, 0);
        if (Math.abs(px - p[0]) < 17 && py < p[1] + 10 && py > p[1] - 48 && (!best || c[0] + c[1] > best[0] + best[1])) best = c;
      });
      if (best) return { chair: best };
      p = P(seen.robot[0], seen.robot[1], 0);
      if (Math.abs(px - p[0]) < 17 && py < p[1] + 8 && py > p[1] - 66) return { robot: true };
    }
    var a = (px - OX) / (TW / 2), b = (py - OY) / (TH / 2);
    var c2 = [Math.floor((a + b) / 2), Math.floor((b - a) / 2)], found = null;
    if (c2[0] < 0 || c2[1] < 0 || c2[0] >= COLS || c2[1] >= ROWS) return null;
    sim.THINGS.forEach(function (t) {
      t.cells.forEach(function (c) { if (c[0] === c2[0] && c[1] === c2[1] && PLACES[t.kind]) found = t.kind; });
    });
    return found ? { place: found } : { cell: c2 };
  }

  function resize() {
    var size = canvas.getBoundingClientRect();
    var ratio = Math.min(window.devicePixelRatio || 1, 2.5);
    var w = Math.max(1, Math.round(size.width * ratio));
    if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round(w * H / W); }
  }

  return {
    draw: draw,
    pick: pick,
    resize: resize,
    theme: function () { C = sim.palette(); },
    orbit: function () {},
    turn: function () {},
    reset: function () {},
    forward: function () { return [0, -1]; }
  };
};
