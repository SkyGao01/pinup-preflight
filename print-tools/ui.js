
function render(){
  refreshFormat();
  $('customRatio').hidden=val('den')!=='other';
  for(const tool of ['image','type','scale']) $(tool+'Extra').hidden=val(tool+'Factor')!=='custom';
  activeFit=null;
  let error;
  try{activeFit=sheet(dims('original'),dims('paper'),number('margin'))}catch(e){error=e;}
  for(const tool of ['image','type','scale']){
    $(tool+'Factor').querySelector('[value="fit"]').textContent=activeFit?'Sheet fit · '+fmt(activeFit.factor*100)+'%':'Sheet fit · Check sizes';
  }
  $('figureName').classList.remove('warn');
  try{
    if(current==='sheet'&&error)throw error;
    ({sheet:fitResult,scale:scaleResult,image:imageResult,type:typeResult})[current]();
    $('problem').hidden=true;$('headline').hidden=$('details').hidden=$('formula').hidden=false;
    put('problem','');
  }catch(e){
    if(!(e instanceof RangeError))throw e;
    $('problem').hidden=false;
    put('problem',e.message);
    $('headline').hidden=$('details').hidden=$('formula').hidden=true;
  }
}
function preset(name){
  const [a,b]=example[name];
  $('original').value=a;$('paper').value=b;
  $('margin').value=0;compareHalf=false;
  render();
}
function reset(){
  const fields=$(current+'Fields');
  for(const el of fields.querySelectorAll('input'))el.value=el.defaultValue;
  for(const el of fields.querySelectorAll('select'))el.selectedIndex=Math.max(0,[...el.options].findIndex(o=>o.defaultSelected));
  if(current==='sheet'){oldUnits.original=oldUnits.paper=oldUnits.margin='in';preset('tabloid');return}
  if(current==='image')oldUnits.image='in';
  if(current==='scale'){oldUnits.from='ft';reverse=false;nameUnits()}
  render();
}
function nameUnits(){
  put('lengthLabel',reverse?'Length on paper':'Real length');
  put('outLabel',reverse?'Real units':'Drawing units');
  $('direction').value=reverse?'real':'draw';
}
function flip(){
  const before=val('from'),after=val('to');
  try{
    const den=val('den')==='other'?number('ratio'):+val('den');
    const n=scale(den,number('length'),before,after,printFactor('scale'),reverse).length;
    $('length').value=dec(n);
  }catch(e){if(!(e instanceof RangeError))throw e}
  reverse=!reverse;
  $('from').value=oldUnits.from=after;$('to').value=before;
  nameUnits();render();
}
const entry=document.body.dataset.entry;
const entryTitle=document.title;
function showPage(){
  const hash=location.hash.slice(1)||entry;
  current=Object.hasOwn(panels,hash)?hash:'sheet';
  document.body.dataset.page=current;
  for(const [name,title] of Object.entries(panels)){
    $(name+'Fields').hidden=current!==name;
    if(current===name)put('railTitle',title);
  }
  for(const a of links){
    if(a.dataset.tool===current)a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  $('formula').open=false;
  const labels={sheet:'Sheet fit',scale:'Drawing scale',image:'Image PPI',type:'Type size'};
  document.title=location.hash?labels[current]+' calculator | Pinup Preflight':entryTitle;
  if($('guide'))$('guide').hidden=!!location.hash;
  if(Object.hasOwn(example,hash))preset(hash);else render();
}
function navigate(name){
  location.hash=name;
  if(matchMedia('(max-width: 850px)').matches)window.scrollTo(0,0);
}
$('reset').onclick=reset;
$('continue').onclick=()=>action();
$('credits').onclick=()=>$('license').showModal();
$('close').onclick=()=>$('license').close();
$('swap').onclick=()=>{
  for(const suffix of ['','W','H','Unit']){
    const a=$('original'+suffix),b=$('paper'+suffix);
    [a.value,b.value]=[b.value,a.value];
  }
  [oldUnits.original,oldUnits.paper]=[oldUnits.paper,oldUnits.original];
  compareHalf=false;render();
};
$('quarter').onclick=()=>{
  const q=unitOf('paper')==='in'?.25:6.35;
  $('margin').value=+$('margin').value===q?0:q;
  compareHalf=false;render();
};
for(const b of document.querySelectorAll('[data-paper]'))b.onclick=()=>preset(b.dataset.paper);
function update(e){
  const id=e.target.id;
  if(id==='direction'&&reverse!==(val('direction')==='real'))return flip();
  if(id==='imageUnit'){
    unitChange('placed',oldUnits.image,val('imageUnit'));oldUnits.image=val('imageUnit');
  }
  if(id==='from'){
    unitChange('length',oldUnits.from,val('from'));oldUnits.from=val('from');
  }
  compareHalf=false;render();
}
document.querySelector('.rail').addEventListener('input',update);
document.querySelector('.rail').addEventListener('change',event=>{
  if(event.target.tagName==='SELECT')update(event);
});
addEventListener('hashchange',showPage);
preset('tabloid');showPage();
