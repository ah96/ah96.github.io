# ah96.github.io

Source of my personal website: <https://ah96.github.io/>

It is a small static site: a start page, and pages for research, publications, news, teaching and talks, plus one page for each paper.
Plain HTML, CSS and JavaScript. No tracking, nothing loaded from other servers.

## Editing

The pages are written by `build.py` from the files in `content/`. I change those files and run the script.
A change made directly in `index.html` or in one of the folders `research/`, `publications/`, `papers/`, `news/`, `teaching/` and `talks/` is lost at the next run.

| What | Where |
|---|---|
| Text of the start page and the contact | `content/home.html` |
| A piece of news | one `[[news]]` block at the top of `content/news.toml`, with the month and the text. The start page shows the first five, the page `news/` shows all |
| Research, teaching, talks | `content/research.html`, `content/teaching.html`, `content/talks.html` |
| A new publication | one `[[publication]]` block in `content/publications.toml`, at its place in the order. It then has its entry in the list, its card in the overview and its page `papers/<slug>/` |
| The links of a paper (publication page, arXiv, PDF, code, demo, video) | the fields `doi`, `arxiv`, `url`, `pdf`, `code`, `demo`, `video` of its block |
| The papers on the start page and in the Papers menu | `selected = true` and a short label `menu` in the block |
| The figures on the page of a paper | the images go to `assets/papers/<slug>/`, and each figure gets a `[[publication.figure]]` block with its number, caption and images |
| The picture of a paper on its card, in the lists and at the top of its page | `assets/papers/<slug>/thumb.webp`, 4:3, about 880 by 660 pixels |
| The keywords below the abstract | the field `keywords` of the block |
| Top bar, footer, the form of the lists and of the paper pages | `build.py` |
| Colours, fonts and widths | the variables at the top of `assets/style.css` |
| The robot scene on the start page | `assets/demo.js`, `assets/demo-3d.js`, `assets/demo-2d.js` |

The fields of a publication are explained at the top of `content/publications.toml`.
The BibTeX entry of a paper is put together from its block, so it is not written twice.

A push to `main` publishes the site.

## Commands

| Command | Where | What it does |
|---|---|---|
| `python3 build.py` | in this folder | Writes all pages anew from `content/`. Needs Python 3.11 or later and nothing else. To undo a run, `git checkout` the pages. It also sets a new version mark behind `?v=` when the stylesheet or a script has changed, so that a browser does not keep the old files. |
| `python3 -m http.server 8000` | in this folder | Serves the site at <http://localhost:8000/>, with the robot scene in 3D. Ctrl-C stops it. Opening `index.html` without a server shows the start page only, since the links to the other pages need the server. |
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

The text is set in [Source Serif 4](https://github.com/adobe-fonts/source-serif) (`assets/fonts/source-serif-4-OFL.txt`), the small parts such as the top bar, the dates and the buttons in [Inter](https://github.com/rsms/inter) (`assets/fonts/OFL.txt`). Both are under the SIL Open Font License.
The 3D room is drawn with [three.js](https://threejs.org/), under the MIT License (`assets/vendor/three-LICENSE.txt`).
