// Truy cập YouTube phía máy chủ (Node). Chỉ dùng fetch, không cần thư viện.

const API = 'https://www.youtube.com/youtubei/v1/';
const WEB = { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00', hl: 'en', gl: 'US' } };
const PLAYER_CLIENTS = [
  { client: { clientName: 'ANDROID', clientVersion: '20.10.38', androidSdkVersion: 30, hl: 'en' } },
  { client: { clientName: 'IOS', clientVersion: '20.10.4', hl: 'en' } },
];

export class YouTubeError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

async function post(endpoint, body) {
  const res = await fetch(`${API}${endpoint}?prettyPrint=false`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new YouTubeError('blocked', `YouTube trả về lỗi ${res.status}`);
  return res.json();
}

export function parseDuration(text) {
  if (!/^\d+(:\d{2}){1,2}$/.test(text || '')) return 0;
  return text.split(':').reduce((total, part) => total * 60 + Number(part), 0);
}

export async function searchVideos(query) {
  const json = await post('search', { context: WEB, query });
  const found = [];
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    const v = node.videoRenderer;
    if (v?.videoId) {
      found.push({
        id: v.videoId,
        title: v.title?.runs?.map((r) => r.text).join('') ?? '',
        channel: v.ownerText?.runs?.[0]?.text ?? '',
        duration: parseDuration(v.lengthText?.simpleText),
      });
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(json);
  return found;
}

const clean = (text) =>
  text
    .replace(/\[[^\]]*\]|\([^)]*\)|♪|♫/g, ' ')
    .replace(/>>+/g, ' ')
    .replace(/^\s*-\s+/, '')
    .replace(/^\s*[A-Z][A-Z .'-]{1,30}:\s/, ' ')
    .replace(/\s+/g, ' ')
    .trim();

// Chuyển dữ liệu phụ đề json3 thành danh sách từ có mốc thời gian (giây).
export function toWords(json3) {
  const words = [];
  for (const event of json3?.events ?? []) {
    if (!event.segs) continue;
    const start = event.tStartMs / 1000;
    const end = start + (event.dDurationMs ?? 2000) / 1000;
    const timed = event.segs.some((s) => s.tOffsetMs !== undefined);
    if (timed) {
      for (const seg of event.segs) {
        const at = start + (seg.tOffsetMs ?? 0) / 1000;
        for (const w of clean(seg.utf8 ?? '').split(' ').filter(Boolean)) {
          words.push({ w, s: at, e: Math.min(end, at + 0.8) });
        }
      }
    } else {
      // Phụ đề không có mốc theo từ: chia thời gian theo độ dài chữ.
      const list = clean(event.segs.map((s) => s.utf8 ?? '').join('')).split(' ').filter(Boolean);
      const chars = list.reduce((n, w) => n + w.length + 1, 0);
      let at = start;
      for (const w of list) {
        const length = ((end - start) * (w.length + 1)) / chars;
        words.push({ w, s: at, e: at + length });
        at += length;
      }
    }
  }
  words.sort((a, b) => a.s - b.s);
  for (let i = 0; i < words.length - 1; i++) words[i].e = Math.max(words[i].s, Math.min(words[i].e, words[i + 1].s));
  return words;
}

// Gộp từ thành câu vừa đủ ngắn để đọc theo.
export function buildSentences(words) {
  const sentences = [];
  let group = [];
  const flush = () => {
    if (!group.length) return;
    sentences.push({
      s: +group[0].s.toFixed(2),
      e: +group.at(-1).e.toFixed(2),
      t: group.map((x) => x.w).join(' '),
      w: group.map((x) => +x.s.toFixed(2)),
    });
    group = [];
  };
  words.forEach((word, i) => {
    group.push(word);
    const next = words[i + 1];
    const stop = /[.?!…]["'”’)]*$/.test(word.w) && !/^(Mr|Mrs|Ms|Dr|St|vs|e\.g|i\.e)\.$/i.test(word.w);
    const gap = next && next.s - word.e > 1.2;
    const soft = group.length >= 12 && /[,;:—]$/.test(word.w);
    if (stop || gap || soft || group.length >= 20) flush();
  });
  flush();
  return sentences;
}

export function pickTrack(tracks) {
  const english = (tracks ?? []).filter((t) => /^en\b/.test(t.languageCode));
  return english.find((t) => t.kind !== 'asr') ?? english[0] ?? null;
}

export async function getVideo(id) {
  if (!/^[\w-]{11}$/.test(id)) throw new YouTubeError('bad_id', 'Link YouTube không hợp lệ');
  let failure = new YouTubeError('unavailable', 'Không mở được video này');
  for (const context of PLAYER_CLIENTS) {
    try {
      const player = await post('player', { context, videoId: id });
      const status = player.playabilityStatus ?? {};
      if (status.status !== 'OK') {
        const bot = /bot|sign in/i.test(status.reason ?? '');
        failure = new YouTubeError(bot ? 'blocked' : 'unavailable', status.reason || 'Video không khả dụng');
        continue;
      }
      if (status.playableInEmbed === false) throw new YouTubeError('no_embed', 'Chủ video không cho phép phát trong ứng dụng khác');
      const details = player.videoDetails ?? {};
      const info = { title: details.title ?? id, channel: details.author ?? '', duration: Number(details.lengthSeconds ?? 0) };
      const noCaptions = (message) => Object.assign(new YouTubeError('no_captions', message), { info });
      const track = pickTrack(player.captions?.playerCaptionsTracklistRenderer?.captionTracks);
      if (!track) {
        failure = noCaptions('Video này không có phụ đề tiếng Anh');
        continue;
      }
      const url = new URL(track.baseUrl);
      url.searchParams.set('fmt', 'json3');
      const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new YouTubeError('blocked', 'YouTube đang tạm chặn việc lấy phụ đề. Hãy thử lại sau ít phút.');
      const sentences = buildSentences(toWords(await res.json()));
      if (!sentences.length) throw noCaptions('Phụ đề của video này đang trống');
      return {
        id,
        ...info,
        auto: track.kind === 'asr',
        sentences,
      };
    } catch (error) {
      failure = error instanceof YouTubeError ? error : new YouTubeError('network', 'Không kết nối được YouTube');
      // Bị chặn thì không gọi dồn thêm.
      if (failure.code === 'no_embed' || failure.code === 'blocked') break;
    }
  }
  throw failure;
}
