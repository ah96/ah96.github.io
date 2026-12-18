# ah96.github.io

Source of my personal website: <https://ah96.github.io/>

It is one static page with my research topics, publications, teaching, talks and contact.
Plain HTML, CSS and JavaScript. No build step, no tracking, nothing loaded from other servers.

## Editing

| What | Where |
|---|---|
| Text | `index.html` |
| A new publication | copy one `<li class="pub">` block in `index.html` into the list of its year |
| Colours | the variables at the top of `assets/style.css` |
| The robot scene in the Research section | `assets/demo.js`, `assets/demo-3d.js`, `assets/demo-2d.js` |

A push to `main` publishes the page.

After a change of `assets/style.css`, `assets/site.js` or one of the `assets/demo*.js` files, raise the number behind `?v=` at the three places in `index.html`. A browser keeps these files for ten minutes, and without a new number a visitor in that time gets the new page with the old style and scripts.

## Preview

| Command | Where | What it does |
|---|---|---|
| `python3 -m http.server 8000` | in this folder | Serves the page at <http://localhost:8000/>, with the robot scene in 3D. Ctrl-C stops it. |
| open `index.html` in a browser | anywhere | Shows the page without a server. The robot scene then appears as a drawing, since a browser loads the 3D part only from a server. |
| add `?scene=2d` to the address | in the browser | Shows the drawing in place of the 3D room, to check the fallback. |

## The robot scene

The scene in the Research section is a toy: a robot plans a shortest way on a grid of cells, and its answers are derived from that plan and from what its laser scanner detects. It only illustrates the idea of explanations that come from the robot's own planner. It is not the method of any of my papers.

| File | Holds |
|---|---|
| `assets/demo.js` | the room, the planning, the answers and the input |
| `assets/demo-3d.js` | the room in WebGL, which can be turned |
| `assets/demo-2d.js` | the room as a drawing, for browsers without WebGL |
| `assets/vendor/` | three.js 0.183.0, which `demo-3d.js` uses |

The 3D part is fetched only when the scene comes near the window, so that the rest of the page loads without it.

## Credits

The font is [Inter](https://github.com/rsms/inter), under the SIL Open Font License (`assets/fonts/OFL.txt`).
The 3D room is drawn with [three.js](https://threejs.org/), under the MIT License (`assets/vendor/three-LICENSE.txt`).
