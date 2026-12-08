// Lưu tiến độ, cài đặt và phụ đề trên thiết bị (localStorage).

const KEY = 'johnny-english';
const DEFAULTS = {
  translation: true,
  ipa: true,
  size: 'm',
  viSize: 'm',
  rate: 1,
  level: 'normal',
  mic: /android/i.test(globalThis.navigator?.userAgent ?? '') ? 'score' : 'both',
};

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

const saved = read(KEY);
export const state = {
  settings: { ...DEFAULTS, ...saved?.settings },
  // id -> { id, title, channel, duration, added, done, saved, mode, shadow, dictation, at }
  lessons: saved?.lessons ?? {},
};

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function lesson(meta) {
  const current = state.lessons[meta.id] ?? { id: meta.id };
  for (const key of ['title', 'channel', 'duration']) if (meta[key]) current[key] = meta[key];
  return (state.lessons[meta.id] = current);
}

export function touch(item) {
  item.at = Date.now();
  persist();
}

export const lessonList = () => Object.values(state.lessons).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));

export function removeLesson(id) {
  delete state.lessons[id];
  try {
    localStorage.removeItem(`${KEY}:video:${id}`);
  } catch {}
  persist();
}

export const cachedVideo = (id) => read(`${KEY}:video:${id}`);

export function cacheVideo(video) {
  try {
    localStorage.setItem(`${KEY}:video:${video.id}`, JSON.stringify(video));
  } catch {}
}
