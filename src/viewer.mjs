// Zoom is relative to the whole-sheet view, never a drawing or print scale.
// At high zoom only the visible PDF tile is rasterized, not a huge full canvas.
export function sheetFrame(sheet, width, height, magnification) {
  const fit = Math.min(Math.max(1,width-32)/sheet.width, Math.max(1,height-32)/sheet.height);
  const scale = fit*magnification;
  return {width:sheet.width*scale, height:sheet.height*scale, scale};
}

// Use the previous pane size to recover the point under the user's eyes
// before the browser resized. Keep centered axes centered.
export function sheetCenter(frame, width, height, left, top) {
  const axis = (extent,viewport,offset) => extent<=viewport ? .5 :
    Math.max(0,Math.min(1,(offset+viewport/2)/extent));
  return [axis(frame.width,width,left),axis(frame.height,height,top)];
}

export function visibleTile(frame, left, top, width, height, density) {
  const x = Math.max(0,Math.floor(left-72));
  const y = Math.max(0,Math.floor(top-72));
  const w = Math.max(1, Math.min(Math.ceil(frame.width)-x, Math.ceil(width)+144));
  const h = Math.max(1, Math.min(Math.ceil(frame.height)-y, Math.ceil(height)+144));
  const ratio = Math.min(density || 1, 2, 4096/w,4096/h,Math.sqrt(4800000/(w*h)));
  return {x,y,w,h,ratio};
}

