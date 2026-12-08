import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseVideoId, matchSpeech, speechScore, pickBlanks, splitPunctuation, normalize, formatTime, parseLinkList } from '../web/js/text.js';
import { toWords, buildSentences, parseDuration, pickTrack } from '../shared/youtube.js';
import { addVideos } from '../scripts/publish.mjs';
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

test('đọc thời lượng và chọn phụ đề tiếng Anh', () => {
  assert.equal(parseDuration('1:02:03'), 3723);
  assert.equal(parseDuration(undefined), 0);
  assert.equal(pickTrack([{ languageCode: 'en', kind: 'asr' }, { languageCode: 'en-GB' }]).languageCode, 'en-GB');
  assert.equal(pickTrack([{ languageCode: 'vi' }]), null);
});

test('đọc danh sách dán hàng loạt theo chủ đề', () => {
  const topics = [{ id: 'food', name: 'Ẩm thực' }, { id: 'hse', name: 'HSE - An toàn lao động' }];
  const { items, invalid } = parseLinkList(`# ẩm thực
1. https://www.youtube.com/watch?v=arj7oStGLkU&t=3
[Video hay](https://youtu.be/NHopJHSlVo4)
## HSE
- youtube.com/shorts/7K3KdgDcdYc
https://youtu.be/arj7oStGLkU
# Không có chủ đề này
nKi8iwQ8ZP8
https://vimeo.com/1
Interesting`, topics);
  assert.deepEqual(items, [
    { id: 'arj7oStGLkU', topic: 'food' },
    { id: 'NHopJHSlVo4', topic: 'food' },
    { id: '7K3KdgDcdYc', topic: 'hse' },
    { id: 'nKi8iwQ8ZP8', topic: null },
  ]);
  assert.deepEqual(invalid, ['https://vimeo.com/1']);
});

const sample = (id, sentences = [{ s: 0, e: 1, t: 'Hi.', w: [0] }]) => ({ id, title: id, channel: 'c', duration: 60, sentences });
const tempWeb = async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'je-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
const readIndex = async (dir) => JSON.parse(await readFile(path.join(dir, 'data', 'index.json'), 'utf8'));
const ids = (index, topic) => index.topics.find((x) => x.id === topic).videos.map((v) => v.id);

test('video mới lên đầu chủ đề, video cũ không bị xoá', async (t) => {
  const dir = await tempWeb(t);
  await addVideos(dir, [{ video: sample('old00000001'), topic: 'mine' }]);
  await addVideos(dir, [{ video: sample('new00000001'), topic: 'mine' }, { video: sample('new00000002', []), topic: 'khong-co' }]);
  let index = await readIndex(dir);
  assert.deepEqual(ids(index, 'mine'), ['new00000001', 'new00000002', 'old00000001']);
  assert.equal(index.topics[0].videos[1].noSubs, true);
  await addVideos(dir, [{ video: sample('old00000001'), topic: 'mine' }]);
  index = await readIndex(dir);
  assert.deepEqual(ids(index, 'mine'), ['old00000001', 'new00000001', 'new00000002']);
});

test('chỉ máy này thêm được video; thiếu phụ đề phải được đồng ý', async (t) => {
  const dir = await tempWeb(t);
  let published = 0;
  const server = createServer({
    webDir: dir,
    getVideo: async (id) => {
      if (id === 'nosubs00001') throw Object.assign(new Error('Không có phụ đề'), { code: 'no_captions', info: { title: 'T', channel: 'C', duration: 5 } });
      return sample(id);
    },
    publish: async () => (published++, { published: true, message: 'ok' }),
    sync: async () => {},
  }).listen(0, '127.0.0.1');
  t.after(() => server.close());
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const add = (items, headers = {}) =>
    fetch(`${base}/api/add`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ items }) });

  assert.equal((await fetch(`${base}/api/video?id=good0000001`)).status, 200);
  assert.equal((await fetch(`${base}/api/video?id=nosubs00001`)).status, 422);
  assert.equal((await add([{ id: 'good0000001', topic: 'mine' }], { origin: 'https://evil.example' })).status, 403);
  assert.equal((await add([{ id: 'good0000001' }], { 'content-type': 'text/plain' })).status, 404);
  assert.equal((await add([{ id: 'nosubs00001', topic: 'mine' }])).status, 422);
  assert.equal(published, 0);
  assert.equal((await (await add([{ id: 'good0000001', topic: 'mine' }, { id: 'nosubs00001', topic: 'mine', viewOnly: true }])).json()).added, 2);
  assert.equal(published, 1);
  assert.deepEqual(ids(await readIndex(dir), 'mine'), ['good0000001', 'nosubs00001']);
});

test('mọi video trên trang chủ đều có file phụ đề', async () => {
  const index = JSON.parse(await readFile(new URL('data/index.json', web), 'utf8'));
  assert.ok(index.topics.length >= 11);
  assert.ok(index.topics.reduce((n, topic) => n + topic.videos.length, 0) >= 84);
  for (const topic of index.topics) {
    for (const meta of topic.videos) {
      const video = JSON.parse(await readFile(new URL(`data/videos/${meta.id}.json`, web), 'utf8'));
      assert.ok(meta.noSubs || video.sentences.length, meta.title);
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
