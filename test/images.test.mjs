import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspectImages } from '../src/images.mjs';

// Simulated PDF.js operator lists use the same names as the runtime OPS enum.
const ops = {
  save:10, restore:11, transform:12, setFillColorN:55,
  paintFormXObjectBegin:74, paintFormXObjectEnd:75, beginGroup:76, endGroup:77,
  beginAnnotation:80, endAnnotation:81, paintImageMaskXObject:83,
  paintImageXObject:85, paintInlineImageXObject:86,
  paintInlineImageXObjectGroup:87, paintImageXObjectRepeat:88
};
const view = { width:576, height:288, transform:[1,0,0,-1,0,288] };
const read = (steps, viewport=view, unit=1, resolve) => inspectImages({
  fnArray:steps.map(([op])=>ops[op]), argsArray:steps.map(([,args])=>args)
},ops,viewport,unit,resolve);
const place = (...values) => ['transform',values];
const image = ['paintImageXObject',['img',300,300]];

test('image PPI uses placed size and the lower resolution axis, preserving state across forms', () => {
  const steps = [
    place(72,0,0,72,0,0), ['save'], place(2,0,0,1,1,0), image, ['restore'],
    ['beginGroup',[{matrix:[3,0,0,1,2,1]}]],
    ['paintFormXObjectBegin',[new Float32Array([3,0,0,1,2,1])]], image,
    ['paintFormXObjectEnd'], ['endGroup'], image
  ];
  const result = read(steps);
  assert.equal(result.incomplete,false);
  assert.deepEqual(result.items.map(i=>Math.round(i.ppi)),[150,100,300]);
  assert.deepEqual(result.items.map(i=>i.box),[[.125,.75,.25,.25],[.25,.5,.375,.25],[0,.75,.125,.25]]);
});

test('rotation, crop and user units affect positions without double scaling PPI', () => {
  const rotated = {width:576,height:1152,transform:[0,2,2,0,-40,-20]};
  const result = read([place(0,72,-72,0,82,20),image],rotated,2);
  assert.equal(result.items[0].ppi,150);
  assert.deepEqual(result.items[0].box,[0,0,.25,.125]);
  const clipped = read([place(-72,0,0,72,36,-36),image]);
  assert.deepEqual(clipped.items,[{ppi:300,box:[0,.875,.0625,.125]}]);
  assert.deepEqual(read([place(72,0,0,72,576,0),image]).items,[]);
});

test('inline paints including packed tiles use the individual image dimensions', () => {
  const result = read([
    place(72,0,0,72,0,0),
    ['paintInlineImageXObject',[{width:120,height:240}]],
    ['paintInlineImageXObjectGroup',[{width:450,height:900},[
      {transform:[1,0,0,1,2,0],w:150,h:300},
      {transform:[1,0,0,2,3,0],w:300,h:180}
    ]]]
  ]);
  assert.deepEqual(result.items.map(i=>i.ppi),[120,150,90]);
  assert.deepEqual(result.items[2].box,[.375,.5,.125,.5]);
});

test('repeated images use the original dimensions or a resolved object, never inventing them', () => {
  const repeat = ['paintImageXObjectRepeat',['img',72,72,new Float32Array([0,0,72,72])]];
  const known = read([repeat,place(72,0,0,72,0,0),image]);
  assert.deepEqual(known.items.map(i=>i.ppi),[300,300,300]);
  assert.deepEqual(known.items[1].box,[.125,.5,.125,.25]);
  const resolved = read([repeat],view,1,id=>id==='img' && {width:150,height:200});
  assert.deepEqual(resolved.items.map(i=>i.ppi),[150,150]);
  assert.deepEqual(read([repeat]),{items:[],incomplete:true});
});

test('stencil masks, soft mask data and annotation appearances do not count as artwork', () => {
  const result = read([
    ['paintImageMaskXObject',[{width:1,height:1}]],
    ['beginGroup',[{smask:{}}]], image, ['endGroup'],
    ['beginAnnotation'],image,['endAnnotation']
  ]);
  assert.deepEqual(result,{items:[],incomplete:false});
});

test('malformed geometry, unresolved patterns and excessive placements flag incomplete analysis', () => {
  assert.equal(inspectImages({fnArray:[999],argsArray:[null]},ops,view).incomplete,true);
  const skewed = read([place(72,0,72,72,0,0),image]);
  assert.ok(Math.abs(skewed.items[0].ppi - 600/(1+Math.sqrt(5))) < 1e-6);
  assert.equal(read([place(NaN,0,0,1,0,0),image]).incomplete,true);
  assert.equal(read([place(1,1,1,1,0,0),image]).incomplete,true);
  assert.equal(read([['restore'],image]).incomplete,true);
  assert.equal(read([['setFillColorN',['TilingPattern']]]).incomplete,true);
  const many = read([['paintImageXObjectRepeat',['img',1,1,new Float32Array(10000)]],image]);
  assert.equal(many.incomplete,true);
  assert.ok(many.items.length>0 && many.items.length<5000);
});
