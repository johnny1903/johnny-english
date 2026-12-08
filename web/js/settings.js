// Biểu mẫu cài đặt, dùng cho trang Cài đặt và hộp thoại trong lúc luyện tập.
import { state, persist } from './store.js';

const SIZES = [['s', 'Nhỏ'], ['m', 'Vừa'], ['l', 'Lớn']];
const GROUPS = [
  ['translation', 'Bản dịch tiếng Việt', [[true, 'Bật'], [false, 'Tắt']]],
  ['ipa', 'Phiên âm IPA', [[true, 'Bật'], [false, 'Tắt']]],
  ['size', 'Cỡ phụ đề', SIZES],
  ['viSize', 'Cỡ bản dịch', SIZES],
  ['rate', 'Tốc độ phát', [[0.5, '0.5×'], [0.75, '0.75×'], [1, '1×'], [1.25, '1.25×']]],
  ['level', 'Chép chính tả: số từ bị ẩn', [['easy', 'Ít'], ['normal', 'Vừa'], ['all', 'Cả câu']]],
  ['mic', 'Micro khi Shadowing', [['score', 'Chấm điểm'], ['record', 'Ghi âm'], ['both', 'Cả hai']]],
];

export function applySettings() {
  document.documentElement.dataset.size = state.settings.size;
  document.documentElement.dataset.visize = state.settings.viSize;
}

export function settingsForm(keys) {
  return GROUPS.filter(([key]) => !keys || keys.includes(key))
    .map(
      ([key, label, options]) => `<fieldset class="setting"><legend>${label}</legend><div class="segmented">${options
        .map(([value, text]) => `<button type="button" data-key="${key}" data-value='${JSON.stringify(value)}' aria-pressed="${state.settings[key] === value}">${text}</button>`)
        .join('')}</div>${key === 'mic' ? '<p class="hint">Nếu chọn “Cả hai” mà không chấm được điểm (thường gặp trên Android), hãy chọn “Chấm điểm”.</p>' : ''}</fieldset>`,
    )
    .join('');
}

export function bindSettings(root, onChange) {
  root.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-key]');
    if (!button) return;
    const { key, value } = button.dataset;
    state.settings[key] = JSON.parse(value);
    persist();
    for (const other of button.parentElement.children) other.setAttribute('aria-pressed', other === button);
    applySettings();
    onChange?.(key);
  });
}
