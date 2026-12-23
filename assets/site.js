// The button in the top bar switches between light and dark colours.
// Without a stored choice the page follows the setting of the system.
(function () {
  "use strict";
  var root = document.documentElement;
  var button = document.getElementById("theme-toggle");
  if (!button) return;

  function current() {
    var set = root.getAttribute("data-theme");
    if (set === "light" || set === "dark") return set;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  button.addEventListener("click", function () {
    var next = current() === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) { /* the choice then holds for this visit only */ }
  });
})();

// On a narrow screen the links of the top bar open below it, with the button next to the name.
(function () {
  "use strict";
  var button = document.getElementById("menu-toggle");
  var nav = document.getElementById("site-nav");
  if (!button || !nav) return;
  button.hidden = false;

  function set(open) {
    nav.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", open ? "true" : "false");
    button.setAttribute("aria-label", open ? "Hide the pages" : "Show the pages");
  }
  button.addEventListener("click", function () { set(!nav.classList.contains("is-open")); });
  nav.addEventListener("click", function (event) { if (event.target.closest("a")) set(false); });
  document.addEventListener("keydown", function (event) {
    if (event.key !== "Escape") return;
    if (nav.classList.contains("is-open")) { set(false); button.focus(); }
    // The menu of papers opens while a link in it has the focus, so Escape takes the focus away.
    else if (document.activeElement && document.activeElement.closest(".has-menu")) document.activeElement.blur();
  });
})();

// The search field above the publications shows the entries that hold every word typed.
// The abstract and the BibTeX entry of a publication count as its text, also while they are closed.
(function () {
  "use strict";
  var tools = document.getElementById("pub-tools");
  var field = document.getElementById("pub-search");
  var count = document.getElementById("pub-count");
  var none = document.getElementById("pub-none");
  if (!tools || !field) return;
  var entries = Array.prototype.slice.call(document.querySelectorAll(".pub"));
  var groups = Array.prototype.slice.call(document.querySelectorAll(".year-group"));
  // The year of the group is added to the text of an entry, so that a year can be typed.
  var texts = entries.map(function (entry) {
    var year = entry.closest(".year-group").querySelector(".year").textContent;
    return (entry.textContent + " " + year).toLowerCase();
  });

  function update() {
    var words = field.value.toLowerCase().split(/\s+/).filter(Boolean);
    var shown = 0;
    entries.forEach(function (entry, i) {
      var match = words.every(function (word) { return texts[i].indexOf(word) !== -1; });
      entry.hidden = !match;
      if (match) shown += 1;
    });
    groups.forEach(function (group) { group.hidden = !group.querySelector(".pub:not([hidden])"); });
    none.hidden = shown !== 0;
    count.textContent = (words.length ? shown + " of " : "") + entries.length + " publications";
  }
  tools.hidden = false;
  field.addEventListener("input", update);
  update();
})();

// The buttons "Abs" and "Bib" of a publication open its abstract and its BibTeX entry, one at a time.
(function () {
  "use strict";
  var buttons = Array.prototype.slice.call(document.querySelectorAll(".tag[data-panel]"));
  buttons.forEach(function (button) {
    var panel = document.getElementById(button.getAttribute("data-panel"));
    if (!panel) return;
    button.hidden = false;
    button.addEventListener("click", function () {
      var open = panel.hidden;
      Array.prototype.forEach.call(button.closest(".pub").querySelectorAll(".tag[data-panel]"), function (other) {
        document.getElementById(other.getAttribute("data-panel")).hidden = true;
        other.setAttribute("aria-expanded", "false");
      });
      panel.hidden = !open;
      button.setAttribute("aria-expanded", open ? "true" : "false");
    });
  });
})();

// A button "Copy" copies the text in data-copy, or the text of the element named in data-copy-from.
(function () {
  "use strict";
  if (!navigator.clipboard) return;
  Array.prototype.forEach.call(document.querySelectorAll(".copy"), function (button) {
    button.hidden = false;
    button.addEventListener("click", function () {
      var source = document.getElementById(button.getAttribute("data-copy-from") || "");
      var text = source ? source.textContent : button.getAttribute("data-copy");
      navigator.clipboard.writeText(text).then(function () {
        button.textContent = "Copied";
        window.setTimeout(function () { button.textContent = "Copy"; }, 1600);
      });
    });
  });
})();

