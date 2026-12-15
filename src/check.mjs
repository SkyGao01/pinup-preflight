// Measure the em height perpendicular to the baseline in page units.
// Shearing a label sideways lengthens its slanted stem without making it taller.
export function typeSize(item, userUnit = 1) {
  if (typeof item?.str !== "string" || !item.str.trim()) return null;
  const t = item.transform;
  if (!t || t.length !== 6 || !Array.from(t).every(Number.isFinite)) return null;
  const [a,b,c,d] = t;
  if (a*d === b*c) return null;
  // Area divided by baseline length, with exact shortcuts on the axes.
  const height = b === 0 ? d : a === 0 ? c : (a*d-b*c) / Math.hypot(a,b);
  const size = Math.abs(height) * userUnit;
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

// PDF.js may combine abutting runs with different vertical scales into one
// extracted label. Only recover a smaller suffix when both the start point
// and the glyphs agree with the combined text. Leave other layouts alone.
export function scaledTextReader(items) {
  let anchors;
  const key = (x,y) => Math.round(x*100)+","+Math.round(y*100);
  function glyphText(run) {
    if (!Array.isArray(run) || run.length>512) return "";
    return run.map(g=>g?.unicode ?? "").join("");
  }
  return (first,next,left,right) => {
    if (first[0]!==next[0] || first[1]!==next[1]) return;
    const det = m=>m[0]*m[3]-m[1]*m[2];
    const ratio = det(next)/det(first);
    if (!(ratio>0 && ratio<1-1e-6)) return;
    const prefix = glyphText(left), suffix = glyphText(right);
    if (!prefix || !suffix.trim()) return;
    if (!anchors) {
      anchors = new Map();
      for (const item of items) {
        // Some line breaks have the same origin as the following text.
        if (!item.transform || !item.str?.trim()) continue;
        const pos = key(item.transform[4],item.transform[5]);
        anchors.set(pos,anchors.has(pos) ? null : item);
      }
    }
    const item = anchors.get(key(first[4],first[5]));
    if (item?.str !== prefix+suffix) return;
    const [a,b,c,d,x,y] = item.transform;
    const dx = next[4]-x, dy = next[5]-y;
    const advance = Math.hypot(dx,dy);
    if (!(advance>0 && advance<item.width) || dx*a+dy*b<=0 ||
        Math.abs(dx*b-dy*a)>.02*Math.hypot(a,b)) return;
    items.push({str:suffix,width:item.width-advance,
      transform:[a,b,c*ratio,d*ratio,next[4],next[5]]});
  };
}

function pageGeometry(page, target) {
  for (const value of [page.width, page.height, target.width, target.height, target.minPt]) {
    if (!Number.isFinite(value) || value <= 0) throw new RangeError("Use positive dimensions and type sizes.");
  }
  const {margin=0} = target;
  if (!Number.isFinite(margin) || margin < 0 || margin * 2 >= Math.min(target.width,target.height)) {
    throw new RangeError("The margin must be nonnegative and leave room to print on both axes.");
  }
  // Orient the paper to the displayed PDF, keeping crop marks in viewer axes.
  const {width:w, height:h} = page;
  const swap = (w > h && target.width < target.height) || (w < h && target.width > target.height);
  const tw = swap ? target.height : target.width, th = swap ? target.width : target.height;
  const printW = tw - 2*margin, printH = th - 2*margin;
  const fit = Math.min(printW/w, printH/h);
  // At 100% a centered sheet loses equal fractions on opposing sides.
  const edge = (size, printable) => size - printable <= 1 ? 0 : (size - printable) / size / 2;
  const crop = {x:edge(w,printW), y:edge(h,printH)};
  const known = page.textCount > 0 && Number.isFinite(page.minPt) && page.minPt > 0;
  const check = {
    sizeOK: Math.abs(w - tw) <= 1 && Math.abs(h - th) <= 1,
    fit,
    typeOK: known ? page.minPt + 1e-6 >= target.minPt : null,
    fittedPt: known ? page.minPt * fit : null
  };
  return {check,crop};
}

export function checkPage(page, target) {
  return pageGeometry(page,target).check;
}

// Return an approximate ink area, in fractions of the rotated, cropped page.
// The text transform describes the baseline, not a top-left rectangle.
export function textBox(item, view) {
  const [a,b,c,d,x,y] = item.transform;
  const scale = Math.hypot(a,b);
  const advance = (Math.abs(item.width) || scale) / scale;
  const corners = [];
  for (const u of [0,advance]) for (const v of [-.2,.9]) {
    corners.push(view.convertToViewportPoint(x + u*a + v*c, y + u*b + v*d));
  }
  const xs = corners.map(p => p[0]/view.width), ys = corners.map(p => p[1]/view.height);
  const left = Math.max(0,Math.min(...xs)), top = Math.max(0,Math.min(...ys));
  const w = Math.min(1,Math.max(...xs)) - left, h = Math.min(1,Math.max(...ys)) - top;
  return w>0 && h>0 ? [left,top,w,h] : null;
}

// Keep the most likely problem locations, not all extracted text or artwork.
export function locateType(items, view, userUnit) {
  const candidates = [];
  let smallest = Infinity;
  let example = "";
  for (const item of items) {
    const pt = typeSize(item, userUnit);
    if (pt === null) continue;
    if (pt < smallest) {
      smallest = pt;
      example = item.str.trim().slice(0,72);
    }
    if (candidates.length === 100 && candidates[99].pt <= pt) continue;
    const box = textBox(item, view);
    if (!box) continue;
    let index = candidates.length;
    while (index && candidates[index-1].pt > pt) index--;
    candidates.splice(index,0,{pt,box});
    if (candidates.length > 100) candidates.pop();
  }
  return {example, typeAreas:candidates};
}

// Keep only the measurements needed to re-evaluate a previous revision with
// today's settings. Do not retain file names, drawings, text or font names.
export function snapshotPage(page) {
  const {width,height,minPt,textCount,images,fonts} = page;
  const lowest = images.items[0]?.ppi;
  const ppi = Number.isFinite(lowest) && lowest > 0 ? lowest : null;
  const imageCount = images.count ?? images.items.length;
  return {
    width, height, textCount, minPt:Number.isFinite(minPt) ? minPt : null,
    ppi, imageCount, imageIncomplete:Boolean(images.incomplete || (imageCount > 0 && ppi === null)),
    embeddedCount:fonts.embedded.length, missingCount:fonts.missing.length,
    listedCount:fonts.embedded.length + fonts.missing.length + fonts.unknown.length,
    fontUnknown:Boolean(fonts.incomplete || fonts.unknown.length)
  };
}

export function pageChecks(page,target) {
  const {check:c,crop} = pageGeometry(page,target);
  const {ppi,imageCount,imageIncomplete,embeddedCount,missingCount,listedCount,fontUnknown} =
    page.images ? snapshotPage(page) : page;
  const imageLow = ppi !== null && ppi + 1e-6 < target.minPpi;
  const issues = [];
  if (!c.sizeOK) issues.push("Size mismatch");
  if (target.margin > 0 && (crop.x || crop.y)) issues.push("Check edges");
  if (c.typeOK === false) issues.push("Small type");
  if (c.typeOK === null) issues.push("Check type");
  if (imageLow) issues.push("Low PPI");
  if (imageIncomplete) issues.push("Check images");
  if (missingCount) issues.push("Unembedded font");
  if (fontUnknown) issues.push("Check fonts");
  const imageAreas = page.images?.items.filter(i => i.box && i.ppi + 1e-6 < target.minPpi) ?? [];
  const typeAreas = page.typeAreas?.filter(i => i.pt + 1e-6 < target.minPt) ?? [];
  // Reserve space for both types of mark on a dense sheet.
  const room = Math.max(50,100-imageAreas.length);
  const marks = typeAreas.slice(0,room).concat(imageAreas).slice(0,100);
  return {...c, crop, fonts:page.fonts, ppi, imageCount, imageIncomplete, embeddedCount, listedCount,
    imageLow, fontUnknown, marks, issues, state:issues.join(" · ") || "Matches", review:issues.length>0};
}

// Compare issue categories for one sheet at a time using the same settings.
// Losing the ability to inspect a resource is not evidence of a successful fix.
export function compareIssues(previous,current) {
  const before = previous.issues, after = current.issues;
  const added = after.filter(issue => !before.includes(issue));
  const resolved = [], remaining = [], unverified = [];
  for (const issue of before) {
    if (after.includes(issue)) {
      remaining.push(issue);
      continue;
    }
    // An unrelated logo or font can still pass when the flagged one vanished.
    const unknown =
      (issue === "Small type" && current.typeOK === null) ||
      (issue === "Low PPI" && (current.ppi === null || current.imageIncomplete ||
        current.imageCount < previous.imageCount)) ||
      (issue === "Unembedded font" && (!current.embeddedCount || current.fontUnknown ||
        current.listedCount < previous.listedCount));
    (unknown ? unverified : resolved).push(issue);
  }
  return {resolved,added,remaining,unverified};
}

// Preserve original page indices and full data for the exports. A focused
// inspection should walk only marks that belong to the selected check.
export function focusRows(rows,filter) {
  if (!filter || filter === "all") return rows;
  if (filter === "flagged") return rows.filter(r=>r.review);
  if (filter === "manual") return rows.filter(r=>r.revision?.unverified.length);
  const subset = rows.filter(r=>r.issues.includes(filter));
  if (filter !== "Small type" && filter !== "Low PPI") return subset;
  const key = filter === "Low PPI" ? "ppi" : "pt";
  return subset.map(r=>({...r, focusIssue:true, marks:r.marks.filter(mark=>mark[key] != null)}));
}
