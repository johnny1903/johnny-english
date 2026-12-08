// Biểu tượng, hộp thoại và thông báo ngắn.

const PATHS = {
  home: '<path d="M4 4h6v7H4zM14 4h6v4h-6zM14 12h6v8h-6zM4 15h6v5H4z"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9L7 7M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  back: '<path d="M15 4l-8 8 8 8"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  loop: '<path d="M4 11V9a3 3 0 013-3h12l-3-3M20 13v2a3 3 0 01-3 3H5l3 3"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16 8.5a5 5 0 010 7"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  text: '<path d="M4 5h16M4 10h16M4 15h10M4 20h7"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
};

export const icon = (name) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;

const sheet = () => document.getElementById('sheet');

export function openSheet(html, bind) {
  const root = sheet();
  root.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true"><button class="icon-btn sheet-close" data-close aria-label="Đóng">${icon('close')}</button>${html}</div>`;
  root.hidden = false;
  root.onclick = (event) => {
    if (event.target === root || event.target.closest('[data-close]')) closeSheet();
  };
  bind?.(root.firstElementChild);
}

export function closeSheet() {
  const root = sheet();
  root.hidden = true;
  root.innerHTML = '';
}

let toastTimer;
export function toast(message) {
  const node = document.getElementById('toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('show'), 2600);
}
