// Máy chủ chạy tại máy tính: phục vụ app và lấy phụ đề cho link do bạn thêm.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getVideo } from './shared/youtube.js';
import { updateVideos } from './scripts/update-videos.mjs';

const web = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function send(res, status, body, type = TYPES['.json']) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' });
  res.end(body);
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/video') {
        try {
          return send(res, 200, JSON.stringify(await getVideo(url.searchParams.get('id') ?? '')));
        } catch (error) {
          return send(res, 422, JSON.stringify({ error: error.code ?? 'unknown', message: error.message }));
        }
      }
      let file = path.join(web, decodeURIComponent(url.pathname));
      if (file !== web && !file.startsWith(web + path.sep)) return send(res, 403, '{}');
      if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
      send(res, 200, await readFile(file), TYPES[path.extname(file)] ?? 'application/octet-stream');
    } catch {
      send(res, 404, '{}');
    }
  });
}

async function refreshIfStale() {
  const index = await readFile(path.join(web, 'data', 'index.json'), 'utf8').then(JSON.parse).catch(() => null);
  // Cập nhật mỗi ngày; nếu còn chủ đề thiếu video thì thử lại sau 1 giờ.
  const hours = index?.topics.some((t) => t.videos.length < 3) ? 1 : 24;
  if (index && Date.now() - Date.parse(index.updated) < hours * 3600 * 1000) return;
  console.log('Đang cập nhật video gợi ý...');
  await updateVideos().catch((error) => console.log('Chưa cập nhật được:', error.message));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lan = process.argv.includes('--lan');
  const port = Number(process.env.PORT) || 5173;
  createServer().listen(port, lan ? '0.0.0.0' : '127.0.0.1', () => {
    const local = `http://localhost:${port}`;
    console.log(`Johnny English đang chạy tại ${local}`);
    if (lan) {
      for (const net of Object.values(os.networkInterfaces()).flat()) {
        if (net.family === 'IPv4' && !net.internal) console.log(`Trên điện thoại cùng Wi-Fi: http://${net.address}:${port}`);
      }
    }
    if (process.argv.includes('--open')) exec(process.platform === 'win32' ? `start "" ${local}` : `open ${local}`);
    // Kiểm tra ngay khi mở và mỗi giờ sau đó (không chạy chồng lên nhau).
    let running = false;
    const check = async () => {
      if (running) return;
      running = true;
      await refreshIfStale().finally(() => (running = false));
    };
    check();
    setInterval(check, 3600 * 1000).unref();
  });
}
