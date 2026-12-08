// Ghi âm giọng người học và nhận diện giọng nói của trình duyệt (miễn phí).
import { state } from './store.js';
import { toast } from './ui.js';

const ERRORS = {
  'not-allowed': 'Bạn chưa cho phép dùng micro.',
  'service-not-allowed': 'Thiết bị chưa bật nhận diện giọng nói (iPhone: bật Siri và Đọc chính tả).',
  'audio-capture': 'Không mở được micro.',
  network: 'Nhận diện giọng nói cần có mạng.',
  'no-speech': 'Máy chưa nghe thấy gì, hãy thử lại.',
};

export function createRecorder({ onChange, onResult }) {
  let session = null;
  let url = null;
  let audio = null;

  async function start(sentenceIndex, seconds) {
    reset();
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    let mode = state.settings.mic;
    if (!Recognition && mode !== 'record') {
      toast('Trình duyệt này không chấm điểm được, chỉ ghi âm.');
      mode = 'record';
    }
    const current = (session = { index: sentenceIndex, heard: '', timers: [] });
    const limit = Math.max(8, seconds * 2.5 + 4) * 1000;
    onChange();

    if (mode !== 'score') {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('insecure');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (session !== current) return stream.getTracks().forEach((t) => t.stop());
        current.stream = stream;
        const chunks = [];
        current.media = new MediaRecorder(stream);
        current.media.ondataavailable = (e) => chunks.push(e.data);
        current.media.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (current.cancelled) return;
          url = URL.createObjectURL(new Blob(chunks, { type: current.media.mimeType }));
          onChange();
        };
        current.media.start();
      } catch (error) {
        toast(error.message === 'insecure' ? 'Micro chỉ dùng được trên localhost hoặc trang https.' : 'Không mở được micro. Hãy cho phép quyền micro.');
        if (mode === 'record') return stop();
      }
    }

    if (mode !== 'record' && session === current) {
      const recognition = (current.recognition = new Recognition());
      recognition.lang = 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.onresult = (event) => {
        current.heard = [...event.results].map((r) => r[0].transcript).join(' ').trim();
        clearTimeout(current.silence);
        current.silence = setTimeout(() => session === current && stop(), 2200);
      };
      recognition.onerror = (event) => {
        if (ERRORS[event.error]) toast(ERRORS[event.error]);
        current.failed = true;
      };
      recognition.onend = () => {
        if (current.cancelled) return;
        if (current.heard || !current.failed) onResult(current.heard, current.index);
        if (session === current) stop();
      };
      try {
        recognition.start();
      } catch {
        toast('Chưa bật được nhận diện giọng nói.');
        return stop();
      }
    }

    current.timers.push(setTimeout(() => session === current && stop(), limit));
  }

  function stop() {
    const current = session;
    if (!current) return;
    session = null;
    current.timers.forEach(clearTimeout);
    clearTimeout(current.silence);
    if (current.media?.state === 'recording') current.media.stop();
    else current.stream?.getTracks().forEach((t) => t.stop());
    try {
      current.recognition?.stop();
    } catch {}
    onChange();
  }

  function reset() {
    if (session) {
      session.cancelled = true;
      try {
        session.recognition?.abort();
      } catch {}
      stop();
    }
    audio?.pause();
    if (url) URL.revokeObjectURL(url);
    url = null;
  }

  return {
    start,
    stop,
    reset,
    play() {
      audio?.pause();
      audio = new Audio(url);
      audio.play().catch(() => toast('Không phát lại được bản ghi.'));
    },
    get busy() {
      return Boolean(session);
    },
    get url() {
      return url;
    },
  };
}
