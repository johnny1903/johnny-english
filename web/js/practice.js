// Khung chung của màn luyện tập: video, nút Bookmark / Complete, chọn chế độ.
import { loadVideo } from './data.js';
import { createPlayer } from './player.js';
import { state, lesson, persist, touch, cacheVideo } from './store.js';
import { escapeHtml as h } from './text.js';
import { icon, toast } from './ui.js';
import { shadowing } from './shadow.js';
import { dictation } from './dictation.js';

const RATES = [0.5, 0.75, 1, 1.25];

export function openPractice(app, mode, id) {
  mode = mode === 'dictation' ? 'dictation' : 'shadow';
  let disposed = false;
  let player = null;
  let view = null;

  app.className = 'practice';
  app.innerHTML = `<header class="bar"><button class="icon-btn" data-back aria-label="Quay lại">${icon('back')}</button>
      <h1>${mode === 'shadow' ? 'Shadowing' : 'Chép chính tả'}</h1>
      <button class="mark" data-mark="saved" disabled>${icon('bookmark')}<span>Bookmark</span></button>
      <button class="mark" data-mark="done" disabled>${icon('check')}<span>Complete</span></button></header>
    <div class="video-box"><div></div></div>
    <div class="work"><p class="empty">Đang lấy phụ đề…</p></div>
    <footer class="controls"></footer>`;

  const root = {
    work: app.querySelector('.work'),
    controls: app.querySelector('.controls'),
  };

  app.querySelector('[data-back]').addEventListener('click', () => {
    if (history.length > 1) history.back();
    else location.hash = '#/';
  });

  (async () => {
    let video;
    try {
      video = await loadVideo(id);
    } catch (error) {
      if (!disposed) root.work.innerHTML = `<p class="empty">${h(error.message)}<br><button class="primary" data-retry>Thử lại</button></p>`;
      root.work.querySelector('[data-retry]')?.addEventListener('click', () => window.dispatchEvent(new HashChangeEvent('hashchange')));
      return;
    }
    if (disposed) return;

    const marks = [...app.querySelectorAll('[data-mark]')];
    const paint = () => {
      for (const button of marks) button.setAttribute('aria-pressed', Boolean(state.lessons[id]?.[button.dataset.mark]));
    };
    // Ghi tiến độ. Được gọi mỗi khi người học chuyển câu hoặc gõ đáp án.
    const save = (change) => {
      const item = lesson(video);
      change(item);
      item.mode = mode;
      touch(item);
    };
    for (const button of marks) {
      button.disabled = false;
      button.addEventListener('click', () => {
        const key = button.dataset.mark;
        save((item) => {
          item[key] = !item[key];
          if (key === 'done' && item.done) item.saved = false;
          if (key === 'saved' && item.saved) item.done = false;
        });
        const on = state.lessons[id][key];
        if (on) cacheVideo(video); // giữ phụ đề kể cả khi danh sách gợi ý đổi
        view?.store();
        persist();
        paint();
        toast(
          key === 'saved'
            ? on ? 'Đã lưu bài đang học vào “Của tôi”' : 'Đã bỏ Bookmark'
            : on ? 'Đã đánh dấu hoàn thành' : 'Đã bỏ đánh dấu hoàn thành',
        );
      });
    }
    paint();

    const controlsApi = {
      get player() {
        return player;
      },
      save,
      cycleRate(button) {
        const next = RATES[(RATES.indexOf(state.settings.rate) + 1) % RATES.length];
        state.settings.rate = next;
        persist();
        player?.setRate(next);
        button.querySelector('b').textContent = `${next}×`;
      },
    };
    if (video.sentences.length) view = (mode === 'shadow' ? shadowing : dictation)(root, video, controlsApi);
    else {
      app.querySelector('.bar h1').textContent = 'Xem video';
      root.work.innerHTML = '<p class="empty">Video này không có phụ đề tiếng Anh nên chỉ xem được, không luyện Shadowing hay chép chính tả.</p>';
    }

    try {
      const created = await createPlayer(app.querySelector('.video-box > div'), id, { captions: false });
      if (disposed) return created.destroy();
      player = created;
      player.setRate(state.settings.rate);
      player.onTick((time, playing) => view?.tick?.(time, playing));
    } catch (error) {
      if (!disposed) app.querySelector('.video-box').innerHTML = `<p>${h(error.message)}</p>`;
    }
  })();

  return () => {
    disposed = true;
    view?.destroy?.();
    player?.destroy();
  };
}
