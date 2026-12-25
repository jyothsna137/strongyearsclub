import test from 'node:test'; import assert from 'node:assert/strict';
import { BRAND, SIZE, CLIENT, esc, fit, clientSize, tiledHtml, labelHtml, storyHtml, coverHtml } from '../media/media.mjs';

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
