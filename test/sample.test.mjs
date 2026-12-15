import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { summarizeType, scaledTextReader, locateType, checkPage, pageChecks, snapshotPage, compareIssues } from '../src/check.mjs';
import { inspectImages } from '../src/images.mjs';
import { inspectResources } from '../src/fonts.mjs';

const require = createRequire(import.meta.url);
const lib = require('pdf-lib');
const { PDFDocument, PDFName, PDFNumber, degrees } = lib;
// PDF.js allocates a drawing matrix at import even in a parser-only test.
// No rendering methods are needed when optional native canvas is omitted.
globalThis.DOMMatrix ??= class {};
const pdfjs = await import(pathToFileURL(require.resolve('pdfjs-dist/legacy/build/pdf.mjs')).href);
const sample = readFileSync(new URL('../example/pinup.pdf',import.meta.url));

async function openSet(t, bytes) {
  // PDF.js may transfer the input buffer to its worker. Keep the fixture intact.
  const task = pdfjs.getDocument({
    data:new Uint8Array(bytes), isEvalSupported:false, useWasm:false,
    useWorkerFetch:false, useSystemFonts:true, enableXfa:false, maxImageSize:16000000
  });
  t.after(() => task.destroy());
  return task.promise;
}

async function analyze(page) {
  const view = page.getViewport({scale:1});
  const {items} = await page.getTextContent();
  const ops = await page.getOperatorList({annotationMode:pdfjs.AnnotationMode.DISABLE});
  const images = inspectImages(ops,pdfjs.OPS,view,page.userUnit,undefined,scaledTextReader(items));
  return {
    width:view.width, height:view.height,
    ...summarizeType(items,page.userUnit), ...locateType(items,view,page.userUnit), images
  };
}

test('the sample flags the half-size elevation, raster placement and 6 pt section label', async t => {
  const pdf = await openSet(t,sample);
  assert.equal(pdf.numPages,3);
  const sheets = [];
  for (let i=1; i<=pdf.numPages; i++) sheets.push(await analyze(await pdf.getPage(i)));
  assert.deepEqual(sheets.map(p => [p.width,p.height,p.minPt]),[
    [2592,1728,21], [1296,864,11.5], [2592,1728,6]
  ]);
  const target = {width:36*72,height:24*72,minPt:9};
  assert.deepEqual(sheets.map(p => checkPage(p,target)),[
    {sizeOK:true, typeOK:true, fit:1, fittedPt:21},
    {sizeOK:false, typeOK:true, fit:2, fittedPt:23},
    {sizeOK:true, typeOK:false, fit:1, fittedPt:6}
  ]);
  assert.deepEqual(sheets.map(p => p.images.items.length),[0,1,0]);
  assert.ok(sheets.every(p => !p.images.incomplete));
  const raster = sheets[1].images.items[0];
  assert.equal(raster.ppi,72);
  // The elevation is 1,296 by 570 pixels placed 168 points from the top.
  assert.deepEqual(raster.box,[0,168/864,1,570/864]);
});

test('rotating and cropping the sample clips its marker while UserUnit changes effective PPI', async t => {
  const source = await PDFDocument.load(sample);
  const page = source.getPage(1);
  page.setCropBox(90,90,864,648);
  page.setRotation(degrees(90));
  page.node.set(PDFName.of('UserUnit'),PDFNumber.of(2));
  const pdf = await openSet(t,await source.save());
  const sheet = await analyze(await pdf.getPage(2));
  assert.deepEqual([sheet.width,sheet.height],[1296,1728]);
  assert.equal(sheet.images.incomplete,false);
  assert.equal(sheet.images.items.length,1);
  const raster = sheet.images.items[0];
  assert.equal(raster.ppi,36);
  const expected = [36/648,0,570/648,1];
  expected.forEach((value,i) => assert.ok(Math.abs(raster.box[i]-value)<1e-9));
});

