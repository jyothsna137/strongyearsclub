// SYC photos and videos: natural colour, the SYC icon bottom-right, photos in a black and gold frame with a green name band, plus a video cover, an exercise label,
// opening and closing cards, and a client story card. Needs: brew install ffmpeg webp, Google Chrome, npm install in app/.
//   node app/media/media.mjs photo <file>
//   node app/media/media.mjs client <file>     (client photos: also a see-through SYC pattern, at most 800 px wide)
//   node app/media/media.mjs faces <file>      (a preview with each face numbered, found on this Mac only)
//   node app/media/media.mjs client <file> --blur 2,3   (blur faces 2 and 3 from the preview, then watermark)
//   node app/media/media.mjs video <file> "<exercise>" "<detail, e.g. 3 sets of 10>"
//   node app/media/media.mjs story <photo> "<client's exact words>" "<first name>" "<job>" "<plan>"
// Results go to ~/StrongYearsClub-media/ready. Originals and client photos never go into this repo.
import { spawnSync } from 'node:child_process'; import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os'; import { basename, extname, join, resolve } from 'node:path'; import { pathToFileURL } from 'node:url';

export const BRAND = { black: '#121513', panel: '#1D2A24', green: '#1E4D40', gold: '#E2BD76', ink: '#F3F2EC', soft: '#BFC8C1' };
export const SIZE = { photo: 0.25, video: 0.18, margin: 0.03, opacity: 0.7 };   // icon width as a share of the shorter side
export const CLIENT = { width: 800, tiled: 0.16 };   // client photos: at most 800 px wide, see-through SYC pattern across the photo
const ROOT = new URL('../../', import.meta.url), CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = process.env.SYC_MEDIA_OUT || join(homedir(), 'StrongYearsClub-media', 'ready');
const icon = () => readFileSync(new URL('brand/strong-years-club-icon.svg', ROOT), 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Fonts are built into each page, so text never goes missing while a font file loads.
const fonts = new Map(), font = (f, w) => fonts.get(f + w) ?? fonts.set(f + w, 'data:font/woff2;base64,' +
  readFileSync(resolve(new URL('app/node_modules/@fontsource/', ROOT).pathname, f, 'files', `${f}-latin-${w}-normal.woff2`)).toString('base64')).get(f + w);
const page = (w, h, body, bg = 'transparent') => `<!doctype html><html><head><style>
@font-face{font-family:N;src:url(${font('newsreader', 500)})}@font-face{font-family:S;src:url(${font('source-sans-3', 400)})}@font-face{font-family:S;font-weight:700;src:url(${font('source-sans-3', 700)})}
*{box-sizing:border-box}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:${bg};color:${BRAND.ink};font-family:S}</style></head><body>${body}</body></html>`;

// ---- templates (pure, tested) ----
export const iconHtml = w => page(w, Math.round(w * 470 / 390), icon());
export const labelHtml = (w, h, name, detail) => page(w, h, `<div style="position:absolute;left:4vmin;bottom:17vmin;max-width:80vw;background:${BRAND.green}ee;border-left:1.2vmin solid ${BRAND.gold};border-radius:1.4vmin;padding:2.2vmin 3.4vmin">
  <div style="font:500 6.2vmin/1.1 N">${esc(name)}</div>${detail ? `<div style="font:400 3.6vmin S;color:${BRAND.gold};margin-top:.8vmin">${esc(detail)}</div>` : ''}</div>`);
export const cardHtml = (w, h, closing) => page(w, h, `<div style="height:100%;display:grid;place-content:center;justify-items:center;gap:3vmin;text-align:center">
  <div style="width:22vmin;height:26.5vmin">${icon()}</div><div style="font:500 7vmin N">Strong Years Club</div>
  <div style="font:400 3.6vmin S;color:${BRAND.gold}">${closing ? 'strongyearsclub.com · Book a free call' : 'Busy life. Strong years.'}</div></div>`, BRAND.black);
export const coverHtml = (frame, name, detail) => page(1280, 720, `<div style="position:absolute;inset:0;background:${BRAND.black}"></div>
  <img src="${frame}" style="position:absolute;right:0;top:0;width:58%;height:100%;object-fit:cover;clip-path:polygon(22% 0,100% 0,100% 100%,0 100%)">
  <div style="position:absolute;inset:0;background:${BRAND.green};clip-path:polygon(0 0,55% 0,42% 100%,0 100%)"></div>
  <div style="position:absolute;left:70px;top:140px;width:470px"><div style="font:700 26px S;letter-spacing:.14em;color:${BRAND.gold}">WATCH HOW</div>
    <div style="font:500 92px/1.02 N;margin:18px 0 24px">${esc(name)}</div><div style="font:400 32px S;color:${BRAND.soft}">${esc(detail)}</div>
    <div style="margin-top:36px;width:120px;height:6px;background:${BRAND.gold};border-radius:3px"></div></div>
  <div style="position:absolute;left:70px;bottom:50px;display:flex;align-items:center;gap:16px;font:700 26px S"><div style="width:52px;height:62px">${icon()}</div>Strong Years Club</div>
  <div style="position:absolute;right:28px;bottom:24px;width:96px;height:116px;opacity:${SIZE.opacity}">${icon()}</div>`);
export const storyHtml = (photo, words, name, job, plan) => {
  const size = words.length > 220 ? 40 : words.length > 120 ? 48 : 58;
  return page(1080, 1350, `<div style="height:100%;padding:70px;background:${BRAND.black}"><div style="height:100%;border:3px solid ${BRAND.gold};border-radius:28px;background:${BRAND.panel};padding:70px;display:grid;align-content:space-between">
  <div style="font:700 28px S;letter-spacing:.16em;color:${BRAND.gold}">CLIENT STORY</div>
  <div><div style="font:500 150px/.6 N;color:${BRAND.gold}">&ldquo;</div><div style="font:500 ${size}px/1.25 N">${esc(words)}</div></div>
  <div style="display:flex;align-items:center;gap:30px"><img src="${photo}" style="width:170px;height:170px;border-radius:50%;object-fit:cover;border:4px solid ${BRAND.gold}">
    <div><div style="font:700 40px S">${esc(name)}</div><div style="font:400 32px S;color:${BRAND.soft}">${esc(job)} · ${esc(plan)}</div></div></div>
  <div style="display:flex;justify-content:space-between;align-items:end;font:400 24px S;color:${BRAND.soft}"><span>Shared with their written permission.<br>Every person's results are different.</span><div style="width:90px;height:108px">${icon()}</div></div>
  </div></div>`);
};
// Small SYC shields and the web address, repeated diagonally so the mark can't be cropped out.
export const tiledHtml = (w, h) => {
  const tile = `<div style="display:flex;align-items:center;gap:2vw;font:700 3.8vw S;color:${BRAND.ink};white-space:nowrap"><div style="width:6.7vw;height:8vw">${icon()}</div>strongyearsclub.com</div>`;
  const rows = Array.from({ length: Math.ceil(2.6 * h / (0.2 * w)) + 2 }, (_, r) => `<div style="display:flex;gap:10vw;margin-left:${r % 2 ? -26 : 0}vw">${tile.repeat(4)}</div>`).join('');
  return page(w, h, `<div style="position:absolute;left:-60%;top:-40%;width:220%;transform:rotate(-30deg);display:grid;gap:11.6vw;opacity:${CLIENT.tiled}">${rows}</div>`);
};
// The photo frame: black border, thin gold line, green band with the logo and web address. Sizes follow the width (800 px sample).
export const FRAME = { pad: 0.0275, band: 0.105, line: 2 };
export const frameBox = (W, w0, h0) => {
  const pad = Math.round(W * FRAME.pad), band = Math.round(W * FRAME.band), w = W - 2 * pad - 2 * FRAME.line, h = Math.max(1, Math.round(h0 * w / w0));
  return { pad, band, w, h, H: 2 * pad + 2 * FRAME.line + h + band };
};
export const frameHtml = (src, W, w0, h0) => {
  const { pad, band, w, h, H } = frameBox(W, w0, h0), k = W / 800, px = n => `${(n * k).toFixed(1)}px`;
  return page(W, H, `<div style="padding:${pad}px ${pad}px 0"><div style="border:${FRAME.line}px solid ${BRAND.gold};line-height:0"><img src="${src}" style="display:block;width:${w}px;height:${h}px"></div></div>
  <div style="position:absolute;left:0;right:0;bottom:0;height:${band}px;display:flex;align-items:center;justify-content:space-between;gap:${px(16)};background:${BRAND.green};border-top:${px(3)} solid ${BRAND.gold};padding:0 ${px(26)}">
    <div style="display:flex;align-items:center;gap:${px(14)}"><div style="width:${px(44)};height:${px(53)}">${icon()}</div><div style="font:500 ${px(30)} N;white-space:nowrap">Strong Years Club</div></div>
    <div style="font:700 ${px(19)} S;color:${BRAND.gold};letter-spacing:.04em;white-space:nowrap">strongyearsclub.com</div></div>`, BRAND.black);
};
export const clientSize = (w, h) => { const k = Math.min(1, CLIENT.width / w); return [Math.round(w * k), Math.round(h * k)]; };
// Faces to blur: "2,3" means faces 2 and 3 in the preview. Each number must be one that was found.
export const pickFaces = (spec, count) => {
  const n = String(spec ?? '').split(',').map(x => x.trim()).filter(Boolean).map(Number);
  if (!n.length || n.some(x => !Number.isInteger(x) || x < 1 || x > count)) throw new Error(`Give face numbers from the preview, between 1 and ${count}, for example: --blur 2,3`);
  return [...new Set(n)];
};
// A face box (fractions of the photo) grown by a third so hair and ears are covered too, in whole pixels inside the photo.
export const faceRect = ([x, y, bw, bh], w, h, grow = 0.35) => {
  const l = Math.max(0, Math.floor((x - bw * grow / 2) * w)), t = Math.max(0, Math.floor((y - bh * grow / 2) * h));
  const r = Math.min(w, Math.ceil((x + bw * (1 + grow / 2)) * w)), b = Math.min(h, Math.ceil((y + bh * (1 + grow / 2)) * h));
  return [l, t, Math.max(8, r - l), Math.max(8, b - t)].map((v, i) => i < 2 ? Math.min(v, (i ? h : w) - 8) : v);
};
// Turns each chosen face into 8 big blocks across, then blurs those, so it can't be sharpened back. Reads [in], writes [out].
export const blurGraph = rects => rects.length ? rects.map(([x, y, w, h], i) => {
  const k = Math.max(w, h) / 8, sw = Math.max(1, Math.round(w / k)), sh = Math.max(1, Math.round(h / k));
  return `[${i ? `f${i}` : 'in'}]split[k${i}][c${i}];[c${i}]crop=${w}:${h}:${x}:${y},scale=${sw}:${sh},scale=${w}:${h}:flags=neighbor,boxblur=${Math.max(1, Math.min(Math.floor(Math.min(w, h) / 4) - 1, Math.round(k / 2)))}[p${i}];[k${i}][p${i}]overlay=${x}:${y}[${i === rects.length - 1 ? 'out' : `f${i + 1}`}]`;
}).join(';') : '[in]null[out]';
export const facesHtml = (src, boxes, w, h) => page(w, h, `<img src="${src}" style="position:absolute;inset:0;width:100%;height:100%">` + boxes.map(([x, y, bw, bh], i) =>
  `<div style="position:absolute;left:${x * 100}%;top:${y * 100}%;width:${bw * 100}%;height:${bh * 100}%;border:3px solid ${BRAND.gold};box-shadow:0 0 0 2px ${BRAND.black}">
  <div style="position:absolute;left:-3px;bottom:100%;margin-bottom:4px;min-width:34px;padding:2px 8px;background:${BRAND.gold};color:${BRAND.black};font:700 26px/1.2 S;text-align:center;border-radius:6px">${i + 1}</div></div>`).join(''));
// Fit inside a long side of `max`, keeping even numbers for video.
export const fit = (w, h, max, even = true) => { const k = Math.min(1, max / Math.max(w, h)), e = n => even ? Math.max(2, Math.round(n * k / 2) * 2) : Math.max(1, Math.round(n * k)); return [e(w), e(h)]; };

// ---- tools ----
function run(cmd, args) {
  const r = spawnSync(cmd, args, { encoding: 'utf8' });
  if (r.error?.code === 'ENOENT') throw new Error(`${basename(cmd)} is missing. Run: brew install ffmpeg webp   (Chrome: install Google Chrome)`);
  if (r.status !== 0) throw new Error(`${basename(cmd)} failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' ')}`);
  return r.stdout;
}
let dir; const tmp = () => dir ??= mkdtempSync(join(tmpdir(), 'syc-media-'));
function shot(html, w, h, out) {
  const f = join(tmp(), `${basename(out)}.html`); writeFileSync(f, html);
  run(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--allow-file-access-from-files', '--virtual-time-budget=3000', '--default-background-color=00000000', `--user-data-dir=${join(tmp(), 'chrome')}`, `--window-size=${w},${h}`, `--screenshot=${out}`, pathToFileURL(f).href]);
  return out;
}
const dims = png => { const b = readFileSync(png); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
// One still picture, upright like on the phone. No seek at 0: ffmpeg then writes nothing for a JPEG.
function frame(file, at, out) {
  run('ffmpeg', ['-v', 'error', '-y', ...(Number(at) > 0 ? ['-ss', String(at)] : []), '-i', file, '-frames:v', '1', out]);
  if (!existsSync(out)) throw new Error(`Could not read a picture from ${basename(file)}. Check that it is a photo or video, then try again.`);
  return out;
}
// Faces, found by Apple Vision on this Mac. Nothing leaves the computer. Largest face first.
function detect(png) {
  try { return JSON.parse(run('xcrun', ['swift', new URL('faces.swift', import.meta.url).pathname, png])); }
  catch (e) { throw new Error(`Could not look for faces (${e.message}). Run: xcode-select --install, then try again.`); }
}
const name = (file, suffix, ext) => join(OUT, `${basename(file, extname(file))}${suffix}.${ext}`);

// Natural colour, the corner icon and, for client photos, the see-through SYC pattern across the whole photo; then the frame.
// `size` gives the finished width; the photo inside the frame is a little narrower.
function brand(file, size, suffix, client, blur = []) {
  const [w0, h0] = dims(frame(file, 0, join(tmp(), 'in.png'))), [W] = size(w0, h0), { w, h, H } = frameBox(W, w0, h0), s = Math.min(w, h);
  const hide = blurGraph(blur.map(b => faceRect(b, w, h)));
  const iw = Math.round(s * SIZE.photo), m = Math.round(s * SIZE.margin), wm = shot(iconHtml(iw), iw, Math.round(iw * 470 / 390), join(tmp(), 'wm.png'));
  const layers = client ? ['-i', shot(tiledHtml(w, h), w, h, join(tmp(), 'tiles.png'))] : [];
  const png = join(tmp(), 'out.png'), out = name(file, suffix, 'webp');
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x121513:s=${w}x${h}`, '-i', join(tmp(), 'in.png'), '-i', wm, ...layers, '-filter_complex',
    `[1]scale=${w}:${h}[in];${hide};[0][out]overlay[b0];${client ? '[b0][3]overlay[b]' : '[b0]null[b]'};[2]format=rgba,colorchannelmixer=aa=${SIZE.opacity}[i];[b][i]overlay=W-w-${m}:H-h-${m}`, '-frames:v', '1', png]);
  const framed = shot(frameHtml(pathToFileURL(png).href, W, w0, h0), W, H, join(tmp(), 'framed.png'));
  run('cwebp', ['-quiet', '-q', '82', framed, '-o', out]); return [out];
}
const photo = file => brand(file, (w, h) => fit(w, h, 1600, false), '-syc', false);
function client(file, flag, spec) {
  if (!flag) return brand(file, clientSize, '-client', true);
  if (flag !== '--blur') throw new Error('Use: client <photo> --blur 2,3   (the numbers come from: faces <photo>)');
  const boxes = detect(frame(file, 0, join(tmp(), 'look.png')));
  if (!boxes.length) throw new Error('No faces found in this photo, so nothing was blurred. Leave out --blur, or crop the photo and try again.');
  return brand(file, clientSize, '-client', true, pickFaces(spec, boxes.length).map(n => boxes[n - 1]));
}
// A preview with each face numbered, so you can choose which ones to blur. Keep it on this computer only.
function faces(file) {
  const png = frame(file, 0, join(tmp(), 'look.png')), boxes = detect(png), [w, h] = fit(...dims(png), 1200, false);
  const out = shot(facesHtml(pathToFileURL(png).href, boxes, w, h), w, h, name(file, '-faces', 'png'));
  console.log(boxes.length ? `Found ${boxes.length} face${boxes.length > 1 ? 's' : ''}. Open the preview, then run: node app/media/media.mjs client "${file}" --blur <numbers, e.g. 2,3>`
    : 'No faces found. If someone is still recognisable, crop them out of the photo first, then try again.');
  return [out];
}

function video(file, exercise, detail = '') {
  if (!exercise) throw new Error('Give the exercise name, for example: video squat.mov "Goblet squat" "3 sets of 10"');
  const [w0, h0] = dims(frame(file, 0, join(tmp(), 'first.png'))), [w, h] = fit(w0, h0, 1920), s = Math.min(w, h);
  const iw = Math.round(s * SIZE.video), m = Math.round(s * SIZE.margin);
  const wm = shot(iconHtml(iw), iw, Math.round(iw * 470 / 390), join(tmp(), 'wm.png')), label = shot(labelHtml(w, h, exercise, detail), w, h, join(tmp(), 'label.png'));
  const open = shot(cardHtml(w, h, false), w, h, join(tmp(), 'open.png')), close = shot(cardHtml(w, h, true), w, h, join(tmp(), 'close.png'));
  const sound = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', file]).trim() !== '';
  const v = `scale=${w}:${h},setsar=1,fps=30,format=yuv420p`, card = i => `[${i}]${v},trim=duration=2,setpts=PTS-STARTPTS`;
  const a = sound ? ';[1:a]aresample=48000,aformat=channel_layouts=stereo[ma];aevalsrc=0:c=stereo:s=48000:d=2[ia];aevalsrc=0:c=stereo:s=48000:d=2[oa]' : '';
  const graph = `${card(0)}[iv];[1:v]${v}[m];[3]format=rgba,colorchannelmixer=aa=${SIZE.opacity}[w];[m][w]overlay=W-w-${m}:H-h-${m}[m1];[m1][4]overlay=0:0:enable='lt(t,4)'[mv];${card(2)}[ov]${a};` +
    (sound ? '[iv][ia][mv][ma][ov][oa]concat=n=3:v=1:a=1[v][a]' : '[iv][mv][ov]concat=n=3:v=1:a=0[v]');
  const out = name(file, '-syc', 'mp4');
  run('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-t', '2', '-i', open, '-i', file, '-loop', '1', '-t', '2', '-i', close, '-i', wm, '-i', label, '-filter_complex', graph,
    '-map', '[v]', ...(sound ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '128k'] : []), '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-movflags', '+faststart', out]);
  const length = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file])) || 3;
  const still = frame(file, (length * 0.3).toFixed(2), join(tmp(), 'cover-frame.png'));
  return [out, shot(coverHtml(pathToFileURL(still).href, exercise, detail), 1280, 720, name(file, '-cover', 'png'))];
}

function story(file, words, first, job, plan) {
  if (![words, first, job, plan].every(x => x && x.trim())) throw new Error('Give the photo, the client\'s exact words, first name, job and plan, each in quotes.');
  const p = join(tmp(), 'face.png'); frame(file, 0, p);
  return [shot(storyHtml(pathToFileURL(p).href, words.trim(), first.trim(), job.trim(), plan.trim()), 1080, 1350, join(OUT, `story-${first.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`))];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [kind, file, ...rest] = process.argv.slice(2), jobs = { photo, client, faces, video, story };
  try {
    if (!jobs[kind] || !file) throw new Error('Use: photo <file> | client <file> [--blur 2,3] | faces <file> | video <file> "<exercise>" "<detail>" | story <photo> "<words>" "<first name>" "<job>" "<plan>"');
    if (!existsSync(file)) throw new Error(`Can't find ${file}. Check the name and folder, then try again.`);
    mkdirSync(OUT, { recursive: true });
    for (const f of jobs[kind](file, ...rest)) console.log(`Ready: ${f}`);
  } catch (e) { console.error(e.message); process.exitCode = 1; } finally { if (dir) rmSync(dir, { recursive: true, force: true }); }
}
