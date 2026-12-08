// Chế độ Shadowing: danh sách câu và màn đọc theo từng câu có chấm điểm.
import { translate, ipa } from './data.js';
import { state, persist } from './store.js';
import { matchSpeech, speechScore, escapeHtml as h } from './text.js';
import { icon, toast, openSheet } from './ui.js';
import { settingsForm, bindSettings } from './settings.js';
import { createRecorder } from './mic.js';

const CHUNK = 20;

export function shadowing({ work, controls }, video, api) {
  const lines = video.sentences;
  let index = Math.min(state.lessons[video.id]?.shadow ?? 0, lines.length - 1);
  let detail = false;
  let loop = false;
  let activeWord = -1;
  let wasPlaying = null;
  let observer = null;
  let disposed = false;
  const results = new Map(); // câu -> { hit, score, heard }
  const recorder = createRecorder({ onChange: () => !disposed && detail && renderControls(), onResult: showResult });

  const words = (line) => line.t.split(' ');

  function select(next, { scroll = true } = {}) {
    index = Math.max(0, Math.min(lines.length - 1, next));
    activeWord = -1;
    if (state.lessons[video.id]) api.save((item) => (item.shadow = index));
    if (detail) return renderDetail();
    work.querySelectorAll('.line.active').forEach((el) => {
      el.classList.remove('active');
      el.querySelector('.said')?.classList.remove('said');
    });
    const element = work.querySelector(`.line[data-i="${index}"]`);
    element?.classList.add('active');
    if (scroll) element?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function playLine() {
    api.player?.playRange(lines[index].s, lines[index].e, { loop });
  }

  async function fillTranslations(start) {
    const chunk = lines.slice(start, start + CHUNK);
    const translated = await translate(chunk.map((l) => l.t));
    if (disposed || detail) return;
    translated.forEach((text, i) => {
      const node = work.querySelector(`.line[data-i="${start + i}"] .vi`);
      if (node) node.textContent = text;
    });
  }

  function renderList() {
    observer?.disconnect();
    work.className = 'work lines';
    work.innerHTML = lines
      .map(
        (line, i) => `<button class="line${i === index ? ' active' : ''}" data-i="${i}"><span class="en">${words(line)
          .map((w) => `<span>${h(w)}</span>`)
          .join(' ')}</span>${state.settings.translation ? '<span class="vi"></span>' : ''}</button>`,
      )
      .join('');
    if (state.settings.translation) {
      const requested = new Set();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const start = Math.floor(Number(entry.target.dataset.i) / CHUNK) * CHUNK;
            if (!requested.has(start)) {
              requested.add(start);
              fillTranslations(start);
            }
          }
        },
        { root: work, rootMargin: '200px' },
      );
      work.querySelectorAll('.line').forEach((el) => observer.observe(el));
    }
    work.querySelector('.line.active')?.scrollIntoView({ block: 'start' });
  }

  function renderDetail() {
    observer?.disconnect();
    const line = lines[index];
    const result = results.get(index);
    work.className = 'work';
    work.innerHTML = `<div class="detail-head"><button class="icon-btn" data-step="-1" aria-label="Câu trước" ${index === 0 ? 'disabled' : ''}>${icon('back')}</button>
        <strong>Câu ${index + 1}/${lines.length}</strong>
        <button class="icon-btn flip" data-step="1" aria-label="Câu tiếp" ${index === lines.length - 1 ? 'disabled' : ''}>${icon('back')}</button>
        <button class="icon-btn push" data-list aria-label="Đóng">${icon('close')}</button></div>
      <div class="sentence-card">
        <p class="words">${words(line)
          .map((w, i) => `<span class="word ${result ? (result.hit[i] ? 'ok' : 'bad') : ''}"><b>${h(w)}</b>${state.settings.ipa ? `<small data-ipa="${i}"></small>` : ''}</span>`)
          .join(' ')}</p>
        ${state.settings.translation ? '<p class="vi"></p>' : ''}
        <div class="toggles"><button data-toggle="translation" aria-pressed="${state.settings.translation}">Dịch</button><button data-toggle="ipa" aria-pressed="${state.settings.ipa}">IPA</button></div>
      </div>
      <div class="result" aria-live="polite">${result ? `<strong>Đúng ${result.score}%</strong><span>Máy nghe được: ${h(result.heard || '(không rõ)')}</span>` : ''}</div>`;
    renderControls();
    const at = index;
    if (state.settings.translation) {
      translate([line.t]).then(([text]) => {
        const node = work.querySelector('.sentence-card .vi');
        if (node && at === index) node.textContent = text || 'Chưa dịch được (kiểm tra mạng).';
      });
    }
    if (state.settings.ipa) {
      words(line).forEach(async (word, i) => {
        const text = await ipa(word);
        const node = work.querySelector(`[data-ipa="${i}"]`);
        if (node && at === index) node.textContent = text;
      });
    }
  }

  function renderControls() {
    const rate = `<button class="round" data-rate><b>${state.settings.rate}×</b><span>Tốc độ</span></button>`;
    if (detail) {
      const busy = recorder.busy;
      controls.innerHTML = `${rate}
        <button class="round mic${busy ? ' recording' : ''}" data-mic aria-label="${busy ? 'Dừng ghi âm' : 'Ghi âm'}">${icon(busy ? 'stop' : 'mic')}<span>${busy ? 'Đang nghe… bấm để dừng' : 'Ghi âm'}</span></button>
        <button class="round" data-original>${icon('sound')}<span>Nghe mẫu</span></button>
        ${recorder.url ? `<button class="mine" data-mine>${icon('play')} Nghe lại giọng của bạn</button>` : ''}`;
    } else {
      controls.innerHTML = `<button class="round" data-play aria-label="Phát">${icon(api.player?.playing ? 'pause' : 'play')}<span>Phát</span></button>
        <button class="primary shadow-btn" data-shadow>${icon('mic')} Shadow</button>
        <button class="round" data-loop aria-pressed="${loop}">${icon('loop')}<span>Lặp câu</span></button>
        ${rate}
        <button class="round" data-settings>${icon('sliders')}<span>Phụ đề</span></button>`;
    }
  }

  function showResult(heard, at) {
    if (disposed) return;
    const hit = matchSpeech(lines[at].t, heard);
    results.set(at, { hit, heard, score: speechScore(lines[at].t, hit) });
    if (detail && at === index) renderDetail();
  }

  function stepTo(next) {
    recorder.reset();
    select(next);
    renderControls();
    playLine();
  }

  const onWork = (event) => {
    const line = event.target.closest('.line');
    if (line) {
      select(Number(line.dataset.i));
      return playLine();
    }
    const step = event.target.closest('[data-step]');
    if (step) return stepTo(index + Number(step.dataset.step));
    if (event.target.closest('[data-list]')) {
      recorder.reset();
      detail = false;
      renderList();
      return renderControls();
    }
    const toggle = event.target.closest('[data-toggle]');
    if (toggle) {
      state.settings[toggle.dataset.toggle] = !state.settings[toggle.dataset.toggle];
      persist();
      renderDetail();
    }
  };

  const onControls = (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    const has = (name) => button.hasAttribute(`data-${name}`);
    if (has('rate')) api.cycleRate(button);
    else if (has('shadow')) {
      detail = true;
      loop = false;
      renderDetail();
      playLine();
    } else if (has('play')) {
      if (!api.player) toast('Video chưa sẵn sàng');
      else if (api.player.playing) api.player.pause();
      else if (loop) playLine();
      else api.player.playFrom(lines[index].s);
    } else if (has('loop')) {
      loop = !loop;
      button.setAttribute('aria-pressed', loop);
      if (api.player?.playing) playLine();
    } else if (has('settings')) {
      openSheet(`<h2>Cài đặt phụ đề</h2>${settingsForm(['translation', 'ipa', 'size', 'viSize', 'rate', 'mic'])}`, (card) =>
        bindSettings(card, (key) => {
          if (key === 'rate') api.player?.setRate(state.settings.rate);
          renderList();
          renderControls();
        }),
      );
    } else if (has('original')) {
      recorder.stop();
      playLine();
    } else if (has('mic')) {
      if (recorder.busy) recorder.stop();
      else {
        api.player?.pause();
        recorder.start(index, lines[index].e - lines[index].s);
      }
    } else if (has('mine')) {
      api.player?.pause();
      recorder.play();
    }
  };

  work.addEventListener('click', onWork);
  controls.addEventListener('click', onControls);
  renderList();
  renderControls();

  return {
    tick(time, playing) {
      if (playing !== wasPlaying) {
        wasPlaying = playing;
        const button = controls.querySelector('[data-play]');
        if (button) button.innerHTML = `${icon(playing ? 'pause' : 'play')}<span>Phát</span>`;
      }
      if (!playing || detail) return;
      // Khi phát liên tục thì tự chuyển câu đang tô sáng.
      if (!api.player.inRange) {
        let current = index;
        if (time < lines[current].s - 0.3) current = 0;
        while (current < lines.length - 1 && time >= lines[current + 1].s) current++;
        if (current !== index) select(current);
      }
      let word = -1;
      lines[index].w.forEach((start, i) => {
        if (time >= start - 0.05) word = i;
      });
      if (word !== activeWord) {
        activeWord = word;
        const spans = work.querySelectorAll(`.line[data-i="${index}"] .en > span`);
        spans.forEach((span, i) => span.classList.toggle('said', i === word));
      }
    },
    store() {
      api.save((item) => (item.shadow = index));
    },
    destroy() {
      disposed = true;
      observer?.disconnect();
      recorder.reset();
      work.removeEventListener('click', onWork);
      controls.removeEventListener('click', onControls);
    },
  };
}
