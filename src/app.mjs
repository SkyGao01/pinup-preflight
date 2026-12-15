// All parsers and assets are local to this file.
const $ = id => document.getElementById(id);
const presets = [
  ["ARCH D",36,24], ["ARCH E",48,36], ["ARCH E1",42,30], ["ARCH C",24,18],
  ["ARCH B",18,12], ["ANSI D",34,22], ["Tabloid",17,11], ["Letter",11,8.5],
  ["A0",1189,841,"mm"], ["A1",841,594,"mm"], ["A2",594,420,"mm"],
  ["A3",420,297,"mm"], ["A4",297,210,"mm"]
];
for (const [i,[label,w,h,u="in"]] of presets.entries()) {
  $("paper").add(new Option(label + "  ·  " + w + " × " + h + " " + u, i));
}
$("paper").add(new Option("Custom size", "custom"));

let fieldUnit = "in";
let customUnit = "in";
function valueIn(id, from, to) {
  const value = $(id).valueAsNumber;
  if (Number.isFinite(value)) $(id).value = String(Number((value * (from==="in" ? 25.4 : 1) / (to==="in" ? 25.4 : 1)).toFixed(6)));
}
function settings() {
  const custom = $("paper").value === "custom";
  $("custom").hidden = !custom;
  const unit = custom ? $("units").value : presets[Number($("paper").value)][3] || "in";
  if (unit !== fieldUnit) {
    valueIn("margin",fieldUnit,unit);
    fieldUnit = unit;
  }
  if (custom && unit !== customUnit) {
    for (const id of ["width","height"]) valueIn(id,customUnit,unit);
    customUnit = unit;
  }
  const factor = unit === "mm" ? 72/25.4 : 72;
  const fields = ["min","ppi","margin"];
  if (custom) fields.push("width","height");
  $("marginUnit").textContent = unit;
  const margin = $("margin").valueAsNumber * factor;
  $("quarter").textContent = Math.abs(margin-18)<1e-5 ? "Set to zero" : unit==="mm" ? "Use 6.35 mm" : "Use ¼ in";
  const [,w,h] = custom ? ["", $("width").valueAsNumber, $("height").valueAsNumber] : presets[Number($("paper").value)];
  const width = w*factor, height = h*factor;
  if (!fields.every(id => $(id).validity.valid) || !(margin>=0 && margin*2 < Math.min(width,height))) return null;
  return {width,height,unit,factor,margin,minPt:$("min").valueAsNumber,minPpi:$("ppi").valueAsNumber};
}

function restore() {
  fieldUnit = customUnit = "in";
  for (const [id,value] of Object.entries({paper:"0",units:"in",margin:"0",width:"36",height:"24",min:"9",ppi:"150"})) {
    $(id).value = value;
  }
  refresh();
}

function decode(str) {
  const bytes = new Uint8Array(str.length * 3 / 4);
  const raw = atob(str);
  for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes.subarray(0, raw.length);
}
function moduleURL(str) {
  return URL.createObjectURL(new Blob([decode(str)], { type: "text/javascript" }));
}
let engine, documentLibrary;
function loadDocumentLibrary() {
  if (!documentLibrary) {
    const url = moduleURL(assets.lib);
    documentLibrary = import(url).finally(() => URL.revokeObjectURL(url));
  }
  return documentLibrary;
}
async function openPDF(bytes) {
  if (!engine) {
    const url = moduleURL(assets.pdf);
    try { engine = await import(url); }
    finally { URL.revokeObjectURL(url); }
    engine.GlobalWorkerOptions.workerSrc = moduleURL(assets.worker);
  }
  return engine.getDocument({
    data:bytes, isEvalSupported:false, useWasm:false, useWorkerFetch:false,
    enableXfa:false, useSystemFonts:true, maxImageSize:imagePixelLimit
  });
}

function status(message, error=false) {
  $("status").textContent = message;
  $("status").classList.toggle("warn", error);
}

// PDF.js may transfer the input bytes to its worker. Keep a separate, bounded
// copy for reading font dictionaries, and drop it as soon as the scan ends.
async function resourceInventory(bytes, pageCount, signal) {
  if (!bytes) return null;
  try {
    const lib = await loadDocumentLibrary();
    const doc = await lib.PDFDocument.load(bytes,{updateMetadata:false, parseSpeed:lib.ParseSpeeds.Slow});
    if (signal.aborted || doc.getPageCount() !== pageCount) return null;
    return doc.getPages().map(page => inspectResources(page,lib));
  } catch { return null; }
}