export function createInspector(get) {
  const viewer = get("reader"), pane = get("viewport"), paper = get("paperView");
  const detail = get("detail"), layer = get("marks"), underlay = get("underlay");
  const message = get("renderState");
  let pdf, engine, rows, row, index, frame;
  let paneWidth, paneHeight;
  let zoom = 1, focus = -1, generation = 0, delay, renderTask, drag;
  const px = n => n+"px";
  const directions = "Scroll or drag to pan · + and − to zoom · 0 to fit";

  function cancel() {
    generation++;
    clearTimeout(delay);
    renderTask?.cancel();
    renderTask = null;
  }
  function clearTile() {
    detail.width = detail.height = 0;
    Object.assign(detail.style,{left:"0",top:"0",width:"0",height:"0"});
  }
  function requestTile() {
    if (!pdf || !viewer.open) return;
    cancel();
    const ticket = generation;
    delay = setTimeout(async () => {
      if (ticket !== generation || !pdf) return;
      const tile = visibleTile(frame, pane.scrollLeft,pane.scrollTop,
        pane.clientWidth,pane.clientHeight,window.devicePixelRatio);
      const {x,y,w,h,ratio} = tile;
      let page;
      try {
        page = await pdf.getPage(row.index+1);
        if (ticket !== generation) return;
        const viewport = page.getViewport({scale:frame.scale*ratio});
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(w*ratio);
        canvas.height = Math.ceil(h*ratio);
        renderTask = page.render({canvas,viewport,transform:[1,0,0,1,-x*ratio,-y*ratio],
          annotationMode:engine.AnnotationMode.DISABLE});
        await renderTask.promise;
        if (ticket !== generation) return;
        detail.width = canvas.width;
        detail.height = canvas.height;
        detail.getContext("2d").drawImage(canvas,0,0);
        Object.assign(detail.style,{left:px(x),top:px(y),width:px(w),height:px(h)});
        message.textContent = directions;
      } catch {
        if (ticket === generation) message.textContent = "Detailed preview unavailable. Check the original PDF.";
      } finally {
        if (ticket === generation) {
          renderTask = null;
          message.style.visibility = "";
        }
        if (!pdf || row?.index !== page?.pageNumber-1) page?.cleanup();
      }
    },70);
  }

  function showLocations() {
    const marks = row.marks;
    const guide = get("printGuide"), edgeButton = get("showEdges");
    edgeButton.hidden = !row.crop.x && !row.crop.y;
    const showEdges = !edgeButton.hidden && !guide.hidden;
    guide.style.borderWidth = px(frame.height * row.crop.y)+" "+px(frame.width * row.crop.x);
    edgeButton.textContent = showEdges ? "Hide edges" : "Show edges";
    edgeButton.setAttribute("aria-pressed",String(showEdges));
    layer.replaceChildren();
    for (const [i,mark] of marks.entries()) {
      const [x,y,w,h] = mark.box;
      const rect = document.createElement("span");
      const width = Math.min(frame.width,Math.max(12,w*frame.width+4));
      const height = Math.min(frame.height,Math.max(12,h*frame.height+4));
      const left = Math.min(frame.width-width,Math.max(0,(x+w/2)*frame.width-width/2));
      const top = Math.min(frame.height-height,Math.max(0,(y+h/2)*frame.height-height/2));
      Object.assign(rect.style,{left:px(left),top:px(top),width:px(width),height:px(height)});
      if (i===focus) rect.className="active";
      layer.append(rect);
    }
    const selected = marks[focus];
    const describe = m => m.pt != null ? number(m.pt)+" pt text" : number(m.ppi,1)+" ppi image";
    const selection = selected
      ? "Mark "+(focus+1)+" of "+marks.length+" · "+describe(selected)
      : row.state + (marks.length ? " · "+marks.length+" marked" : "");
    get("selection").textContent = selection + (showEdges ? " · Blue falls outside the printable area at 100%" : "");
    get("showMarks").textContent = layer.hidden ? "Show marks" : "Hide marks";
    get("showMarks").setAttribute("aria-pressed",String(!layer.hidden));
    get("showMarks").disabled = get("nextMark").disabled = get("prevMark").disabled = !marks.length;
    get("locate").hidden = !marks.length;
  }
  function moveTo(z,x=.5,y=.5) {
    zoom = Math.max(1,Math.min(z,32));
    frame = sheetFrame(row.page,pane.clientWidth,pane.clientHeight,zoom);
    clearTile();
    Object.assign(paper.style,{width:px(frame.width),height:px(frame.height)});
    pane.scrollLeft = Math.max(0,x*frame.width-pane.clientWidth/2);
    pane.scrollTop = Math.max(0,y*frame.height-pane.clientHeight/2);
    pane.classList.toggle("zoomed",zoom>1);
    get("zoomLevel").textContent = number(zoom,1)+"×";
    get("zoomIn").disabled = zoom>=32;
    get("zoomOut").disabled = zoom<=1;
    // Reserve the same footer height while loading so the viewport stays stable.
    message.textContent = directions;
    message.style.visibility = "hidden";
    showLocations();
    paneWidth = pane.clientWidth;
    paneHeight = pane.clientHeight;
    requestTile();
  }
  function zoomBy(multiplier) {
    moveTo(zoom*multiplier,...sheetCenter(frame,pane.clientWidth,pane.clientHeight,pane.scrollLeft,pane.scrollTop));
  }
  function locate(delta) {
    const n = row.marks.length;
    if (!n) return;
    focus = focus<0 ? (delta<0?n-1:0) : (focus+delta+n)%n;
    const [x,y,w,h] = row.marks[focus].box;
    layer.hidden = false;
    const f = sheetFrame(row.page,pane.clientWidth,pane.clientHeight,1);
    const z = Math.min(.72*pane.clientWidth/(w*f.width),.5*pane.clientHeight/(h*f.height));
    moveTo(Math.max(1,z),x+w/2,y+h/2);
  }
  function show(i) {
    if (!pdf || i<0 || i>=rows.length) return;
    cancel();
    if (row && index!==i) pdf.getPage(row.index+1).then(p=>p.cleanup()).catch(()=>{});
    index=i;
    row=rows[i];
    focus=-1;
    get("printGuide").hidden=false;
    layer.hidden=false;
    get("sheetTitle").textContent=row.title;
    get("prevSheet").disabled=i===0;
    get("nextSheet").disabled=i===rows.length-1;
    underlay.hidden=!row.page.preview;
    if (row.page.preview) underlay.src=row.page.preview;
    else underlay.removeAttribute("src");
    if (row.focusIssue && row.marks.length) locate(1);
    else moveTo(1);
  }
  function release() {
    cancel();
    if (pdf && row) pdf.getPage(row.index+1).then(p=>p.cleanup()).catch(()=>{});
    pdf=engine=rows=row=frame=drag=null;
    underlay.removeAttribute("src");
    layer.replaceChildren();
    clearTile();
    pane.classList.remove("panning");
  }
  function close() {
    if (viewer.open) viewer.close();
    release();
  }
  get("prevSheet").onclick=()=>show(index-1);
  get("nextSheet").onclick=()=>show(index+1);
  get("prevMark").onclick=()=>locate(-1);
  get("nextMark").onclick=()=>locate(1);
  get("locate").onclick=()=>locate(0);
  get("showMarks").onclick=()=>{layer.hidden=!layer.hidden;showLocations();};
  get("showEdges").onclick=()=>{
    const guide = get("printGuide");
    guide.hidden=!guide.hidden;
    showLocations();
  };
  get("zoomIn").onclick=()=>zoomBy(2);
  get("zoomOut").onclick=()=>zoomBy(.5);
  get("fitView").onclick=()=>moveTo(1);
  get("closeReader").onclick=close;
  viewer.onclose=()=>{ if(!viewer.open && pdf) release(); };
  viewer.onkeydown=e=>{
    if(e.ctrlKey || e.altKey || e.metaKey) return;
    const action = {"+":()=>zoomBy(2),"=":()=>zoomBy(2),"-":()=>zoomBy(.5),"0":()=>moveTo(1)}[e.key];
    if (action) { e.preventDefault(); action(); }
  };
  pane.onscroll=requestTile;
  pane.onpointerdown=e=>{
    if (zoom<=1 || e.pointerType==="touch" || e.button!==0) return;
    if (e.target===pane && (e.offsetX>=pane.clientWidth || e.offsetY>=pane.clientHeight)) return;
    pane.setPointerCapture(e.pointerId);
    drag={x:e.clientX,y:e.clientY,left:pane.scrollLeft,top:pane.scrollTop};
    pane.classList.add("panning");
  };
  pane.onpointermove=e=>{
    if (!drag) return;
    pane.scrollLeft=drag.left+drag.x-e.clientX;
    pane.scrollTop=drag.top+drag.y-e.clientY;
  };
  pane.onlostpointercapture=()=>{drag=null;pane.classList.remove("panning");};
  function resize() {
    if (!pdf || !viewer.open || !frame || !pane.clientWidth || !pane.clientHeight) return;
    if (zoom === 1) {
      const next = sheetFrame(row.page,pane.clientWidth,pane.clientHeight,1);
      if (Math.abs(frame.width-next.width)>.5 || Math.abs(frame.height-next.height)>.5) moveTo(1);
    } else if (paneWidth!==pane.clientWidth || paneHeight!==pane.clientHeight) {
      moveTo(zoom,...sheetCenter(frame,paneWidth,paneHeight,pane.scrollLeft,pane.scrollTop));
    }
  }
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(pane);
  else window.addEventListener("resize",resize);
  return {close,open(doc,parser,all,initial) {
    pdf=doc;
    engine=parser;
    rows=all;
    viewer.showModal();
    show(initial);
    get("closeReader").focus();
  }};
}