async function readRevision(t, bytes) {
  const pdf = await openSet(t,bytes);
  const resources = await PDFDocument.load(bytes,{updateMetadata:false});
  assert.equal(resources.getPageCount(),pdf.numPages);
  const sheets = [];
  for (let i=0; i<pdf.numPages; i++) {
    const sheet = await analyze(await pdf.getPage(i+1));
    const {fonts,imageUnknown} = inspectResources(resources.getPage(i),lib);
    sheet.images.items.sort((a,b) => a.ppi-b.ppi);
    sheet.images.incomplete ||= imageUnknown;
    sheets.push({...sheet,fonts});
  }
  return sheets;
}

test('the revised sample resolves three issues and requires visual confirmation of the replaced raster', async t => {
  const before = (await readRevision(t,sample)).map(snapshotPage);
  const after = await readRevision(t,readFileSync(new URL('../example/revised.pdf',import.meta.url)));
  assert.equal(before.length,3);
  assert.equal(after.length,3);
  const target = {width:36*72,height:24*72,minPt:9,minPpi:150};
  const changes = (settings) => after.map((sheet,i) =>
    compareIssues(pageChecks(before[i],settings),pageChecks(sheet,settings)));
  const initial = changes(target);
  assert.deepEqual(initial.flatMap(c => c.resolved),['Size mismatch','Small type','Unembedded font']);
  assert.deepEqual(initial.map(c => c.unverified),[[],['Low PPI'],[]]);
  assert.deepEqual(initial.flatMap(c => c.added),[]);
  assert.deepEqual(initial.flatMap(c => c.remaining),[]);
  assert.ok(after.every(sheet => !pageChecks(sheet,target).review));

  // Re-evaluate both revisions at the new limits, without storing prior labels.
  const relaxed = changes({...target,minPt:6,minPpi:72});
  assert.deepEqual(relaxed.flatMap(c => c.resolved),['Size mismatch','Unembedded font']);
  assert.deepEqual(relaxed.flatMap(c => c.unverified),[]);
  const strict = changes({...target,minPt:12});
  assert.deepEqual(strict.map(c => c.remaining),[[],[],['Small type']]);

  // A quarter-inch margin now affects the full-size elevation on sheet two.
  const job = {...target,margin:18};
  assert.deepEqual(changes(job).map(c => c.added),[[],['Check edges'],[]]);
  assert.deepEqual(pageChecks(before[1],job).crop,{x:0,y:0});
  const full = pageChecks(after[1],job);
  assert.deepEqual(full.crop,{x:18/2592,y:18/1728});
  assert.equal(full.fit,1692/1728);
});

async function withLabel(t,instructions) {
  const source=await PDFDocument.load(sample);
  const page=source.getPage(0);
  const stream=source.context.flateStream("q "+instructions+" Q");
  page.node.addContentStream(source.context.register(stream));
  const pdf=await openSet(t,await source.save());
  return analyze(await pdf.getPage(1));
}

test('a small suffix inside a combined label is located at its own scale', async t=>{
  const page=await withLabel(t,
    '1 0 0 1 40 50 cm BT /F1 12 Tf 1 0 0 1 132 999 Tm (River) Tj 1 0 0 0.5 160 999 Tm (note) Tj ET');
  assert.equal(page.minPt,6);
  assert.equal(page.example,'note');
  assert.equal(page.typeAreas[0].pt,6);
  assert.ok(Math.abs(page.typeAreas[0].box[0]-200/2592)<1e-6);
  assert.equal(page.images.incomplete,false);
});

test('slanted 8.8 pt lettering fails a 9 pt check in a real PDF', async t=>{
  const page=await withLabel(t,'BT /F1 8.8 Tf 1 0 0.267949 1 132 999 Tm (Bench) Tj ET');
  assert.ok(Math.abs(page.minPt-8.8)<.00001);
  assert.equal(checkPage(page,{width:2592,height:1728,minPt:9}).typeOK,false);
});

test('separate labels and ambiguous overprints do not add fabricated marks',()=>{
  const run = {str:"AB",transform:[12,0,0,12,30,100],width:18};
  for (const items of [[run,run],[{...run,str:"A"}],[{...run,width:6}],[{...run,str:"CAB"}]]) {
    const count = items.length;
    scaledTextReader(items)([1,0,0,1,30,100],[1,0,0,.5,38,100],[{unicode:"A"}],[{unicode:"B"}]);
    assert.equal(items.length,count);
  }
});