// A click on an image of a figure opens it large. The arrow keys and the two buttons lead to the other images of the page.
(function () {
  "use strict";
  var panels = Array.prototype.slice.call(document.querySelectorAll(".fig-panel"));
  if (!panels.length || !window.HTMLDialogElement) return;
  function icon(path) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'; }
  var box = document.createElement("dialog");
  box.className = "lightbox";
  box.setAttribute("aria-label", "Figure, shown large");
  box.innerHTML = '<div class="lb-stage"><img alt=""></div><p class="lb-cap"></p>' +
    '<button type="button" class="lb-btn lb-close" aria-label="Close">' + icon("M6 6l12 12M18 6 6 18") + "</button>" +
    '<button type="button" class="lb-btn lb-prev" aria-label="Image before">' + icon("M14.5 5.5 8 12l6.5 6.5") + "</button>" +
    '<button type="button" class="lb-btn lb-next" aria-label="Next image">' + icon("M9.5 5.5 16 12l-6.5 6.5") + "</button>";
  document.body.appendChild(box);
  var image = box.querySelector("img");
  var caption = box.querySelector(".lb-cap");
  var at = 0;

  function show(index) {
    at = (index + panels.length) % panels.length;
    var panel = panels[at];
    var figure = document.getElementById(panel.getAttribute("data-figure"));
    var sub = panel.getAttribute("data-sub");
    var name = document.createElement("b");
    name.textContent = panel.getAttribute("data-name") + (sub ? " " + sub : "");
    image.src = panel.href;
    image.alt = panel.getAttribute("data-name");
    caption.textContent = "";
    caption.appendChild(name);
    caption.appendChild(document.createTextNode(figure.querySelector(".fig-text").textContent));
    caption.scrollTop = 0;
  }
  panels.forEach(function (panel, index) {
    panel.addEventListener("click", function (event) {
      // With a modifier key the image opens as a link, in a tab of its own.
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      show(index);
      box.showModal();
    });
  });
  box.querySelector(".lb-close").addEventListener("click", function () { box.close(); });
  box.querySelector(".lb-prev").addEventListener("click", function () { show(at - 1); });
  box.querySelector(".lb-next").addEventListener("click", function () { show(at + 1); });
  box.addEventListener("click", function (event) {
    if (event.target === box || event.target.classList.contains("lb-stage")) box.close();
  });
  box.addEventListener("keydown", function (event) {
    if (event.key === "ArrowLeft") show(at - 1);
    if (event.key === "ArrowRight") show(at + 1);
  });
  if (panels.length === 1) {
    box.querySelector(".lb-prev").hidden = true;
    box.querySelector(".lb-next").hidden = true;
  }
})();

// Parts of the page below the first screen come in when they are scrolled into view.
(function () {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var observer = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-in");
      observer.unobserve(entry.target);
    });
  }, { rootMargin: "0px 0px -8% 0px" });
  document.querySelectorAll(".section .body, .section h2, .demo, .year-group, .cards > li, .paper-nav").forEach(function (part) {
    if (part.getBoundingClientRect().top < window.innerHeight) return;
    part.classList.add("reveal");
    observer.observe(part);
  });
})();

// The dots behind the head of the page are brightest near the pointer.
(function () {
  "use strict";
  var hero = document.querySelector(".hero");
  if (!hero || !window.matchMedia("(hover: hover)").matches) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  hero.addEventListener("pointermove", function (event) {
    var box = hero.getBoundingClientRect();
    hero.style.setProperty("--mx", ((event.clientX - box.left) / box.width * 100).toFixed(1) + "%");
    hero.style.setProperty("--my", ((event.clientY - box.top) / box.height * 100).toFixed(1) + "%");
  });
  hero.addEventListener("pointerleave", function () {
    hero.style.removeProperty("--mx");
    hero.style.removeProperty("--my");
  });
})();

// The button that leads back to the top is shown once the head of the page is out of view.
(function () {
  "use strict";
  var button = document.getElementById("to-top");
  var hero = document.querySelector(".hero");
  if (!button || !hero || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(function (entries) {
    button.classList.toggle("is-on", !entries[entries.length - 1].isIntersecting);
  }).observe(hero);
})();
