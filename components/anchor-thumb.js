(() => {
  const thumb = document.querySelector('[data-anchor-thumb]');
  if (!thumb) return;

  const video = thumb.querySelector('[data-anchor-thumb-video]');
  const fade = thumb.querySelector('[data-anchor-thumb-fade]');
  if (!video || !fade) return;

  /* White fade: 100% → 0% at start, 0% → 100% at end */
  const FADE_S = 0.7;
  let raf = 0;

  const opacityFor = (t, dur) => {
    if (!Number.isFinite(dur) || dur <= 0) return 1;
    const edge = Math.min(FADE_S, dur / 2);
    if (t <= edge) return 1 - t / edge;
    if (t >= dur - edge) return (t - (dur - edge)) / edge;
    return 0;
  };

  const tick = () => {
    fade.style.opacity = String(
      Math.max(0, Math.min(1, opacityFor(video.currentTime, video.duration)))
    );
    raf = window.requestAnimationFrame(tick);
  };

  const start = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(tick);
  };

  const stop = () => {
    if (!raf) return;
    window.cancelAnimationFrame(raf);
    raf = 0;
  };

  video.addEventListener('play', start);
  video.addEventListener('playing', start);
  video.addEventListener('pause', stop);
  video.addEventListener('ended', stop);
  if (!video.paused) start();
  else fade.style.opacity = '1';
})();
