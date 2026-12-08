// Chế độ nghe chép chính tả: nghe từng câu và điền từ còn thiếu.
import { translate } from './data.js';
import { state } from './store.js';
import { normalize, pickBlanks, splitPunctuation, escapeHtml as h } from './text.js';
import { icon, toast } from './ui.js';

export function dictation({ work, controls }, video, api) {
  const lines = video.sentences;
  const stored = state.lessons[video.id]?.dictation;
  // Giữ mức độ của lần làm dở để vị trí chỗ trống không đổi.
  let level = stored?.level ?? state.settings.level;
  const answers = structuredClone(stored?.answers ?? {}); // câu -> { vị trí từ: chữ đã gõ }
  const checked = { ...stored?.checked };
  let index = Math.min(stored?.index ?? 0, lines.length - 1);
  let disposed = false;

  let blanks = lines.map((line, i) => pickBlanks(line.t, i, level));
  const total = () => blanks.reduce((n, b) => n + b.length, 0);
  const value = (i, w) => answers[i]?.[w] ?? '';
  const filled = (i) => blanks[i].filter((w) => value(i, w).trim()).length;
  const answerOf = (i, w) => splitPunctuation(lines[i].t.split(' ')[w])[1];
  const correct = (i, w) => normalize(value(i, w)) === normalize(answerOf(i, w));
  const snapshot = () => ({ level, answers, checked, index });

  function persistProgress() {
    api.save((item) => (item.dictation = snapshot()));
  }

  function sentenceHtml(i) {
    return lines[i].t
      .split(' ')
      .map((word, w) => {
        if (!blanks[i].includes(w)) return `<span>${h(word)}</span>`;
        const [before, core, after] = splitPunctuation(word);
        const done = checked[i];
        const ok = done && correct(i, w);
        return `<span class="blank">${h(before)}<span class="field"><input data-i="${i}" data-w="${w}" value="${h(value(i, w))}" size="${Math.max(3, core.length)}" placeholder="${h(core[0] + '_'.repeat(Math.max(1, core.length - 1)))}" class="${done ? (ok ? 'ok' : 'bad') : ''}" ${done ? 'readonly' : ''} aria-label="Từ còn thiếu" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" enterkeyhint="next">${done && !ok ? `<small>${h(core)}</small>` : ''}</span>${h(after)}</span>`;
      })
      .join(' ');
  }

  function cardHtml(i) {
    const right = checked[i] ? blanks[i].filter((w) => correct(i, w)).length : 0;
    const status = checked[i] ? `Đúng ${right}/${blanks[i].length}` : `Đã điền ${filled(i)}/${blanks[i].length} chỗ trống`;
    return `<article class="q${i === index ? ' active' : ''}" data-q="${i}">
      <div class="q-head"><span class="num">${i + 1}</span><span class="status">${status}</span>
      <button class="icon-btn solid" data-listen="${i}" aria-label="Nghe câu ${i + 1}">${icon('sound')}</button></div>
      <p class="q-text">${sentenceHtml(i)}</p>
      ${checked[i] ? '<p class="vi"></p>' : ''}
      <button class="link" data-check="${i}">${checked[i] ? 'Làm lại câu này' : 'Kiểm tra câu này'}</button></article>`;
  }

  function showTranslation(i) {
    if (!state.settings.translation) return;
    translate([lines[i].t]).then(([text]) => {
      const node = work.querySelector(`[data-q="${i}"] .vi`);
      if (!disposed && node) node.textContent = text;
    });
  }

  function refresh(i) {
    work.querySelector(`[data-q="${i}"]`).outerHTML = cardHtml(i);
    if (checked[i]) showTranslation(i);
  }

  function renderAll() {
    work.className = 'work questions';
    work.innerHTML = `<p class="hint">Nghe, điền chỗ trống rồi kiểm tra. Bấm Enter để sang ô tiếp theo.</p><div class="summary" aria-live="polite" hidden></div>${lines.map((_, i) => cardHtml(i)).join('')}`;
    Object.keys(checked).forEach((i) => showTranslation(Number(i)));
    work.querySelector(`[data-q="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  }

  function renderControls() {
    const done = blanks.reduce((n, _, i) => n + filled(i), 0);
    const allChecked = lines.every((_, i) => checked[i]);
    controls.innerHTML = `<div class="nav-row"><button class="pill" data-step="-1" ${index === 0 ? 'disabled' : ''}>Trước</button>
        <button class="pill grow" data-replay>${icon('sound')} Nghe câu ${index + 1}</button>
        <button class="pill" data-step="1" ${index === lines.length - 1 ? 'disabled' : ''}>Tiếp</button></div>
      <div class="check-row"><button class="pill" data-rate><b>${state.settings.rate}×</b></button>
        <button class="primary grow" data-all>${allChecked ? 'Làm lại từ đầu' : `Kiểm tra bài (${done}/${total()})`}</button></div>`;
  }

  function activate(i, { scroll = false } = {}) {
    if (i !== index) {
      work.querySelector(`[data-q="${index}"]`)?.classList.remove('active');
      index = i;
      work.querySelector(`[data-q="${index}"]`)?.classList.add('active');
      renderControls();
      if (state.lessons[video.id]) persistProgress();
    }
    if (scroll) work.querySelector(`[data-q="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  const listen = () => api.player?.playRange(lines[index].s, lines[index].e);

  function checkOne(i) {
    checked[i] = 1;
    refresh(i);
    persistProgress();
    renderControls();
  }

  const onWork = (event) => {
    const listenButton = event.target.closest('[data-listen]');
    if (listenButton) {
      activate(Number(listenButton.dataset.listen));
      return listen();
    }
    const checkButton = event.target.closest('[data-check]');
    if (checkButton) {
      const i = Number(checkButton.dataset.check);
      activate(i);
      if (!checked[i]) return checkOne(i);
      delete checked[i];
      delete answers[i];
      refresh(i);
      persistProgress();
      return renderControls();
    }
    const card = event.target.closest('[data-q]');
    if (card) activate(Number(card.dataset.q));
  };

  const onInput = (event) => {
    const { i, w } = event.target.dataset;
    if (i === undefined) return;
    (answers[i] ??= {})[w] = event.target.value;
    work.querySelector(`[data-q="${i}"] .status`).textContent = `Đã điền ${filled(Number(i))}/${blanks[i].length} chỗ trống`;
    persistProgress();
    renderControls();
  };

  const onFocus = (event) => {
    if (event.target.dataset.i !== undefined) activate(Number(event.target.dataset.i));
  };

  const onKey = (event) => {
    if (event.key !== 'Enter' || event.target.dataset.i === undefined) return;
    event.preventDefault();
    const i = Number(event.target.dataset.i);
    const position = blanks[i].indexOf(Number(event.target.dataset.w));
    const nextInSentence = blanks[i][position + 1];
    if (nextInSentence !== undefined) return work.querySelector(`input[data-i="${i}"][data-w="${nextInSentence}"]`).focus();
    // Ô cuối của câu: chấm câu này rồi sang câu sau.
    if (!checked[i]) checkOne(i);
    const next = i + 1;
    if (next >= lines.length) return;
    activate(next, { scroll: true });
    work.querySelector(`input[data-i="${next}"]:not([readonly])`)?.focus({ preventScroll: true });
    listen();
  };

  const onControls = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-rate')) api.cycleRate(button);
    else if (button.hasAttribute('data-replay')) listen();
    else if (button.dataset.step) {
      activate(index + Number(button.dataset.step), { scroll: true });
      listen();
    } else if (button.hasAttribute('data-all')) {
      if (lines.every((_, i) => checked[i])) {
        if (!confirm('Xoá các đáp án và làm lại từ đầu?')) return;
        for (const key of Object.keys(answers)) delete answers[key];
        for (const key of Object.keys(checked)) delete checked[key];
        level = state.settings.level;
        blanks = lines.map((line, i) => pickBlanks(line.t, i, level));
        index = 0;
        persistProgress();
        renderAll();
        return renderControls();
      }
      const done = blanks.reduce((n, _, i) => n + filled(i), 0);
      if (done < total() && !confirm(`Còn ${total() - done} chỗ chưa điền sẽ tính là sai. Vẫn kiểm tra?`)) return;
      lines.forEach((_, i) => (checked[i] = 1));
      renderAll();
      const right = blanks.reduce((n, b, i) => n + b.filter((w) => correct(i, w)).length, 0);
      const summary = work.querySelector('.summary');
      summary.hidden = false;
      summary.textContent = `Bạn đúng ${right}/${total()} từ (${Math.round((100 * right) / total())}%).`;
      work.scrollTop = 0;
      persistProgress();
      renderControls();
      toast('Đã chấm bài');
    }
  };

  work.addEventListener('click', onWork);
  work.addEventListener('input', onInput);
  work.addEventListener('focusin', onFocus);
  work.addEventListener('keydown', onKey);
  controls.addEventListener('click', onControls);
  renderAll();
  renderControls();

  return {
    store: persistProgress,
    destroy() {
      disposed = true;
      work.removeEventListener('click', onWork);
      work.removeEventListener('input', onInput);
      work.removeEventListener('focusin', onFocus);
      work.removeEventListener('keydown', onKey);
      controls.removeEventListener('click', onControls);
    },
  };
}
