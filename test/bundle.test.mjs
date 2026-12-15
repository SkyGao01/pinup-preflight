import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = name => readFileSync(new URL('../' + name, import.meta.url));
const app = read('Pinup-Preflight.html').toString();

test('the offline file contains current source and the exact sample', () => {
  for (const file of readdirSync(new URL('../src/',import.meta.url)).filter(file=>/\.(css|mjs)$/.test(file))) {
    const name = 'src/'+file;
    assert.ok(app.includes(read(name).toString()), 'Rebuild after editing ' + name);
  }
  assert.ok(app.includes(read('example/pinup.pdf').toString('base64')));
  assert.ok(app.includes(read('example/revised.pdf').toString('base64')));
  assert.ok(app.includes(read('src/section.svg').toString()));
  for (const face of ["newsreader", "dm-sans"]) {
    const data = read("src/" + face + ".woff2");
    assert.equal(data.subarray(0,4).toString(), "wOF2");
    assert.ok(app.includes(data.toString("base64")));
  }
  assert.match(app, /The Newsreader Project Authors/);
  assert.match(app, /The DM Sans Project Authors/);
  assert.doesNotMatch(app, /@@[A-Z]+@@/);
});

test('the browser file blocks connections and has no external scripts', () => {
  assert.match(app, /connect-src 'none'/);
  assert.doesNotMatch(app, /<script[^>]*\bsrc\s*=/i);
  assert.match(app, /Apache License/);
  assert.match(app, /CoreJS Company \(core-js.io\)/);
  assert.match(app, /Copyright \(c\) 2019 Andrew Dillon/);
  assert.match(app, /SIL OPEN FONT LICENSE/);
  assert.ok(app.includes(JSON.parse(read("package.json")).version));
});

test('all controls referred to by the code have unique elements in the packaged app', () => {
  const html = app.split('<script type="module">')[0];
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), m=>m[1]);
  assert.equal(new Set(ids).size,ids.length);
  for (const [name,pattern] of [['app',/\$\("([\w-]+)"\)/g],['viewer',/\bget\("([\w-]+)"\)/g]]) {
    for (const [,id] of read('src/'+name+'.mjs').toString().matchAll(pattern)) {
      assert.ok(ids.includes(id),'Missing control '+id);
    }
  }
});
