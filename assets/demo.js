// The scene in the Research section: a mobile robot in a small room.
// It drives from its dock to the shelf and back, again and again. The visitor places
// chairs, sends the robot to a place and asks it questions.
// Every answer is derived from the plan that the robot computes here, in the page,
// and from what its laser scanner detects. The scene illustrates the idea of an
// explanation that is grounded in the planner. It is not the method of a publication.
//
// This file holds the room, the planning, the answers and the input. The picture is
// drawn by one of two files: demo-3d.js (WebGL, the room can be turned) or, where
// WebGL or module scripts are missing, demo-2d.js (a drawing with a fixed view).
(function () {
  "use strict";
  var host = document.getElementById("demo");
  var canvas = document.getElementById("demo-canvas");
  if (!host || !canvas || !canvas.getContext) return;
  var root = document.documentElement;
  // The two files of the picture are fetched from the folder of this file, with the same version mark,
  // so that a browser never combines this file with an older copy of them.
  var here = (document.currentScript && document.currentScript.src) || "assets/demo.js";
  var base = here.replace(/[?#].*$/, "").replace(/[^\/]*$/, "");
  var version = (here.match(/\?[^#]*/) || [""])[0];

  // ---------------------------------------------------------------- the room

  var COLS = 9, ROWS = 6;                      // the room, in cells
  var FIRST_CHAIRS = [[4, 2]];                 // the chair that stands in the room at the beginning
  var STEP_MS = 380;                           // time for one cell
  var REST_MS = 1700;                          // time the robot stays at a place
  var HOLD_MS = 9000;                          // time an answer stays before the robot speaks by itself again
  var TURN = 4.6;                              // how fast the robot turns, in radians per second
  var RANGE = 4.2, FIELD = 1.92, RAYS = 72;    // the laser scanner: range in cells, half of its field of view, number of rays
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // The furniture: the cells it takes, and its outline on the floor, which the laser scanner detects.
  var THINGS = [
    { kind: "shelf", name: "the shelf", cells: [[0, 1], [0, 2], [0, 3]], box: [0.04, 1.05, 0.5, 3.95] },
    { kind: "table", name: "the table", cells: [[3, 3], [4, 3], [3, 4], [4, 4]], box: [3.12, 3.12, 4.88, 4.88] },
    { kind: "sofa", name: "the sofa", cells: [[5, 0], [6, 0]], box: [5.05, 0.05, 6.95, 0.95] },
    { kind: "plant", name: "the plant", cells: [[0, 0]], box: [0.3, 0.3, 0.7, 0.7] },
    { kind: "lamp", name: "the lamp", cells: [[8, 0]], box: [8.38, 0.38, 8.62, 0.62] },
    { kind: "person", name: "the person", cells: [[7, 1]], box: [7.32, 1.32, 7.68, 1.68] }
  ];
  var PERSON = [7.5, 1.5];
  var DOCK = [8.78, 2.2, 8.98, 2.8];

  // The places the robot can be sent to: the cell it stops in, and the direction it then faces.
  var PLACES = {
    shelf: { cell: [1, 2], face: Math.PI, name: "the shelf", to: "to the shelf", go: "I am going to the shelf.", at: "I have reached the shelf." },
    table: { cell: [5, 3], face: Math.PI, name: "the table", to: "to the table", go: "I am going to the table.", at: "I have reached the table." },
    sofa: { cell: [5, 1], face: -Math.PI / 2, name: "the sofa", to: "to the sofa", go: "I am going to the sofa.", at: "I have reached the sofa." },
    person: { cell: [7, 2], face: -Math.PI / 2, name: "the person", to: "to the person", go: "I am coming to the person.", at: "I have reached the person." },
    dock: { cell: [8, 2], face: 0, name: "the dock", to: "back to the dock", go: "I am going back to the dock.", at: "I am back at the dock." }
  };

  var fixed = {}, stand = {};
  THINGS.forEach(function (t) { t.cells.forEach(function (c) { fixed[key(c)] = t.kind; }); });
  Object.keys(PLACES).forEach(function (k) { stand[key(PLACES[k].cell)] = k; });

  var chairs = {};        // key of a cell -> the time at which the chair was put down
  var cause = {};         // chairs that an answer names as the cause
  var advice = {};        // chairs that an answer asks the person to move
  var pos = PLACES.dock.cell;   // the cell the robot is in, or is driving into
  var prev = pos;         // the cell it comes from
  var stepAt = -1e9;      // when it left that cell
  var nextAt = 0;         // when it decides again
  var target = "shelf";   // the place the robot is going to
  var state = "idle";     // idle, moving, blocked, arrived
  var heading = Math.PI;  // the direction the robot faces, and the one it is turning to
  var headingTo = Math.PI;
  var head = 0;           // how far the head is turned to the side
  var carrying = false;   // on the way from the shelf the robot carries a book
  var paused = calm;      // with reduced motion the robot waits for the button
  var visible = !("IntersectionObserver" in window);   // the robot drives only while the scene is in view
  var holdUntil = 0;      // until then an answer to a question is not replaced
  var softUntil = 0;      // until then a remark of the robot is replaced only by the line on its arrival
  var talkUntil = 0, askedAt = -1e9, lookUntil = 0;    // for the picture: the robot speaks, the person asks, the robot looks at the person
  var showView = true;    // the picture shows what the robot detects and plans
  var cursor = [5, 2];    // the marker for the keyboard
  var hot = null;         // what is under the pointer
  var keys = false;       // the last input came from the keyboard
  var lastFrame = 0, raf = null, renderer = null;

  function key(c) { return c[0] + "," + c[1]; }
  function same(a, b) { return a[0] === b[0] && a[1] === b[1]; }
  function steps(n) { return n + (n === 1 ? " step" : " steps"); }
  function goal() { return PLACES[target].cell; }
  function where() { return PLACES[target].to; }
  function inRoom(c) { return c[0] >= 0 && c[1] >= 0 && c[0] < COLS && c[1] < ROWS; }
  // A chair can stand in a cell of the floor that holds no furniture and is not the stopping cell of a place.
  function free(c) { return inRoom(c) && !fixed[key(c)] && !stand[key(c)]; }
  function underRobot(c) { return same(c, pos) || (same(c, prev) && performance.now() - stepAt < STEP_MS); }

  // ---------------------------------------------------------------- planning

  // A cell can be entered if it is in the room and holds no furniture and no chair.
  // "ignore" names chairs that are treated as absent: null for none, "all" for every chair, or a set.
  function open(x, y, ignore) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return false;
    var k = x + "," + y;
    if (fixed[k]) return false;
    if (!chairs[k] || ignore === "all") return true;
    return Boolean(ignore && ignore[k]);
  }

  // Shortest way from a cell to the place the robot is going to, as a list of cells, or null if
  // there is none. Distances are counted from that place. The way then prefers to go straight on,
  // so that it has few turns.
  function plan(from, ignore) {
    var to = goal(), dist = {}, queue = [to], i, c, n;
    var moves = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    dist[key(to)] = 0;
    for (i = 0; i < queue.length; i++) {
      c = queue[i];
      moves.forEach(function (m) {
        n = [c[0] + m[0], c[1] + m[1]];
        if (open(n[0], n[1], ignore) && dist[key(n)] === undefined) {
          dist[key(n)] = dist[key(c)] + 1;
          queue.push(n);
        }
      });
    }
    if (dist[key(from)] === undefined) return null;
    var path = [from], last = null;
    c = from;
    while (!same(c, to)) {
      var order = last ? [last].concat(moves) : moves, next = null;
      for (i = 0; i < order.length && !next; i++) {
        n = [c[0] + order[i][0], c[1] + order[i][1]];
        if (dist[key(n)] === dist[key(c)] - 1) { next = n; last = order[i]; }
      }
      c = next;
      path.push(c);
    }
    return path;
  }

  function len(path) { return path ? path.length - 1 : Infinity; }

  // The smallest set of chairs whose removal shortens the way, or opens one.
  // One chair is tried first, then two. If two are not enough, the chairs on the
  // shortest way through the empty room are named, which always suffices.
  function smallestRequest() {
    var now = len(plan(pos, null));
    var list = Object.keys(chairs), best = null, i, j, set, l;
    if (now === len(plan(pos, "all"))) return null;
    for (i = 0; i < list.length; i++) {
      set = {}; set[list[i]] = true;
      l = len(plan(pos, set));
      if (l < now && (!best || l < best.len)) best = { set: set, len: l };
    }
    if (best) return best;
    for (i = 0; i < list.length; i++) {
      for (j = i + 1; j < list.length; j++) {
        set = {}; set[list[i]] = true; set[list[j]] = true;
        l = len(plan(pos, set));
        if (l < now && (!best || l < best.len)) best = { set: set, len: l };
      }
    }
    if (best) return best;
    return { set: onShortestWay(), len: len(plan(pos, "all")) };
  }

  // The chairs that stand on the shortest way through the room without chairs.
  function onShortestWay() {
    var set = {};
    plan(pos, "all").forEach(function (c) { if (chairs[key(c)]) set[key(c)] = true; });
    return set;
  }

  // ---------------------------------------------------------------- the laser scanner

  // What stands at a point of the floor: nothing, a wall, a piece of furniture or a chair.
  function hitAt(x, y) {
    if (x < 0 || y < 0 || x > COLS || y > ROWS) return "wall";
    var i, b;
    for (i = 0; i < THINGS.length; i++) {
      b = THINGS[i].box;
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) return THINGS[i].kind;
    }
    var cx = Math.floor(x), cy = Math.floor(y);
    if (chairs[cx + "," + cy] && x - cx > 0.23 && x - cx < 0.77 && y - cy > 0.23 && y - cy < 0.77) return "chair:" + cx + "," + cy;
    return null;
  }
  // The rays of the scanner from a point in a direction: where each ray ends, and what it has hit.
  function scan(x, y, h) {
    var ends = [], hits = [], kinds = {}, i, a, d, px, py, what;
    for (i = 0; i <= RAYS; i++) {
      a = h - FIELD + 2 * FIELD * i / RAYS;
      what = null;
      for (d = 0.36; d < RANGE; d += 0.05) {
        px = x + Math.cos(a) * d; py = y + Math.sin(a) * d;
        what = hitAt(px, py);
        if (what) break;
      }
      ends.push([x + Math.cos(a) * d, y + Math.sin(a) * d, d / RANGE]);
      if (what) { hits.push([px, py]); kinds[what] = true; }
    }
    return { ends: ends, hits: hits, kinds: kinds };
  }

  // ---------------------------------------------------------------- answers

  function answerWhy() {
    cause = {}; advice = {};
    if (state === "arrived") return PLACES[target].at;
    var now = len(plan(pos, null)), free = len(plan(pos, "all")), n;
    if (now === Infinity) {
      cause = smallestRequest().set;
      n = Object.keys(cause).length;
      return (n === 1 ? "The marked chair blocks" : "The " + n + " marked chairs block") + " my way " + where() + ".";
    }
    if (now === free) return "This is the shortest way " + where() + ". No chair is in my way.";
    cause = onShortestWay();
    n = Object.keys(cause).length;
    return (n === 1 ? "The marked chair blocks" : "The " + n + " marked chairs block") +
      " the shortest way, so I go around. That takes " + steps(now - free) + " more.";
  }

  function answerWhat() {
    cause = {}; advice = {};
    if (state === "arrived") return "Nothing is needed. " + PLACES[target].at;
    var now = len(plan(pos, null)), request = smallestRequest();
    if (!request) return "Nothing is needed. My way is free.";
    advice = request.set;
    var n = Object.keys(advice).length;
    var please = n === 1 ? "Please move the marked chair." : "Please move the " + n + " marked chairs.";
    if (now === Infinity) return please + " Then I can get " + where() + " in " + steps(request.len) + ".";
    return please + " That saves me " + steps(now - request.len) + ".";
  }

  function answerFar() {
    cause = {}; advice = {};
    if (state === "arrived") return PLACES[target].at;
    var now = len(plan(pos, null)), free = len(plan(pos, "all"));
    if (now === Infinity) return "I cannot get " + where() + " at the moment. Chairs block every way.";
    if (now === free) return "It is " + steps(now) + " " + where() + ". That is the shortest way.";
    cause = onShortestWay();
    return "It is " + steps(now) + " " + where() + ". Without the chairs it would be " + steps(free) + ".";
  }

  function answerSee() {
    cause = {}; advice = {};
    var at = robotAt(performance.now()), kinds = scan(at[0], at[1], heading).kinds, list = [], n = 0;
    THINGS.forEach(function (t) { if (kinds[t.kind]) list.push(t.name); });
    Object.keys(kinds).forEach(function (k) { if (k.indexOf("chair:") === 0) n += 1; });
    if (n) list.push(n === 1 ? "one chair" : n + " chairs");
    if (!list.length) return "In front of me my laser scanner detects only the walls.";
    var last = list.pop();
    return "In front of me my laser scanner detects " + (list.length ? list.join(", ") + " and " : "") + last + ".";
  }

  // ---------------------------------------------------------------- the exchange

  var question = document.getElementById("demo-question");
  var reply = document.getElementById("demo-reply");
  var whyButton = document.getElementById("demo-why");
  var pauseButton = document.getElementById("demo-pause");
  var viewButton = document.getElementById("demo-view");
  var tip = document.getElementById("demo-tip");
  var dialogue = reply.parentNode;
  var typing = null;

  // The line of the robot is written letter by letter. A screen reader gets the whole
  // line at once, from a second copy that is not shown.
  var shown = reply.querySelector(".t");
  var spoken = document.createElement("span");
  spoken.className = "vh";
  reply.appendChild(spoken);
  shown.setAttribute("aria-hidden", "true");

  // With a question the person's line is shown. Without one the robot speaks by itself.
  // A quiet line is not read out by a screen reader, since the robot says it on every round.
  function say(asked, text, quiet) {
    var now = performance.now();
    dialogue.setAttribute("aria-live", quiet ? "off" : "polite");
    question.querySelector(".t").textContent = asked || "";
    question.style.visibility = asked ? "visible" : "hidden";
    spoken.textContent = text;
    window.clearInterval(typing);
    typing = null;
    if (quiet || calm) {
      shown.textContent = text;
    } else {
      var n = 0;
      shown.textContent = "";
      typing = window.setInterval(function () {
        n += 2;
        shown.textContent = text.slice(0, n);
        if (n >= text.length) { window.clearInterval(typing); typing = null; }
      }, 22);
    }
    reply.classList.remove("is-new");
    void reply.offsetWidth;
    reply.classList.add("is-new");
    talkUntil = now + (quiet ? 900 : 400 + text.length * 22);
    if (asked) { askedAt = now; lookUntil = now + 4500; }
    wake();
  }
  // What the robot says by itself on every round. It does not replace a recent answer.
  function tell(text, arrival) {
    if (Date.now() < holdUntil || (!arrival && Date.now() < softUntil)) return;
    cause = {}; advice = {};
    say(null, text, true);
  }
  // What the robot says by itself after the visitor has changed something.
  function remark(text) {
    say(null, text);
    softUntil = Date.now() + 2500;
  }
  function answer(asked, text) {
    holdUntil = Date.now() + HOLD_MS;
    say(asked, text);
  }
  function setState(next) {
    state = next;
    whyButton.textContent = state === "blocked" ? "Why did you stop?" : "Why this way?";
  }

  // ---------------------------------------------------------------- driving

  function turnOf(to, from) {
    var d = (to - from) % (2 * Math.PI);
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }

  // One decision of the robot, at the time "nextAt".
  function drive() {
    var t = nextAt;
    if (state === "idle") {
      setState("moving");
    } else if (state === "arrived") {
      // The rest is over. From the shelf the robot takes a book to the dock. From every other place it goes to the shelf.
      carrying = target === "shelf";
      target = target === "shelf" ? "dock" : "shelf";
      setState("moving");
      tell(PLACES[target].go);
    }
    if (state !== "moving") { nextAt = t + STEP_MS; return; }
    var path = plan(pos, null);
    if (!path) {
      setState("blocked");
      cause = {}; advice = {};
      say(null, "I have stopped.");
      nextAt = t + STEP_MS;
    } else if (path.length === 1) {
      setState("arrived");
      headingTo = PLACES[target].face;
      tell(PLACES[target].at, true);
      nextAt = t + REST_MS;
    } else {
      var want = Math.atan2(path[1][1] - pos[1], path[1][0] - pos[0]);
      var turn = Math.abs(turnOf(want, heading));
      headingTo = want;
      if (turn > 0.5 && !calm) {
        // The robot turns on the spot before it drives in a new direction.
        nextAt = t + turn / TURN * 1000 + 60;
      } else {
        prev = pos;
        pos = path[1];
        stepAt = t;
        nextAt = t + STEP_MS;
      }
    }
  }

  function labelPause() {
    pauseButton.textContent = paused ? (state === "idle" ? "Start the robot" : "Go on") : "Pause";
  }
  function setPaused(next) {
    paused = next;
    labelPause();
    if (!paused) visible = true;       // the button is in view when it is pressed
    nextAt = 0;
    wake();
  }

  // The visitor sends the robot to a place.
  function send(k) {
    if (!PLACES[k]) return;
    cause = {}; advice = {};
    if (target === k && state === "arrived") { remark("I am already at " + PLACES[k].name + "."); return; }
    target = k;
    setState("moving");
    remark(PLACES[k].go);
    if (paused) setPaused(false);
    nextAt = 0;
    wake();
  }

  // The visitor puts a chair into a cell, or takes it away.
  function toggle(c) {
    var k = key(c);
    if (!free(c) || underRobot(c)) return;
    var before = len(plan(pos, null));
    var added = !chairs[k];
    if (added) chairs[k] = performance.now(); else delete chairs[k];
    cause = {}; advice = {};
    holdUntil = 0;
    var after = len(plan(pos, null));
    if (!react() && state === "moving" && after !== Infinity && before !== Infinity) {
      // The robot says by itself what the change means for its way.
      if (after > before && added) {
        cause[k] = true;
        remark("The marked chair is in my way now. I go around, which takes " + steps(after - before) + " more.");
      } else if (after < before) {
        remark("My way is " + steps(before - after) + " shorter now.");
      }
    }
    wake();
  }

  // After a change of the chairs the robot stops at once if no way is left,
  // and goes on if a way has opened. The result says whether the robot has spoken.
  function react() {
    var path = plan(pos, null);
    if (state === "blocked" && path) {
      setState("moving");
      remark("My way is free again.");
      nextAt = 0;
      return true;
    }
    if ((state === "moving" || state === "idle") && !path) {
      setState("blocked");
      say(null, "I have stopped.");
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- colours

  function dark() {
    var set = root.getAttribute("data-theme");
    if (set === "light" || set === "dark") return set === "dark";
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
  }
  // The colours of the room, for the light and for the dark theme of the page.
  function palette() {
    var css = window.getComputedStyle(root);
    function v(name, fallback) {
      var c = (css.getPropertyValue(name) || "").trim();
      return /^#[0-9a-f]{6}$/i.test(c) ? c : fallback;
    }
    var night = dark();
    var C = night ? {
      night: true,
      floor: "#3a342b", plank: "#1f1b16", slab: "#1d1b17", rug: "#22332a", rugLine: "#3f6350",
      wallL: "#1b2a22", wallR: "#16231c", skirting: "#0f1914", wallTop: "#2a3d32",
      sky1: "#0c1830", sky2: "#22385a", frame: "#3b4d43",
      wood: "#7a5a3a", woodDark: "#4f3924", sofa: "#2f6249", cushion: "#b98d3a", chair: "#51625c", metal: "#7b8782",
      robot: "#e6ebe7", robotGrey: "#b4beb8", robotDark: "#1d2320", led: "#ff9a2e", eye: "#8ff0b9",
      skin: "#d9ab8b", hair: "#2a1d16", shirt: "#48689a", trousers: "#232a36",
      plant: "#3fa36c", plantDark: "#2a7a4f", pot: "#a85a3f", shade: "#ffe9b0", door: "#243a30", paper: "#22302a", screen: "#7fb8ff",
      shadow: "rgba(0,0,0,.38)", pad: "rgba(255,255,255,.07)"
    } : {
      night: false,
      floor: "#e6d3b3", plank: "#b99a6b", slab: "#c7b189", rug: "#dbe9dd", rugLine: "#9cc2aa",
      wallL: "#f4f6f0", wallR: "#e6ebe1", skirting: "#cdd6c8", wallTop: "#ffffff",
      sky1: "#a9d8f2", sky2: "#e9f6fc", frame: "#ffffff",
      wood: "#bd9161", woodDark: "#8c6840", sofa: "#3f7f60", cushion: "#e0b23c", chair: "#4c5f58", metal: "#9aa6a0",
      robot: "#f7f9f6", robotGrey: "#cdd5cf", robotDark: "#222a26", led: "#f28a1e", eye: "#57e08a",
      skin: "#e4b697", hair: "#3b2a1f", shirt: "#3d5f8f", trousers: "#2b3442",
      plant: "#3a9a64", plantDark: "#27774b", pot: "#c56f4d", shade: "#f6ecd2", door: "#dfe6da", paper: "#fbfaf4", screen: "#cfe6ff",
      shadow: "rgba(40,50,35,.17)", pad: "rgba(20,60,40,.07)"
    };
    C.books = ["#b5451b", "#1e8c6a", "#e0b23c", "#3d5f8f", "#7d4f8a", "#d9d2c0", "#2f6f4e", "#c7653f"];
    C.accent = v("--accent", night ? "#6ec796" : "#0f4a2c");
    C.accent2 = v("--accent-2", night ? "#9be8d2" : "#1e8c6a");
    C.warn = v("--warn", night ? "#f2956f" : "#b5451b");
    C.scan = night ? C.accent : C.accent2;
    return C;
  }
  // A number between 0 and 1 that is the same on every visit, for the books and the planks.
  function noise(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

  // What the two files that draw the picture need to know about the room.
  var sim = {
    COLS: COLS, ROWS: ROWS, WALL: 2.9, THINGS: THINGS, PLACES: PLACES, PERSON: PERSON, DOCK: DOCK,
    RANGE: RANGE, calm: calm, palette: palette, noise: noise
  };

  // ---------------------------------------------------------------- one picture

  function robotAt(now) {
    var t = Math.max(0, Math.min(1, (now - stepAt) / STEP_MS));
    return [prev[0] + (pos[0] - prev[0]) * t + 0.5, prev[1] + (pos[1] - prev[1]) * t + 0.5];
  }

  // The state of the scene at one moment, for the file that draws it.
  function snapshot(now) {
    var at = robotAt(now), mark = null, markKind = "none", place = null;
    if (keys && document.activeElement === canvas) {
      mark = cursor;
      if (stand[key(cursor)]) place = stand[key(cursor)];
      else if (free(cursor) && !underRobot(cursor)) markKind = chairs[key(cursor)] ? "remove" : "add";
    } else if (hot) {
      if (hot.place) place = hot.place;
      else if (hot.chair) { mark = hot.chair; markKind = "remove"; }
      else if (hot.cell && stand[key(hot.cell)]) place = stand[key(hot.cell)];
      else if (hot.cell && free(hot.cell) && !underRobot(hot.cell)) { mark = hot.cell; markKind = chairs[key(hot.cell)] ? "remove" : "add"; }
    }
    return {
      now: now, calm: calm, robot: at, heading: heading, head: head,
      state: state, blocked: state === "blocked", carrying: carrying, docked: state === "arrived" && target === "dock",
      chairs: chairs, cause: cause, advice: advice,
      path: state === "arrived" ? null : plan(pos, null), target: goal(),
      mark: mark, markKind: markKind, place: place,
      talking: now < talkUntil, ask: now - askedAt < 1500 ? now - askedAt : -1,
      showView: showView, scan: showView ? scan(at[0], at[1], heading) : null
    };
  }

  function busy(now) {
    if (now - stepAt < STEP_MS + 50 || heading !== headingTo || Math.abs(head) > 0.01) return true;
    if (now < talkUntil || now - askedAt < 1500 || now < lookUntil + 400) return true;
    return Object.keys(chairs).some(function (k) { return now - chairs[k] < 300; });
  }
  function frame(now) {
    raf = null;
    if (!renderer) return;
    var dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (!paused && visible) {
      if (nextAt === 0 || now - nextAt > 700) nextAt = now;      // the first picture, or the first after a break
      var guard = 0;
      while (now >= nextAt && guard < 3) { drive(); guard += 1; }
    }
    // The robot turns towards the direction it wants to face. While it answers a question, its head turns to the person.
    var d = turnOf(headingTo, heading), most = TURN * dt;
    heading = Math.abs(d) <= most || calm ? headingTo : heading + (d > 0 ? most : -most);
    var at = robotAt(now), want = 0;
    if (now < lookUntil) want = Math.max(-1.2, Math.min(1.2, turnOf(Math.atan2(PERSON[1] - at[1], PERSON[0] - at[0]), heading)));
    head = calm ? want : head + (want - head) * Math.min(1, dt * 7);
    if (Math.abs(head - want) < 0.004) head = want;

    var moving = renderer.draw(snapshot(now));
    // With reduced motion the picture is drawn again only while something changes.
    if (visible && (!calm || !paused || moving || busy(now))) raf = window.requestAnimationFrame(frame);
  }
  function wake() {
    if (raf === null && renderer) raf = window.requestAnimationFrame(frame);
  }
  function resize() {
    if (renderer) renderer.resize();
    wake();
  }

  // ---------------------------------------------------------------- pointer and keyboard

  function tipFor(h) {
    if (!h) return "";
    if (h.robot) return "Ask the robot why";
    if (h.place) return "Send the robot to " + PLACES[h.place].name;
    if (h.chair) return "Take the chair away";
    if (h.cell && stand[key(h.cell)]) return "Send the robot to " + PLACES[stand[key(h.cell)]].name;
    if (h.cell && free(h.cell) && !underRobot(h.cell)) return chairs[key(h.cell)] ? "Take the chair away" : "Put a chair here";
    return "";
  }
  function act(h) {
    if (!h) return;
    if (h.robot) answer(whyButton.textContent, answerWhy());
    else if (h.place) send(h.place);
    else if (h.chair) toggle(h.chair);
    else if (h.cell && stand[key(h.cell)]) send(stand[key(h.cell)]);
    else if (h.cell) toggle(h.cell);
  }
  function listen() {
    var drag = null;
    function at(event) {
      var box = canvas.getBoundingClientRect();
      return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height, box];
    }
    function showTip(event, text) {
      if (!tip) return;
      if (!text) { tip.classList.remove("is-on"); return; }
      var p = at(event);
      tip.textContent = text;
      tip.style.left = Math.min(p[2].width - 170, Math.max(4, p[0] * p[2].width + 14)) + "px";
      tip.style.top = Math.max(4, p[1] * p[2].height - 34) + "px";
      tip.classList.add("is-on");
    }
    canvas.addEventListener("pointerdown", function (event) {
      if (event.button) return;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
      if (canvas.setPointerCapture) { try { canvas.setPointerCapture(event.pointerId); } catch (e) {} }
    });
    canvas.addEventListener("pointermove", function (event) {
      keys = false;
      if (drag && drag.id === event.pointerId) {
        var dx = event.clientX - drag.x, dy = event.clientY - drag.y;
        if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 6) return;
        drag.moved = true; drag.x = event.clientX; drag.y = event.clientY;
        renderer.orbit(dx, dy);
        hot = null;
        showTip(event, "");
        canvas.classList.toggle("is-turning", renderer.turns);
        wake();
        return;
      }
      if (event.pointerType === "touch") return;
      var p = at(event), text;
      hot = renderer.pick(p[0], p[1]);
      text = tipFor(hot);
      canvas.style.cursor = text ? "pointer" : (renderer.turns ? "grab" : "default");
      showTip(event, text);
      wake();
    });
    function release(event) {
      if (!drag || drag.id !== event.pointerId) return;
      var moved = drag.moved;
      drag = null;
      canvas.classList.remove("is-turning");
      if (moved || event.type === "pointercancel") return;
      var p = at(event), h = renderer.pick(p[0], p[1]);
      if (h && (h.cell || h.chair)) cursor = h.cell || h.chair;
      act(h);
      hot = event.pointerType === "touch" ? null : renderer.pick(p[0], p[1]);
      showTip(event, event.pointerType === "touch" ? "" : tipFor(hot));
      wake();
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", function (event) { hot = null; showTip(event, ""); wake(); });
    canvas.addEventListener("keydown", function (event) {
      // The arrow keys follow the picture: "up" leads away from the viewer.
      var f = renderer.forward(), move = {
        ArrowUp: f, ArrowDown: [-f[0], -f[1]], ArrowRight: [-f[1], f[0]], ArrowLeft: [f[1], -f[0]]
      }[event.key];
      if (move) {
        cursor = [Math.min(COLS - 1, Math.max(0, cursor[0] + move[0])), Math.min(ROWS - 1, Math.max(0, cursor[1] + move[1]))];
      } else if (event.key === "Enter" || event.key === " ") {
        if (stand[key(cursor)]) send(stand[key(cursor)]); else toggle(cursor);
      } else {
        return;
      }
      keys = true;
      wake();
      event.preventDefault();
    });
    canvas.addEventListener("focus", wake);
    canvas.addEventListener("blur", wake);
  }

  function on(id, run) {
    var node = document.getElementById(id);
    if (node) node.addEventListener("click", run);
  }
  function setView(next) {
    showView = next;
    if (viewButton) viewButton.setAttribute("aria-pressed", showView ? "true" : "false");
    wake();
  }
  on("demo-why", function () { answer(whyButton.textContent, answerWhy()); });
  on("demo-what", function () { answer("What can I do?", answerWhat()); });
  on("demo-far", function () { answer("How far is it?", answerFar()); });
  on("demo-see", function () {
    setView(true);
    answer("What do you detect?", answerSee());
  });
  on("demo-pause", function () { setPaused(!paused); });
  on("demo-clear", function () {
    chairs = {}; cause = {}; advice = {};
    holdUntil = 0;
    react();
    wake();
  });
  on("demo-view", function () { setView(!showView); });
  on("demo-left", function () { if (renderer) { renderer.turn(-1); wake(); } });
  on("demo-right", function () { if (renderer) { renderer.turn(1); wake(); } });
  on("demo-reset", function () { if (renderer) { renderer.reset(); wake(); } });
  Array.prototype.forEach.call(host.querySelectorAll("[data-place]"), function (node) {
    node.addEventListener("click", function () { send(node.getAttribute("data-place")); });
  });

  // ---------------------------------------------------------------- start

  FIRST_CHAIRS.forEach(function (c) { chairs[key(c)] = -1e9; });
  host.classList.add("is-live");
  Array.prototype.forEach.call(host.querySelectorAll("[hidden]"), function (node) { node.hidden = false; });
  setState("idle");
  labelPause();
  setView(true);
  say("Why this way?", answerWhy(), true);
  askedAt = -1e9; talkUntil = 0; lookUntil = 0;

  // The picture starts with the file that can draw it in this browser.
  function begin(make, turns) {
    renderer = make(canvas, sim);
    renderer.turns = turns;
    host.classList.add(turns ? "is-3d" : "is-2d");
    listen();
    // The colours follow the theme of the page.
    new MutationObserver(function () { renderer.theme(); wake(); }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    var scheme = window.matchMedia("(prefers-color-scheme: dark)");
    if (scheme.addEventListener) scheme.addEventListener("change", function () { renderer.theme(); wake(); });
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas); else window.addEventListener("resize", resize);
    // The robot drives while the scene is in view, and rests while it is not.
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        nextAt = 0;
        if (visible) wake();
      }, { threshold: 0.3 }).observe(canvas);
    }
    resize();
  }
  function flat() {
    if (renderer) return;
    var script = document.createElement("script");
    script.src = base + "demo-2d.js" + version;
    script.onload = function () { if (!renderer && window.demoRoom2d) begin(window.demoRoom2d, false); };
    document.head.appendChild(script);
  }
  function webgl() {
    try {
      return Boolean(window.WebGL2RenderingContext && document.createElement("canvas").getContext("webgl2"));
    } catch (e) { return false; }
  }
  function load() {
    if (/[?&]scene=2d\b/.test(window.location.search) || !webgl()) { flat(); return; }
    var load3d;
    try { load3d = new Function("u", "return import(u)"); } catch (e) { flat(); return; }
    load3d(base + "demo-3d.js" + version).then(function (module) {
      begin(module.create, true);
    }).catch(function (error) {
      // Without the room in WebGL the drawing is used. The canvas is replaced, since it may already belong to WebGL.
      if (window.console) window.console.warn("The room is shown as a drawing:", error);
      if (renderer) return;
      var fresh = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(fresh, canvas);
      canvas = fresh;
      flat();
    });
  }
  // The files of the picture are fetched when the scene comes near the window.
  if ("IntersectionObserver" in window) {
    var near = new IntersectionObserver(function (entries) {
      if (!entries[entries.length - 1].isIntersecting) return;
      near.disconnect();
      load();
    }, { rootMargin: "900px" });
    near.observe(host);
  } else {
    load();
  }
})();