async function inspect(page, resources) {
  const view = page.getViewport({scale:1});
  const {width,height} = view;
  const result = {width,height,minPt:null,textCount:0,typeAreas:[],
    oversized:resources?.oversized,
    fonts:resources?.fonts ?? {embedded:[],missing:[],unknown:[],incomplete:true}};
  let textItems = [];
  try { textItems = (await page.getTextContent()).items.slice(); }
  catch { result.textError = true; }
  try {
    const viewport = page.getViewport({scale:Math.min(450/width,345/height)});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({canvas, viewport, annotationMode:engine.AnnotationMode.DISABLE}).promise;
    result.preview = canvas.toDataURL("image/png");
    canvas.width = canvas.height = 0;
  } catch { result.preview = null; }
  try {
    const ops = await page.getOperatorList({annotationMode:engine.AnnotationMode.DISABLE});
    const scan = inspectImages(ops, engine.OPS, view, page.userUnit,
      id => page.objs.has(id) ? page.objs.get(id) : page.commonObjs.has(id) ? page.commonObjs.get(id) : null,
      scaledTextReader(textItems));
    scan.items.sort((a,b)=>a.ppi-b.ppi);
    result.images = {count:scan.items.length, items:scan.items.slice(0,100),
      incomplete:scan.incomplete || !resources || resources.imageUnknown};
  } catch { result.images = {count:0, items:[], incomplete:true}; }
  Object.assign(result, summarizeType(textItems, page.userUnit), locateType(textItems,view,page.userUnit));
  return result;
}

let pages = [], name = "", busy = false, exporting = false, activeTask = null, activePDF = null;
let activeRows = [], inspector, baseline = null, originalSample = false;
let scanController;

function releasePDF() {
  inspector?.close();
  const oldTask = activeTask;
  activeTask = activePDF = null;
  oldTask?.destroy().catch(()=>{});
}
function clear() {
  releasePDF();
  pages = [];
  activeRows = [];
  baseline = null;
  originalSample = false;
  name = "";
  $("recovery").hidden = true;
  $("held").textContent = "";
  $("filename").textContent = $("summary").textContent = $("changes").textContent = "";
  $("rows").replaceChildren();
  $("results").hidden = true;
  $("filter").replaceChildren(new Option("All sheets","all"));
  $("filter").value = "all";
  $("drop").hidden = false;
  $("file").value = $("recheckFile").value = "";
  refresh();
}
function lockActions() {
  $("settings").inert = exporting;
  for (const id of ["choose","sample","reset","recheck","tryRevision","forget","filter","toResults","resume","discard"]) {
    $(id).disabled = busy || exporting;
  }
  $("save").disabled = $("savepdf").disabled = $("results").hidden || busy || exporting || !settings();
}

// A failed drop must never expose the last successful report as the new one.
// Hide it and disable exporting until the user explicitly returns to that set.
function holdForReplacement() {
  if (!pages.length || $("results").hidden) return;
  $("held").textContent = "Previous set in memory · "+name;
  $("recovery").hidden = false;
  $("rows").replaceChildren();
  activeRows = [];
  $("filename").textContent = $("summary").textContent = $("changes").textContent = "";
  $("results").hidden = true;
  $("drop").hidden = false;
  refresh();
  lockActions();
}

function showSet() {
  $("held").textContent = "";
  $("recovery").hidden = true;
  $("filename").textContent = name;
  $("drop").hidden = true;
  $("results").hidden = false;
  refresh();
  $("filename").focus();
}

