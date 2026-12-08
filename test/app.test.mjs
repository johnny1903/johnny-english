import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { parseVideoId, matchSpeech, speechScore, pickBlanks, splitPunctuation, normalize, formatTime } from '../web/js/text.js';
import { toWords, buildSentences, parseDuration, pickTrack } from '../shared/youtube.js';
import { rank } from '../scripts/update-videos.mjs';
import { createServer } from '../server.mjs';

const web = new URL('../web/', import.meta.url);

test('đọc được các dạng link YouTube', () => {
  for (const link of [
    'https://www.youtube.com/watch?v=arj7oStGLkU&t=10s',
    'youtu.be/arj7oStGLkU?si=abc',
    'https://m.youtube.com/shorts/arj7oStGLkU',
    'https://www.youtube.com/embed/arj7oStGLkU',
    'arj7oStGLkU',
  ]) assert.equal(parseVideoId(link), 'arj7oStGLkU', link);
  for (const link of ['https://vimeo.com/123', 'https://evil.com/watch?v=arj7oStGLkU', 'xin chao', '']) {
    assert.equal(parseVideoId(link), null, link);
  }
});

test('chấm đọc theo: đúng, thiếu, khác dấu câu', () => {
  const target = "Why'd you dig a hole, though?";
  assert.equal(speechScore(target, matchSpeech(target, 'why’d you dig a hole though')), 100);
  assert.deepEqual(matchSpeech(target, 'why’d you big a hole'), [true, true, false, true, true, false]);
  assert.equal(speechScore(target, matchSpeech(target, '')), 0);
});

test('chọn chỗ trống cố định và hợp lệ', () => {
  const sentence = 'Oh my gosh, you were so jealous you were going to whack this guy.';
  const blanks = pickBlanks(sentence, 3);
  assert.deepEqual(blanks, pickBlanks(sentence, 3));
  assert.ok(blanks.length >= 1 && blanks.length <= 4);
  assert.equal(new Set(blanks).size, blanks.length);
  assert.ok(pickBlanks(sentence, 3, 'easy').length <= 2);
  assert.equal(pickBlanks(sentence, 3, 'all').length, sentence.split(' ').length);
  assert.equal(pickBlanks('I am.', 0).length, 1);
  assert.deepEqual(splitPunctuation('"hole,"'), ['"', 'hole', ',"']);
  assert.equal(normalize('Don’t!'), "don't");
  assert.equal(formatTime(244), '4:04');
});

test('ghép phụ đề thành câu, bỏ chú thích âm thanh', () => {
  const words = toWords({
    events: [
      { tStartMs: 1000, dDurationMs: 2000, segs: [{ utf8: '[Music] Hello there.' }] },
      { tStartMs: 3000, dDurationMs: 2000, segs: [{ utf8: '>> How are\nyou?' }] },
      { tStartMs: 9000, dDurationMs: 1000, segs: [{ utf8: 'Fine', tOffsetMs: 0 }, { utf8: ' thanks', tOffsetMs: 400 }] },
    ],
  });
  const sentences = buildSentences(words);
  assert.deepEqual(sentences.map((s) => s.t), ['Hello there.', 'How are you?', 'Fine thanks']);
  for (const s of sentences) {
    assert.equal(s.w.length, s.t.split(' ').length);
    assert.ok(s.e > s.s);
  }
  assert.ok(buildSentences(toWords({ events: [{ tStartMs: 0, dDurationMs: 30000, segs: [{ utf8: 'word '.repeat(60) }] }] })).every((s) => s.w.length <= 20));
});

test('lọc video gợi ý dưới 5 phút và ưu tiên phụ đề người làm', () => {
  assert.equal(parseDuration('1:02:03'), 3723);
  assert.equal(parseDuration(undefined), 0);
  const list = [{ id: 'a', duration: 301, channel: 'x' }, { id: 'b', duration: 200, channel: 'x' }, { id: 'c', duration: 100, channel: 'TED' }, { id: 'd', duration: 0 }];
  assert.deepEqual(rank([list], ['TED']).map((v) => v.id), ['c', 'b']);
  assert.equal(pickTrack([{ languageCode: 'en', kind: 'asr' }, { languageCode: 'en-GB' }]).languageCode, 'en-GB');
  assert.equal(pickTrack([{ languageCode: 'vi' }]), null);
});

test('dữ liệu video gợi ý đầy đủ', async () => {
  const index = JSON.parse(await readFile(new URL('data/index.json', web), 'utf8'));
  assert.equal(index.topics.length, 11);
  for (const topic of index.topics) {
    assert.ok(topic.videos.length >= 3, `${topic.name} chỉ có ${topic.videos.length} video`);
    for (const meta of topic.videos) {
      assert.ok(meta.duration <= 300, meta.title);
      const video = JSON.parse(await readFile(new URL(`data/videos/${meta.id}.json`, web), 'utf8'));
      assert.ok(video.sentences.length >= 6, meta.title);
    }
  }
});

test('máy chủ phục vụ app, chặn đọc file ngoài thư mục web', async (t) => {
  const server = createServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Johnny English/);
  for (const bad of ['/..%2fserver.mjs', '/%2e%2e%2fpackage.json', '/..%5cserver.mjs']) {
    assert.notEqual((await fetch(base + bad)).status, 200, bad);
  }
  assert.equal((await fetch(`${base}/api/video?id=xx`)).status, 422);
});

test('mọi file giao diện đều được lưu cho chế độ mất mạng', async () => {
  const sw = await readFile(new URL('sw.js', web), 'utf8');
  for (const file of await readdir(new URL('js/', web))) assert.ok(sw.includes(`'js/${file}'`), file);
});
