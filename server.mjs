// Máy chủ chạy tại máy tính: phục vụ app, kiểm tra phụ đề và thêm video vào trang chủ.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as youtube from './shared/youtube.js';
import { addVideos, publishToGitHub, syncFromGitHub, readJson } from './scripts/publish.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};
const ID = /^[\w-]{11}$/;

function send(res, status, body, type = TYPES['.json']) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' });
  res.end(body);
}
const json = (res, status, value) => send(res, status, JSON.stringify(value));

// Chỉ chính máy tính này được thêm video (vì thao tác này đẩy lên GitHub).
// Kiểm tra Host và Origin để trang web khác không gọi ké được.
function isOwner(req) {
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const host = req.headers.host ?? '';
  const origin = req.headers.origin;
  return local && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && (!origin || origin === `http://${host}`);
}

async function readBody(req) {
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 100_000) throw new Error('Danh sách quá dài');
  }
  return JSON.parse(text);
}

export function createServer({
  webDir = path.join(root, 'web'),
  getVideo = youtube.getVideo,
  publish = () => publishToGitHub(root),
  sync = () => syncFromGitHub(root),
} = {}) {
  const checked = new Map(); // id -> phụ đề đã lấy được, hoặc thông tin video không có phụ đề
  let adding = Promise.resolve();

  async function check(res, id) {
    const saved = ID.test(id) ? await readJson(path.join(webDir, 'data', 'videos', `${id}.json`)) : null;
    if (saved?.sentences.length) return json(res, 200, { ...saved, cached: true });
    if (checked.get(id)?.sentences.length) return json(res, 200, { ...checked.get(id), cached: true });
    try {
      const video = await getVideo(id);
      checked.set(id, video);
      json(res, 200, video);
    } catch (error) {
      if (error.info) checked.set(id, { id, ...error.info, sentences: [] });
      json(res, 422, { error: error.code ?? 'unknown', message: error.message, info: error.info });
    }
  }

  async function add(req, res) {
    const { items } = await readBody(req);
    const ready = [];
    for (const item of Array.isArray(items) ? items : []) {
      if (!ID.test(item?.id ?? '')) continue;
      const video = checked.get(item.id) ?? (await readJson(path.join(webDir, 'data', 'videos', `${item.id}.json`)));
      // Video không có phụ đề chỉ được thêm khi người dùng đồng ý.
      if (video && (video.sentences.length || item.viewOnly)) ready.push({ video, topic: String(item.topic ?? '') });
    }
    if (!ready.length) return json(res, 422, { message: 'Chưa có video nào được kiểm tra. Hãy bấm kiểm tra lại.' });
    await sync();
    await addVideos(webDir, ready);
    json(res, 200, { added: ready.length, ...(await publish()) });
  }

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/status') return json(res, 200, { canAdd: isOwner(req) });
      if (url.pathname.startsWith('/api/')) {
        if (!isOwner(req)) return json(res, 403, { message: 'Chỉ thêm được video trên máy tính đang chạy app.' });
        if (url.pathname === '/api/video') return await check(res, url.searchParams.get('id') ?? '');
        if (url.pathname === '/api/add' && req.method === 'POST' && req.headers['content-type'] === 'application/json') {
          // Xử lý lần lượt để hai lần bấm không ghi đè nhau.
          return await (adding = adding.catch(() => {}).then(() => add(req, res)));
        }
        return json(res, 404, {});
      }
      const web = path.resolve(webDir);
      let file = path.join(web, decodeURIComponent(url.pathname));
      if (file !== web && !file.startsWith(web + path.sep)) return send(res, 403, '{}');
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      send(res, 200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
    } catch (error) {
      if (req.url.startsWith('/api/')) return json(res, 500, { message: error.message });
      send(res, 404, '{}');
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lan = process.argv.includes('--lan');
  const port = Number(process.env.PORT) || 5173;
  const local = `http://localhost:${port}`;
  const open = () => process.argv.includes('--open') && exec(process.platform === 'win32' ? `start "" ${local}` : `open ${local}`);
  const server = createServer();
  server.on('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.log(`App đã chạy sẵn ở một cửa sổ khác: ${local}`);
    open();
  });
  server.listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    // Máy này có thể đang cũ hơn GitHub: cập nhật danh sách khi mở.
    syncFromGitHub(root).then((r) => r.synced || console.log('Chưa đồng bộ được với GitHub:', r.message));
    console.log(`Johnny English đang chạy tại ${local}`);
    if (lan) {
      for (const net of Object.values(os.networkInterfaces()).flat()) {
        if (net.family === 'IPv4' && !net.internal) console.log(`Trên điện thoại cùng Wi-Fi: http://${net.address}:${port}`);
      }
    }
    open();
  });
}
