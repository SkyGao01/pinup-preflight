// PDF.js gives us the text matrix in page units. Its vertical basis
// approximates nominal type size, even for text rotated on the sheet.
export function typeSize(item, userUnit = 1) {
  if (typeof item?.str !== "string" || !item.str.trim()) return null;
  const t = item.transform;
  if (!t || t.length !== 6 || !Array.from(t).every(Number.isFinite)) return null;
  if (t[0] * t[3] === t[1] * t[2]) return null;
  const size = Math.hypot(t[2], t[3]) * userUnit;
  return size > 0 && Number.isFinite(size) ? size : null;
}

export function summarizeType(items, userUnit = 1) {
  let minPt = null;
  let textCount = 0;
  for (const item of items) {
    const size = typeSize(item, userUnit);
    if (size === null) continue;
    textCount++;
    if (minPt === null || size < minPt) minPt = size;
  }
  return { minPt, textCount };
}

export function checkPage(page, target) {
  for (const value of [page.width, page.height, target.width, target.height, target.minPt]) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError("Use positive dimensions and type sizes.");
  }
  // Long side to long side lets a landscape page match a portrait preset.
  const [w, h] = [page.width, page.height].sort((a, b) => b - a);
  const [tw, th] = [target.width, target.height].sort((a, b) => b - a);
  const fit = Math.min(tw / w, th / h);
  const known = page.textCount > 0 && Number.isFinite(page.minPt) && page.minPt > 0;
  return {
    sizeOK: Math.abs(w - tw) <= 1 && Math.abs(h - th) <= 1,
    fit,
    typeOK: known ? page.minPt + 1e-6 >= target.minPt : null,
    fittedPt: known ? page.minPt * fit : null
  };
}
