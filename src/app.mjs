// build.mjs places this code and check.mjs in one module with embedded assets.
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

function settings() {
  const custom = $("paper").value === "custom";
  $("custom").hidden = !custom;
  const fields = custom ? ["width","height","min"] : ["min"];
  if (!fields.every(id => $(id).validity.valid)) return null;
  const [,w,h,unit="in"] = custom
    ? ["", $("width").valueAsNumber, $("height").valueAsNumber, $("units").value]
    : presets[Number($("paper").value)];
  const factor = unit === "mm" ? 72/25.4 : 72;
  return { width:w*factor, height:h*factor, unit, factor, minPt:$("min").valueAsNumber };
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
let engine;
async function openPDF(bytes) {
  if (!engine) {
    engine = await import(moduleURL(assets.pdf));
    // On file: URLs PDF.js may import this on the main thread.
    engine.GlobalWorkerOptions.workerSrc = moduleURL(assets.worker);
  }
  return engine.getDocument({
    data:bytes, isEvalSupported:false, useWasm:false, useWorkerFetch:false,
    enableXfa:false, useSystemFonts:true, maxImageSize:16000000
  });
}
function status(message, error=false) {
  $("status").textContent = message;
  $("status").classList.toggle("warn", error);
}
async function inspect(page) {
  const view = page.getViewport({scale:1});
  const {width,height} = view;
  const result = {width,height,minPt:null,textCount:0};
  try {
    const {items} = await page.getTextContent();
    Object.assign(result, summarizeType(items, page.userUnit));
    if (result.textCount) {
      const item = items.find(it => typeSize(it, page.userUnit) === result.minPt);
      const [x,y] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
      result.example = item.str.trim().slice(0,72);
      if (x>=0 && x<=width && y>=0 && y<=height) result.marker = [x/width, y/height];
    }
  } catch {
    result.textError = true;
  }
  // An unavailable preview never invalidates a successful dimension check.
  try {
    const viewport = page.getViewport({scale:Math.min(450/width,345/height)});
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({canvas, viewport, annotationMode:engine.AnnotationMode.DISABLE}).promise;
    result.preview = canvas.toDataURL("image/png");
    canvas.width = canvas.height = 0;
  } catch { result.preview = null; }
  return result;
}

let pages = [], name = "", busy = false;
function clear() {
  pages = [];
  name = "";
  $("filename").textContent = $("summary").textContent = "";
  $("rows").replaceChildren();
  $("results").hidden = true;
  $("drop").hidden = false;
  $("file").value = "";
  status("");
}
async function run(file) {
  if (busy) return;
  clear();
  if (file && file.size > 250*1024*1024) return status("Choose a PDF under 250 MiB or split it into smaller sets.", true);
  busy = true;
  $("choose").disabled = $("sample").disabled = true;
  name = file ? file.name : "Reed Bank Pavilion  ·  Sample";
  status("Opening PDF…");
  let task;
  try {
    task = await openPDF(file ? new Uint8Array(await file.arrayBuffer()) : decode(assets.sample));
    const pdf = await task.promise;
    if (!pdf.numPages || pdf.numPages > 100) {
      status("Choose a drawing set with 1 to 100 pages.", true);
      return;
    }
    for (let i=1; i<=pdf.numPages; i++) {
      status("Checking sheet " + i + " of " + pdf.numPages + "…");
      const page = await pdf.getPage(i);
      pages.push(await inspect(page));
      page.cleanup();
    }
    $("filename").textContent = name;
    $("drop").hidden = true;
    $("results").hidden = false;
    refresh();
  } catch (error) {
    clear();
    status(error.name === "PasswordException" ? "Choose an unlocked copy of this PDF." :
      "Couldn’t open the PDF. Try an unlocked file in a current desktop browser.", true);
  } finally {
    try { await task?.destroy(); } catch { /* the worker may already be gone */ }
    busy = false;
    $("choose").disabled = $("sample").disabled = false;
  }
}
function number(x, places=2) {
  return Number(x.toFixed(places)).toString();
}
function sizeOf(page, t) {
  return [page.width,page.height].map(v => number(v/t.factor)).join(" × ") + " " + t.unit;
}
function report(t) {
  return pages.map((page,i) => {
    const c = checkPage(page,t);
    const issues = [];
    if (!c.sizeOK) issues.push("Size mismatch");
    if (c.typeOK === false) issues.push("Small type");
    if (c.typeOK === null) issues.push("Check type manually");
    const labels = [
      ["PDF size",sizeOf(page,t),!c.sizeOK],
      ["Smallest type",page.minPt === null ? "Unknown" : number(page.minPt) + " pt",c.typeOK !== true],
      ["Fit",number(c.fit*100) + "%",false],
      ["Type if fitted",c.fittedPt === null ? "Unknown" : number(c.fittedPt) + " pt",
        c.fittedPt !== null && c.fittedPt+1e-6 < t.minPt]
    ];
    const notes = [];
    if (!c.sizeOK) notes.push("Confirm the export size before scaling.");
    if (page.textError) notes.push("Text extraction failed.");
    else if (c.typeOK === null) notes.push("No measurable text. Check for scans or outlines.");
    else if (!c.typeOK) notes.push("Smallest text found at “" + page.example + "”");
    else if (labels[3][2]) notes.push("Fitting would shrink the smallest type below the minimum.");
    return {page, title:"Sheet " + String(i+1).padStart(2,"0"), labels,
      state:issues.join(" · ") || "Matches", review:issues.length>0, note:notes.join(" ")};
  });
}
function element(tag, text="", cls="") {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = cls;
  return e;
}
function card(row) {
  const {page, title, labels, state, review, note} = row;
  const article = element("article", "", "card");
  const preview = element("div", "", "preview");
  if (page.preview) {
    const img = document.createElement("img");
    img.alt = title + " preview";
    img.src = page.preview;
    preview.append(img);
    if (page.marker && labels[1][2]) {
      const ring = element("span", "", "ring");
      ring.style.left = 100*page.marker[0] + "%";
      ring.style.top = 100*page.marker[1] + "%";
      preview.append(ring);
    }
  } else {
    preview.className = "hint";
    preview.append(element("small","Preview unavailable"));
  }
  const content = element("div");
  const heading = element("div", "", "rowhead");
  heading.append(element("strong", title),element("span",state,review?"tag flag":"tag"));
  const fields = element("dl");
  for (const [label,value,flag] of labels) {
    const group = element("div");
    group.append(element("dt",label),element("dd",value,flag?"problem":""));
    fields.append(group);
  }
  content.append(heading,fields);
  if (note) content.append(element("p",note,"explain"));
  article.append(preview,content);
  return article;
}
function refresh() {
  const target = settings();
  if ($("results").hidden) return;
  $("rows").replaceChildren();
  $("summary").textContent = "";
  $("save").disabled = !target;
  if (!target) return status("Enter valid dimensions and a type minimum from 1 to 144 pt.",true);
  status("");
  const rows = report(target);
  const count = rows.filter(r => r.review).length;
  $("summary").textContent = count ? count + " of " + rows.length + " to review at 100%" :
    (rows.length === 1 ? "Sheet matches" : "All " + rows.length + " sheets match") + " at 100%";
  $("rows").append(...rows.map(card));
}
function save() {
  const t = settings();
  if (!t || !pages.length) return;
  const lines = ["Pinup Preflight",name,"Target sheet  " + sizeOf(t,t), "Minimum type  " + t.minPt + " pt"];
  for (const row of report(t)) {
    lines.push("",row.title + "  /  " + row.state);
    for (const [label,value] of row.labels) lines.push(label + "  " + value);
    if (row.note) lines.push(row.note);
  }
  lines.push("",$("results").querySelector(".hint").textContent, ...Array.from(document.querySelectorAll(".guide p"), e=>e.textContent));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\n")], {type:"text/plain;charset=utf-8"}));
  a.download = "pinup-report.txt";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href),30000);
}
$("choose").onclick = () => $("file").click();
$("file").onchange = () => { if ($("file").files.length) run($("file").files[0]); };
$("sample").onclick = () => run(null);
$("save").onclick = save;
$("reset").onclick = clear;
$("settings").oninput = refresh;
$("credits").onclick = () => $("licenses").showModal();
document.ondragover = e => { e.preventDefault(); $("drop").classList.add("drag"); };
document.ondragleave = () => $("drop").classList.remove("drag");
document.ondrop = e => {
  e.preventDefault();
  $("drop").classList.remove("drag");
  if (busy) return;
  if (e.dataTransfer.files.length === 1) run(e.dataTransfer.files[0]);
  else status("Drop one PDF at a time.",true);
};
