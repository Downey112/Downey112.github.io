# How the site is built

Three pages share one design: the homepage (`index.html`), all projects (`portfolio.html`) and About (`about/index.html`).
Don't edit those three files by hand. They are made from the templates in this folder.

## Everyday changes

| To change | Edit | Then |
|---|---|---|
| A project, or add one | `projects.json` | build |
| Text on a page | `home.template.html`, `work.template.html` or `about.template.html` | build |
| A café demo | `cafes.json` | build |
| Colours, fonts, buttons, header | `assets/sample/ui.css` | nothing |
| The pictures of the site itself | nothing | run `shots.py` |

Build, from the repository root:

```
uv run --with shapely python tools/sample/build_pages.py
```

Every project count on the three pages comes from `projects.json`, and the giant number on the homepage redraws itself.
Give a new project the next `n`, or renumber the list if it should appear higher up. `cat` is one of `ai`,
`econometrics`, `pipelines` or `apps`. One sentence is written by hand: "The other one is my final-year project" on the
projects page. Change it when a second project has no public code.

Preview with `python -m http.server` in the repository root.

## What the code does

| File in `assets/sample` | Job |
|---|---|
| `field.js` | Draws 12,802 dots with WebGL2 and moves them between two shapes |
| `wordmark.js`, `glyphs.js` | The name as eleven bars of a normal curve, and the digits |
| `scenes.js` | Turns each project's data into dot positions, labels and controls |
| `home.js` | Reads the scroll position and decides what the dots are doing |
| `face.js`, `about.js` | The portrait on the About page |
| `work.js` | The sortable pile of dots on the projects page |
| `ui.js`, `ui.css` | Header, headings, buttons and the motion switch, shared by all pages |

Scrolling is always the browser's own. With motion paused or reduced, the page lies flat and each chart is drawn in its
final state. Without WebGL2 the same charts are drawn once on ordinary canvases. Without JavaScript the text and two
data tables remain.

## Where the dots come from

`build_data.py` packs `assets/sample/data.json`; its header lists every source file. Its working folder held the paper's
PDF, the Excel file the Literature Review app returned, and the passage map (t-SNE of the Belanjawan Bot's own
embeddings). Those files are not in the repository, so rebuild them first if the data ever has to change.

- Word positions: Walters and Wilder, 2023, *Scientific Reports* 13:14045, CC BY 4.0. No text of the paper is stored.
- Train riders: data.gov.my. Graduate pay: Ministry of Higher Education tracer study, 2024.
- Balance sheets: the hand-checked totals in the Bursa Filing Agent repository.
- Fonts: Special Gothic and Special Gothic Expanded One, SIL Open Font License (`assets/sample/fonts/OFL.txt`).
