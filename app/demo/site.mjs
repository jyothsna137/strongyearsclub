// npm run site: preview the public website. The Login button opens the local app demo (npm run demo, in a second terminal).
import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path';
const ROOT = new URL('../../', import.meta.url).pathname, PORT = +(process.env.PORT ?? 4400);
const TYPE = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp4': 'video/mp4' };
createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = join(ROOT, normalize(path === '/' ? 'index.html' : path));
    if (!/^(index\.html|photos\/|brand\/)/.test(file.slice(ROOT.length))) throw new Error('not public'); let data = await readFile(file);
    if (file.endsWith('index.html')) data = data.toString().replace('const MEMBER_APP="";', 'const MEMBER_APP="http://localhost:4300";');
    res.writeHead(200, { 'content-type': TYPE[extname(file)] ?? 'application/octet-stream' }); res.end(data);
  } catch { res.writeHead(404); res.end('Not found'); }
}).listen(PORT, '127.0.0.1', () => console.log(`Website preview at http://localhost:${PORT}`));
