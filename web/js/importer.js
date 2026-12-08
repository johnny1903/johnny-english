// Thêm video vào trang chủ: một link (hộp thoại) hoặc dán hàng loạt (trang riêng).
import { loadIndex, canAddVideos, checkVideo, addToHome } from './data.js';
import { lesson, touch } from './store.js';
import { parseVideoId, parseLinkList, formatTime, escapeHtml as h } from './text.js';
import { openSheet, closeSheet, toast } from './ui.js';

const MINE = { id: 'mine', name: 'Video của tôi' };
const DELAY = 2500; // giãn nhịp để YouTube ít chặn
// Hướng dẫn hiện mỗi lần chọn thêm link, trên máy tính lẫn điện thoại.
function guide(onComputer) {
  const steps = onComputer
    ? ['Giữ cửa sổ đen của start.bat đang mở.', 'Dán link, chờ app kiểm tra phụ đề.', 'Thêm xong, đợi vài phút rồi mở app trên điện thoại.', 'Máy mới dùng lần đầu sẽ hỏi đăng nhập GitHub.']
    : ['Chép toàn bộ thư mục dự án vào một máy tính Windows (hoặc dùng máy đang có).', 'Bấm đúp start.bat, trình duyệt tự mở app.', 'Thêm link ngay trong trang vừa mở trên máy tính.', 'Đợi vài phút rồi mở lại app trên điện thoại để thấy video mới.'];
  return `<div class="guide"><b>${onComputer ? 'Hướng dẫn thêm video' : 'Điện thoại không thêm được video. Hãy làm trên máy tính:'}</b>
    <ol>${steps.map((step) => `<li>${step}</li>`).join('')}</ol></div>`;
}

async function topicList() {
  const { topics } = await loadIndex();
  return [...topics.filter((t) => t.id !== MINE.id), MINE];
}

const options = (topics, selected) =>
  topics.map((t) => `<option value="${t.id}" ${t.id === (selected ?? MINE.id) ? 'selected' : ''}>${h(t.name)}</option>`).join('');

// Ghi vào mục “Link đã thêm” trên máy này.
function remember(video) {
  const item = lesson(video);
  item.added = true;
  touch(item);
}

export function addLink(onAdded) {
  openSheet('<h2>Thêm video YouTube</h2><div class="add-body"><p class="sheet-sub">Đang mở…</p></div>', async (card) => {
    const body = card.querySelector('.add-body');
    const allowed = await canAddVideos();
    if (!body.isConnected) return;
    if (!allowed) return void (body.innerHTML = guide(false));
    const topics = await topicList();
    body.innerHTML = `${guide(true)}<form><input name="url" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" aria-label="Link YouTube" required autocomplete="off">
      <label class="field-label">Thêm vào chủ đề<select name="topic">${options(topics)}</select></label>
      <p class="form-error" role="alert"></p><div class="actions"><button class="primary">Kiểm tra và thêm</button></div></form>`;
    const form = body.querySelector('form');
    const message = form.querySelector('.form-error');
    const actions = form.querySelector('.actions');

    const reset = () => {
      message.textContent = '';
      actions.innerHTML = '<button class="primary">Kiểm tra và thêm</button>';
    };
    form.url.addEventListener('input', reset);

    async function add(video, viewOnly) {
      actions.innerHTML = '<button class="primary" disabled>Đang thêm…</button>';
      try {
        const result = await addToHome([{ id: video.id, topic: form.topic.value, viewOnly }]);
        remember(video);
        toast(result.message);
        if (!form.isConnected) return;
        closeSheet();
        onAdded({ ...video, noSubs: viewOnly });
      } catch (error) {
        reset();
        message.textContent = error.message;
      }
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const id = parseVideoId(form.url.value);
      if (!id) return void (message.textContent = 'Link này không phải video YouTube.');
      message.textContent = '';
      actions.innerHTML = '<button class="primary" disabled>Đang kiểm tra phụ đề…</button>';
      const result = await checkVideo(id);
      if (!form.isConnected) return;
      if (result.video) return add(result.video, false);
      reset();
      message.textContent = result.message;
      if (result.error !== 'no_captions') return;
      // Không có phụ đề: người dùng chọn bỏ hoặc vẫn thêm.
      message.textContent = `${result.message}. Nếu vẫn thêm, bạn chỉ xem được video, không luyện Shadowing hay chép chính tả.`;
      actions.innerHTML = '<button type="button" class="pill" data-drop>Loại bỏ</button><button type="button" class="primary" data-keep>Vẫn thêm</button>';
      actions.querySelector('[data-drop]').onclick = closeSheet;
      actions.querySelector('[data-keep]').onclick = () => add({ id, ...result.info }, true);
    });
  });
}

