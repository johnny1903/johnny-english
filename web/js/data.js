// Tải danh sách video, phụ đề, bản dịch tiếng Việt và phiên âm IPA.
import { cachedVideo, cacheVideo } from './store.js';
import { normalize } from './text.js';

let indexPromise = null;

export function loadIndex() {
  indexPromise ??= fetch('data/index.json')
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .catch(() => {
      indexPromise = null;
      return { topics: [] };
    });
  return indexPromise;
}

export function refreshIndex() {
  indexPromise = null;
}

// Chỉ máy tính đang chạy app (start.bat) mới kiểm tra và thêm được video.
export const canAddVideos = () =>
  fetch('api/status')
    .then((r) => r.json())
    .then((s) => s.canAdd === true)
    .catch(() => false);

// Trả về { video } hoặc { error, message, info } khi link không dùng được.
export async function checkVideo(id) {
  try {
    const response = await fetch(`api/video?id=${encodeURIComponent(id)}`);
    const body = await response.json();
    if (response.ok) return { video: body };
    return { error: body.error ?? 'unknown', message: body.message ?? 'Không kiểm tra được video này.', info: body.info };
  } catch {
    return { error: 'network', message: 'Không kết nối được máy chủ. Hãy kiểm tra start.bat còn chạy không.' };
  }
}

export async function addToHome(items) {
  let response;
  try {
    response = await fetch('api/add', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }) });
  } catch {
    throw new Error('Không kết nối được máy chủ. Hãy kiểm tra start.bat còn chạy không.');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || 'Chưa thêm được video.');
  refreshIndex();
  return body;
}

export async function loadVideo(id) {
  const local = cachedVideo(id);
  if (local?.sentences.length) return local;
  const bundled = await fetch(`data/videos/${id}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (bundled?.sentences) return bundled;
  if (local) return local;
  const result = await checkVideo(id);
  if (!result.video) throw new Error('Chưa có phụ đề cho video này.');
  cacheVideo(result.video);
  return result.video;
}

function memo(name) {
  let map;
  try {
    map = new Map(JSON.parse(localStorage.getItem(name)) ?? []);
  } catch {
    map = new Map();
  }
  let timer;
  return {
    get: (k) => map.get(k),
    set(k, v) {
      map.set(k, v);
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          localStorage.setItem(name, JSON.stringify([...map].slice(-1500)));
        } catch {}
      }, 500);
    },
  };
}

const vi = memo('je-vi');
const ipaCache = memo('je-ipa');

async function google(text) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=vi&dt=t&q=${encodeURIComponent(text)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('translate');
  const json = await response.json();
  return json[0].map((part) => part[0]).join('');
}

// Dịch nhiều câu trong một lần gọi để nhẹ mạng. Câu lỗi trả về chuỗi rỗng.
export async function translate(sentences) {
  const missing = [...new Set(sentences.filter((s) => !vi.get(s)))];
  if (missing.length) {
    try {
      const lines = (await google(missing.join('\n'))).split('\n');
      if (lines.length === missing.length) missing.forEach((s, i) => vi.set(s, lines[i].trim()));
      else for (const s of missing) vi.set(s, (await google(s)).trim());
    } catch {}
  }
  return sentences.map((s) => vi.get(s) ?? '');
}

export async function ipa(word) {
  const key = normalize(word);
  if (!key || /\d/.test(key)) return ''; // số (17th, 2024) cho kết quả phiên âm sai
  const known = ipaCache.get(key);
  if (known !== undefined) return known;
  try {
    const response = await fetch(`https://api.datamuse.com/words?sp=${encodeURIComponent(key)}&md=r&ipa=1&max=1`);
    const [entry] = await response.json();
    const tag = entry && normalize(entry.word) === key ? entry.tags?.find((t) => t.startsWith('ipa_pron:')) : null;
    const value = tag ? tag.slice('ipa_pron:'.length) : '';
    ipaCache.set(key, value);
    return value;
  } catch {
    return '';
  }
}