async function run(file, compare=false) {
  if (busy || exporting || $("reader").open) return;
  if (compare && (!pages.length || (!file && !originalSample))) return;
  if (!compare) holdForReplacement();
  if (file && file.size > 250*1024*1024) return status("Choose a PDF under 250 MiB or split it into smaller sets.",true);
  scanController = new AbortController();
  const {signal} = scanController;
  busy = true;
  $("cancel").hidden = $("cancel").disabled = false;
  $("cancel").focus();
  lockActions();
  status(compare ? "Opening the revision. The previous set stays visible until it is ready…" : "Opening PDF…");
  let task;
  try {
    const input = file ? new Uint8Array(await file.arrayBuffer()) : decode(compare ? assets.revision : assets.sample);
    signal.throwIfAborted();
    let forAudit = input.length <= 64*1024*1024 ? input.slice() : null;
    task = await openPDF(input);
    const pdf = await task.promise;
    signal.throwIfAborted();
    if (!pdf.numPages || pdf.numPages > 100) {
      status("Choose a drawing set with 1 to 100 pages.",true);
      return;
    }
    if (compare && pdf.numPages !== pages.length) {
      status("Comparison skipped. The new file has " + pdf.numPages + " sheets and this set has " + pages.length +
        ". Use the same sheet count and order, or clear this set first.",true);
      return;
    }
    status("Checking font and image resources…");
    const inventory = await resourceInventory(forAudit,pdf.numPages,signal);
    forAudit = null;
    signal.throwIfAborted();
    const checked = [];
    $("progress").max = pdf.numPages;
    $("progress").value = 0;
    $("progress").hidden = false;
    for (let i=1; i<=pdf.numPages; i++) {
      status("Checking sheet " + i + " of " + pdf.numPages + "…");
      const page = await pdf.getPage(i);
      try {
        signal.throwIfAborted();
        checked.push(await inspect(page,inventory?.[i-1]));
        $("progress").value = i;
      } finally {
        page.cleanup();
      }
      signal.throwIfAborted();
    }
    // Only replace the open set after every page of the next export has loaded.
    const previous = compare ? pages.map(snapshotPage) : null;
    releasePDF();
    baseline = previous;
    originalSample = !file && !compare;
    pages = checked;
    activePDF = pdf;
    activeTask = task;
    name = file ? file.name : "Reed Bank Pavilion  ·  " + (compare ? "Rev 01" : "Sample");
    $("filter").value = "all";
    busy = false;
    showSet();
  } catch (error) {
    if (signal.aborted) {
      status(compare ? "Comparison stopped. The existing set is still open." : "Check stopped.");
      return;
    }
    status((error.name === "PasswordException" ? "Choose an unlocked copy of this PDF." :
      "Couldn’t open the PDF. Try an unlocked file in a current desktop browser.") +
      (compare ? " The existing set is still open." : ""), true);
  } finally {
    $("cancel").hidden = $("progress").hidden = true;
    scanController = null;
    if (task && task !== activeTask) {
      try { await task.destroy(); } catch { /* The parser may already have closed. */ }
    }
    busy = false;
    lockActions();
  }
}
function number(x, places=2, minimum=0) {
  const n = Number(x.toFixed(places));
  if (x+1e-6 < minimum && n >= minimum) return "<"+minimum;
  return x > 0 && !n ? "<" + (10 ** -places) : String(n);
}
function sizeOf(page, t) {
  return [page.width,page.height].map(v => number(v/t.factor)).join(" × ") + " " + t.unit;
}

