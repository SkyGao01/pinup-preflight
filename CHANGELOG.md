# Pinup Preflight

## 0.4.2

- Show the selected sheet and its printable area next to the dimensions. The diagram follows changes to paper size and printer margin.
- Refine the pavilion illustration, print controls and report styling. Both interface typefaces are included for offline use.

## 0.4.1

- Keep the current zoom and viewing position when resizing the inspector.
- Align print setup, the drawing preview and the inspector in one workspace. Control transitions respect reduced motion.

## 0.4.0

- Stop a long scan and return to the previous set if a replacement fails. Exports remain unavailable until the set is restored. Dropping selected text has no effect.
- Measure slanted type perpendicular to the baseline. Recover smaller text in adjacent runs when the PDF reader combines them and the glyphs and positions agree.
- Request a visual check if a warning disappears along with an image placement or a listed font.
- Return directly to results from print setup on smaller screens. The sheet inspector refits its view when the available space changes.
- Add the core-js notice for the bundled PDF.js compatibility build.

## 0.3.0

- Compare two consecutive exports in sheet order. Separate resolved, new and continuing warnings from changes that need visual confirmation.
- Set a printer margin in inches or millimetres. Inspect the edges a centered print could lose at actual size and see how fitting affects type and image resolution.
- Filter by a single check and move directly between affected sheets. The inspector can focus on image placements or small type independently.
- Try the revised pavilion drawings and follow a reproducible test with a public 34-sheet plan set in the README.
- Use a revised print setup, a section drawing with a live fit estimate and a sheet index with room for plot notes.

## 0.2.0

- Zoom into a sheet, pan, move between sheets and locate small labels or low-resolution images.
- Set a minimum image resolution and compare detected PPI at original and fitted sizes.
- Inspect font resources for missing or unverified embedded programs.
- Export a paginated PDF report with measurements only. The existing text report remains available.
- Filter to flagged sheets and follow the same set in the inspector.
- Clear the old report when a multiple-file drop is rejected.
- Try a three-sheet architecture example with known sheet size, text, raster and font issues.

For the offline app, open `Pinup-Preflight.html` in a current desktop Chrome browser. Choose **Try sample set**. With default settings the report should flag sheets 02 and 03.

## 0.1.0

Initial public version with PDF page dimensions, minimum type estimates, proportional fit, previews and text reports.
