
const $=id=>document.getElementById(id), val=id=>$(id).value, put=(id,v)=>$(id).textContent=v;
const fmt=(n,p=2)=>n!==0&&(Math.abs(n)<.01||Math.abs(n)>1e7)?String(+n.toPrecision(4)):String(+n.toFixed(p));
const pair=(a,b,u)=>`${fmt(a)} × ${fmt(b)} ${u}`;
const dec=n=>Number(n.toPrecision(12));
const number=(id)=>{
  const input=$(id);
  if(!input.validity.valid){
    if(input.validity.stepMismatch)throw RangeError('Enter whole numbers for the pixel dimensions.');
    if(input.validity.rangeUnderflow||input.validity.rangeOverflow)throw RangeError(`Enter a value between ${input.min} and ${input.max} in the highlighted field.`);
    throw RangeError('Fill in the highlighted field to see the result.');
  }
  return input.valueAsNumber;
};
const panels={sheet:'Print setup',scale:'Drawing scale',image:'Image size',type:'Type size'};
const example={tabloid:['ARCH D','Tabloid'],half:['ARCH D','ARCH B'],metric:['A1','A3']};
const links=[...document.querySelectorAll('nav a')];
const svgIcon='<path d="M4 10H16M10 4l6 6-6 6"/>';
let current='sheet',compareHalf=false,activeFit=null,action,reverse=false;
const oldUnits={original:'in',paper:'in',margin:'in',image:'in',from:'ft'};
const unitOf=id=>formats[val(id)]?.[2]||val(id+'Unit');
for(const id of ['original','paper']){
  for(const [title,[w,h,u]] of Object.entries(formats)){
    $(id).add(new Option(`${title}  ·  ${w} × ${h} ${u}`,title));
  }
  $(id).add(new Option('Custom size','custom'));
}
function dims(id){
  return formats[val(id)]||[number(id+'W'),number(id+'H'),unitOf(id)];
}
function unitChange(id,from,to){
  if(from!==to&&Number.isFinite($(id).valueAsNumber))$(id).value=dec(convert($(id).valueAsNumber,from,to));
}
function refreshFormat(){
  for(const id of ['original','paper']){
    const next=val(id+'Unit');
    for(const side of ['W','H'])unitChange(id+side,oldUnits[id],next);
    oldUnits[id]=next;
    $(id+'Custom').hidden=val(id)!=='custom';
  }
  const u=unitOf('paper');
  unitChange('margin',oldUnits.margin,u);
  oldUnits.margin=u;put('marginUnit',u);
  const q=u==='in'?.25:6.35;
  put('quarter',+$('margin').value===q?'Set to zero':u==='in'?'Use ¼ in':'Use 6.35 mm');
  for(const b of document.querySelectorAll('[data-paper]')){
    const [a,c]=example[b.dataset.paper];
    b.setAttribute('aria-pressed',String(a===val('original')&&c===val('paper')&&$('margin').valueAsNumber===0));
  }
}
function printFactor(id){
  const f=val(id+'Factor');
  if(f==='fit'){
    if(!activeFit)throw RangeError('Check your sheet dimensions and printer margin in Sheet fit, or choose another percentage.');
    return activeFit.factor;
  }
  return (f==='custom'?number(id+'Percent'):+f)/100;
}
function primary(caption,handler){
  action=handler;put('continue',caption);
  $('continue').insertAdjacentHTML('beforeend',`<svg aria-hidden="true" viewBox="0 0 20 20">${svgIcon}</svg>`);
}
function answer(title,value,suffix,note,heading,rows,method){
  put('answerTitle',title);put('value',value);put('suffix',suffix);put('takeaway',note);
  $('value').className=value.length>7?'long':'';
  put('measureTitle',heading);put('method',method);
  const list=$('readouts');list.replaceChildren();
  for(const [k,v] of rows){
    const block=document.createElement('div');
    for(const [tag,s] of [['dt',k],['dd',v]]){
      const node=document.createElement(tag);node.textContent=s;block.append(node);
    }
    list.append(block);
  }
}
const art=$('pavilion').content.querySelector('svg').cloneNode(true);
art.removeAttribute('width');art.removeAttribute('height');art.id='panelArt';
const sketch=art.outerHTML;
const drawing=(x,y,w,h)=>`<use href="#panelArt" x="${x}" y="${y}" width="${w}" height="${h}"/>`;
function illustration(content,left,right,extra=''){
  $('viz').innerHTML=`<svg viewBox="0 0 560 368" aria-hidden="true" fill="none" style="font-family:DM,sans-serif">
  <defs>${sketch}
  <pattern id="shade" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="#e3eafe"/><path d="M0 6L6 0" stroke="#a4b8ea" stroke-width="1"/></pattern>
  <pattern id="loss" patternUnits="userSpaceOnUse" width="6" height="6"><rect width="6" height="6" fill="#fae7ed"/><path d="M0 6L6 0" stroke="#ba4b64" stroke-width="1.4"/></pattern>
  </defs>${content}</svg>`;
  put('figureName',left);put('figureNote',right);
  if(extra)$('figureNote').append(extra);
}
function dim(x1,x2,y,text,angle=''){
  const t=(x1+x2)/2;
  return `<g transform="${angle}" stroke="#4667a5" stroke-width="1">
  <path d="M${x1-6} ${y}H${x2+6} M${x1} ${y-7}v14m-4 -3 8 -8M${x2} ${y-7}v14m-4 -3 8 -8"/>
  <text fill="#324f90" stroke="none" x="${t}" y="${y-9}" font-size="15.5" text-anchor="middle">${text}</text></g>`;
}
function fitDiagram(s){
  const dw=compareHalf?s.halfX:s.x,dh=compareHalf?s.halfY:s.y;
  const z=Math.min(454/Math.max(s.w,dw,Math.min(s.halfX,1.2*s.w)),284/Math.max(s.h,dh,Math.min(s.halfY,1.2*s.h)));
  const x=295,y=202,w=s.w*z,h=s.h*z,W=dw*z,H=dh*z,mar=s.margin*z;
  const iw=w-2*mar,ih=h-2*mar;
  const rect=(a,b,spec)=>`<rect x="${x-a/2}" y="${y-b/2}" width="${a}" height="${b}" ${spec}/>`;
  const left=x-W/2,top=y-H/2;
  const mark= W>191&&H>127?`<path stroke="#a5b0c2" d="M${left+13} ${top+33}h${W-26} M${left+13} ${y+H/2-26}h${W-26}"/>
     <text x="${left+13}" y="${top+24}" font-family="Newsreader" font-size="16" fill="#212d44">Reed Bank Pavilion</text>
     <text x="${x+W/2-13}" y="${top+23}" font-size="11" fill="#3f5790" text-anchor="end">03</text>
     <text x="${left+13}" y="${y+H/2-10}" font-size="10" letter-spacing="1.4" fill="#536581">SECTION A–A</text>`:'';
  const clip=compareHalf&&!s.halfOK;
  const toggle=document.createElement('button');
  toggle.id='compare';toggle.type='button';
  toggle.textContent=compareHalf?'Show fit':'Show 50%';
  toggle.onclick=()=>{compareHalf=!compareHalf;fitResult();$('compare').focus({preventScroll:true});};
  const stage=dim(x-w/2,x+w/2,y-Math.max(h,H)/2-17,`${fmt(s.w)} ${s.v}`)+
    dim(-h/2,h/2,0,`${fmt(s.h)} ${s.v}`,`translate(${x-Math.max(w,W)/2-16} ${y}) rotate(-90)`)+
    rect(w,h,'fill="url(#shade)"')+rect(iw,ih,'fill="#e5ecfc" stroke="#7590c6" stroke-dasharray="4 3"')+
    rect(W,H,'fill="white"')+drawing(left+.035*W,top+.165*H,W*.93,H*.72)+mark+
    rect(W,H,'stroke="#5073c2" stroke-width="1.2"')+
    (clip?`<path fill-rule="evenodd" fill="url(#loss)" d="M${left} ${top}h${W}v${H}h${-W}Z M${x-Math.min(W,iw)/2} ${y-Math.min(H,ih)/2}h${Math.min(W,iw)}v${Math.min(H,ih)}h${-Math.min(W,iw)}Z"/>`:'')+
    rect(w,h,'stroke="#243656" stroke-width="1.1"');
  illustration(stage,compareHalf?(clip?'50% · Outside printable area':'50% · Fits the paper'):'Fit · '+pair(s.x,s.y,s.v),'',toggle);
  $('figureName').classList.toggle('warn',clip);
}
function fitResult(){
  const s=activeFit;
  const half=pair(s.halfX,s.halfY,s.v);
  let advice=s.halfOK?`There’s enough room for half size. Set the print dialog to 50% for a ${half} drawing.`:
    `Half size needs ${half} of printable space. At 50%, part of the sheet would be cut off.`;
  if(Math.abs(s.factor-.5)<1e-10)advice='This is exactly half size. A 12 pt label will print at 6 pt.';
  if(Math.abs(s.factor-1)<1e-10)advice='The drawing fits at its original size. Select 100% in the print dialog to keep the scale.';
  if(s.factor>1+1e-10)advice='Fit enlarges the drawing on this paper. Choose 100% if you need to keep the original scale.';
  if(!s.halfOK&&val('original')==='A1'&&val('paper')==='A3'&&!s.margin)advice='At 50%, A1 is 0.5 mm longer than A3. Choose Fit in the print dialog to keep the whole drawing.';
  const result=fmt(s.factor*100,Math.abs(s.factor-.5)<.00005||Math.abs(s.factor-1)<.00005?5:2);
  answer('Scale to fit',result,'%',advice,'At this fit',[
    ['Fitted drawing',pair(s.x,s.y,s.v)],['Printable area',pair(s.iw,s.ih,s.v)],
    ['12 pt label',fmt(12*s.factor)+' pt'],['1:100 drawing','1:'+fmt(100/s.factor)]],
    'The sheets are aligned long edge to long edge. Subtract two margins from each paper dimension, divide each printable dimension by the matching original dimension, and use the smaller ratio. The blue border shows the drawing. The measurements above use the unrounded fit. Choose Fit in your print dialog to avoid rounding up.');
  fitDiagram(s);
  primary('Check type size',()=>{$('typeFactor').value='fit';navigate('type')});
}
function scaleResult(){
  const den=val('den')==='other'?number('ratio'):+val('den');
  const length=number('length'),from=val('from'),to=val('to'),f=printFactor('scale');
  const r=scale(den,length,from,to,f,reverse),out=fmt(r.length,4);
  const real=reverse?`${out} ${to}`:`${fmt(length,4)} ${from}`;
  const paper=reverse?`${fmt(length,4)} ${from}`:`${out} ${to}`;
  const ratio='1:'+fmt(r.ratio,4);
  answer(reverse?'Real length':'Length on paper',out,to,`${real} in the building measures ${paper} on the drawing at the selected print size.`,'Scale reference',[
      ['Original ratio','1:'+fmt(den)],['Print at',fmt(f*100)+'%'],['Printed ratio',ratio],
      ['in','ft'].includes(reverse?from:to)?['1 in represents',fmt(r.ratio/12,4)+' ft']:['1 cm represents',fmt(r.ratio/100,4)+' m']],
    'A scale of 1:50 represents 50 units in the building with one unit on paper. Divide the original denominator by the print factor to get the printed ratio. Use decimal lengths, so 8 feet 6 inches is 8.5 ft. The section is an illustration.');
  illustration(`<text x="280" y="52" fill="#233b68" text-anchor="middle" font-family="Newsreader" font-size="27">${real} in the building</text>
     ${drawing(14,75,532,190)}
     <path d="M167 224V300 M368 224V300" stroke="#a6b3c9" stroke-dasharray="3 3"/>
     ${dim(167,368,297,paper)}
     <text fill="#5c6983" x="267" y="330" font-size="14" text-anchor="middle">On the print</text>`,
     'Pavilion span',ratio);
  primary('Reverse direction',flip);
}
function imageResult(){
  const width=number('px'),height=number('py'),unit=val('imageUnit'),target=number('targetPpi'),f=printFactor('image');
  const r=pixels(width,height,number('placed'),unit,target,f);
  const max=fmt(r.max,3)+' '+unit;
  const pass=r.ppi+1e-9>=target;
  answer('Printed resolution',fmt(r.ppi),'ppi',`This ${pass?'meets':'falls below'} your ${fmt(target)} ppi target. At that target, the image can print up to ${max} wide.`,'Image details',[
    ['Final image size',pair(r.w,r.h,unit)],['Width limit at target',max],['Pixels needed',pair(r.needW,r.needH,'px')],['At original size',fmt(r.ppi*f)+' ppi']],
    'Divide the pixel width by the final printed width in inches. A larger print spreads the same pixels farther apart. Pixel requirements round up. This diagram shows proportions only. Check your image quality in the original file.');
  const z=Math.min(450/width,276/height),w=z*width,h=z*height,x=296-w/2,y=202-h/2;
  illustration(`${dim(x,x+w,y-17,fmt(r.w)+' '+unit)}
    ${dim(-h/2,h/2,0,fmt(r.h)+' '+unit,`translate(${x-16} 202) rotate(-90)`)}
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="white" stroke="#263d6e"/>
    ${drawing(x+w*.045,y+h*.06,w*.91,h*.88)}
    <path d="M${x} ${y}l${w} ${h}M${x} ${y+h}l${w} ${-h}" stroke="#7894c5" opacity=".65" stroke-dasharray="4 4"/>`,
    pair(width,height,'px'),'Proportions only');
  primary('Check paper fit',()=>navigate('sheet'));
}
function typeResult(){
  const pt=number('labelSize'),target=number('targetPt'),f=printFactor('type');
  const r=type(pt,target,f),a=fmt(r.final,3);
  const minimum=fmt(r.source,1)+' pt';
  answer('Printed label size',a,'pt',r.final+1e-10<target?
   `To reach ${fmt(target)} pt in print, increase the original label to at least ${minimum}.`:
   `This meets your ${fmt(target)} pt target. Check a printed sample to judge readability from the pinup wall.`,
    'Type details',[['Original size',fmt(pt)+' pt'],['Print at',fmt(100*f)+'%'],['Minimum original',minimum],['Printed em height',fmt(r.mm,3)+' mm']],
    'Multiply the label size by the print factor. To work backward, divide the desired printed size by that factor. Minimum original size rounds up to the next tenth of a point. The em height is a font measurement. Visible letters vary by typeface.');
  const m=46/Math.max(f,1);
  function sample(y,size,label){
    return `<text x="30" y="${y-82}" font-size="15" fill="#415888">${label}</text>
    <path d="M30 ${y}H530M30 ${y-size*.72}H530" stroke="#b3c5e5" stroke-dasharray="4 3"/>
    <text x="30" y="${y}" font-size="${size}" font-family="Newsreader,serif" fill="#1b2a43">Reed Bank Pavilion</text>`;
  }
  illustration(sample(137,m,'Original · '+fmt(pt)+' pt')+sample(307,m*f,'In print · '+a+' pt'),'Relative size','Screen preview');
  const canIncrease=r.final+1e-10<target && r.source<=10000;
  primary(canIncrease?'Use minimum size':'Back to sheet fit',()=>{
    if(canIncrease){$('labelSize').value=r.source;render()}else navigate('sheet');
  });
}
