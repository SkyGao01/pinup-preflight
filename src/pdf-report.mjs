// Generate a new document from measurements only. Never copy source objects,
// names, extracted text, thumbnails or metadata to this printable report.
export async function makePDFReport(lib, target, rows) {
  if (!rows.length) throw new RangeError("Check a sheet before exporting.");
  const doc = await lib.PDFDocument.create({updateMetadata: false});
  const regular = await doc.embedFont(lib.StandardFonts.Helvetica);
  const bold = await doc.embedFont(lib.StandardFonts.HelveticaBold);
  const color = (r, g, b) => lib.rgb(r / 255, g / 255, b / 255);
  const ink = color(35, 37, 41);
  const blue = color(33, 74, 209);
  const muted = color(86, 89, 96);
  const rule = color(184, 186, 191);
  const white = color(255, 255, 255);
  const alert = color(189, 49, 21);
  const width = 612, height = 792, margin = 36, right = width - margin;
  const perPage = 6;
  const total = Math.ceil(rows.length / perPage);
  const comparing = rows.some(row => row.revision != null);
  const inset = target.margin ?? 0;
  const printable = {width:target.width - 2*inset, height:target.height - 2*inset};
  if (!Number.isFinite(inset) || inset < 0 || printable.width <= 0 || printable.height <= 0) {
    throw new RangeError("Use a printer margin that leaves a printable area.");
  }
  let page;

  // Coordinates below are measured from the upper left of a US Letter sheet.
  function text(value, x, y, size, fill = ink, face = regular, max = right - x) {
    const points = face.widthOfTextAtSize(value, size);
    const fitted = Math.min(size, size * max / Math.max(1, points));
    if (fitted < 9) throw new Error("Report label is too wide.");
    page.drawText(value, {x, y:height - y, font:face, size:fitted, color:fill});
  }
  function end(value, y, size, fill, face, edge = right, max = edge - margin) {
    const fitted = Math.min(size, size * max / Math.max(1, face.widthOfTextAtSize(value, size)));
    text(value, edge - face.widthOfTextAtSize(value, fitted), y, fitted, fill, face);
  }
  function line(x, y, x2, y2, fill = rule, thickness = 0.8) {
    page.drawLine({start:{x, y:height-y}, end:{x:x2, y:height-y2}, color:fill, thickness});
  }
  function box(x, y, w, h, fill) {
    page.drawRectangle({x, y:height-y-h, width:w, height:h, color:fill});
  }
  function number(value, places = 2, minimum = 0) {
    if (!Number.isFinite(value) || value <= 0) return "?";
    if (value >= 100000) return value.toExponential(1).replace("+", "");
    const rounded = Number(value.toFixed(places));
    if (value + 1e-6 < minimum && rounded >= minimum) return "<" + rounded;
    return rounded ? String(rounded) : "<" + (10 ** -places);
  }
  function size(sheet) {
    return number(sheet.width / target.factor) + " × " + number(sheet.height / target.factor);
  }
  const unit = target.unit === "mm" ? "mm" : "in";
  const count = rows.filter(row => row.review || row.revision?.unverified?.length).length;
  const settings = [
    [margin, "Target sheet", size(target) + " " + unit, 149],
    [195, "Printable area", size(printable) + " " + unit, 149],
    [354, "Margin per side", (inset ? number(inset / target.factor, 4) : "0") + " " + unit, 95],
    [459, "Minimums", number(target.minPt) + " pt   /   " + number(target.minPpi) + " ppi", 117]
  ];
  // Column edges are shared by the heading and all rows. Numeric cells align right.
  const columns = [
    [margin, "No.", 31], [80, "PDF size (" + unit + ")", 100], [233, "Type (pt)", 47],
    [290, "PPI", 48], [359, "Fonts", 60], [437, "Scale", 61],
    [505, "Type (pt)", 57], [right, "PPI", 59]
  ];
  const sheetNo = n => String(n).padStart(2, "0");

  function header(first, last) {
    // The registration marks and P follow the app's 48-unit wordmark.
    for (const x of [41,55]) {
      for (const y of [32,46]) {
        const dx = x === 41 ? -1 : 1, dy = y === 32 ? -1 : 1;
        line(x+dx, y, x+4.5*dx, y, ink, 1);
        line(x, y+dy, x, y+4.5*dy, ink, 1);
      }
    }
    box(41,32,14,10,blue);
    box(41,42,4.5,4,blue);
    box(45.5,35.5,5.5,3,white);
    text("Pinup Preflight", 68, 44, 15, ink, bold);
    const range = first === last ? "SHEET " + sheetNo(first) : "SHEETS " + sheetNo(first) + " - " + sheetNo(last);
    end("PRINT CHECK    /    " + range, 43, 10, muted, bold);
    line(margin, 62, right, 62, ink, 1);
    text("Sheet index", margin, 102, 30, ink, bold);
    end(`${count} of ${rows.length} ${rows.length === 1 ? "sheet" : "sheets"} to review at 100%`, 100, 13, blue, bold);
    for (const [x, title, value, max] of settings) {
      text(title, x, 130, 10, muted);
      text(value, x, 148, 13, ink, bold, max);
    }
    box(margin, 171, 334, 24, ink);
    box(371, 171, right-371, 24, blue);
    text("ORIGINAL   /   100%", 45, 187, 10, white, bold);
    text("FIT TO PRINTABLE AREA", 381, 187, 10, white, bold);
    for (const [i, [x, title]] of columns.entries()) {
      if (i < 2) text(title, x, 213, 10, muted, bold);
      else end(title, 213, 10, i < 5 ? muted : blue, bold, x);
    }
    line(margin, 222, right, 222, ink);
  }

  // Map the comparison data to fixed vocabulary. Unexpected values must never
  // pass through to the PDF, even when a caller supplies its own revision data.
  const categories = new Map([
    ["Size mismatch", "size mismatch"], ["Check edges", "edge check"],
    ["Small type", "small type"], ["Check type", "type check"],
    ["Low PPI", "low PPI"], ["Check images", "image check"],
    ["Unembedded font", "unembedded font"], ["Check fonts", "font check"]
  ]);
  function revisionLines(revision) {
    if (!revision) return ["No comparison for this sheet"];
    const lines = [];
    for (const [key, label] of [["resolved","Resolved"],["added","Added"],
                               ["remaining","Remaining"],["unverified","Unverified"]]) {
      const names = (revision[key] || []).map(issue => categories.get(issue));
      if (names.includes(undefined)) return ["Comparison unavailable"];
      if (!names.length) continue;
      const part = label + " " + names.join(", ");
      const combined = lines.length ? lines.at(-1) + "   /   " + part : part;
      if (lines.length && regular.widthOfTextAtSize(combined, 9.5) <= right - 95) {
        lines[lines.length-1] = combined;
      } else lines.push(part);
    }
    return lines.length ? lines : ["No flags in either version"];
  }

  function sheetLine(row, index, top, step) {
    const {page:sheet, fit, fonts} = row;
    const known = row.typeOK !== null && Number.isFinite(sheet.minPt);
    const hasPpi = Number.isFinite(row.ppi) && row.ppi > 0;
    const low = hasPpi && row.ppi + 1e-6 < target.minPpi;
    const missing = fonts.missing.length, unknown = fonts.unknown.length;
    const embedded = fonts.embedded.length, resources = embedded + missing + unknown;
    const uncertain = fonts.incomplete || unknown > 0;
    const noImage = row.imageIncomplete || row.imageCount ? "?" : "None";
    const reasons = [];
    if (!row.sizeOK) reasons.push("Size mismatch");
    if (row.issues?.includes("Check edges") || (inset && (row.crop?.x || row.crop?.y))) reasons.push("Check edges");
    if (!known) reasons.push("Check type");
    else if (!row.typeOK) reasons.push("Small type");
    if (low) reasons.push("Low PPI");
    if (row.imageIncomplete || (!hasPpi && row.imageCount)) reasons.push("Check images");
    if (missing) reasons.push(missing + (missing === 1 ? " unembedded font" : " unembedded fonts"));
    if (uncertain) reasons.push("Check fonts");
    const review = row.review || reasons.length > 0 || row.revision?.unverified?.length;
    if (!reasons.length && row.revision?.unverified?.length) reasons.push("Verify the change on the drawing");
    const cells = [
      [sheetNo(index+1)],
      [size(sheet), !row.sizeOK],
      [known ? number(sheet.minPt, 2, target.minPt) : "?", !row.typeOK],
      [hasPpi ? number(row.ppi, 1, target.minPpi) : noImage, low || row.imageIncomplete],
      [resources ? embedded + " / " + resources : uncertain ? "?" : "None", missing || uncertain],
      [number(fit * 100) + "%"],
      [known ? number(row.fittedPt, 2, target.minPt) : "?", known && row.fittedPt + 1e-6 < target.minPt],
      [hasPpi ? number(row.ppi / fit, 1, target.minPpi) : noImage, hasPpi && row.ppi / fit + 1e-6 < target.minPpi]
    ];
    const revision = comparing ? revisionLines(row.revision) : [];
    const dense = revision.length > 1;
    const y = top + (dense ? 16 : comparing ? 19 : 22);
    cells.forEach(([value, warning], col) => {
      const [x,,max] = columns[col];
      const fill = warning ? alert : col === 5 ? blue : ink;
      if (col < 2) text(value, x, y, 12, fill, bold, max);
      else end(value, y, 12, fill, warning || col === 5 ? bold : regular, x, max);
    });
    const stateY = y + (dense ? 15 : 18);
    text(review ? "Review" : "No flags", margin, stateY, 10, review ? alert : muted, bold);
    if (reasons.length) text(reasons.join("  ·  "), 95, stateY, 10, ink);
    if (comparing) {
      const base = stateY + (dense ? 14 : 16);
      text("Revision", margin, base, 9.5, blue, bold);
      revision.forEach((s,i) => text(s, 95, base + i*12, 9.5, muted));
    }
    line(margin, top + step, right, top + step);
  }

  function notes(index, tableEnd) {
    // On a short index, leave space for handwritten test-print observations.
    if (tableEnd <= 500) {
      text("Plot notes", margin, tableEnd + 35, 11, ink, bold);
      for (let y = tableEnd + 66; y <= 607; y += 28) line(margin, y, right, y, rule, 0.5);
    }
    if (comparing) {
      text("Revisions by sheet position", margin, 645, 10, blue, bold);
      text("Only check categories are compared. Confirm that both sets use the same order.", 178, 645, 10, muted);
    }
    function column(x, title, lines) {
      text(title, x, 669, 11, ink, bold);
      lines.forEach((s,i) => text(s, x, 686 + i*14, 10, muted, regular, 259));
    }
    column(margin, "Reading the index", [
      "Type and PPI show the lowest detected values.",
      'Fonts show embedded / listed. "?" means unverified.',
      "Outlines and scans may hide small labels."
    ]);
    column(316, "Before plotting", [
      "Fit estimates assume automatic rotation. Review flags",
      "apply at 100%. To preserve scale, print at 100% and",
      "measure a scale bar on the printed sheet."
    ]);
    line(margin, 733, right, 733, ink);
    text("Measurements only. Source names, drawings and text are omitted.", margin, 754, 9.5, muted);
    end(`Page ${index+1} of ${total}`, 754, 10, ink, bold);
  }

  for (let p = 0; p < total; p++) {
    page = doc.addPage([width, height]);
    const batch = rows.slice(p * perPage, (p+1) * perPage);
    header(p*perPage + 1, p*perPage + batch.length);
    const step = comparing ? 67 : 60;
    batch.forEach((row, i) => sheetLine(row, p * perPage + i, 222 + i*step, step));
    notes(p, 222 + batch.length * step);
  }
  return doc.save();
}
