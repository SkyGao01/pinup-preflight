import test from 'node:test';
import assert from 'node:assert/strict';
import { checkPage, summarizeType, typeSize } from '../src/check.mjs';

const board = Object.freeze({ width: 36 * 72, height: 24 * 72, minPt: 12, textCount: 8 });
const archD = Object.freeze({ width: 24 * 72, height: 36 * 72, minPt: 12 });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9,
  `Expected ${expected}, got ${actual}`);

test('a rotated ARCH D sheet and text exactly at the minimum pass', () => {
  assert.deepEqual(checkPage(board, archD), {
    sizeOK: true, fit: 1, typeOK: true, fittedPt: 12,
  });
});

test('the one-point tolerance applies to each side without rounding the fit', () => {
  const result = checkPage({ ...board, width: 2591, height: 1727 }, archD);
  assert.equal(result.sizeOK, true);
  near(result.fit, 2592 / 2591);
  assert.equal(checkPage({ ...board, width: 2593.01 }, archD).sizeOK, false);
  assert.equal(checkPage({ ...board, height: 1726.99 }, archD).sizeOK, false);
});

test('A1 enlarged onto ARCH D still fails a 12 pt minimum at original size', () => {
  const mm = 72 / 25.4;
  const result = checkPage({ ...board, width: 841 * mm, height: 594 * mm, minPt: 11.9 }, archD);
  assert.equal(result.sizeOK, false);
  near(result.fit, 609.6 / 594);
  assert.ok(result.fittedPt > 12);
  assert.equal(result.typeOK, false);
});

test('a 36 × 24 board shrunk to 17 × 11 fits by height and prints 12 pt at 5.5 pt', () => {
  const result = checkPage(board, { width: 17 * 72, height: 11 * 72, minPt: 10 });
  assert.equal(result.sizeOK, false);
  near(result.fit, 11 / 24);
  near(result.fittedPt, 5.5);
  assert.equal(result.typeOK, true);
});

test('ARCH B prints an ARCH D drawing at half size in either orientation', () => {
  for (const [width, height] of [[12, 18], [18, 12]]) {
    const result = checkPage(board, { width: width * 72, height: height * 72, minPt: 9 });
    assert.equal(result.fit, 0.5);
    assert.equal(result.fittedPt, 6);
    assert.equal(result.sizeOK, false);
  }
});

test('no detected text leaves both type results unknown', () => {
  const summary = summarizeType([]);
  assert.deepEqual(summary, { minPt: null, textCount: 0 });
  assert.deepEqual(checkPage({ ...board, ...summary }, archD), {
    sizeOK: true, fit: 1, typeOK: null, fittedPt: null,
  });
});

test('dimensions and the target minimum must be positive and finite', () => {
  for (const value of [0, -1, NaN, Infinity]) {
    for (const key of ['width', 'height']) {
      assert.throws(() => checkPage({ ...board, [key]: value }, archD), RangeError);
    }
    for (const key of ['width', 'height', 'minPt']) {
      assert.throws(() => checkPage(board, { ...archD, [key]: value }), RangeError);
    }
  }
});

test('text size follows the rotated vertical vector and PDF user unit without mutation', () => {
  const items = Object.freeze([
    Object.freeze({ str: 'Title', transform: Object.freeze([3, 0, 0, 18, 20, 30]) }),
    Object.freeze({ str: 'Section A', transform: Object.freeze([0, 12, -5, 0, 40, 10]) }),
    Object.freeze({ str: 'Plan', transform: Object.freeze([8, -6, 6, 8, 0, 0]) }),
  ]);
  assert.deepEqual(summarizeType(items, 1.5), { minPt: 7.5, textCount: 3 });
  assert.deepEqual(summarizeType([items[2]]), { minPt: 10, textCount: 1 });
});

test('a slant cannot make an 8.8 pt label pass a 9 pt minimum', () => {
  const shear = 8.8 * Math.tan(Math.PI/12);
  const text = transform => ({str:'River',transform:[...transform,132,999]});
  const label = text([8.8,0,shear,8.8]);
  assert.equal(typeSize(label),8.8);
  assert.equal(typeSize(text([0,-8.8,8.8,-shear])),8.8);
  assert.equal(typeSize(text([-10,0,shear,8.8]),2),17.6);
  // Rotate both basis vectors by an angle with cos = .8 and sin = .6.
  const tilted = text([8,6,.8*shear-.6*8.8,.6*shear+.8*8.8]);
  near(typeSize(tilted),8.8);
  const result = checkPage({...board,...summarizeType([label])},{...archD,minPt:9});
  assert.equal(result.typeOK,false);
});

test('blank, malformed, and zero-height items do not count as text', () => {
  const items = [
    null, {}, { str: 'missing' }, { str: ' \n\t', transform: [1, 0, 0, 1, 0, 0] },
    { str: 'short', transform: [1, 0] },
    { str: 'invalid', transform: [1, 0, NaN, 1, 0, 0] },
    { str: 'flat', transform: [1, 0, 0, 0, 0, 0] },
  ];
  assert.deepEqual(summarizeType(items), { minPt: null, textCount: 0 });
});
