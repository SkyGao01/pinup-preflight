# Pinup Preflight

Check a set of architecture boards before sending it to the plotter. The app flags sheets exported at the wrong size, finds small text and estimates what happens if you fit a drawing to another paper size.

**[Download the HTML file](./Pinup-Preflight.html)** using GitHub's **Download raw file** button. Open the saved file in a current desktop Chrome browser. Everything runs locally, including the sample. No account or server is needed.

![Three sample sheets with a half-size drawing and a 6 pt label flagged](example/preview.png)

## Try a print check

1. Select the intended paper size and the smallest type you want at 100%. The 9 pt default is adjustable.
2. Drop in a PDF, or choose **Try sample set**. The sample uses a fictional pavilion. With the default 36 × 24 in target, sheet 2 comes in at half size and sheet 3 has a 6 pt label. The ring shows where that label starts.
3. Change the target to see how the same pages would print. **Save report** downloads a plain text summary.

For example, fitting a 36 × 24 in board onto 17 × 11 in paper reduces it to about 45.8%. A 12 pt note would print at roughly 5.5 pt. If the drawing must stay to scale, print at 100% on a large enough sheet and measure a printed scale bar.

## Reading the results

- **PDF size** uses the visible page bounds, rotation and PDF user units. Portrait and landscape both count. The tolerance is one PDF point per side.
- **Smallest type** estimates nominal point size from the vertical axis of each extractable text run. Hidden text can affect it. Outlined, scanned or otherwise unextractable labels may be missed, even if other text passes. A sheet with no measurable text requires manual review.
- **Fit** assumes auto-rotation, proportional scaling, possible enlargement and no printer margins. The status for each sheet uses its original size. Fit is a separate estimate.
- The tool cannot verify drawing scale, printer settings, font embedding or readability. Thumbnails are only for orientation. Large images, uncommon fonts, annotations and some encodings may be omitted or substituted.

Use one unlocked PDF at a time, up to 100 sheets and 250 MiB. Complex drawings may take a while on the browser's main thread. Split large files if necessary. No drawings are uploaded or saved by the app. A downloaded report includes the filename and may quote a short piece of text from a flagged sheet.

## Build and test

Use Node.js 22.13 or later on the 22 or 24 LTS line. The HTML already includes the parser. Only rebuilding it needs an installed dependency.

```sh
npm install --ignore-scripts --omit=optional
npm test
npm run build
```

Edit the files in `src/`. The build embeds the app, PDF.js, its worker, licenses and the [sample set](example/pinup.pdf) in one offline file. To check the build, open the file offline, run the sample, change the sheet target to ARCH B and verify that sheet 2 now matches. Check that the report reflects the new target.

## Reporting a problem

Include the browser version, target paper, minimum type, expected result and actual result. A small synthetic page helps reproduce an issue. Please keep private drawings, client information and school submission files out of public issues.

## License

The app and its original example use the [MIT license](LICENSE). The bundled [Mozilla PDF.js](https://github.com/mozilla/pdf.js) modules are distributed under Apache 2.0. Open **Licenses** in the app for both license texts.
