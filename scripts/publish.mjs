// Thêm video vào trang chủ (web/data) rồi đẩy lên GitHub để điện thoại thấy.
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
export const MINE = { id: 'mine', name: 'Video của tôi' };

export const readJson = (file) => readFile(file, 'utf8').then(JSON.parse).catch(() => null);

async function writeJson(file, value) {
  await writeFile(`${file}.tmp`, JSON.stringify(value));
  await rename(`${file}.tmp`, file);
}

// Video mới xếp lên đầu chủ đề đã chọn, video cũ giữ nguyên phía sau.
export async function addVideos(webDir, items) {
  const dataDir = path.join(webDir, 'data');
  await mkdir(path.join(dataDir, 'videos'), { recursive: true });
  const file = path.join(dataDir, 'index.json');
  const index = (await readJson(file)) ?? { topics: [] };
  const fresh = new Map();
  for (const { video, topic } of items) {
    await writeJson(path.join(dataDir, 'videos', `${video.id}.json`), video);
    let target = index.topics.find((t) => t.id === topic);
    if (!target) {
      target = index.topics.find((t) => t.id === MINE.id);
      if (!target) index.topics.unshift((target = { ...MINE, videos: [] }));
    }
    // Video đã có sẵn (ở bất kỳ chủ đề nào) được chuyển lên đầu, không bị nhân đôi.
    for (const t of index.topics) t.videos = t.videos.filter((v) => v.id !== video.id);
    const meta = { id: video.id, title: video.title, channel: video.channel, duration: video.duration };
    if (!video.sentences.length) meta.noSubs = true;
    if (!fresh.has(target)) fresh.set(target, []);
    fresh.get(target).push(meta);
  }
  for (const [topic, videos] of fresh) topic.videos.unshift(...videos);
  index.updated = new Date().toISOString();
  await writeJson(file, index);
}

function gitIn(root) {
  // Cho phép máy mới hiện cửa sổ đăng nhập GitHub; safe.directory để chạy được từ thư mục chép sang máy khác.
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  const safe = `safe.directory=${path.resolve(root).replaceAll('\\', '/')}`;
  return (...args) => run('git', ['-c', safe, ...args], { cwd: root, env, timeout: 300000 });
}

const lastLine = (error) => String(error.stderr || error.message).trim().split('\n').at(-1);

// Lấy danh sách mới nhất trên GitHub (có thể đã được thêm từ máy khác) trước khi sửa.
export async function syncFromGitHub(root) {
  const git = gitIn(root);
  try {
    await git('pull', '--rebase', '--autostash');
    return { synced: true };
  } catch (error) {
    await git('rebase', '--abort').catch(() => {}); // không để repo kẹt giữa chừng
    return { synced: false, message: lastLine(error) };
  }
}

// Chỉ commit thư mục web/data, không đụng tới file khác đang sửa dở.
export async function publishToGitHub(root) {
  const git = gitIn(root);
  try {
    const branch = (await git('branch', '--show-current')).stdout.trim();
    if (branch !== 'main') return { published: false, message: `Repo đang ở nhánh “${branch}”, không phải “main”.` };
    await git('add', '--', 'web/data');
    const changed = await git('diff', '--cached', '--quiet', '--', 'web/data').then(() => false, () => true);
    if (changed) await git('commit', '-m', 'Thêm video vào trang chủ', '--', 'web/data');
    const synced = await syncFromGitHub(root);
    if (!synced.synced) throw new Error(synced.message);
    await git('push');
    return { published: true, message: 'Đã đẩy lên GitHub. Điện thoại sẽ thấy sau vài phút.' };
  } catch (error) {
    return { published: false, message: `Đã lưu trên máy nhưng chưa đẩy được lên GitHub: ${lastLine(error)}` };
  }
}
