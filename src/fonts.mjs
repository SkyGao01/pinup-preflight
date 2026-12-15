// This is a resource inventory, not proof of glyph coverage or actual font use.
// We never need to decompress or execute a font to check for its program stream.
export const imagePixelLimit = 16000000;
export function inspectResources(page, lib) {
  const { PDFDict, PDFArray, PDFStream, PDFName } = lib;
  const key = PDFName.of;
  const seen = new Set();
  const states = new Map();
  let incomplete = false;
  let oversized = false, imageUnknown = false;
  let remaining = 4096;

  function nameOf(value) {
    if (!value?.decodeText) return "";
    let text;
    if (value instanceof PDFName) {
      // PDF names are byte strings. Some producers use escaped UTF-8 names.
      const bytes = value.asBytes().subarray(0, 256);
      try { text = new TextDecoder("utf-8", {fatal:true}).decode(bytes); }
      catch { text = String.fromCharCode(...bytes); }
    } else text = value.decodeText();
    return text.replace(/^\/+/, "").replace(/^[A-Z]{6}\+/, "")
      .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, "").trim().slice(0, 96);
  }

  function program(font, subtype) {
    if (subtype === key("Type3")) {
      // Type 3 glyphs are PDF drawing instructions, not FontFile streams.
      const glyphs = font.lookup(key("CharProcs"));
      if (!(glyphs instanceof PDFDict)) return "unknown";
      const keys = glyphs.keys();
      if (!keys.length || keys.length > 256) return "unknown";
      return keys.every(k => glyphs.lookup(k) instanceof PDFStream) ? "embedded" : "unknown";
    }
    if (subtype === key("Type0")) {
      const children = font.lookup(key("DescendantFonts"));
      if (!(children instanceof PDFArray) || children.size() !== 1) return "unknown";
      font = children.lookup(0);
      if (!(font instanceof PDFDict)) return "unknown";
      const childType = font.lookup(key("Subtype"));
      if (childType !== key("CIDFontType0") && childType !== key("CIDFontType2")) return "unknown";
    } else if (!["Type1", "TrueType", "MMType1", "CIDFontType0", "CIDFontType2"].some(s => key(s) === subtype)) {
      return "unknown";
    }
    // The Standard 14 may render via substitution even when no font is embedded.
    if (!font.has(key("FontDescriptor"))) return "missing";
    const descriptor = font.lookup(key("FontDescriptor"));
    if (!(descriptor instanceof PDFDict)) return "unknown";
    const files = ["FontFile", "FontFile2", "FontFile3"].map(key).filter(k => descriptor.has(k));
    if (files.length === 0) return "missing";
    if (files.length !== 1) return "unknown";
    const file = descriptor.lookup(files[0]);
    return file instanceof PDFStream && file.getContentsSize() > 0 ? "embedded" : "unknown";
  }

  function record(font, alias, depth) {
    const valid = font instanceof PDFDict;
    const label = (valid && (nameOf(font.lookup(key("BaseFont"))) || nameOf(font.lookup(key("Name")))))
      || nameOf(alias) || "Unnamed font";
    const subtype = valid && font.lookup(key("Subtype"));
    const result = valid ? program(font, subtype) : "unknown";
    // If several subsets share a face, keep the most actionable finding.
    const prior = states.get(label);
    if (!prior || result === "missing" || prior === "embedded") states.set(label, result);
    if (subtype === key("Type3") && font.has(key("Resources"))) {
      visit(font.lookup(key("Resources")), depth + 1);
    }
  }

  function visit(resources, depth) {
    if (!(resources instanceof PDFDict) || depth > 16) {
      incomplete = true;
      return;
    }
    if (seen.has(resources)) return;
    seen.add(resources);
    for (const group of ["Font", "ExtGState", "XObject", "Pattern"]) {
      if (!resources.has(key(group))) continue;
      const dict = resources.lookup(key(group));
      if (!(dict instanceof PDFDict)) { incomplete = true; continue; }
      for (const alias of dict.keys()) {
        if (--remaining < 0) { incomplete = true; return; }
        try {
          const entry = dict.lookup(alias);
          if (group === "Font") {
            record(entry, alias, depth);
          } else if (group === "ExtGState") {
            if (!(entry instanceof PDFDict)) { incomplete = true; continue; }
            if (entry.has(key("Font"))) {
              const pair = entry.lookup(key("Font"));
              record(pair instanceof PDFArray ? pair.lookup(0) : null, alias, depth);
            }
          } else {
            // Form XObjects and tiling patterns can have private resources.
            const nested = entry instanceof PDFStream ? entry.dict : entry;
            if (!(nested instanceof PDFDict)) { incomplete = true; continue; }
            // PDF.js can skip a large image before exposing its paint operation.
            // Check declared dimensions without decoding the raster into memory.
            if (group==="XObject" && nested.lookup(key("Subtype"))===key("Image") &&
                !nested.lookup(key("ImageMask"))?.asBoolean?.()) {
              const width = nested.lookup(key("Width"))?.asNumber?.();
              const height = nested.lookup(key("Height"))?.asNumber?.();
              if (!(width>0 && height>0)) imageUnknown = true;
              else if (width * height > imagePixelLimit) oversized = true;
            }
            if (nested.has(key("Resources"))) visit(nested.lookup(key("Resources")), depth + 1);
          }
        } catch { incomplete = true; }
      }
    }
  }

  try {
    // Walk only to the nearest resource dictionary. Keep a bound on malformed trees.
    let node = page?.node;
    let depth = 0;
    while (node instanceof PDFDict && !node.has(key("Resources")) && ++depth <= 64) {
      node = node.lookup(key("Parent"));
    }
    if (depth > 64 || !(node instanceof PDFDict)) incomplete = true;
    else visit(node.lookup(key("Resources")), 0);
  } catch { incomplete = true; }
  const result = {embedded:[], missing:[], unknown:[], incomplete};
  for (const [label, state] of states) result[state].push(label);
  return {fonts:result,oversized,imageUnknown:imageUnknown || incomplete || oversized};
}