function report(t) {
  return pages.map((page,i) => {
    const c = pageChecks(page,t);
    const {embedded, missing, unknown} = c.fonts;
    const fontCount = embedded.length + missing.length + unknown.length;
    const fitPpi = c.ppi === null ? null : c.ppi / c.fit;
    const smallFit = c.fittedPt !== null && c.fittedPt+1e-6 < t.minPt;
    const lowFit = fitPpi !== null && fitPpi+1e-6 < t.minPpi;
    const noPpi = c.imageIncomplete ? "Unknown" : "None detected";
    const labels = [
      ["PDF size",sizeOf(page,t),!c.sizeOK],
      ["Smallest type",c.typeOK === null ? "Unknown" : number(page.minPt,2,t.minPt) + " pt",c.typeOK !== true],
      ["Lowest resolution",c.ppi===null ? noPpi : number(c.ppi,1,t.minPpi)+" ppi",c.imageLow||c.imageIncomplete],
      ["Embedded fonts",fontCount ? embedded.length+" of "+fontCount : c.fontUnknown ? "Unknown" : "None listed",!!missing.length||c.fontUnknown],
      ["Fit",number(c.fit*100) + "%",false],
      ["Type if fitted",c.fittedPt === null ? "Unknown" : number(c.fittedPt,2,t.minPt)+" pt",smallFit],
      ["PPI if fitted",fitPpi===null ? noPpi : number(fitPpi,1,t.minPpi)+" ppi",lowFit],
      ["Image placements",c.imageIncomplete ? "Check manually" : String(c.imageCount),c.imageIncomplete]
    ];
    const before = baseline?.[i];
    const previous = before && pageChecks(before,t);
    const revision = previous ? compareIssues(previous,c) : null;
    if (previous) {
      const original = [
        sizeOf(before,t),
        previous.typeOK === null ? "Unknown" : number(before.minPt,2,t.minPt)+" pt",
        before.ppi !== null ? number(before.ppi,1,t.minPpi)+" ppi" : before.imageIncomplete ? "Unknown" : "None detected",
        before.listedCount ? before.embeddedCount+" of "+before.listedCount : before.fontUnknown ? "Unknown" : "None listed"
      ];
      original.forEach((value,j) => { if (value !== labels[j][1]) labels[j].push(value); });
    }
    const notes = [];
    if (c.crop.x || c.crop.y) {
      const edges = [];
      if (c.crop.x) edges.push(number(c.crop.x*page.width/t.factor)+" "+t.unit+" at left and right");
      if (c.crop.y) edges.push(number(c.crop.y*page.height/t.factor)+" "+t.unit+" at top and bottom");
      notes.push("At 100%, centering leaves "+edges.join(" and ")+" outside the printable area. Inspect the blue bands for artwork.");
    }
    if (revision?.unverified.includes("Low PPI") && c.ppi===null && !c.imageIncomplete) {
      notes.push("No raster image detected now. Confirm the artwork is present as intended.");
    } else if (revision?.unverified.includes("Low PPI") && previous.imageCount>c.imageCount) {
      notes.push("Fewer images were detected. Verify the original low-resolution artwork was replaced.");
    }
    if (revision?.unverified.includes("Unembedded font") && previous.listedCount>c.listedCount) {
      notes.push("Fewer fonts are listed. Verify the previously unembedded text still prints as intended.");
    }
    if (!c.sizeOK) notes.push("Confirm the export size before scaling.");
    if (page.textError) notes.push("Text extraction failed.");
    else if (c.typeOK === null) notes.push("No measurable text. Check for scans or outlines.");
    else if (!c.typeOK) notes.push("Smallest text found at “" + page.example + "”.");
    else if (smallFit) notes.push("Fitting would shrink the smallest type below the minimum.");
    if (c.imageLow) notes.push("Check the image source and PDF compression.");
    else if (lowFit) notes.push("Fitting would lower the resolution below your minimum.");
    if (page.oversized) notes.push("A listed image exceeds 16 megapixels. Check its resolution in the original.");
    else if (c.imageIncomplete) notes.push("The image check is incomplete.");
    if (missing.length) notes.push("Not embedded: "+missing.slice(0,4).join(", ")+(missing.length>4?"…":"."));
    if (c.fontUnknown) notes.push("Check font embedding manually.");
    const verify = revision?.unverified.length > 0;
    return {...c, page, revision, index:i, title:"Sheet " + String(i+1).padStart(2,"0"), labels,
      review:c.review || verify, state:verify && !c.review ? "Verify change" : c.state, note:notes.join(" ")};
  });
}
function element(tag, text="", cls="") {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}

function card(row, position, visible) {
  const {page, title, labels, state, review, note, fonts} = row;
  const article = element("article","","card");
  const button = element("button","","inspect");
  button.setAttribute("aria-label","Inspect "+title);
  button.onclick = () => {
    if (busy) return;
    inspector ??= createInspector($);
    inspector.open(activePDF,engine,visible,position);
  };
  if (page.preview) {
    const preview = element("span", "", "preview");
    const img = document.createElement("img");
    img.alt = "";
    img.src = page.preview;
    preview.append(img);
    if (row.marks.length) {
      const [x,y,w,h] = row.marks[0].box;
      const ring = element("span", "", "ring");
      ring.style.left = (x+w/2)*100 + "%";
      ring.style.top = (y+h/2)*100 + "%";
      preview.append(ring);
    }
    button.append(preview);
  }
  button.append(element("span","Inspect sheet ↗"));
  const content = element("div");
  const heading = element("div", "", "rowhead");
  heading.append(element("strong", title),element("span",state,review ? "tag flag" : "tag"));
  const fields = element("dl");
  for (const [label,value,flag,prior] of labels) {
    const group = element("div");
    group.append(element("dt",label),element("dd",value,flag?"problem":""));
    if (prior) group.append(element("dd","Was "+prior,"prior"));
    fields.append(group);
  }
  content.append(heading,fields);
  if (row.revision) content.append(element("p",revisionText(row.revision),"delta"));
  if (note) content.append(element("p",note,"explain"));
  if (fonts.embedded.length || fonts.missing.length || fonts.unknown.length) {
    const list = element("details","","inventory");
    list.append(element("summary","Font details"));
    for (const [label,items] of [["Embedded",fonts.embedded],["Not embedded",fonts.missing],["Unverified",fonts.unknown]]) {
      if (items.length) list.append(element("p",label+" · "+items.join(", ")));
    }
    content.append(list);
  }
  article.append(button,content);
  return article;
}