export function importPage(main) {
  let disposed = false;
  main.innerHTML = '<div class="panel"><h2>Dán link hàng loạt</h2><div class="import-body"><p class="hint">Đang mở…</p></div></div>';
  const body = main.querySelector('.import-body');

  (async () => {
    if (!(await canAddVideos())) return void (body.innerHTML = guide(false));
    const topics = await topicList();
    if (disposed) return;
    body.innerHTML = `${guide(true)}<p class="hint">Mỗi dòng một link. Dòng <b># Ẩm thực</b> dùng để chia chủ đề.</p>
      <textarea rows="8" aria-label="Danh sách link" placeholder="# Ẩm thực&#10;https://www.youtube.com/watch?v=…&#10;https://youtu.be/…"></textarea>
      <label class="field-label">Chủ đề cho link không ghi chủ đề<select data-default>${options(topics)}</select></label>
      <button class="primary wide" data-check>Kiểm tra link</button>
      <p class="hint" data-status role="status"></p>
      <ul class="checks"></ul>
      <div class="update-bar" hidden><button class="pill" data-all>Chọn tất cả</button><button class="primary grow" data-update disabled>Update</button></div>`;

    const textarea = body.querySelector('textarea');
    const checkButton = body.querySelector('[data-check]');
    const status = body.querySelector('[data-status]');
    const list = body.querySelector('.checks');
    const bar = body.querySelector('.update-bar');
    const update = body.querySelector('[data-update]');
    let rows = [];

    const picked = () => rows.filter((r) => r.box.checked);
    const count = () => {
      const n = picked().length;
      update.disabled = !n;
      update.textContent = n ? `Update (${n} video)` : 'Update';
    };
    list.addEventListener('change', count);

    body.querySelector('[data-all]').addEventListener('click', () => {
      for (const row of rows) if (!row.box.disabled) row.box.checked = true;
      count();
    });

    checkButton.addEventListener('click', async () => {
      const { items, invalid } = parseLinkList(textarea.value, topics);
      if (!items.length) return void (status.textContent = 'Không thấy link YouTube nào.');
      checkButton.disabled = true;
      bar.hidden = true;
      const fallback = body.querySelector('[data-default]').value;
      list.innerHTML = items
        .map((item) => `<li><input type="checkbox" disabled aria-label="Chọn video"><div class="info"><b>youtu.be/${item.id}</b><small>Đang chờ…</small>
          <select aria-label="Chủ đề">${options(topics, item.topic ?? fallback)}</select></div></li>`)
        .join('');
      rows = items.map((item, i) => {
        const node = list.children[i];
        return { ...item, box: node.querySelector('input'), title: node.querySelector('b'), note: node.querySelector('small'), select: node.querySelector('select') };
      });
      count();

      let good = 0;
      let blocked = false;
      for (const [i, row] of rows.entries()) {
        if (blocked) {
          row.note.textContent = 'Chưa kiểm tra';
          continue;
        }
        status.textContent = `Đang kiểm tra ${i + 1}/${rows.length}…`;
        row.note.textContent = 'Đang kiểm tra…';
        const result = await checkVideo(row.id);
        if (disposed) return;
        if (result.video) {
          good++;
          row.video = result.video;
          row.title.textContent = result.video.title;
          row.note.textContent = `Phù hợp · ${formatTime(result.video.duration)} · ${result.video.auto ? 'phụ đề tự động' : 'có phụ đề'}`;
          row.note.className = 'ok';
          row.box.disabled = false;
        } else {
          if (result.info) row.title.textContent = result.info.title;
          row.note.textContent = result.message;
          row.note.className = 'bad';
          blocked = result.error === 'blocked';
        }
        if (!result.video?.cached && i < rows.length - 1 && !blocked) await new Promise((resolve) => setTimeout(resolve, DELAY));
        if (disposed) return;
      }
      status.textContent = [
        `${good}/${rows.length} link phù hợp.`,
        invalid.length ? `${invalid.length} dòng không phải link video YouTube.` : '',
        blocked ? 'YouTube đang tạm chặn: hãy thêm các video phù hợp trước, rồi kiểm tra phần còn lại sau.' : '',
      ].filter(Boolean).join(' ');
      checkButton.disabled = false;
      bar.hidden = !good;
    });

    update.addEventListener('click', async () => {
      const chosen = picked();
      update.disabled = true;
      checkButton.disabled = true;
      update.textContent = 'Đang cập nhật…';
      try {
        const result = await addToHome(chosen.map((r) => ({ id: r.id, topic: r.select.value })));
        chosen.forEach((r) => remember(r.video));
        if (disposed) return;
        for (const row of chosen) {
          row.box.checked = false;
          row.box.disabled = true;
          row.note.textContent = 'Đã thêm lên đầu danh sách';
        }
        status.textContent = `Đã thêm ${result.added} video. ${result.message}`;
      } catch (error) {
        if (disposed) return;
        status.textContent = error.message;
      }
      checkButton.disabled = false;
      count();
    });
  })();

  return () => {
    disposed = true;
  };
}
