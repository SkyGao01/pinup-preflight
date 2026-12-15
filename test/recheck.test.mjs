import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPage, pageChecks, snapshotPage, compareIssues } from '../src/check.mjs';

const target = {width:1728, height:2592, minPt:9, minPpi:150};
const board = {
  width:2592, height:1728, textCount:12, minPt:11, typeAreas:[],
  fonts:{embedded:['A','B'], missing:[], unknown:[], incomplete:false},
  images:{items:[{ppi:300}], count:1, incomplete:false}
};
const flagged = {
  ...board, minPt:6, typeAreas:[{pt:6,box:[.3,.7,.1,.2]}],
  fonts:{embedded:['A'], missing:['B'], unknown:[], incomplete:false},
  images:{items:[{ppi:72,box:[.1,.1,.4,.4]}], count:1, incomplete:false}
};
const previous = pageChecks(snapshotPage(flagged),target);

test('margin changes fit and edge warnings but preserves the actual sheet size', () => {
  const job = {...target,margin:18}; // One quarter inch on all sides.
  const result = pageChecks(board, job);
  assert.equal(result.sizeOK,true);
  assert.equal(result.fit,(1728-36)/1728);
  assert.equal(result.fittedPt,11*result.fit);
  assert.deepEqual(result.crop,{x:18/2592,y:18/1728});
  assert.deepEqual(result.issues,['Check edges']);
  assert.equal(result.review,true);
  const rotated = pageChecks({...board,width:1728,height:2592},job);
  assert.deepEqual(rotated.crop,{x:result.crop.y,y:result.crop.x});
  assert.equal(rotated.fit,result.fit);
  assert.deepEqual(checkPage(board,target),checkPage(board,{...target,margin:0}));
  assert.deepEqual(pageChecks(board,target).issues,[]);
});

test('centered clipping respects the oriented paper, oversize pages and one-point tolerance', () => {
  const job = {width:576,height:792,minPt:10,minPpi:150,margin:18};
  const snug = pageChecks({...board,width:757,height:541},job);
  assert.deepEqual(snug.crop,{x:0,y:0});
  assert.deepEqual(snug.issues,['Size mismatch']);
  const wide = pageChecks({...board,width:792,height:530},job);
  assert.deepEqual(wide.crop,{x:18/792,y:0});
  assert.deepEqual(wide.issues,['Size mismatch','Check edges']);
  const tall = pageChecks({...board,width:530,height:792},job);
  assert.deepEqual(tall.crop,{x:0,y:18/792});
  const cropped = pageChecks(board,{...job,margin:0});
  assert.deepEqual(cropped.issues,['Size mismatch']);
  assert.deepEqual(cropped.crop,{x:(2592-792)/2592/2,y:(1728-576)/1728/2});
  const tiny = pageChecks(board,{...job,margin:287.99});
  assert.ok(tiny.crop.y>.49 && tiny.crop.y<.5);
});

test('invalid margins cannot make fit negative, non-numeric or empty', () => {
  for (const margin of [-1,null,'1',Infinity,NaN,864,1296]) {
    assert.throws(()=>checkPage(board,{...target,margin}),RangeError);
    assert.throws(()=>pageChecks(board,{...target,margin}),RangeError);
  }
});

test('snapshots retain only measurements and can be checked under changed thresholds', () => {
  const old = {...flagged,name:'plan.pdf',example:'Private label',preview:'data:image/png;base64,...'};
  const snap = snapshotPage(old);
  assert.ok(Object.values(snap).every(v => v === null || typeof v === 'number' || typeof v === 'boolean'));
  const restored = JSON.parse(JSON.stringify(snap));
  for (const job of [target,{...target,margin:10,minPpi:70,minPt:6}]) {
    const live = pageChecks(old,job);
    const saved = pageChecks(restored,job);
    assert.deepEqual(saved.issues,live.issues);
    assert.deepEqual(saved.crop,live.crop);
    assert.equal(saved.ppi,live.ppi);
    assert.deepEqual(saved.marks,[]);
  }
  assert.deepEqual(previous.issues,['Small type','Low PPI','Unembedded font']);
});

test('compare the same sheet by category even when the geometry changes', () => {
  const revision = pageChecks({...board,width:1296,height:864,minPt:7},target);
  assert.deepEqual(compareIssues(previous,revision),{
    added:['Size mismatch'],resolved:['Low PPI','Unembedded font'],remaining:['Small type'],unverified:[]
  });
  assert.deepEqual(compareIssues(previous,pageChecks(board,target)),{
    added:[],resolved:previous.issues,remaining:[],unverified:[]
  });
});

test('a surviving high-resolution logo and embedded font cannot certify disappeared resources', () => {
  const original = {...flagged,images:{items:[{ppi:72},{ppi:300}],count:2,incomplete:false}};
  const before = pageChecks(snapshotPage(original),target);
  const fewer = {...board,fonts:{...board.fonts,embedded:['A']}};
  const after = pageChecks(fewer,target);
  assert.equal(after.ppi,300);
  assert.equal(after.imageCount,1);
  assert.equal(after.embeddedCount,1);
  assert.deepEqual(compareIssues(before,after),{
    added:[],resolved:['Small type'],remaining:[],unverified:['Low PPI','Unembedded font']
  });
  // A category still failing stays flagged even when a placement was removed.
  const stillLow = pageChecks({...fewer,images:flagged.images},target);
  assert.deepEqual(compareIssues(before,stillLow),{
    added:[],resolved:['Small type'],remaining:['Low PPI'],unverified:['Unembedded font']
  });
});

test('missing measurements cannot turn a known issue into a confirmed fix', () => {
  const unknown = pageChecks({
    ...board,textCount:0,minPt:null,
    images:{items:[],count:1,incomplete:false},
    fonts:{...board.fonts,unknown:['C']}
  },target);
  assert.equal(unknown.imageIncomplete,true);
  assert.deepEqual(compareIssues(previous,unknown),{
    added:['Check type','Check images','Check fonts'],resolved:[],remaining:[],unverified:previous.issues
  });
  const partial = pageChecks({...board, images:{...board.images,incomplete:true}},target);
  assert.deepEqual(compareIssues(previous,partial).unverified,['Low PPI']);
  const vector = pageChecks({
    ...board,images:{items:[],count:0,incomplete:false},fonts:{...board.fonts,embedded:[]}
  },target);
  assert.equal(vector.ppi,null);
  assert.equal(vector.imageIncomplete,false);
  assert.deepEqual(compareIssues(previous,vector),{
    added:[],resolved:['Small type'],remaining:[],unverified:['Low PPI','Unembedded font']
  });
});
