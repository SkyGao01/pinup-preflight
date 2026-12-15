import test from 'node:test';
import assert from 'node:assert/strict';
import {sheet, scale, pixels, type, convert, formats, ceilTo} from '../print-tools/math.mjs';
import {checkPage} from '../src/check.mjs';
const eq=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' vs '+expected);
const d=[36,24,'in'],tab=[17,11,'in'];
test('Tabloid loses half scale. ARCH B preserves it without margins',()=>{
  let s=sheet(d,tab,0);
  eq(s.factor,11/24);eq(s.x,16.5);eq(s.y,11);eq(s.gapX,.25);eq(s.gapY,0);
  eq(s.halfX,18);eq(s.halfY,12);assert.ok(!s.halfOK);
  eq(sheet(d,[18,12,'in'],0).factor,.5);
  eq(sheet(d,tab,.25).factor,.4375);eq(sheet(d,d,.25).factor,23.5/24);
});
test('physical ISO rounding matters at half size',()=>{
  const a=sheet(formats.A1,formats.A3,0);
  eq(a.factor,420/841);eq(a.halfX,420.5);eq(a.halfY,297);assert.ok(!a.halfOK);
  eq(sheet(formats.A1,formats.A3,5).factor,287/594);
});
test('portrait input, mixed units, and enlargement',()=>{
  eq(sheet([24,36,'in'],tab,0).factor,11/24);
  eq(sheet(d,[11,17,'in'],0).factor,11/24);
  eq(sheet([304.8,457.2,'mm'],d,0).factor,2);
  eq(sheet([18,12,'in'],[914.4,609.6,'mm'],0).factor,2);
});
test('all preset combinations match the published PDF engine with and without margins',()=>{
  for(const [w,h,u] of Object.values(formats)) for(const [tw,th,tu] of Object.values(formats)) for(const m of [0,.25]){
    const pts=(dim,unit)=>convert(dim,unit,'in')*72;
    const f=checkPage({width:pts(w,u),height:pts(h,u),minPt:12,textCount:1},
      {width:pts(tw,tu),height:pts(th,tu),margin:pts(m,tu),minPt:9});
    eq(sheet([w,h,u],[tw,th,tu],m).factor,f.fit);
  }
});
test('drawing scale works in both directions and uses the print factor',()=>{
  const result=scale(48,24,'ft','in',1,false);
  eq(result.length,6);eq(result.ratio,48);
  eq(scale(48,6,'in','ft',1,true).length,24);
  eq(scale(100,4.8,'m','mm',1,false).length,48);
  eq(scale(100,24,'mm','m',.5,true).length,4.8);
  eq(scale(48,24,'ft','in',11/24,false).ratio,1152/11);
});
test('print resolution changes with placed width, output units and enlargement',()=>{
  const a=pixels(3600,2400,24,'in',150,1);
  eq(a.ppi,150);eq(a.h,16);eq(a.max,24);eq(a.needW,3600);eq(a.needH,2400);
  eq(pixels(720,480,254,'mm',150,2).ppi,36);
  eq(pixels(601,400,4.01,'in',150,1).needW,602);
  eq(pixels(1600,1200,10,'in',150,.5).ppi,320);
});
test('type calculations always use the unrounded factor',()=>{
  const t=type(12,9,11/24);
  eq(t.final,5.5);eq(t.source,19.7);eq(t.mm,5.5*25.4/72);
  assert.equal(type(12,9,.5).source,18);assert.equal(ceilTo(9.000000000000002,1),9);
  assert.equal(type(12,9,420/841).source,18.1);
});
test('invalid dimensions or target values never return an estimate',()=>{
  for (const bad of [0,-4,NaN,Infinity]) for(const fn of [
      ()=>sheet([bad,3,'mm'],d,0),()=>scale(48,1,'ft','in',bad,true),
      ()=>scale(bad,1,'ft','in',1,true),()=>pixels(200,300,5,'in',bad,1),()=>type(12,bad,1)])assert.throws(fn);
  for(const m of [5.5,6,-1,NaN])assert.throws(()=>sheet(d,tab,m));
  assert.throws(()=>pixels(1.4,40,2,'in',90,1));assert.throws(()=>convert(1,'in','bad'));
});
