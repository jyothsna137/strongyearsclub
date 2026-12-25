import test from 'node:test'; import assert from 'node:assert/strict';
import { BRAND, SIZE, CLIENT, esc, fit, clientSize, tiledHtml, labelHtml, storyHtml, coverHtml, pickFaces, faceRect, blurGraph, facesHtml, FRAME, frameBox, frameHtml } from '../media/media.mjs';

test('the approved look: natural colour, icon at 25% on photos and 18% on videos, 70% visible', () => {
  assert.deepEqual(SIZE, { photo: 0.25, video: 0.18, margin: 0.03, opacity: 0.7 });
  assert.deepEqual([BRAND.black, BRAND.green, BRAND.gold], ['#121513', '#1E4D40', '#E2BD76']);
});
test('a client story shows their words exactly, and nothing can break the page', () => {
  const words = 'I train 3 times a week now <and> my back feels "better" & stronger';
  const html = storyHtml('face.png', words, 'Asha', 'Engineer', 'Premium');
  assert.ok(html.includes(esc(words))); assert.ok(!html.includes('<and>')); assert.ok(!/\[(First name|Job|Plan|photo)\]/.test(html));
  assert.match(html, /written permission/); assert.match(html, /results are different/);
});
test('exercise names are shown safely on labels and covers', () => {
  assert.ok(labelHtml(1080, 1920, 'Squat <b>', '3 x 10').includes('Squat &lt;b&gt;')); assert.ok(coverHtml('f.png', 'Row & press', '').includes('Row &amp; press'));
});
test('videos keep their shape, fit in full HD and use even sizes', () => {
  assert.deepEqual(fit(3840, 2160, 1920), [1920, 1080]); assert.deepEqual(fit(1080, 1920, 1920), [1080, 1920]); assert.deepEqual(fit(721, 1279, 1920), [722, 1280]);
});
test('client photos are at most 800 pixels wide and keep their exact shape', () => {
  assert.deepEqual(clientSize(3000, 4000), [800, 1067]); assert.deepEqual(clientSize(689, 1100), [689, 1100]); assert.deepEqual(fit(689, 1100, 1600, false), [689, 1100]);
  const t = tiledHtml(800, 1067); assert.match(t, /strongyearsclub\.com/); assert.match(t, /opacity:0\.16/); assert.deepEqual(CLIENT, { width: 800, tiled: 0.16 });
});
test('only faces you choose by number are blurred, and wrong numbers say what to do', () => {
  assert.deepEqual(pickFaces('2, 3,2', 3), [2, 3]);
  for (const bad of ['', '0', '4', '2,x', '1.5', undefined]) assert.throws(() => pickFaces(bad, 3), /between 1 and 3/);
});
test('a blurred face covers hair and ears and stays inside the photo', () => {
  assert.deepEqual(faceRect([0.4, 0.4, 0.2, 0.2], 1000, 1000), [365, 365, 270, 270]);
  const [x, y, w, h] = faceRect([0.9, 0.95, 0.2, 0.2], 800, 600); assert.ok(x >= 0 && y >= 0 && x + w <= 800 && y + h <= 600);
  const [a, b] = faceRect([0, 0, 0.01, 0.01], 800, 600); assert.deepEqual([a, b], [0, 0]);
});
test('each chosen face is turned into big blocks and blurred, one after another', () => {
  assert.equal(blurGraph([]), '[in]null[out]');
  const g = blurGraph([[10, 20, 160, 160], [300, 40, 80, 80]]);
  assert.match(g, /^\[in\]split/); assert.match(g, /\[out\]$/); assert.match(g, /crop=160:160:10:20,scale=8:8,scale=160:160:flags=neighbor,boxblur=/);
  assert.match(g, /\[f1\]split/); assert.match(g, /overlay=300:40\[out\]/);
});
test('the face preview numbers every face from 1', () => {
  const html = facesHtml('p.png', [[0.1, 0.1, 0.2, 0.2], [0.5, 0.5, 0.1, 0.1]], 600, 400);
  assert.match(html, />1<\/div>/); assert.match(html, />2<\/div>/); assert.ok(!/>3<\/div>/.test(html));
});
test('photos sit in the approved frame and keep their shape and the 800 pixel limit', () => {
  assert.deepEqual(FRAME, { pad: 0.0275, band: 0.105, line: 2 });
  const b = frameBox(800, 1216, 1000); assert.deepEqual([b.pad, b.band, b.w], [22, 84, 752]); assert.equal(b.H, 22 * 2 + 4 + b.h + 84);
  assert.ok(Math.abs(b.w / b.h - 1216 / 1000) < 0.01);
  const html = frameHtml('p.png', 800, 1216, 1000);
  for (const c of [BRAND.black, BRAND.green, BRAND.gold, 'Strong Years Club', 'strongyearsclub.com']) assert.ok(html.includes(c));
});
