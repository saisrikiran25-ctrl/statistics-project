# Schooling and Marriage Before 18

A client-side presentation webapp for the Advanced Statistics (IPM 2025–30) group study of 341 districts in NFHS-5 Phase I (2019–20). No account, API, database or remote asset is needed at runtime.
**Live site:** https://saisrikiran25-ctrl.github.io/statistics-project/ (published by `.github/workflows/pages.yml` on every push to `main`).

## Run

Requires Node.js 20.19+ or 22.12+ (built and tested on 22.20).

```
npm install        # once, needs internet
npm run build      # type-check and production build into dist/
npm start          # serves dist/ at http://localhost:4173
```

After `npm install` and `npm run build`, `npm start` works with the internet disconnected. External source links will not open offline; the report, workbook and CSV downloads will.

- `npm run dev`: development server.
- `npm test`: analysis tests, compared with the workbook, and Python parity tests.
- `npm run smoke`: browser test of the built `dist/` (uses installed Microsoft Edge; `SMOKE_BROWSER=chrome` for Chrome). It rewrites `screenshots/`.

`dist/` can be copied to any static host, including a subdirectory. It must be served over HTTP; opening `index.html` as a file will not work.

## Python core

Every number in the Statistics Lab (descriptives, fitted line, interval, 2×2 table, Yule's Q and the CSV export) is calculated by `python/analysis.py` (standard library only), run in the browser with [Pyodide](https://pyodide.org). TypeScript draws the screens and charts. Study and Challenge use the TypeScript functions in `src/analysis/`, which also serve as an independent check on the Python.

- Pyodide is bundled, with no server or internet needed. `npm run build` and `npm run dev` copy it into `public/pyodide/`. It adds about 12 MB to `dist/`, and the Lab shows "Starting Python…" the first time it opens.
- The **How it works** button in the Lab runs the program's report and shows each step, its code and the live output on one screen.
- The same file runs on its own with Python 3.8+: `python python/analysis.py`.
- `npm test` compares Python with the TypeScript results for every state in both modes.

## Layout

- `public/assets/`: the supplied CSV, workbook and report (served and downloadable unchanged).
- `src/analysis/`: parsing and statistics for Study and Challenge, no UI code.
- `python/analysis.py`, `src/python.ts`: the Lab calculations and the bridge that runs them.
- `src/pages/`, `src/components/`: the three screens (`#/study`, `#/lab`, `#/challenge`).
- `tests/`, `scripts/smoke.mjs`: checks.

The charts are hand-written SVG using `d3-scale`; the CSV parser is Papa Parse; fonts are bundled from Fontsource. The 3D cards are CSS transforms.

## Behaviour worth knowing

- The app validates the CSV on load (341 districts, 21 states/UTs). If it fails, no estimates are shown and the record is named.
- Within-state mode centres on the state means of the selected districts. The CSV export gives predictions back on the original percentage scale, plus the centred values.
- Attribute cutoffs and the comparison mode are independent: the 2×2 table always classifies raw percentages.
- The challenge always uses the full-sample pooled fit.
- The Study page follows the report: its figures are drawn live from the CSV. Sources are listed once, under references; a selected district still links to its source file.
- The Andhra Pradesh comparison near the end of Study reveals the opening challenge answer and stays closed until clicked.
- The Study scatterplot and tables list every district, including the opening pair. Open the challenge first if the answer should stay unseen.

## Opening sequence

Every load or reload plays a roughly eight-second intro (statistics rain forming a map of India); **Skip intro** or Esc ends it, and reduced-motion settings show a short still frame. In-app navigation does not replay it. The outline in `src/components/indiaOutline.ts` is hand-plotted and stylised, not a survey boundary.

## Presenting

1. Before class: `npm start`, open `http://localhost:4173/#/lab` once so Python is loaded, then go to Challenge. Do not reload afterwards. Press F11 for full screen and Ctrl with + to enlarge text if the back row needs it.
2. Press **Reset challenge** if someone has already used it. Reloading the page also clears everything.

### One-minute demonstration

| Time | Do | Say |
|---|---|---|
| 0:00 | Challenge screen | "Two Andhra Pradesh districts, schooling within 1.1 points. We picked this pair on purpose for its large gap." |
| 0:10 | Enter the professor's number, **Lock my estimate**, **Reveal the result** | "Observed gap is 9.9 points. The pooled line implies only about 0.7." |
| 0:25 | **Statistics Lab** | "Across 341 districts, 10 more points of schooling goes with 6.45 points less early marriage." |
| 0:35 | **Compare within states** | "Within states it is 5.33 lower, interval 3.63 to 7.02 lower. The axes are now distances from each state's average." |
| 0:45 | **Attributes** tab | "At the medians, Yule's Q is −0.78. These percentages count districts, not women." |
| 0:55 | **Reset** | "An association between district rates, not proof about any individual or of cause." |
