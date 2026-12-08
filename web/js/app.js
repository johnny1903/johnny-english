// Điều hướng và các trang: Trang chủ, Chủ đề, Của tôi, Cài đặt.
import { loadIndex, loadVideo } from './data.js';
import { state, lesson, lessonList, removeLesson, touch, cachedVideo } from './store.js';
import { parseVideoId, formatTime, escapeHtml as h } from './text.js';
import { icon, openSheet, closeSheet, toast } from './ui.js';
import { applySettings, settingsForm, bindSettings } from './settings.js';
import { openPractice } from './practice.js';

const app = document.getElementById('app');
const known = new Map(); // id -> thông tin video đã hiển thị
let leave = null;
let renderId = 0;

function card(video) {
  known.set(video.id, video);
  const item = state.lessons[video.id];
  const badge = item?.done
    ? `<span class="badge done">${icon('check')} Đã xong</span>`
    : item?.saved
      ? `<span class="badge">${icon('bookmark')} Đang học</span>`
      : '';
  return `<button class="card" data-video="${video.id}">
    <span class="thumb"><img loading="lazy" alt="" src="https://i.ytimg.com/vi/${video.id}/mqdefault.jpg">${badge}
    ${video.duration ? `<span class="time">${formatTime(video.duration)}</span>` : ''}</span>
    <span class="card-title">${h(video.title || video.id)}</span><span class="card-sub">${h(video.channel || '')}</span></button>`;
}

function shell(tab, content) {
  const link = (name, href, iconName, label) =>
    `<a href="${href}" ${tab === name ? 'aria-current="page"' : ''}>${icon(iconName)}<span>${label}</span></a>`;
  app.className = 'shell';
  app.innerHTML = `<header class="top"><a href="#/" class="logo">Johnny <b>English</b></a>
    <button class="add-btn" data-add>${icon('plus')}<span>Thêm link</span></button></header>
    <main>${content}</main>
    <nav class="tabs">${link('home', '#/', 'home', 'Trang chủ')}${link('library', '#/library', 'bookmark', 'Của tôi')}${link('settings', '#/settings', 'gear', 'Cài đặt')}</nav>`;
}

async function homePage(current) {
  shell('home', '<p class="empty">Đang tải video…</p>');
  const { topics } = await loadIndex();
  if (current !== renderId) return;
  const rows = topics
    .filter((t) => t.videos.length)
    .map(
      (t) => `<section><div class="row-head"><h2>${h(t.name)}</h2><a href="#/topic/${t.id}">Xem tất cả ›</a></div>
        <div class="row">${t.videos.slice(0, 6).map(card).join('')}</div></section>`,
    )
    .join('');
  app.querySelector('main').innerHTML =
    rows || '<p class="empty">Chưa có video gợi ý. Hãy kiểm tra mạng rồi tải lại trang, hoặc bấm “Thêm link”.</p>';
}

async function topicPage(id, current) {
  shell('home', '');
  const topic = (await loadIndex()).topics.find((t) => t.id === id);
  if (current !== renderId) return;
  app.querySelector('main').innerHTML = `<div class="page-head"><a class="icon-btn" href="#/" aria-label="Quay lại">${icon('back')}</a><h1>${h(topic?.name ?? 'Không tìm thấy')}</h1></div>
    <div class="grid">${(topic?.videos ?? []).map(card).join('')}</div>`;
}

const FILTERS = [
  ['learning', 'Đang học', (l) => l.saved && !l.done, 'Bấm nút Bookmark khi đang luyện để lưu bài dang dở vào đây.'],
  ['done', 'Đã hoàn thành', (l) => l.done, 'Bấm nút Complete khi học xong một bài.'],
  ['added', 'Link đã thêm', (l) => l.added, 'Bấm “Thêm link” để luyện với video bạn chọn.'],
];

