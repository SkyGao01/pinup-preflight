# Pinup Preflight

Check the PDF you are about to send to the plotter. Find the sheet exported at half size, zoom to a small label, and see what changed when you export again. Everything runs locally in one HTML file.

**[Download the offline app](./Pinup-Preflight.html)** · [Published version](https://skygao01.github.io/pinup-preflight/Pinup-Preflight.html) · [Print calculators](https://skygao01.github.io/pinup-preflight/Pinup-Print-Calculators.html) · [Sample report](example/preview.png)

On GitHub, choose **Download raw file** and open the saved HTML in a current desktop Chrome browser. Both example sets and the PDF libraries are included. Check the version in the footer. The published version can lag behind this source.

![The pavilion section and three sheets compared before and after a new export](example/revision.png)

## Plan a print before exporting

The [free print calculators](https://skygao01.github.io/pinup-preflight/Pinup-Print-Calculators.html) work without a PDF or an account. You can also [download the HTML file](./Pinup-Print-Calculators.html) and use it offline.

- [24 × 36 to 11 × 17](https://skygao01.github.io/pinup-preflight/calculators/24x36-to-11x17.html) shows what fits and which edges would be cut off at 50%.
- [A1 to A3](https://skygao01.github.io/pinup-preflight/calculators/a1-to-a3.html) accounts for paper dimensions and printer margins.
- [Drawing scale](https://skygao01.github.io/pinup-preflight/calculators/architectural-scale.html) converts a real dimension to a length on paper or works backwards from a ruler measurement.
- [Image resolution](https://skygao01.github.io/pinup-preflight/calculators/print-image-ppi.html) checks how wide a rendering can print at your target pixels per inch.
- [Printed type size](https://skygao01.github.io/pinup-preflight/calculators/printed-type-size.html) shows how small labels get when you reduce a board.

Enter your printer’s margins and verify the scale bar on a test print before taking measurements.

## Check two exports

1. Choose **Try sample set**. Leave ARCH D, zero printer margin, 9 pt type and 150 ppi selected for this exercise. These are starting values you can change for your print job.
2. Under **Show**, choose **Low PPI**. Inspect sheet 02. Its 72 ppi elevation will print at 36 ppi if enlarged to fill the 36 × 24 in sheet.
3. Switch to **Small type** and inspect sheet 03. The inspector locates the 6 pt “Timber screen” label. Drag or scroll to pan. Use **+** and **−** to zoom and **0** to see the full sheet.
4. Close the inspector and choose **Try revised sample**. Three checks clear. The elevation is now full size, the label is 11 pt and the fonts are embedded. The fourth check needs a look. The new elevation uses vector linework, so there is no raster image to measure. Inspect the elevation to confirm it is still there.

For your own work, open a PDF and select **Compare revision** for the next export. Keep sheets in the same order. The app compares check categories by page position and rejects different page counts. Reordering pages can give misleading results. It cannot compare the artwork or match sheet names.

After a successful comparison, only measurements from the earlier set remain in memory. Changing a threshold checks both sets again. When a warning clears but the image or font count drops, inspect the replacement. A new image or font can replace an old one without changing the total count. **End comparison** keeps the current set open.

**Stop check** stops a scan after the current step. Dropping a file starts a separate check. If the replacement fails or stops, choose **Return to previous set** to restore your work or **Discard** to release it. Exports stay disabled while the previous set is hidden. Both reports include all sheets even when **Show** limits the inspector.

## Try a public drawing set

The [City of Alexandria’s Landmark Mall redevelopment plans](https://media.alexandriava.gov/docs-archives/planning/info/landmark-vandorn/cddlandmarkmallplan040921.pdf) make a useful test for the filter. Page 3 lists a 24 × 36 in original sheet. The 0.4.0 checker measured that size on all 34 pages. These results come from a local test of the public PDF. The city has no involvement in this project.

| Settings | Result to look for |
| --- | --- |
| ARCH D, no margin, 9 pt, 150 ppi | All 34 pages have some extractable type under 9 pt. Inspect the labels before judging whether they matter. |
| Show → Low PPI | PDF pages 4 and 12 have detected images at about 108 and 143 ppi. The inspector follows just these two pages. |
| Show → Check images | Image checks are incomplete on pages 10 and 24. Inspect the original PDF. |
| ARCH D, ¼ in on each edge | Size still matches. Fit drops to 97.92%. Check the blue bands before printing at 100%. |
| Tabloid, no margin | Fit drops to 45.83%. |

The public file is not bundled. To repeat the test on the same version, check its SHA-256 digest against `901fba775a272c5cd8c675257da2c4a7d2b14e630b479dc9881d3c670a3abcb3`.

## What the checks mean

- **Sheet size** uses the visible PDF dimensions after rotation, cropping and user units. A difference of up to one PDF point per dimension is allowed.
- **Printer margin** is the width your printer cannot cover on each edge. Use the printer’s actual value. The blue bands show the part of a centered page outside that area at 100%. The app cannot tell whether the strips contain ink. If margins differ by side, using the largest value gives a conservative estimate of how much will fit.
- **Smallest type** estimates the nominal size of extractable text. If a label seems wrong, check the source file. The estimate measures height perpendicular to the baseline so a slant alone does not make type larger. Hidden text may count. Outlines, scans and some changes of scale within a single label can escape detection.
- **Image resolution** measures pixels per printed inch at the size an image is placed. Use the printer's recommendation for your output and viewing distance. A low value is a reason to check the original image and PDF compression.
- **Font details** lists embedded, unembedded and unverified resources. A substitute can look different on the plotter. Check font export settings, especially for a font that is only installed on your computer.
- **Fit** estimates proportional scaling with auto-rotation inside the printable area. The review count uses original dimensions and type sizes. Fitted type and PPI are separate estimates. Verify a printed scale bar before measuring.

## Is 11 × 17 half size for a 24 × 36 drawing?

Half size is 12 × 18 in. On 11 × 17 in paper, the short side limits the fit to 11 ÷ 24, or about 45.8%. This is why a 12 pt label can end up smaller than 6 pt.

| Target paper | Fit for a 24 × 36 in PDF | Printed size of a 12 pt label |
| --- | ---: | ---: |
| Tabloid (11 × 17 in) | 45.83% | 5.5 pt |
| ARCH B (12 × 18 in) | 50% | 6 pt |
| ARCH D (24 × 36 in) | 100% | 12 pt |

To try it, open the sample. Under **Target sheet**, choose **Tabloid** and then **ARCH B**. Sheet 1 starts at 21 pt, so **Type if fitted** is about 9.6 pt on Tabloid and 10.5 pt on ARCH B. The estimates assume no printer margins. Check a printed scale bar before measuring a drawing.

## Reports and privacy

- **Save PDF report** creates a Letter-size summary with six sheets per page. It includes measurements, settings, flags and counts. It omits the source filename, font names, drawings, metadata and text excerpts.
- **Save text** includes the source filename and may quote drawing labels and font names. Review the contents before sharing.
- The app processes PDFs on the device without an upload or analytics. Click **Clear** to release the document, or close the tab. The optional link to GitHub opens a public issue tracker without attaching file data.

## Limits

Check one unlocked PDF at a time, up to 100 sheets and 250 MiB. Split complex files into smaller sets if necessary. Files larger than 64 MiB skip the second resource scan to limit memory use. Verify fonts and images manually on those files.

The inspector highlights up to 100 approximate locations per sheet. Image checks cover detected raster placements, including supported nested forms and repeats. Masks, annotations, some patterns and images over 16 megapixels may be absent from previews. Large declared image resources trigger manual review when found. Cropped artwork can count even when some of it is hidden. A sheet with no images detected can consist entirely of vectors.

Font checks look for embedded streams and Type 3 glyph definitions in declared resources. This may include unused fonts. The checks cannot confirm valid glyph shapes, font licensing, actual printer behavior, drawing scale or readability.

## Build and test

Use Node.js 22.13+ on the 22 or 24 LTS line.

```sh
npm install --ignore-scripts --omit=optional
npm run build
npm test
```

To rebuild just the calculators, run `node print-tools/build.mjs`. This uses the shared typefaces and section drawing in `src/` and writes `Pinup-Print-Calculators.html` and the five guides in `calculators/`. Run `node --test test/print-tools.test.mjs` to check the calculations. Both commands work without installing dependencies.

Edit the files in `src/`. The build inlines the scripts, libraries, styles, license notices, [original sample](example/pinup.pdf) and [revised sample](example/revised.pdf) into one HTML file. The optional native rendering package is unnecessary for the parser tests.

For a manual check, open the rebuilt HTML offline, verify the three sample rows, and switch to ARCH B. Sheet 02 should match the sheet size and retain its 72 ppi warning. Lower the minimum to 72 ppi to clear that warning. Verify the report uses the updated settings. Drop two files together. The previous report should disappear. Restore it and verify that the same filter and settings still apply. Then drop the sample PDF alone and confirm it opens.

## Reporting a problem

[Open a GitHub issue](https://github.com/SkyGao01/pinup-preflight/issues) with your browser version, paper size, printer margin, type and resolution settings, expected result and what happened. Keep private drawings, filenames and reports out of public issues.

## License

The app and original drawings use the [MIT license](LICENSE). Bundled dependencies include Mozilla PDF.js (Apache 2.0), core-js (MIT) and pdf-lib (MIT). The offline interface uses [Newsreader](https://fontsource.org/fonts/newsreader) and [DM Sans](https://fontsource.org/fonts/dm-sans). The sample includes subsets of Liberation Sans. All three typefaces use the SIL Open Font License. See [third-party notices](THIRD_PARTY.txt) and **Licenses** in the app.
