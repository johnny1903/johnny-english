// Bài thử: máy đang chạy có lấy được phụ đề YouTube không?
import { readFile } from 'node:fs/promises';
import { getVideo, searchVideos } from '../shared/youtube.js';

const index = JSON.parse(await readFile(new URL('../web/data/index.json', import.meta.url), 'utf8'));
const ids = index.topics.flatMap((t) => t.videos.slice(0, 1).map((v) => v.id)).slice(0, 5);
const lines = [];

try {
  lines.push(`search: OK ${(await searchVideos('TED-Ed science')).length} ket qua`);
} catch (error) {
  lines.push(`search: ${error.code ?? 'loi'} ${error.message}`);
}

let ok = 0;
for (const id of ids) {
  await new Promise((resolve) => setTimeout(resolve, 5000));
  try {
    const video = await getVideo(id);
    ok++;
    lines.push(`${id}: OK ${video.sentences.length} cau`);
  } catch (error) {
    lines.push(`${id}: ${error.code} - ${error.message}`);
  }
}
lines.push(`phu de: ${ok}/${ids.length}`);

console.log(lines.join('\n'));
// Ghi chú của GitHub Actions: đọc được qua API công khai.
if (process.env.GITHUB_ACTIONS) console.log(`::notice title=probe::${lines.join('%0A')}`);
