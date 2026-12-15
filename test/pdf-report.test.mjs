import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { makePDFReport } from '../src/pdf-report.mjs';

const lib = createRequire(import.meta.url)('pdf-lib');
const target = { width:2592, height:1728, unit:'in', factor:72, minPt:9, minPpi:150 };
const sheet = {
  review:false, sizeOK:true, typeOK:true, page:{width:2592, height:1728, minPt:12},
  fit:1, fittedPt:12, ppi:240, imageCount:1, imageIncomplete:false,
  fonts:{embedded:['One'], missing:[], unknown:[], incomplete:false}
};
async function readReport(rows, settings = target) {
  const bytes = await makePDFReport(lib, settings, rows);
  assert.ok(bytes instanceof Uint8Array);
  const doc = await lib.PDFDocument.load(bytes, {updateMetadata:false});
  assert.equal(doc.context.trailerInfo.Info, undefined);
  return doc.getPages().map(page => {
    assert.deepEqual(page.getSize(), {width:612, height:792});
    // Standard Helvetica is emitted as individual hex strings in the page stream.
    const stream = page.node.Contents().lookup(0);
    const ops = Buffer.from(lib.decodePDFRawStream(stream).decode()).toString('ascii');
    for (const match of ops.matchAll(/ ([\d.]+) Tf/g)) {
      assert.ok(Number(match[1]) >= 9, 'No printed label may shrink below 9 pt');
    }
    return Array.from(ops.matchAll(/<([0-9a-f]+)> Tj/gi),
      match => Buffer.from(match[1], 'hex').toString('latin1')).join(' ');
  });
}

test('reports original type and PPI alongside their values after enlargement', async () => {
  const row = {...sheet, review:true, sizeOK:false, typeOK:false, fit:2, fittedPt:12,
    page:{width:1296, height:864, minPt:6}, ppi:72,
    fonts:{...sheet.fonts, missing:['Two']}};
  const [text] = await readReport([sheet, row]);
  assert.match(text, /1 of 2 sheets to review at 100%/);
  assert.match(text, /02 18 × 12 6 72 1 \/ 2 200% 12 36/);
  assert.match(text, /Size mismatch.*Small type.*Low PPI.*1 unembedded font/);
});

test('rounding cannot make a failing type size or image look like an exact pass', async () => {
  const [report] = await readReport([{...sheet, typeOK:false, review:true,
    page:{...sheet.page,minPt:8.999},fittedPt:8.999,ppi:149.96}]);
  assert.match(report, /<9 <150/);
  assert.match(report, /Small type.*Low PPI/);
});

test('missing data cannot masquerade as a clean scan', async () => {
  const [text] = await readReport([{...sheet, review:true, page:{...sheet.page, minPt:null},
    typeOK:null, fittedPt:null, ppi:null, imageCount:0, imageIncomplete:true,
    fonts:{embedded:[], missing:[], unknown:[], incomplete:true}}]);
  assert.match(text, /36 × 24 \? \? \? 100% \? \?/);
  assert.match(text,/Check type.*Check images.*Check fonts/);
  assert.doesNotMatch(text, /No flags|NaN|Infinity/);
});

test('changing file details and extracted content leaves the report byte-identical', async () => {
  const sensitive = 'Private filename / 作品 / 📐';
  const details = {...sheet, title:sensitive, state:sensitive, note:sensitive, name:sensitive,
    page:{...sheet.page, example:sensitive, preview:sensitive}, fonts:{...sheet.fonts, embedded:[sensitive]}};
  assert.deepEqual(await makePDFReport(lib, target, [details]), await makePDFReport(lib, target, [sheet]));
});

test('100 sheets paginate with repeated settings, continuous numbering and metric units', async () => {
  const pages = await readReport(Array(100).fill(sheet), {...target, unit:'mm', factor:72/25.4});
  assert.equal(pages.length, 17);
  const ids=[];
  pages.forEach((text, index) => {
    assert.ok(text.includes(`Page ${index+1} of 17`));
    assert.ok(text.includes('914.4 × 609.6 mm'));
    for (const match of text.matchAll(/(\d+) 914\.4 × 609\.6 12 240/g)) ids.push(Number(match[1]));
  });
  assert.deepEqual(ids, Array.from({length:100}, (_,n)=>n+1));
});

test('reports the printable area and per-side margin in the selected units', async () => {
  const row = {...sheet, issues:['Check edges'], review:true, fit:23.5/24, fittedPt:11.75};
  const [inches] = await readReport([row], {...target,margin:18});
  assert.match(inches, /Target sheet 36 × 24 in Printable area 35.5 × 23.5 in Margin per side 0.25 in/);
  assert.match(inches, /97.92% 11.75 245.1/);
  assert.match(inches, /Review Check edges/);
  assert.doesNotMatch(inches, /Revision|Size mismatch/);
  const [metric] = await readReport([row], {...target,unit:'mm',factor:72/25.4,margin:18});
  assert.match(metric, /Printable area 901.7 × 596.9 mm Margin per side 6.35 mm/);
  await assert.rejects(readReport([row], {...target,margin:864}), /printable area/);
});

test('compares only categories by sheet position and keeps unknown outcomes separate', async () => {
  const row = {...sheet, review:true, typeOK:null, page:{...sheet.page,minPt:null}, fittedPt:null,
    sizeOK:false, ppi:null, imageCount:0, imageIncomplete:true,
    fonts:{embedded:[], missing:[], unknown:[], incomplete:true},
    revision:{resolved:['Check edges'],added:['Check type','Check images','Check fonts'],
      remaining:['Size mismatch'],unverified:['Small type','Low PPI','Unembedded font']}};
  const [one,two] = await readReport([...Array(6).fill(row),sheet]);
  assert.match(one,/Revisions by sheet position Only check categories are compared/);
  assert.equal(one.match(/Resolved edge check/g).length, 6);
  assert.match(one,/Added type check, image check, font check/);
  assert.match(one,/Remaining size mismatch/);
  assert.match(one,/Unverified small type, low PPI, unembedded font/);
  assert.match(two,/07 36 × 24/);
  assert.match(two,/No comparison for this sheet/);
  assert.match(two,/Page 2 of 2/);
});

test('revision data never passes user text, font names or source names through to the PDF', async () => {
  const build = sensitive => makePDFReport(lib, target, [{...sheet,issues:[sensitive],
    revision:{added:[sensitive],name:sensitive,comment:sensitive,remaining:[],resolved:[],unverified:[]}}]);
  assert.deepEqual(await build('client-pdf-filename.pdf'),await build('Private font / 測試'));
  const [report] = await readReport([{...sheet,revision:{added:['private drawing']}}]);
  assert.match(report,/Comparison unavailable/);
  assert.doesNotMatch(report,/private drawing/);
});