function libraryPage(filterId) {
  const [id, , test, emptyText] = FILTERS.find((f) => f[0] === filterId) ?? FILTERS[0];
  const items = lessonList().filter(test);
  shell(
    'library',
    `<div class="chips">${FILTERS.map(([key, label, t]) => `<a href="#/library/${key}" ${key === id ? 'aria-current="true"' : ''}>${label} (${lessonList().filter(t).length})</a>`).join('')}</div>
    ${items.length ? `<div class="grid">${items.map((l) => `<div class="grid-item">${card(l)}<button class="remove" data-remove="${l.id}">${icon('trash')} Xoá khỏi danh sách</button></div>`).join('')}</div>` : `<p class="empty">${emptyText}</p>`}`,
  );
}

function settingsPage() {
  shell('settings', `<div class="panel">${settingsForm()}<p class="hint">Tiến độ học được lưu ngay trên thiết bị này.</p></div>`);
  bindSettings(app.querySelector('.panel'));
}

function chooseMode(id) {
  const video = known.get(id) ?? state.lessons[id] ?? { id };
  const saved = state.lessons[id];
  const resume = (mode) => (saved?.saved && saved.mode === mode ? '<em>Tiếp tục chỗ đang dở</em>' : '');
  openSheet(`<h2>Chọn chế độ luyện tập</h2><p class="sheet-sub">${h(video.title || '')}</p>
    <a class="mode" href="#/practice/shadow/${id}" data-close>${icon('mic')}<span><b>Luyện Shadowing</b>Nghe, đọc theo từng câu và xem từ nào nói chưa đúng.${resume('shadow')}</span></a>
    <a class="mode" href="#/practice/dictation/${id}" data-close>${icon('text')}<span><b>Nghe chép chính tả</b>Nghe và gõ các từ còn thiếu.${resume('dictation')}</span></a>`);
}

function addLink() {
  openSheet(
    `<h2>Thêm video YouTube</h2>
    <form><input name="url" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" aria-label="Link YouTube" required autocomplete="off">
    <p class="form-error" role="alert"></p><button class="primary">Lấy phụ đề và luyện tập</button></form>`,
    (card) => {
      const form = card.querySelector('form');
      const error = form.querySelector('.form-error');
      const button = form.querySelector('button');
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const id = parseVideoId(form.url.value);
        if (!id) return void (error.textContent = 'Link này không phải video YouTube.');
        button.disabled = true;
        button.textContent = 'Đang lấy phụ đề…';
        error.textContent = '';
        try {
          const video = await loadVideo(id);
          const item = lesson(video);
          item.added = true;
          touch(item);
          if (!form.isConnected) return;
          known.set(id, video);
          chooseMode(id);
        } catch (problem) {
          error.textContent = problem.message;
          button.disabled = false;
          button.textContent = 'Thử lại';
        }
      });
    },
  );
}

app.addEventListener('click', (event) => {
  const video = event.target.closest('[data-video]');
  if (video) return chooseMode(video.dataset.video);
  if (event.target.closest('[data-add]')) return addLink();
  const remove = event.target.closest('[data-remove]');
  if (remove) {
    const title = state.lessons[remove.dataset.remove]?.title ?? '';
    if (!confirm(`Xoá bài “${title}” cùng tiến độ đã lưu?`)) return;
    removeLesson(remove.dataset.remove);
    toast('Đã xoá khỏi danh sách');
    render();
  }
});

function render() {
  const current = ++renderId;
  leave?.();
  leave = null;
  closeSheet();
  window.scrollTo(0, 0);
  const [, page = '', first, second] = location.hash.split('/');
  if (page === 'practice' && /^[\w-]{11}$/.test(second ?? '')) leave = openPractice(app, first, second);
  else if (page === 'topic') topicPage(first, current);
  else if (page === 'library') libraryPage(first);
  else if (page === 'settings') settingsPage();
  else homePage(current);
}

applySettings();
window.addEventListener('hashchange', render);
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