function revisionText(delta) {
  const parts = [];
  for (const [key,label] of [["resolved","Resolved"],["added","New"],["remaining","Still flagged"],["unverified","Verify manually"]]) {
    if (delta[key].length) parts.push(label+" · "+delta[key].join(", "));
  }
  return parts.join("   /   ") || "No flags in either export.";
}
function changeSummary(rows) {
  const count = key => rows.reduce((n,row) => n + row.revision[key].length,0);
  return count("resolved")+" resolved  /  "+count("added")+" new  /  "+count("remaining")+" still flagged  /  "+
    count("unverified")+" to verify manually";
}

// Draw both rectangles at one scale within the 54 by 36 unit preview.
function paperDiagram(target) {
  $("paperMap").hidden = !target;
  if (!target) return;
  const scale = Math.min(54 / target.width, 36 / target.height);
  const x = target.width * scale / 2, y = target.height * scale / 2;
  const inset = target.margin * scale;
  const rect = (w,h) => `M${-w} ${-h}H${w}V${h}H${-w}Z`;
  $("sheetOutline").setAttribute("d", rect(x,y));
  $("printArea").setAttribute("d", rect(x-inset,y-inset));
  let ticks = "";
  for (const i of [-1,1]) for (const j of [-1,1]) {
    ticks += `M${i*(x+2)} ${j*y}h${i*3}M${i*x} ${j*(y+2)}v${j*3}`;
  }
  $("cropTicks").setAttribute("d", ticks);
}

function refresh() {
  const target = settings();
  paperDiagram(target);
  $("printable").textContent = target ? sizeOf({width:target.width-2*target.margin,height:target.height-2*target.margin},target) : "—";
  $("fitExample").textContent = "";
  if (target && $("results").hidden) {
    const demo = checkPage({width:2592,height:1728,minPt:6,textCount:1},target);
    $("fitExample").textContent = "36 × 24 in  /  Fit "+number(demo.fit*100)+"%  /  6 pt → "+number(demo.fittedPt)+" pt";
  }
  if (!busy) status(target ? "" : "Use positive paper dimensions, a margin under half the short side, 1–144 pt and 1–4800 whole ppi.",!target);
  $("toResults").hidden = $("results").hidden;
  if ($("results").hidden) return;
  $("tryRevision").hidden = !originalSample;
  $("recheck").hidden = originalSample;
  $("changes").hidden = !target || !baseline;
  $("forget").hidden = !baseline;
  $("orderNote").textContent = originalSample
    ? "See what changes after a full-size vector export, a larger label and embedded fonts."
    : "Compares checks by page position. Use the same number of sheets in the same order. Each revision replaces the last set.";
  $("rows").replaceChildren();
  $("summary").textContent = $("changes").textContent = "";
  $("save").disabled = $("savepdf").disabled = !target || busy || exporting;
  activeRows = [];
  if (!target) return;
  activeRows = report(target);
  const flagged = activeRows.filter(r => r.review);
  const manual = activeRows.some(r=>r.revision?.unverified.length);
  $("summary").textContent = flagged.length ? flagged.length + " of " + pages.length + " to review at 100%" +
    (manual ? " including manual checks" : "") :
    (pages.length === 1 ? "Sheet matches" : "All " + pages.length + " sheets match") + " at 100%";
  if (baseline) $("changes").textContent = changeSummary(activeRows)+" · by sheet and check";
  const filter = $("filter");
  const selection = filter.value || "all";
  const options = [["all","All sheets"], ["flagged","Flagged sheets"]];
  for (const issue of ["Size mismatch","Check edges","Small type","Low PPI","Unembedded font","Check type","Check images","Check fonts"]) {
    if (issue === selection || activeRows.some(r=>r.issues.includes(issue))) options.push([issue,issue]);
  }
  if (baseline) options.push(["manual","Verify change"]);
  filter.replaceChildren(...options.map(([key,label]) => {
    const count = focusRows(activeRows,key).length;
    return new Option(label+"  ("+count+")",key);
  }));
  filter.value = selection;
  const visible = focusRows(activeRows,selection);
  if (!visible.length) $("rows").append(element("p","No sheets match this filter. Choose All sheets to see the set.","hint"));
  else $("rows").append(...visible.map(card));
}

