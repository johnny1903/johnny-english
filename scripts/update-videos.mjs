// Tự động lấy video gợi ý (< 5 phút, có phụ đề tiếng Anh) và lưu vào web/data.
import { mkdir, readFile, writeFile, readdir, unlink, rename } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { searchVideos, getVideo } from '../shared/youtube.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.join(root, 'web', 'data');
const videoDir = path.join(dataDir, 'videos');
const MIN = 40;
const MAX = 300;
const PER_TOPIC = 10;
const MIN_SENTENCES = 6;
const DELAY = 2500;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const readJson = (file) => readFile(file, 'utf8').then(JSON.parse).catch(() => null);

async function writeJson(file, value) {
  await writeFile(`${file}.tmp`, JSON.stringify(value));
  await rename(`${file}.tmp`, file);
}

// Xếp xen kẽ theo từng truy vấn, ưu tiên kênh uy tín.
export function rank(lists, channels) {
  const mixed = [];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) for (const list of lists) if (list[i]) mixed.push(list[i]);
  const unique = [...new Map(mixed.map((v) => [v.id, v])).values()];
  const preferred = (v) => (channels.includes(v.channel) ? 0 : 1);
  return unique.filter((v) => v.duration >= MIN && v.duration <= MAX).sort((a, b) => preferred(a) - preferred(b));
}

export async function updateVideos(log = console.log) {
  await mkdir(videoDir, { recursive: true });
  const topics = await readJson(path.join(root, 'scripts', 'topics.json'));
  const previous = await readJson(path.join(dataDir, 'index.json'));
  const oldVideos = (id) => previous?.topics.find((t) => t.id === id)?.videos ?? [];
  // Video đã có trong danh sách cũ thì không để chủ đề khác lấy trùng.
  const used = new Set();
  const done = new Map();
  let blocked = 0; // số lần bị YouTube chặn liên tiếp

  // Chủ đề đang thiếu video được lấy trước.
  const queue = [...topics].sort((a, b) => oldVideos(a.id).length - oldVideos(b.id).length);
  for (const topic of queue) {
    const lists = [];
    for (const query of topic.queries) {
      lists.push(await searchVideos(query).catch(() => []));
    }
    const videos = [];
    for (const candidate of rank(lists, topic.channels)) {
      if (videos.length >= PER_TOPIC) break;
      if (used.has(candidate.id)) continue;
      const file = path.join(videoDir, `${candidate.id}.json`);
      let video = await readJson(file);
      if (!video) {
        if (blocked >= 3) continue;
        await sleep(DELAY); // giãn nhịp để YouTube không chặn
        video = await getVideo(candidate.id).catch((error) => {
          blocked = error.code === 'blocked' ? blocked + 1 : blocked;
          return null;
        });
        if (video) blocked = 0;
        if (!video || video.sentences.length < MIN_SENTENCES || video.duration > MAX) continue;
        await writeJson(file, video);
      }
      used.add(video.id);
      videos.push({ id: video.id, title: video.title, channel: video.channel, duration: video.duration });
    }
    // Lấy chưa đủ (mất mạng, bị chặn) thì bù bằng video cũ.
    for (const old of oldVideos(topic.id)) {
      if (videos.length >= PER_TOPIC) break;
      if (used.has(old.id)) continue;
      used.add(old.id);
      videos.push(old);
    }
    done.set(topic.id, { id: topic.id, name: topic.name, videos });
    log(`${topic.name}: ${videos.length} video`);
  }
  if (blocked >= 3) log('YouTube đang tạm chặn, phần còn thiếu sẽ được lấy ở lần cập nhật sau.');

  const result = topics.map((t) => done.get(t.id));
  const total = result.reduce((n, t) => n + t.videos.length, 0);
  if (!total) throw new Error('Không lấy được video nào (kiểm tra mạng).');
  await writeJson(path.join(dataDir, 'index.json'), { updated: new Date().toISOString(), topics: result });

  for (const name of await readdir(videoDir)) {
    if (!used.has(name.replace('.json', ''))) await unlink(path.join(videoDir, name));
  }
  return total;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  updateVideos()
    .then((total) => console.log(`Xong: ${total} video.`))
    .catch((error) => {
      console.error(error.message);
      process.exit(1);
    });
}
