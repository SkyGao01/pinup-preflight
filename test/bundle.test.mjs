import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = name => readFileSync(new URL('../' + name, import.meta.url));
const app = read('Pinup-Preflight.html').toString();

test('the offline file contains current source and the exact sample', () => {
  for (const name of ['src/check.mjs', 'src/app.mjs', 'src/style.css']) {
    assert.ok(app.includes(read(name).toString()), 'Rebuild after editing ' + name);
  }
  assert.ok(app.includes(read('example/pinup.pdf').toString('base64')));
  assert.doesNotMatch(app, /@@[A-Z]+@@/);
});

test('the browser file blocks connections and has no external scripts', () => {
  assert.match(app, /connect-src 'none'/);
  assert.doesNotMatch(app, /<script[^>]*\bsrc\s*=/i);
  assert.match(app, /Apache License/);
});
