import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inspectResources } from '../src/fonts.mjs';

const inspectFonts = (page, library) => inspectResources(page, library).fonts;

const lib = createRequire(import.meta.url)('pdf-lib');
const { PDFDocument, PDFName, PDFRef } = lib;
const key = PDFName.of;

async function fixture() {
  const doc = await PDFDocument.create();
  const page = doc.addPage();
  const ctx = doc.context;
  const resources = obj => page.node.set(key('Resources'), ctx.obj(obj));
  const ref = obj => ctx.register(ctx.obj(obj));
  const get = () => inspectFonts(page, lib);
  return { doc, page, ctx, resources, ref, get };
}

test('only the third sample sheet declares an unembedded font', async () => {
  const bytes = readFileSync(new URL('../example/pinup.pdf', import.meta.url));
  const doc = await PDFDocument.load(bytes);
  assert.equal(doc.getPageCount(), 3);
  for (const page of doc.getPages().slice(0, 2)) {
    assert.deepEqual(inspectFonts(page, lib), {
      embedded:['LiberationSans', 'LiberationSans-Bold'], missing:[], unknown:[], incomplete:false,
    });
  }
  assert.deepEqual(inspectFonts(doc.getPage(2), lib), {
    embedded:['LiberationSans-Bold'], missing:['Helvetica'], unknown:[], incomplete:false,
  });
});

test('checks actual streams, strips subset prefixes, and combines aliases after a PDF round trip', async () => {
  const { doc, ctx, ref, resources } = await fixture();
  const file = ctx.register(ctx.stream('synthetic stream'));
  const cid = ref({ Subtype:'CIDFontType2', FontDescriptor:ref({FontFile2:file}) });
  resources({ Font:{
    A:ref({ Subtype:'Type0', BaseFont:'AAAAAA+NotoSans', DescendantFonts:[cid] }),
    B:ref({ Subtype:'Type1', BaseFont:'Atlas', FontDescriptor:ref({FontFile:file}) }),
    C:ref({ Subtype:'TrueType', BaseFont:'BBBBBB+NotoSans', FontDescriptor:{FontFile3:file} }),
    D:ref({ Subtype:'TrueType', BaseFont:'Headings', FontDescriptor:{FontName:'Headings'} }),
  }});
  const copy = await PDFDocument.load(await doc.save());
  assert.deepEqual(inspectFonts(copy.getPage(0), lib), {
    embedded:['NotoSans', 'Atlas'], missing:['Headings'], unknown:[], incomplete:false,
  });
});

test('a missing subset overrides an embedded subset with the same family name', async () => {
  const { ctx, resources, get } = await fixture();
  const file = ctx.register(ctx.stream('test'));
  resources({Font:{
    F1:{Subtype:'Type1', BaseFont:'ABCDEF+Family', FontDescriptor:{FontFile:file}},
    F2:{Subtype:'Type1', BaseFont:'UVWXYZ+Family'},
    F3:{Subtype:'Type1', BaseFont:'ABCDEF+Family', FontDescriptor:{FontFile:file}},
  }});
  assert.deepEqual(get(), {embedded:[], missing:['Family'], unknown:[], incomplete:false});
});

test('Type 3 uses drawing streams, and broken references do not imply a pass', async () => {
  const { ctx, resources, get } = await fixture();
  const dead = PDFRef.of(65000, 0);
  resources({ Font:{
    Logo:{ Subtype:'Type3', CharProcs:{A:ctx.register(ctx.stream('0 0 d0'))} },
    F1:{ Subtype:'Type3', Name:'Broken', CharProcs:{A:dead} },
    F2:{ Subtype:'Type0', BaseFont:'Orphan', DescendantFonts:[dead] },
    F3:{ Subtype:'TrueType', BaseFont:'Empty', FontDescriptor:{FontFile2:ctx.register(ctx.stream(''))} },
    F4:{ Subtype:'TrueType', BaseFont:'Invalid', FontDescriptor:{FontFile2:dead} },
    F5:dead,
  }});
  assert.deepEqual(get(), {
    embedded:['Logo'], missing:[], unknown:['Broken','Orphan','Empty','Invalid','F5'], incomplete:false,
  });
});

test('inherits resources, decodes escaped UTF-8 names, follows nested forms and skips loops', async () => {
  const { page, ctx, ref, get } = await fixture();
  const fonts = ctx.obj({ Font:{F1:{Subtype:'TrueType', BaseFont:'#E5#AD#97#E4#BD#93'}} });
  const form = ctx.register(ctx.formXObject([], {Resources:fonts}));
  fonts.set(key('XObject'), ctx.obj({Self:form}));
  const stateFont = ref({Subtype:'Type1',BaseFont:'Times#20Roman'});
  page.node.delete(key('Resources'));
  page.node.lookup(key('Parent')).set(key('Resources'), ctx.obj({
    ExtGState:{G:{Font:[stateFont,10]}}, XObject:{A:form, B:form},
  }));
  assert.deepEqual(get(), {embedded:[], missing:['Times Roman','字体'], unknown:[], incomplete:false});
});

test('no font declarations are distinct from inaccessible or excessively nested resources', async () => {
  const { page, ctx, resources, get } = await fixture();
  resources({});
  assert.deepEqual(get(), {embedded:[], missing:[], unknown:[], incomplete:false});
  resources({ Font:PDFRef.of(65000, 0) });
  assert.equal(get().incomplete, true);
  let nested = ctx.obj({});
  for (let i=0; i<20; i++) {
    nested = ctx.obj({ XObject:{Form:ctx.register(ctx.formXObject([], {Resources:nested}))} });
  }
  resources(nested);
  assert.equal(get().incomplete, true);
  page.node.delete(key('Resources'));
  page.node.set(key('Parent'), page.ref);
  assert.equal(get().incomplete, true);
});

test('large image dictionaries warn even if the renderer omits the raster', async () => {
  const { page, resources, ref } = await fixture();
  for(const [width,expected] of [[4000,false],[4001,true]]) {
    resources({XObject:{Photo:ref({Subtype:'Image',Width:width,Height:4000})}});
    const result=inspectResources(page,lib);
    assert.equal(result.oversized,expected);
    assert.equal(result.imageUnknown,expected);
    assert.equal(result.fonts.incomplete,false);
  }
});
