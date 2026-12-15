// Test the app's file lifecycle with simulated controls. The PDF fixtures
// and parser integration are covered separately in sample.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as checks from "../src/check.mjs";

function setup() {
  const fields = {};
  function control(value="") {
    return {
      value, hidden:false, textContent:"", validity:{valid:true}, children:[],
      classList:{toggle(){},remove(){}}, add(){}, focus(){}, attributes:{},
      setAttribute(k,v){this.attributes[k]=v;},
      get valueAsNumber(){return Number(this.value);},
      append(...nodes){this.children.push(...nodes);},
      replaceChildren(...nodes){this.children=nodes;}
    };
  }
  const read = file=>readFileSync(new URL("../src/"+file,import.meta.url),"utf8");
  for (const [tag,id] of read("index.html").matchAll(/<[^>]+\bid="([^"]+)"[^>]*>/g)) {
    fields[id]=control(tag.match(/value="([^"]+)"/)?.[1]);
    fields[id].hidden=tag.includes("hidden");
  }
  fields.paper.value="0";
  fields.units.value="in";
  const document = {getElementById:id=>fields[id], createElement:()=>control()};
  const fixture = {
    width:2592,height:1728,minPt:12,textCount:1,typeAreas:[],
    fonts:{embedded:["A"],missing:[],unknown:[],incomplete:false},
    images:{items:[],count:0,incomplete:false}
  };
  const context={...checks,document,Option:class {},AbortController,fixture};
  const app=runInNewContext(read("app.mjs") + `
    pages=[fixture];
    name="previous.pdf";
    showSet();
    ({run, rows:()=>activeRows})
  `,context);
  const drop=files=>document.ondrop({preventDefault(){},dataTransfer:{files}});
  return {fields,app,drop};
}

test("the paper diagram matches printable proportions and hides for invalid settings",()=>{
  const {fields}=setup();
  const box=field=>field.attributes.d.match(/-?[\d.]+/g).map(Number);
  assert.deepEqual(box(fields.sheetOutline),[-27,-18,27,18,-27]);
  assert.deepEqual(box(fields.printArea),box(fields.sheetOutline));
  fields.margin.value="2";
  fields.settings.oninput();
  assert.deepEqual(box(fields.printArea),[-24,-15,24,15,-24]);
  fields.paper.value="custom";
  fields.width.value="12";
  fields.height.value="24";
  fields.margin.value="0";
  fields.settings.oninput();
  assert.deepEqual(box(fields.sheetOutline),[-9,-18,9,18,-9]);
  fields.margin.value="6";
  fields.settings.oninput();
  assert.equal(fields.paperMap.hidden,true);
  fields.defaults.onclick();
  assert.equal(fields.paperMap.hidden,false);
  assert.deepEqual(box(fields.printArea),[-27,-18,27,18,-27]);
});

test("non-file drag and drop keeps the current set",()=>{
  const {fields,drop}=setup();
  drop([]);
  assert.equal(fields.filename.textContent,"previous.pdf");
  assert.equal(fields.results.hidden,false);
  assert.equal(fields.recovery.hidden,true);
});

test("rejected replacements hide old results and block exports until restored", async ()=>{
  const {fields,app,drop}=setup();
  fields.filter.value="flagged";
  drop([{},{}]);
  assert.ok(fields.results.hidden && fields.save.disabled && fields.savepdf.disabled);
  assert.equal(fields.filename.textContent,"");
  assert.equal(app.rows().length,0);
  assert.ok(!fields.recovery.hidden);
  fields.resume.onclick();
  assert.equal(fields.filter.value,"flagged");
  assert.equal(fields.filename.textContent,"previous.pdf");
  assert.equal(fields.save.disabled,false);
  await app.run({size:251*1024*1024});
  assert.ok(fields.results.hidden && !fields.recovery.hidden);
  fields.discard.onclick();
  assert.ok(fields.recovery.hidden && fields.results.hidden);
  assert.equal(fields.held.textContent,"");
  assert.equal(app.rows().length,0);
});

test("a stopped revision keeps the original, while stopping a replacement offers recovery",async ()=>{
  const {fields,app}=setup();
  for (const compare of [true,false]) {
    let finish;
    const active=app.run({size:32,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})},compare);
    assert.equal(fields.cancel.hidden,false);
    assert.ok(fields.savepdf.disabled);
    fields.cancel.onclick();
    finish(new ArrayBuffer(0));
    await active;
    assert.match(fields.status.textContent,/stopped/);
    assert.ok(fields.cancel.hidden && fields.progress.hidden);
    assert.equal(fields.recovery.hidden,compare);
    if (!compare) fields.resume.onclick();
    assert.equal(fields.filename.textContent,"previous.pdf");
    assert.equal(fields.savepdf.disabled,false);
  }
});
