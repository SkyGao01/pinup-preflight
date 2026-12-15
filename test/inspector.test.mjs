import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locateType, pageChecks, focusRows } from '../src/check.mjs';
import { sheetCenter, sheetFrame, visibleTile } from '../src/viewer.mjs';

const view = {width:400,height:300,convertToViewportPoint:(x,y)=>[x,300-y]};
const target = {width:400,height:300,minPt:9,minPpi:150};
const page = {
  width:400,height:300,minPt:12,textCount:2,typeAreas:[],
  fonts:{embedded:['A'],missing:[],unknown:[],incomplete:false},
  images:{items:[],count:0,incomplete:false}
};
test('a resize preserves the point under the center of the old zoomed viewport',()=>{
  const frame={width:2400,height:1600};
  const [x,y]=sheetCenter(frame,800,600,1400,100);
  assert.deepEqual([x,y],[.75,.25]);
  assert.deepEqual(sheetCenter({width:360,height:240},390,844,0,0),[.5,.5]);
  const resized=sheetFrame(frame,390,844,32);
  assert.deepEqual(sheetCenter(resized,390,844,x*resized.width-195,y*resized.height-422),[x,y]);
});
const label = (size,x=100,y=100)=>({transform:[size,0,0,size,x,y],str:"Label",width:25});

test('label positions follow the rotated crop and clip against page edges',()=>{
  const first=locateType([label(12),label(6,390),label(7,-90)],view,1);
  assert.deepEqual(first.typeAreas.map(a=>a.pt),[6,12]);
  const [x,y,w,h]=first.typeAreas[0].box;
  assert.equal(x,.975);
  assert.equal(x+w,1);
  assert.ok(y>.64 && y<.66 && h>.02);
  const rotated={width:300,height:400,convertToViewportPoint:(x,y)=>[y,x]};
  const [m]=locateType([label(6)],rotated,2).typeAreas;
  assert.equal(m.pt,12);
  assert.equal(m.box[1],.25);
  assert.equal(m.box[3],.0625);
});

test('flags update at the exact type and PPI thresholds',()=>{
  const issues = {...page, minPt:6, ...locateType([label(6)],view,1),
    images:{items:[{ppi:72,box:[0,.2,1,.4]}],count:1,incomplete:false}};
  const initial=pageChecks(issues,target);
  assert.equal(initial.state,'Small type · Low PPI');
  assert.equal(initial.marks.length,2);
  const revised=pageChecks(issues,{...target,minPpi:72,minPt:6});
  assert.equal(revised.review,false);
  assert.equal(revised.marks.length,0);
  assert.equal(revised.ppi,72);
});

test('the overlay keeps a worst-case sample of both label and image issues',()=>{
  const crowded=locateType([...Array(250).fill(label(7)),label(5)],view,1);
  assert.equal(crowded.typeAreas.length,100);
  assert.equal(crowded.typeAreas[0].pt,5);
  const images={items:Array(80).fill({ppi:60,box:[0,0,.1,.1]}),count:80,incomplete:false};
  const {marks}=pageChecks({...page,minPt:5,...crowded,images},target);
  assert.equal(marks.length,100);
  assert.equal(marks.filter(m=>m.ppi).length,50);
});

test('unknown scans and missing fonts result in review even for matching sizes',()=>{
  assert.equal(pageChecks(page,target).review,false);
  assert.equal(pageChecks({...page,fonts:{...page.fonts,missing:['B']}},target).state,'Unembedded font');
  assert.equal(pageChecks({...page,fonts:{...page.fonts,incomplete:true},
    images:{...page.images,incomplete:true}},target).state,'Check images · Check fonts');
});

test('the inspector bounds the drawing buffer even at maximum zoom and high pixel density',()=>{
  const frame=sheetFrame(page,1800,1200,32);
  assert.ok(frame.width>30000);
  const tile=visibleTile(frame,10020,8020,1800,1200,3);
  assert.ok(tile.x<=10020 && tile.x+tile.w>=11820);
  assert.ok(tile.y<=8020 && tile.y+tile.h>=9220);
  assert.ok(tile.w*tile.h*tile.ratio**2<=4800001);
  assert.ok(tile.w*tile.ratio<=4096);
  const fit=sheetFrame(page,360,500,1);
  assert.ok(fit.width<=360 && fit.height<=500);
});

test('issue filters keep sheet numbers and focus the right marks without changing the report',()=>{
  const rows = [
    {index:0,issues:[],review:false,marks:[]},
    {index:1,issues:['Small type'],review:true,marks:[{pt:6}]},
    {index:7,issues:['Low PPI','Small type'],review:true,marks:[{pt:7},{ppi:72}]},
    {index:10,issues:[],review:true,marks:[],revision:{unverified:['Low PPI']}}
  ];
  const images = focusRows(rows,'Low PPI');
  assert.deepEqual(images.map(r=>r.index),[7]);
  assert.deepEqual(images[0].marks,[{ppi:72}]);
  assert.equal(images[0].focusIssue,true);
  assert.deepEqual(focusRows(rows,'Small type').map(r=>r.marks),[[{pt:6}],[{pt:7}]]);
  assert.deepEqual(focusRows(rows,'manual').map(r=>r.index),[10]);
  assert.equal(focusRows(rows,'flagged').length,3);
  assert.deepEqual(focusRows(rows,'Check images'),[]);
  assert.strictEqual(focusRows(rows,'all'),rows);
  assert.equal(rows[2].marks.length,2);
});