function download(data,type,filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data],{type}));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),30000);
}
async function savePDF() {
  const t = settings();
  if ($("results").hidden || !t || !pages.length || exporting || busy) return;
  const rows = report(t);
  exporting = true;
  lockActions();
  $("savepdf").textContent = "Preparing…";
  status("");
  try {
    const bytes = await makePDFReport(await loadDocumentLibrary(), t, rows);
    download(bytes,"application/pdf","pinup-report.pdf");
  } catch {
    status("Couldn't prepare the PDF. You can still save a text report.", true);
  } finally {
    exporting = false;
    $("savepdf").textContent = "Save PDF report";
    lockActions();
  }
}
function save() {
  const t = settings();
  if ($("results").hidden || !t || !pages.length || busy || exporting) return;
  const lines = ["Pinup Preflight",name,"Target sheet  " + sizeOf(t,t), "Minimum type  " + t.minPt + " pt", "Minimum resolution  " + t.minPpi + " ppi"];
  lines.push("Margin per edge  "+number(t.margin/t.factor)+" "+t.unit,"Printable area  "+$("printable").textContent);
  const rows = report(t);
  if (baseline) lines.push("Compared by page position  "+changeSummary(rows));
  for (const row of rows) {
    lines.push("",row.title + "  /  " + row.state);
    for (const [label,value,,prior] of row.labels) lines.push(label + "  " + value + (prior ? "  (was "+prior+")" : ""));
    if (row.revision) lines.push(revisionText(row.revision));
    if (row.note) lines.push(row.note);
  }
  lines.push("",$("results").querySelector(".hint").textContent, ...Array.from(document.querySelectorAll(".limits p"), e=>e.textContent));
  download(lines.join("\n"),"text/plain;charset=utf-8","pinup-report.txt");
}
$("choose").onclick = () => $("file").click();
function picked(input,compare) {
  const file = input.files[0];
  input.value = "";
  if (file) return run(file,compare);
}
$("file").onchange = () => picked($("file"),false);
$("recheck").onclick = () => $("recheckFile").click();
$("recheckFile").onchange = () => picked($("recheckFile"),true);
$("tryRevision").onclick = () => run(null,true);
$("forget").onclick = () => { baseline = null; $("filter").value = "all"; refresh(); };
$("defaults").onclick = restore;
$("editSettings").onclick = () => $("paper").focus();
$("quarter").onclick = () => {
  const quarter = fieldUnit==="mm" ? 6.35 : .25;
  $("margin").value = Math.abs($("margin").valueAsNumber - quarter)<1e-6 ? "0" : String(quarter);
  refresh();
};
$("sample").onclick = () => run(null);
$("save").onclick = save;
$("savepdf").onclick = savePDF;
$("filter").onchange = refresh;
$("reset").onclick = $("discard").onclick = () => { clear(); $("choose").focus(); };
$("resume").onclick = () => { if (!busy && pages.length) showSet(); };
$("cancel").onclick = () => {
  if (!scanController) return;
  scanController.abort();
  $("cancel").disabled = true;
  status("Finishing the current step before stopping…");
};
$("toResults").onclick = () => $("filename").focus();
$("settings").oninput = refresh;
$("credits").onclick = () => $("licenses").showModal();
document.ondragover = e => {
  e.preventDefault();
  if (!busy && !exporting && e.dataTransfer?.types?.includes("Files")) $("drop").classList.add("drag");
};
document.ondragleave = () => $("drop").classList.remove("drag");
document.ondrop = e => {
  e.preventDefault();
  $("drop").classList.remove("drag");
  if (busy || exporting || $("reader").open || $("licenses").open) return;
  if (!e.dataTransfer?.files?.length) return;
  if (e.dataTransfer.files.length !== 1) {
    holdForReplacement();
    return status("Drop one PDF at a time.", true);
  }
  run(e.dataTransfer.files[0]);
};
refresh();
