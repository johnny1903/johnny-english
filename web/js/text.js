// Các hàm xử lý chữ thuần tuý (dùng chung cho app và kiểm thử).

const fold = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '');

// Đọc danh sách dán hàng loạt: mỗi dòng một link, dòng "# Tên chủ đề" để chia chủ đề.
export function parseLinkList(text, topics) {
  const items = new Map();
  const invalid = [];
  let topic = null;
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    if (line.startsWith('#')) {
      const name = fold(line);
      const match = topics.find((t) => fold(t.name) === name || fold(t.id) === name)
        ?? (name.length >= 3 ? topics.find((t) => fold(t.name).includes(name)) : null);
      topic = match?.id ?? null;
      continue;
    }
    const ids = line.split(/[\s()\[\]<>"'`,|]+/).filter((part) => /youtu/i.test(part)).map(parseVideoId).filter(Boolean);
    const bare = /^[\w-]{11}$/.test(line) && /[\d_-]/.test(line) ? line : null;
    if (!ids.length && bare) ids.push(bare);
    if (!ids.length && /https?:|youtu|www\./i.test(line)) invalid.push(line);
    for (const id of ids) if (!items.has(id)) items.set(id, { id, topic });
  }
  return { items: [...items.values()], invalid };
}

export const normalize = (word) =>
  String(word).toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}']/gu, '').replace(/^'+|'+$/g, '');

export function parseVideoId(input) {
  const text = String(input).trim();
  if (/^[\w-]{11}$/.test(text)) return text;
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    let id = null;
    if (host === 'youtu.be') id = url.pathname.split('/')[1];
    else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      id = url.searchParams.get('v') ?? url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)/)?.[1];
    }
    return /^[\w-]{11}$/.test(id ?? '') ? id : null;
  } catch {
    return null;
  }
}

// Tìm các từ nói đúng bằng chuỗi con chung dài nhất. Trả về mảng true/false theo từng từ mẫu.
export function matchSpeech(target, spoken) {
  const a = target.split(/\s+/).map(normalize);
  const b = spoken.split(/\s+/).map(normalize).filter(Boolean);
  const table = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i][j] = a[i] && a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const hit = a.map((word) => !word); // dấu câu đứng riêng coi như đúng
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] && a[i] === b[j]) {
      hit[i] = true;
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) i++;
    else j++;
  }
  return hit;
}

export function speechScore(target, hit) {
  const words = target.split(/\s+/);
  const counted = words.map((w, i) => (normalize(w) ? hit[i] : null)).filter((x) => x !== null);
  return counted.length ? Math.round((100 * counted.filter(Boolean).length) / counted.length) : 0;
}

const COMMON = new Set(
  'a an the and or but if of to in on at is am are was were be been i you he she it we they me my your his her its our their this that these those with for from as so not no do does did have has had can will just'.split(' '),
);

// Chọn vị trí các từ bị ẩn trong câu chép chính tả. Kết quả cố định với cùng một câu.
export function pickBlanks(sentence, index, level = 'normal') {
  const words = sentence.split(/\s+/);
  const usable = words.map((w, i) => i).filter((i) => /\p{L}/u.test(normalize(words[i])));
  if (level === 'all') return usable;
  let pool = usable.filter((i) => normalize(words[i]).length >= 3 && !COMMON.has(normalize(words[i])));
  if (!pool.length) pool = usable;
  const ratio = level === 'easy' ? 8 : 4;
  const max = level === 'easy' ? 2 : 4;
  const count = Math.min(pool.length, max, Math.max(1, Math.round(words.length / ratio)));
  let seed = index * 9301 + 49297;
  const random = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const chosen = [];
  const rest = [...pool];
  while (chosen.length < count) chosen.push(...rest.splice(Math.floor(random() * rest.length), 1));
  return chosen.sort((x, y) => x - y);
}

// Tách dấu câu bao quanh để chỉ ẩn phần chữ: "(hole," -> ["(", "hole", ","]
export function splitPunctuation(word) {
  const match = word.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/u);
  return [match[1], match[2], match[3]];
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
