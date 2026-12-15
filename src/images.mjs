// PDF image paints cover a unit square. The drawing transform determines the
// print size, independently of both the thumbnail and any DPI in the image file.
function imageTransform(parent, local) {
  if ((!Array.isArray(local) && !ArrayBuffer.isView(local)) ||
      local.length !== 6 || !local.every(Number.isFinite)) return null;
  const [a,b,c,d,e,f] = parent;
  const [u,v,w,x,y,z] = local;
  const m = [a*u+c*v, b*u+d*v, a*w+c*x, b*w+d*x, a*y+c*z+e, b*y+d*z+f];
  return m.every(Number.isFinite) ? m : null;
}

function imageDensity([a,b,c,d], width, height, unit) {
  if (!Number.isSafeInteger(width) || width <= 0 || !Number.isSafeInteger(height) ||
      height <= 0 || a*d === b*c) return null;
  // Largest stretch of a pixel in any direction (largest singular value).
  // For a normal or rotated image this simply takes the lower of X and Y PPI.
  const u = a / width, v = b / width, w = c / height, x = d / height;
  const stretch = (Math.hypot(u+x,v-w) + Math.hypot(u-x,v+w)) / 2;
  const ppi = 72 / (stretch * unit);
  return Number.isFinite(ppi) && ppi > 0 ? ppi : null;
}

function imageBounds(matrix, view) {
  // Viewport coordinates already include page rotation, crop and user units.
  if (!view || !(view.width > 0 && view.height > 0)) return null;
  const m = imageTransform(view.transform, matrix);
  if (!m) return null;
  const [a,b,c,d,e,f] = m;
  const left = Math.max(0, (e + Math.min(a,0) + Math.min(c,0)) / view.width);
  const top = Math.max(0, (f + Math.min(b,0) + Math.min(d,0)) / view.height);
  const right = Math.min(1, (e + Math.max(a,0) + Math.max(c,0)) / view.width);
  const bottom = Math.min(1, (f + Math.max(b,0) + Math.max(d,0)) / view.height);
  if (right <= left || bottom <= top) return false; // Outside the visible sheet.
  return [left,top,right-left,bottom-top];
}

// Looks only at image paint operations exposed by PDF.js, not stencils,
// annotation appearances or transparency masks. Does not resolve path clipping.
export function inspectImages(ops, OPS, view, userUnit=1, resolveImage, onScalePair) {
  const items = [];
  const fns = ops?.fnArray, args = ops?.argsArray;
  if (!OPS || !Array.isArray(fns) || !Array.isArray(args) ||
      fns.length !== args.length || !Number.isFinite(userUnit) || userUnit <= 0) {
    return {items,incomplete:true};
  }
  const maxOps = 500000, maxPaints = 4096, maxDepth = 256;
  const end = Math.min(fns.length, maxOps);
  const stack = [];
  let matrix = [1,0,0,1,0,0], skip = false, paints = 0, incomplete = end < fns.length;
  let sizes;
  function repeatSize(id) {
    // PDF.js optimized repeats keep the object ID but omit pixel dimensions.
    // Prefer the original dimensions over a potentially downsampled bitmap.
    if (!sizes) {
      sizes = new Map();
      for (let i=0; i<end && sizes.size<maxPaints; i++) {
        if (fns[i] !== OPS.paintImageXObject) continue;
        if (!Array.isArray(args[i])) continue;
        const [key,width,height] = args[i];
        sizes.set(key,{width,height});
      }
    }
    if (sizes.has(id)) return sizes.get(id);
    try { return resolveImage?.(id); } catch { return null; }
  }
  function paint(m, width, height) {
    if (++paints > maxPaints) return;
    const ppi = m && imageDensity(m, width, height, userUnit);
    if (ppi == null) { incomplete = true; return; }
    const box = imageBounds(m, view);
    if (box !== false) items.push({ppi,box});
  }
  const scopes = new Map([
    [OPS.save, OPS.restore],
    [OPS.paintFormXObjectBegin, OPS.paintFormXObjectEnd],
    [OPS.beginGroup, OPS.endGroup],
    [OPS.beginAnnotation, OPS.endAnnotation]
  ]);
  const ends = new Set(scopes.values());
  const known = new Set(Object.values(OPS));
  for (let i=0; i<end && paints<=maxPaints; i++) {
    const op = fns[i], a = args[i] ?? [];
    if (!Number.isInteger(op) || !known.has(op)) return {items,incomplete:true};
    if (scopes.has(op)) {
      if (stack.length >= maxDepth) return {items,incomplete:true};
      stack.push({matrix,skip,close:scopes.get(op)});
      // Transparency groups repeat the matrix in the nested form. Apply it once.
      if (op === OPS.beginAnnotation || (op === OPS.beginGroup && a[0]?.smask)) skip = true;
      if (!skip && op === OPS.paintFormXObjectBegin && a[0] != null) {
        matrix = imageTransform(matrix, a[0]);
      }
    } else if (ends.has(op)) {
      const frame = stack.pop();
      if (frame?.close !== op) return {items,incomplete:true};
      ({matrix,skip} = frame);
    } else if (skip) {
      continue;
    } else if (op === OPS.transform) {
      matrix = imageTransform(matrix, a);
    } else if (onScalePair && op === OPS.showText && i >= 3 &&
               fns[i-1] === OPS.setTextMatrix && fns[i-2] === OPS.showText && fns[i-3] === OPS.setTextMatrix) {
      // Reuse the graphics stack, including nested forms, for text runs that
      // share a font but change scale between consecutive text matrices.
      const first = imageTransform(matrix,args[i-3]?.[0]);
      const next = imageTransform(matrix,args[i-1]?.[0]);
      if (first && next) onScalePair(first,next,args[i-2]?.[0],a[0]);
    } else if (op === OPS.paintImageXObject) {
      paint(matrix, a[1], a[2]);
    } else if (op === OPS.paintInlineImageXObject) {
      paint(matrix, a[0]?.width, a[0]?.height);
    } else if (op === OPS.paintInlineImageXObjectGroup) {
      // A packed atlas contains several images, each with its own transform.
      if (!Array.isArray(a[1]) || !a[1].length) incomplete = true;
      else for (const entry of a[1]) {
        if (paints > maxPaints) break;
        paint(imageTransform(matrix, entry?.transform), entry?.w, entry?.h);
      }
    } else if (op === OPS.paintImageXObjectRepeat) {
      if (!Array.isArray(a)) { incomplete = true; continue; }
      const [id,sx,sy,positions] = a;
      const size = repeatSize(id);
      if (!size || !positions?.length || positions.length % 2) { incomplete = true; continue; }
      for (let j=0; j<positions.length && paints<=maxPaints; j+=2) {
        const m = imageTransform(matrix, [sx,0,0,sy,positions[j],positions[j+1]]);
        paint(m, size.width, size.height);
      }
    } else if ((op === OPS.setFillColorN || op === OPS.setStrokeColorN) && a[0] === "TilingPattern") {
      incomplete = true;
    } else if (op === OPS.beginInlineImage || op === OPS.beginImageData ||
               op === OPS.endInlineImage || op === OPS.paintXObject) {
      incomplete = true; // Raw paints should have been expanded into the operations above.
    }
    if (!matrix) return {items,incomplete:true};
  }
  return {items,incomplete:incomplete || paints > maxPaints || stack.length > 0};
}
