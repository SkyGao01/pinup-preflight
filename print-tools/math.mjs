// Dimensions are physical lengths. Keep full precision until formatting a result.
export const formats={
  'ARCH D':[36,24,'in'],'ARCH E':[48,36,'in'],'ARCH E1':[42,30,'in'],
  'ARCH C':[24,18,'in'],'ARCH B':[18,12,'in'],'ANSI D':[34,22,'in'],
  Tabloid:[17,11,'in'],Letter:[11,8.5,'in'],
  A0:[1189,841,'mm'],A1:[841,594,'mm'],A2:[594,420,'mm'],A3:[420,297,'mm'],A4:[297,210,'mm']
};
const units={mm:1,cm:10,m:1000,in:25.4,ft:304.8};
function positive(...values){
  if(values.some(v=>!Number.isFinite(v)||v<=0))throw RangeError('Enter a positive number in each field.');
}
export function convert(value,from,to){
  positive(units[from],units[to]);
  if(!Number.isFinite(value))throw RangeError('Enter a valid length.');
  return from===to?value:value*units[from]/units[to];
}
export function ceilTo(value,precision=0){
  const n=value*10**precision;
  return Math.ceil(n-Number.EPSILON*Math.abs(n)*4)/10**precision;
}
export function sheet([a,b,u],[c,d,v],margin){
  positive(a,b,c,d);
  const w=Math.max(c,d),h=Math.min(c,d);
  if(!Number.isFinite(margin)||margin<0||2*margin>=h)throw RangeError('The margin must leave printable space on both axes.');
  const sw=convert(Math.max(a,b),u,v),sh=convert(Math.min(a,b),u,v);
  const iw=w-2*margin,ih=h-2*margin;
  const factor=Math.min(iw/sw,ih/sh),x=sw*factor,y=sh*factor;
  positive(factor,x,y);
  return {w,h,v,iw,ih,x,y,factor,margin,gapX:Math.max(0,(w-x)/2),gapY:Math.max(0,(h-y)/2),
    halfX:sw/2,halfY:sh/2,halfOK:factor>=.5-1e-12};
}
export function scale(denominator,length,from,to,factor,reverse){
  positive(denominator,length,factor);
  const ratio=denominator/factor;
  return {ratio,length:convert(length,from,to)*(reverse?ratio:1/ratio)};
}
export function pixels(px,py,width,unit,target,factor){
  positive(px,py,width,target,factor);
  if(!Number.isSafeInteger(px)||!Number.isSafeInteger(py))throw RangeError('Pixel dimensions must be whole numbers.');
  const w=width*factor,h=w*py/px,inch=convert(w,unit,'in');
  return {w,h,ppi:px/inch,max:convert(px/target,'in',unit),needW:ceilTo(inch*target),needH:ceilTo(inch*target*py/px)};
}
export function type(size,target,factor){
  positive(size,target,factor);
  const final=size*factor;
  return {final,mm:final*25.4/72,source:ceilTo(target/factor,1)};
}
