import test from 'node:test'; import assert from 'node:assert/strict'; import { existsSync, readFileSync } from 'node:fs';
const dir = new URL('../../', import.meta.url), html = readFileSync(new URL('index.html', dir), 'utf8');
const list = html.slice(html.indexOf('const clients=['), html.indexOf('];', html.indexOf('const clients=[')));
test('every local file the page uses exists', () => {
  const files = [...html.matchAll(/(?:src|href)="(?!https?:|#|data:|mailto:|tel:)([^"$]+)"/g), ...list.matchAll(/(?:photo|video):"([^"]+)"/g)].map(m => m[1]);
  assert.ok(files.includes('photos/rajath.webp')); for (const f of files) assert.ok(existsSync(new URL(f, dir)), f);
});
test('no keys, leftover placeholders or company names on the public page', () => { for (const bad of [/sb_secret_/, /sk-ant-/, /service_role/, /rzp_live/, /__[A-Z]+__/, /Tata/i, /Health Club/, /50\+/]) assert.doesNotMatch(html, bad); });
test('the page links only to our own WhatsApp number', () => { const n = html.match(/const WHATSAPP="(\d+)"/)[1]; const found = new Set([...html.matchAll(/wa\.me\/(\d+)/g)].map(m => m[1])); found.delete('917798048686'); found.delete(n); assert.equal(found.size, 0); });
test('the domain file is intact, so the live address keeps working', () => assert.equal(readFileSync(new URL('CNAME', dir), 'utf8').trim(), 'strongyearsclub.com'));
test('only the public files are published', () => assert.match(readFileSync(new URL('app/assemble.sh', dir), 'utf8'), /^cp -r index\.html CNAME photos brand _site\/$/m));
