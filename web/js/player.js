// Điều khiển trình phát YouTube chính thức, phát theo từng câu.

let apiPromise = null;

function loadApi() {
  apiPromise ??= new Promise((resolve, reject) => {
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => {
      apiPromise = null;
      script.remove();
      reject(new Error('Không tải được trình phát YouTube. Hãy kiểm tra mạng.'));
    };
    document.head.append(script);
  });
  return apiPromise;
}

export async function createPlayer(element, videoId, { captions = false } = {}) {
  const YT = await loadApi();
  let yt;
  await new Promise((resolve, reject) => {
    yt = new YT.Player(element, {
      videoId,
      playerVars: { playsinline: 1, rel: 0, cc_load_policy: 0, iv_load_policy: 3, origin: location.origin },
      events: {
        onReady: resolve,
        onError: () => reject(new Error('YouTube không cho phát video này.')),
      },
    });
  });

  let stopAt = null;
  let loopFrom = null;
  let rate = 1;
  const listeners = new Set();
  const timer = setInterval(() => {
    if (!yt.getCurrentTime) return;
    const time = yt.getCurrentTime();
    const playing = yt.getPlayerState() === YT.PlayerState.PLAYING;
    // Tắt phụ đề của YouTube khi chép chính tả để không lộ đáp án.
    if (playing && !captions) {
      yt.unloadModule?.('captions');
      yt.unloadModule?.('cc');
    }
    if (playing && stopAt !== null && time >= stopAt) {
      if (loopFrom !== null) yt.seekTo(loopFrom, true);
      else {
        stopAt = null;
        yt.pauseVideo();
      }
    }
    listeners.forEach((fn) => fn(time, playing));
  }, 120);

  return {
    onTick: (fn) => listeners.add(fn),
    playRange(start, end, { loop = false } = {}) {
      stopAt = end + 0.15;
      loopFrom = loop ? start : null;
      yt.setPlaybackRate(rate);
      yt.seekTo(start, true);
      yt.playVideo();
    },
    play() {
      stopAt = null;
      loopFrom = null;
      yt.setPlaybackRate(rate);
      yt.playVideo();
    },
    playFrom(start) {
      stopAt = null;
      loopFrom = null;
      yt.setPlaybackRate(rate);
      yt.seekTo(start, true);
      yt.playVideo();
    },
    pause() {
      yt.pauseVideo?.();
    },
    get playing() {
      return yt.getPlayerState?.() === YT.PlayerState.PLAYING;
    },
    get inRange() {
      return stopAt !== null;
    },
    setRate(value) {
      rate = value;
      yt.setPlaybackRate?.(value);
    },
    destroy() {
      clearInterval(timer);
      listeners.clear();
      yt.destroy?.();
    },
  };
}
