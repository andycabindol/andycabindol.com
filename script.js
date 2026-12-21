if ('scrollRestoration' in history) {
  history.scrollRestoration = 'manual';
}

window.scrollTo(0, 0);

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function debounce(fn, wait) {
  let timeout;
  return (...args) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => fn(...args), wait);
  };
}

const frameLoop = (() => {
  const tasks = new Set();
  let rafId = 0;

  function tick(time) {
    rafId = 0;
    for (const task of tasks) {
      task(time);
    }
    if (tasks.size > 0) {
      rafId = requestAnimationFrame(tick);
    }
  }

  return {
    add(task) {
      tasks.add(task);
      if (!rafId) {
        rafId = requestAnimationFrame(tick);
      }
    },
    remove(task) {
      tasks.delete(task);
      if (tasks.size === 0 && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    },
  };
})();

/**
 * Shared Lenis factory.
 * autoRaf: Lenis owns its loop (avoids frozen scroll when our frame task is dropped).
 */
function createSiteLenis(overrides = {}) {
  if (typeof Lenis !== 'function') {
    return null;
  }

  const lenis = new Lenis({
    lerp: 0.12,
    smoothWheel: true,
    wheelMultiplier: 1,
    autoRaf: true,
    // Let lightbox (and nested scrollers) keep their own wheel while page Lenis is stopped.
    prevent: (node) => Boolean(node.closest?.('.lightbox, [data-lenis-prevent]')),
    ...overrides,
  });

  lenis.on('scroll', () => {
    window.__navUpdate?.();
  });

  return lenis;
}

window.__createSiteLenis = createSiteLenis;

function ensureLenisRaf() {
  if (prefersReducedMotion || window.__workFrameTask) {
    return;
  }

  function workFrameTask() {
    window.__navUpdate?.();
  }

  window.__workFrameTask = workFrameTask;
  frameLoop.add(workFrameTask);
  window.__frameLoop = frameLoop;
}

window.__ensureLenisRaf = ensureLenisRaf;

function initSmoothScroll() {
  if (prefersReducedMotion) {
    return null;
  }
  if (typeof Lenis !== 'function') {
    return null;
  }

  if (!window.__lenis) {
    document.documentElement.classList.add('lenis');
    window.__lenis = createSiteLenis();

    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      if (link.dataset.lenisAnchorBound === 'true') {
        return;
      }
      link.dataset.lenisAnchorBound = 'true';
      link.addEventListener('click', (event) => {
        const href = link.getAttribute('href');
        if (!href || href === '#') {
          return;
        }
        const target = document.querySelector(href);
        if (!target) {
          return;
        }
        event.preventDefault();
        window.__lenis?.scrollTo(target, { offset: -72 });
      });
    });
  }

  ensureLenisRaf();
  return window.__lenis;
}

// Home h1 A/B test: keep the assigned headline (see partials/experiments-head.njk).
function applyHomeHeadlineVariant() {
  const tagged = [...document.querySelectorAll('main [data-h1-variant]')];
  if (!tagged.length) return;
  const variant = document.documentElement.dataset.h1Variant === 'designing' ? 'designing' : 'ux-motion';
  tagged.forEach((el) => {
    if (el.dataset.h1Variant !== variant) el.remove();
  });
  window.siteAnalytics?.track('home_h1_exposure', { experiment: 'home_h1' });
}

function bindIntroTitleReplay() {
  unbindIntroTitleReplay();

  const title = document.querySelector('.intro-title');
  if (!title || prefersReducedMotion) {
    return;
  }

  function onClick(event) {
    event.preventDefault();
    window.TitleStickers?.replay();
  }

  title.addEventListener('click', onClick);
  window.__introTitleReplay = { title, onClick };
}

function unbindIntroTitleReplay() {
  const state = window.__introTitleReplay;
  if (!state) {
    return;
  }

  state.title.removeEventListener('click', state.onClick);
  window.__introTitleReplay = null;
}

let portfolioMasonryFrame = null;
let portfolioMasonryResizeObserver = null;

function measureCssLength(customProperty) {
  const probe = document.createElement('div');
  probe.style.cssText = `position:absolute;visibility:hidden;height:var(${customProperty});pointer-events:none;`;
  document.body.appendChild(probe);
  const length = probe.offsetHeight || 16;
  probe.remove();
  return length;
}

function getPortfolioGaps() {
  return {
    column: measureCssLength('--grid-gap'),
    row: measureCssLength('--grid-row-gap'),
  };
}

function getPortfolioColumnCount() {
  if (window.matchMedia('(max-width: 600px)').matches) {
    return 1;
  }
  const grid = document.querySelector('#work .portfolio-grid');
  if (grid?.classList.contains('portfolio-grid--cols-3')) {
    if (window.matchMedia('(max-width: 900px)').matches) {
      return 2;
    }
    return 3;
  }
  return 2;
}

function resetPortfolioMasonry(grid) {
  grid.removeAttribute('data-masonry');
  grid.style.height = '';
  grid.querySelectorAll('.project-item').forEach((item) => {
    item.classList.remove('project-item--masonry-fill');
    item.style.position = '';
    item.style.width = '';
    item.style.left = '';
    item.style.top = '';
    item.style.height = '';
    item.style.visibility = '';
    item.style.pointerEvents = '';
    const media = item.querySelector('.project-media');
    if (media) {
      media.style.height = '';
      media.style.aspectRatio = '';
    }
  });
}

function clearPortfolioMasonryFill(items) {
  items.forEach((item) => {
    item.classList.remove('project-item--masonry-fill');
    item.style.height = '';
    const media = item.querySelector('.project-media');
    if (media) {
      media.style.height = '';
      media.style.aspectRatio = '';
    }
  });
}

function layoutPortfolioMasonry() {
  const grid = document.querySelector('#work .portfolio-grid');
  if (!grid) {
    return;
  }

  const items = [...grid.querySelectorAll('.project-item')];
  if (!items.length) {
    return;
  }

  const { column: columnGap, row: rowGap } = getPortfolioGaps();
  const columns = getPortfolioColumnCount();

  if (columns === 1) {
    resetPortfolioMasonry(grid);
    return;
  }

  const gridWidth = grid.clientWidth;
  if (!gridWidth) {
    return;
  }

  // Measure natural tile heights before packing / bottom-fill stretch.
  clearPortfolioMasonryFill(items);

  const columnWidth = (gridWidth - columnGap * (columns - 1)) / columns;
  grid.style.position = 'relative';
  grid.dataset.masonry = 'true';

  // Keep items in-flow of 2-col absolute packing without a 1-col reset flash.
  items.forEach((item) => {
    item.style.position = 'absolute';
    item.style.width = `${columnWidth}px`;
    item.style.marginBottom = '0';
    item.style.visibility = '';
    item.style.pointerEvents = '';
  });

  const heights = items.map((item) => item.getBoundingClientRect().height);
  const columnHeights = Array(columns).fill(0);
  const columnLastIndex = Array(columns).fill(-1);

  items.forEach((item, index) => {
    // Place into the shortest column so tops stagger instead of forming rows.
    let columnIndex = 0;
    for (let i = 1; i < columns; i += 1) {
      if (columnHeights[i] < columnHeights[columnIndex]) {
        columnIndex = i;
      }
    }

    const top = columnHeights[columnIndex];
    const left = columnIndex * (columnWidth + columnGap);

    item.style.left = `${left}px`;
    item.style.top = `${top}px`;

    columnHeights[columnIndex] += heights[index] + rowGap;
    columnLastIndex[columnIndex] = index;
  });

  const maxColumnHeight = Math.max(...columnHeights);

  // Absorb leftover column height on the item shell only — never stretch thumbnails.
  columnLastIndex.forEach((itemIndex, columnIndex) => {
    if (itemIndex < 0) return;

    const deficit = maxColumnHeight - columnHeights[columnIndex];
    if (deficit <= 1) return;

    const item = items[itemIndex];
    item.style.height = `${heights[itemIndex] + deficit}px`;
    item.classList.add('project-item--masonry-fill');
  });

  grid.style.height = `${Math.max(0, maxColumnHeight - rowGap)}px`;
}

function schedulePortfolioMasonry() {
  if (portfolioMasonryFrame) {
    cancelAnimationFrame(portfolioMasonryFrame);
  }

  portfolioMasonryFrame = requestAnimationFrame(() => {
    portfolioMasonryFrame = requestAnimationFrame(() => {
      portfolioMasonryFrame = null;
      layoutPortfolioMasonry();
    });
  });
}

function bindPortfolioMasonry() {
  unbindPortfolioMasonry();

  const grid = document.querySelector('#work .portfolio-grid');
  if (!grid) {
    return;
  }

  window.__portfolioMasonryResize = schedulePortfolioMasonry;
  window.addEventListener('resize', window.__portfolioMasonryResize);

  if ('ResizeObserver' in window) {
    portfolioMasonryResizeObserver = new ResizeObserver(schedulePortfolioMasonry);
    portfolioMasonryResizeObserver.observe(grid);
    grid.querySelectorAll('.project-item').forEach((item) => {
      portfolioMasonryResizeObserver.observe(item);
    });
  }

  if (document.fonts?.ready) {
    document.fonts.ready.then(schedulePortfolioMasonry);
  }

  schedulePortfolioMasonry();
}

function unbindPortfolioMasonry() {
  if (portfolioMasonryFrame) {
    cancelAnimationFrame(portfolioMasonryFrame);
    portfolioMasonryFrame = null;
  }

  if (window.__portfolioMasonryResize) {
    window.removeEventListener('resize', window.__portfolioMasonryResize);
    window.__portfolioMasonryResize = null;
  }

  if (portfolioMasonryResizeObserver) {
    portfolioMasonryResizeObserver.disconnect();
    portfolioMasonryResizeObserver = null;
  }

  const grid = document.querySelector('#work .portfolio-grid');
  if (grid) {
    resetPortfolioMasonry(grid);
  }
}

function bindBrandMarquee() {
  unbindBrandMarquee();

  const marquee = document.querySelector('.brand-marquee');
  const track = marquee?.querySelector('.brand-marquee__track');
  if (!marquee || !track || prefersReducedMotion) {
    return;
  }

  const NORMAL_RATE = 1;
  const SLOW_RATE = 1 / 3;

  function setPlaybackRate(rate) {
    track.getAnimations().forEach((animation) => {
      animation.playbackRate = rate;
    });
  }

  function onEnter() {
    setPlaybackRate(SLOW_RATE);
  }

  function onLeave() {
    setPlaybackRate(NORMAL_RATE);
  }

  marquee.addEventListener('mouseenter', onEnter);
  marquee.addEventListener('mouseleave', onLeave);

  window.__brandMarquee = { marquee, onEnter, onLeave };
}

function unbindBrandMarquee() {
  const state = window.__brandMarquee;
  if (!state) {
    return;
  }

  state.marquee.removeEventListener('mouseenter', state.onEnter);
  state.marquee.removeEventListener('mouseleave', state.onLeave);
  window.__brandMarquee = null;
}

function forceMutedAutoplay(video) {
  if (!(video instanceof HTMLVideoElement)) return;
  video.muted = true;
  video.defaultMuted = true;
  video.autoplay = true;
  video.loop = true;
  video.playsInline = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  video.removeAttribute('controls');
  const play = () => {
    const result = video.play();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  };
  if (video.readyState >= 2) play();
  else video.addEventListener('loadeddata', play, { once: true });
}

function bindAutoplayVideos(root = document) {
  const videos = [
    ...root.querySelectorAll('.project-media video, .project-cover video, .lightbox__media video, .lightbox-flyer video'),
  ];
  if (!videos.length) return () => {};

  videos.forEach(forceMutedAutoplay);

  let observer = null;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        if (!(video instanceof HTMLVideoElement)) return;
        if (entry.isIntersecting) forceMutedAutoplay(video);
        else if (!document.body.classList.contains('lightbox-open')) video.pause();
      });
    }, { rootMargin: '80px 0px', threshold: 0.05 });
    videos.forEach((video) => observer.observe(video));
  }

  const resume = () => videos.forEach(forceMutedAutoplay);
  document.addEventListener('touchstart', resume, { once: true, passive: true });
  document.addEventListener('click', resume, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) resume();
  });

  return () => {
    observer?.disconnect();
    document.removeEventListener('touchstart', resume);
    document.removeEventListener('click', resume);
  };
}

function setVideoSoundState(video, unmuted) {
  const button = video.closest('.project-figure--autoplay, .project-figure--phones')?.querySelector('[data-video-sound]');
  video.muted = !unmuted;
  if (unmuted) {
    video.volume = 1;
  }
  if (!button) return;
  button.setAttribute('aria-pressed', unmuted ? 'true' : 'false');
  button.setAttribute('aria-label', unmuted ? 'Mute video' : 'Unmute video');
  const label = button.querySelector('span');
  if (label) label.textContent = unmuted ? 'Mute' : 'Unmute';
}

function playProjectClip(video) {
  if (!(video instanceof HTMLVideoElement)) return;
  video.loop = true;
  video.playsInline = true;
  video.muted = video.dataset.soundOn === 'true' ? false : true;
  video.setAttribute('playsinline', '');
  video.setAttribute('webkit-playsinline', '');
  const play = () => {
    const result = video.play();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  };
  if (video.readyState >= 2) play();
  else {
    video.preload = 'auto';
    video.addEventListener('loadeddata', play, { once: true });
    video.load();
  }
}

let projectClipObserver = null;

function bindProjectAutoplayVideos(root = document) {
  const videos = [
    ...root.querySelectorAll('.project-figure--autoplay video, .project-figure--phones video'),
  ];
  if (!videos.length) return;

  projectClipObserver?.disconnect();
  const scrollRoot = root.closest?.('.lightbox__scroll')
    || document.querySelector('.lightbox.is-open .lightbox__scroll')
    || null;

  if ('IntersectionObserver' in window) {
    projectClipObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const video = entry.target;
        if (!(video instanceof HTMLVideoElement)) return;
        if (entry.isIntersecting) playProjectClip(video);
        else {
          video.pause();
          if (video.dataset.soundOn === 'true') {
            video.dataset.soundOn = 'false';
            setVideoSoundState(video, false);
          }
        }
      });
    }, { root: scrollRoot, rootMargin: '30% 0px', threshold: 0.01 });
  }

  videos.forEach((video) => {
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.dataset.soundOn = 'false';
    setVideoSoundState(video, false);
    video.load();
    projectClipObserver?.observe(video);
  });

  bindPhoneBottomZooms(root);
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-video-sound]');
  if (!button) return;
  const figure = button.closest('.project-figure--autoplay, .project-figure--phones');
  const video = figure?.querySelector('video');
  if (!video) return;
  event.preventDefault();
  event.stopPropagation();
  const nextUnmuted = video.muted;
  document.querySelectorAll('.project-figure--autoplay video, .project-figure--phones video').forEach((other) => {
    if (other !== video) {
      other.dataset.soundOn = 'false';
      setVideoSoundState(other, false);
    }
  });
  setVideoSoundState(video, nextUnmuted);
  video.dataset.soundOn = nextUnmuted ? 'true' : 'false';
  playProjectClip(video);
});

window.bindProjectAutoplayVideos = bindProjectAutoplayVideos;

function easeInOutCubic(t) {
  const x = Math.min(1, Math.max(0, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Zoom into the bottom of a phone stage while the screen recording is in a time window. */
function bindPhoneBottomZooms(root = document) {
  const configs = [
    {
      selector: '#import-audio-directly-from-merlin .project-figure--phones-single',
      // Timecode 0:00:01:33 → 0:00:04:43 @ ~60fps
      start: 1 + 33 / 60,
      end: 4 + 43 / 60,
      scale: 1.52,
      easeIn: 0.78,
      easeOut: 0.78,
    },
    {
      selector: '#filter-by-confidence .project-figure--phones-single',
      // Zoom in at 0:02, zoom out later in 0:04
      start: 2,
      end: 4.7,
      scale: 1.52,
      easeIn: 0.78,
      easeOut: 0.78,
    },
  ];

  configs.forEach((config) => {
    const figure = root.querySelector?.(config.selector) || document.querySelector(config.selector);
    if (!figure || figure.dataset.phoneZoomBound === 'true') return;
    const video = figure.querySelector('video');
    const device = figure.querySelector('.project-phone__device');
    if (!(video instanceof HTMLVideoElement) || !device) return;

    figure.dataset.phoneZoomBound = 'true';
    figure.classList.add('project-figure--phones-zoom');
    device.style.transformOrigin = '50% 100%';
    device.style.willChange = 'transform';

    const applyZoom = () => {
      const t = video.currentTime || 0;
      const easeIn = config.easeIn;
      const easeOut = config.easeOut;
      const holdStart = config.start + easeIn;
      const holdEnd = Math.max(holdStart, config.end - easeOut);
      let amount = 0;
      if (t >= config.start && t < holdStart) {
        amount = easeInOutCubic((t - config.start) / easeIn);
      } else if (t >= holdStart && t <= holdEnd) {
        amount = 1;
      } else if (t > holdEnd && t <= config.end) {
        amount = 1 - easeInOutCubic((t - holdEnd) / easeOut);
      }
      const scale = 1 + (config.scale - 1) * amount;
      device.style.transform = scale === 1 ? '' : `scale(${scale})`;
    };

    video.addEventListener('timeupdate', applyZoom);
    video.addEventListener('seeked', applyZoom);
    video.addEventListener('play', applyZoom);
    let raf = 0;
    const tick = () => {
      applyZoom();
      if (!video.paused && !video.ended) raf = requestAnimationFrame(tick);
    };
    video.addEventListener('play', () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    });
    video.addEventListener('pause', () => cancelAnimationFrame(raf));
    applyZoom();
  });
}

window.bindPhoneBottomZooms = bindPhoneBottomZooms;

const appStoreTickerCleanups = new WeakMap();

function initAppStoreTicker(root) {
  const shell = root.querySelector('.appstore-ticker');
  const track = root.querySelector('[data-appstore-track]');
  const list = track?.querySelector('.appstore-ticker__list');
  if (!shell || !track || !list) return () => {};

  const existingClones = track.querySelectorAll('.appstore-ticker__list[aria-hidden="true"]');
  existingClones.forEach((node) => node.remove());

  const clone = list.cloneNode(true);
  clone.setAttribute('aria-hidden', 'true');
  clone.querySelectorAll('img').forEach((img) => {
    img.alt = '';
  });
  track.appendChild(clone);

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let offset = 0;
  let halfWidth = 0;
  let cardStep = 0;
  let dragging = false;
  let animating = false;
  let lastPointerX = 0;
  let lastPointerT = 0;
  let velocity = 0;
  let pointerId = null;
  let holdTimer = 0;
  let raf = 0;

  const HOLD_MS = reduceMotion ? 0 : 2800;
  const SNAP_MS = reduceMotion ? 0 : 520;
  const DRAG_THRESHOLD = 0.18; // fraction of card width to flip step
  const FLICK_VELOCITY = 0.35; // px/ms

  function measure() {
    const trackStyles = getComputedStyle(track);
    const trackGap = parseFloat(trackStyles.columnGap || trackStyles.gap) || 0;
    halfWidth = list.getBoundingClientRect().width + trackGap;

    const first = list.querySelector('.appstore-ticker__item');
    if (first) {
      const styles = getComputedStyle(list);
      const gap = parseFloat(styles.columnGap || styles.gap) || 0;
      cardStep = first.getBoundingClientRect().width + gap;
    } else {
      cardStep = 0;
    }
  }

  function wrapOffset() {
    if (halfWidth <= 0) return;
    while (-offset >= halfWidth) offset += halfWidth;
    while (offset > 0) offset -= halfWidth;
  }

  function applyTrack() {
    track.style.transform = `translate3d(${offset}px, 0, 0)`;
  }

  function snapOffset(value) {
    if (cardStep <= 0) return value;
    return Math.round(value / cardStep) * cardStep;
  }

  function clearHold() {
    window.clearTimeout(holdTimer);
    holdTimer = 0;
  }

  function scheduleAdvance() {
    clearHold();
    if (!HOLD_MS || cardStep <= 0) return;
    holdTimer = window.setTimeout(() => {
      if (dragging || animating) {
        scheduleAdvance();
        return;
      }
      animateTo(snapOffset(offset) - cardStep);
    }, HOLD_MS);
  }

  function easeOutCubic(t) {
    return 1 - (1 - t) ** 3;
  }

  function animateTo(target) {
    cancelAnimationFrame(raf);
    animating = true;
    clearHold();

    if (!SNAP_MS) {
      offset = target;
      wrapOffset();
      applyTrack();
      animating = false;
      scheduleAdvance();
      return;
    }

    const start = offset;
    const delta = target - start;
    const startT = performance.now();

    function step(now) {
      const t = Math.min(1, (now - startT) / SNAP_MS);
      offset = start + delta * easeOutCubic(t);
      applyTrack();
      if (t < 1) {
        raf = requestAnimationFrame(step);
        return;
      }
      offset = target;
      wrapOffset();
      applyTrack();
      animating = false;
      scheduleAdvance();
    }

    raf = requestAnimationFrame(step);
  }

  function settleFromDrag() {
    if (cardStep <= 0) {
      scheduleAdvance();
      return;
    }

    const base = snapOffset(offset);
    let target = base;
    const deltaFromSnap = offset - base;

    if (Math.abs(velocity) >= FLICK_VELOCITY) {
      target = velocity > 0 ? base + cardStep : base - cardStep;
    } else if (Math.abs(deltaFromSnap) >= cardStep * DRAG_THRESHOLD) {
      target = deltaFromSnap > 0 ? base + cardStep : base - cardStep;
    }

    animateTo(target);
  }

  function onPointerDown(event) {
    if (event.button !== 0) return;
    cancelAnimationFrame(raf);
    animating = false;
    clearHold();
    dragging = true;
    velocity = 0;
    lastPointerX = event.clientX;
    lastPointerT = performance.now();
    pointerId = event.pointerId;
    shell.classList.add('is-dragging');
    try {
      shell.setPointerCapture(pointerId);
    } catch (_) {
      /* ignore */
    }
    event.preventDefault();
  }

  function onPointerMove(event) {
    if (!dragging || event.pointerId !== pointerId) return;
    const now = performance.now();
    const dx = event.clientX - lastPointerX;
    const dt = Math.max(1, now - lastPointerT);
    offset += dx;
    velocity = dx / dt;
    lastPointerX = event.clientX;
    lastPointerT = now;
    wrapOffset();
    applyTrack();
  }

  function onPointerUp(event) {
    if (!dragging || event.pointerId !== pointerId) return;
    dragging = false;
    pointerId = null;
    shell.classList.remove('is-dragging');
    settleFromDrag();
  }

  function onResize() {
    const index = cardStep > 0 ? Math.round(-offset / cardStep) : 0;
    measure();
    offset = cardStep > 0 ? -index * cardStep : 0;
    wrapOffset();
    applyTrack();
  }

  function onImageLoad() {
    measure();
    offset = snapOffset(offset);
    wrapOffset();
    applyTrack();
  }

  list.querySelectorAll('img').forEach((img) => {
    if (img.complete) return;
    img.addEventListener('load', onImageLoad, { once: true });
  });

  measure();
  applyTrack();
  scheduleAdvance();

  const resizeObserver = typeof ResizeObserver !== 'undefined'
    ? new ResizeObserver(onResize)
    : null;
  resizeObserver?.observe(root);
  window.addEventListener('resize', onResize);

  shell.addEventListener('pointerdown', onPointerDown);
  shell.addEventListener('pointermove', onPointerMove);
  shell.addEventListener('pointerup', onPointerUp);
  shell.addEventListener('pointercancel', onPointerUp);
  shell.addEventListener('lostpointercapture', onPointerUp);

  return () => {
    cancelAnimationFrame(raf);
    clearHold();
    resizeObserver?.disconnect();
    window.removeEventListener('resize', onResize);
    shell.removeEventListener('pointerdown', onPointerDown);
    shell.removeEventListener('pointermove', onPointerMove);
    shell.removeEventListener('pointerup', onPointerUp);
    shell.removeEventListener('pointercancel', onPointerUp);
    shell.removeEventListener('lostpointercapture', onPointerUp);
    shell.classList.remove('is-dragging');
    track.style.transform = '';
  };
}

function bindAppStoreTickers(root = document) {
  root.querySelectorAll('[data-appstore-ticker]').forEach((el) => {
    appStoreTickerCleanups.get(el)?.();
    appStoreTickerCleanups.set(el, initAppStoreTicker(el));
  });
}

window.bindAppStoreTickers = bindAppStoreTickers;

let unbindAutoplayVideos = null;

function bootWorkPage() {
  if (document.body.dataset.page !== 'work') {
    return;
  }

  applyHomeHeadlineVariant();
  window.TitleStickers?.init();
  window.TitleStickers?.initFooter();
  bindIntroTitleReplay();
  bindPortfolioMasonry();
  window.MediaSkeleton?.initAll?.();
  initSmoothScroll();
  bindContactButtons();
  bindWorkGradientOrb();
  bindBrandMarquee();
  unbindAutoplayVideos?.();
  unbindAutoplayVideos = bindAutoplayVideos();
  // Lightbox script loads after this file; boot immediately if present, else when it registers.
  if (window.ProjectLightbox) {
    window.ProjectLightbox.boot();
  } else {
    window.__bootProjectLightboxWhenReady = true;
  }

  // Defer WebGL thumbnails so project→work nav morph / fade aren't blocked.
  const startHeavy = () => {
    if (document.body.dataset.page !== 'work') {
      return;
    }
    window.CreamyOrb?.ensureAlive?.();
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(startHeavy, { timeout: 320 });
  } else {
    window.setTimeout(startHeavy, 0);
  }
}

function stopWorkPage() {
  if (window.__workFrameTask) {
    frameLoop.remove(window.__workFrameTask);
    window.__workFrameTask = null;
  }

  if (window.__lenis) {
    window.__lenis.destroy();
    window.__lenis = null;
  }

  document.documentElement.classList.remove('lenis');
  unbindWorkGradientOrb();
  window.WorkGradients?.disposeAll?.();
  unbindPortfolioMasonry();
  unbindBrandMarquee();
  unbindIntroTitleReplay();
  window.TitleStickers?.destroy();
  window.TitleStickers?.destroyFooter();
  unbindAutoplayVideos?.();
  unbindAutoplayVideos = null;
  window.ProjectLightbox?.stop?.();
}

window.__forceMutedAutoplay = forceMutedAutoplay;
window.__bindAutoplayVideos = bindAutoplayVideos;

function bootAboutPage() {
  if (document.body.dataset.page !== 'about') {
    return;
  }

  initSmoothScroll();
  bindContactButtons();
  bindWorkGradientOrb();
  window.MediaSkeleton?.initAll?.();
  window.CreamyOrb?.ensureAlive?.();
  bindAboutPage();
  window.TitleStickers?.initFooter();
}

function stopAboutPage() {
  unbindAboutPage();
  stopWorkPage();
}

let aboutPageCleanup = null;

function bindAboutReel(cleanups, reduceMotion) {
  const root = document.querySelector('[data-about-reel]');
  const track = root?.querySelector('[data-about-reel-track]');
  const items = track ? [...track.children] : [];
  if (!root || items.length < 2) return;

  // px per ms, leftward drift
  const AUTO_SPEED = reduceMotion ? 0 : 0.045;
  const HOVER_FACTOR = 0.3;
  // Time constant for flick momentum to blend back into the drift
  const SETTLE_MS = 550;
  const FLICK_BOOST = 1.15;

  let period = 0;
  let offset = 0;
  let velocity = -AUTO_SPEED;
  let hovering = false;
  let dragging = false;
  let pointerId = null;
  let lastX = 0;
  let lastT = 0;
  let visible = true;
  let raf = 0;
  let lastFrame = 0;

  const measure = () => {
    const half = items.length / 2;
    period = items[half].offsetLeft - items[0].offsetLeft;
  };

  const wrap = () => {
    if (period <= 0) return;
    offset %= period;
    if (offset > 0) offset -= period;
  };

  const apply = () => {
    track.style.transform = `translate3d(${offset.toFixed(2)}px, 0, 0)`;
  };

  const tick = (now) => {
    raf = 0;
    const dt = Math.min(48, now - (lastFrame || now));
    lastFrame = now;
    if (!dragging) {
      const target = -AUTO_SPEED * (hovering ? HOVER_FACTOR : 1);
      velocity += (target - velocity) * (1 - Math.exp(-dt / SETTLE_MS));
      offset += velocity * dt;
      wrap();
      apply();
    }
    if (visible && !document.hidden) raf = requestAnimationFrame(tick);
  };

  const start = () => {
    if (raf || !visible || document.hidden) return;
    lastFrame = 0;
    raf = requestAnimationFrame(tick);
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    dragging = true;
    pointerId = event.pointerId;
    lastX = event.clientX;
    lastT = performance.now();
    velocity = 0;
    root.classList.add('is-scrubbing');
    try {
      root.setPointerCapture(pointerId);
    } catch (_) {
      /* ignore */
    }
  };

  const onPointerMove = (event) => {
    if (!dragging || event.pointerId !== pointerId) return;
    const now = performance.now();
    const dx = event.clientX - lastX;
    const dt = Math.max(1, now - lastT);
    lastX = event.clientX;
    lastT = now;
    offset += dx;
    velocity = velocity * 0.6 + (dx / dt) * 0.4;
    wrap();
    apply();
  };

  const endDrag = (event) => {
    if (!dragging || (pointerId != null && event.pointerId !== pointerId)) return;
    dragging = false;
    pointerId = null;
    root.classList.remove('is-scrubbing');
    // A held, motionless release shouldn't fling
    if (performance.now() - lastT > 80) velocity = 0;
    velocity *= FLICK_BOOST;
  };

  const onEnter = (event) => {
    if (event.pointerType === 'mouse') hovering = true;
  };
  const onLeave = () => {
    hovering = false;
  };
  const onVisibility = () => start();

  measure();
  apply();
  start();

  root.addEventListener('pointerdown', onPointerDown);
  root.addEventListener('pointermove', onPointerMove);
  root.addEventListener('pointerup', endDrag);
  root.addEventListener('pointercancel', endDrag);
  root.addEventListener('lostpointercapture', endDrag);
  root.addEventListener('pointerenter', onEnter);
  root.addEventListener('pointerleave', onLeave);
  document.addEventListener('visibilitychange', onVisibility);

  const resizeObserver = new ResizeObserver(() => {
    measure();
    wrap();
    apply();
  });
  resizeObserver.observe(track);

  const intersection = new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    start();
  });
  intersection.observe(root);

  cleanups.push(() => {
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    root.removeEventListener('pointerdown', onPointerDown);
    root.removeEventListener('pointermove', onPointerMove);
    root.removeEventListener('pointerup', endDrag);
    root.removeEventListener('pointercancel', endDrag);
    root.removeEventListener('lostpointercapture', endDrag);
    root.removeEventListener('pointerenter', onEnter);
    root.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('visibilitychange', onVisibility);
  });
}

function bindAboutPage() {
  unbindAboutPage();

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cleanups = [];

  bindAboutReel(cleanups, reduceMotion);

  aboutPageCleanup = () => {
    cleanups.forEach((fn) => fn());
    aboutPageCleanup = null;
  };
}

function unbindAboutPage() {
  aboutPageCleanup?.();
  aboutPageCleanup = null;
}

const contactButton = document.querySelector('.contact-button');
const toast = document.getElementById('toast');
const main = document.querySelector('main');
const body = document.body;
let gradientContainer = document.querySelector('.hero-gradient');
let toastTimeout;
let toastHideTimeout;
let contactPopover;
let contactPopoverTimeout;
let contactPopoverHideTimeout;
let contactPopoverAnchor = null;

function getContactPopover() {
  if (!contactPopover) {
    contactPopover = document.createElement('div');
    contactPopover.id = 'contact-popover';
    contactPopover.className = 'contact-popover';
    contactPopover.setAttribute('role', 'status');
    contactPopover.setAttribute('aria-live', 'polite');
    contactPopover.setAttribute('data-liquid-ignore', '');
    contactPopover.innerHTML = '<span class="contact-popover__text"></span>';
    document.body.appendChild(contactPopover);

    contactPopover._reposition = () => {
      if (contactPopoverAnchor) {
        positionContactPopover(contactPopoverAnchor);
      }
    };

    window.addEventListener('scroll', contactPopover._reposition, { passive: true });
    window.addEventListener('resize', contactPopover._reposition, { passive: true });
  }

  return contactPopover;
}

function positionContactPopover(button) {
  const popover = getContactPopover();
  const rect = button.getBoundingClientRect();
  const isProjectPage = document.body.dataset.page === 'project';

  if (isProjectPage) {
    const header = document.querySelector('.site-header');
    const headerRect = header?.getBoundingClientRect() ?? rect;
    popover.classList.add('contact-popover--side');
    popover.style.left = `${headerRect.right}px`;
    popover.style.top = `${rect.top + rect.height / 2}px`;
    return;
  }

  popover.classList.remove('contact-popover--side');
  popover.style.left = `${rect.left + rect.width / 2}px`;
  popover.style.top = `${rect.bottom}px`;
}

function hideContactPopover() {
  contactPopoverAnchor = null;
  const popover = contactPopover;
  if (!popover) {
    return;
  }

  clearTimeout(contactPopoverHideTimeout);

  if (!popover.classList.contains('contact-popover--visible')) {
    popover.classList.remove('contact-popover--leaving');
    return;
  }

  popover.classList.remove('contact-popover--visible');
  popover.classList.add('contact-popover--leaving');
  contactPopoverHideTimeout = setTimeout(() => {
    popover.classList.remove('contact-popover--leaving');
  }, 240);
}

function showContactPopover(button, message) {
  const popover = getContactPopover();
  const text = popover.querySelector('.contact-popover__text');

  contactPopoverAnchor = button;
  text.textContent = message;
  positionContactPopover(button);

  clearTimeout(contactPopoverHideTimeout);
  popover.classList.remove('contact-popover--visible', 'contact-popover--leaving');
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      popover.classList.add('contact-popover--visible');
    });
  });

  clearTimeout(contactPopoverTimeout);
  contactPopoverTimeout = setTimeout(hideContactPopover, 3000);
}

let orbTargetX = 0;
let orbTargetY = 0;
let orbTargetScale = 1;
let orbTargetRotate = 0;
let orbCurrentX = 0;
let orbCurrentY = 0;
let orbCurrentScale = 1;
let orbCurrentRotate = 0;
let orbLoopActive = false;

function tickGradientOrb() {
  if (document.body.classList.contains('lightbox-open') || document.body.classList.contains('lightbox-locked')) {
    frameLoop.remove(tickGradientOrb);
    orbLoopActive = false;
    return;
  }
  gradientContainer = document.querySelector('.hero-gradient');
  orbCurrentX += (orbTargetX - orbCurrentX) * 0.16;
  orbCurrentY += (orbTargetY - orbCurrentY) * 0.16;
  orbCurrentScale += (orbTargetScale - orbCurrentScale) * 0.12;
  orbCurrentRotate += (orbTargetRotate - orbCurrentRotate) * 0.14;

  const settled =
    Math.abs(orbTargetX - orbCurrentX) < 0.2
    && Math.abs(orbTargetY - orbCurrentY) < 0.2
    && Math.abs(orbTargetScale - orbCurrentScale) < 0.002
    && Math.abs(orbTargetRotate - orbCurrentRotate) < 0.2;

  if (gradientContainer) {
    gradientContainer.style.setProperty('--orb-x', `${orbCurrentX.toFixed(1)}px`);
    gradientContainer.style.setProperty('--orb-y', `${orbCurrentY.toFixed(1)}px`);
    gradientContainer.style.setProperty('--orb-scale', orbCurrentScale.toFixed(3));
    gradientContainer.style.setProperty('--orb-rotate', `${orbCurrentRotate.toFixed(1)}deg`);
  }

  if (settled) {
    frameLoop.remove(tickGradientOrb);
    orbLoopActive = false;
  }
}

function startOrbLoop() {
  if (!orbLoopActive) {
    orbLoopActive = true;
    frameLoop.add(tickGradientOrb);
  }
}

function showToast(message) {
  if (!toast) return;

  clearTimeout(toastTimeout);
  clearTimeout(toastHideTimeout);
  toast.classList.remove('toast--visible', 'toast--leaving');
  toast.textContent = message;

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      toast.classList.add('toast--visible');
    });
  });

  toastTimeout = setTimeout(() => {
    toast.classList.remove('toast--visible');
    toast.classList.add('toast--leaving');
    toastHideTimeout = setTimeout(() => {
      toast.classList.remove('toast--leaving');
    }, 240);
  }, 3000);
}

function bindContactButtons() {
  document.querySelectorAll('.contact-button').forEach((button) => {
    if (button.dataset.bound === 'true') {
      return;
    }
    button.dataset.bound = 'true';

    const isNavContact = Boolean(button.closest('.site-nav'));

    button.addEventListener('click', async () => {
      const email = button.dataset.email;
      window.siteAnalytics?.track('contact_clicked', {
        source: isNavContact ? 'nav' : 'page',
        page: document.body.dataset.page,
      });

      try {
        await navigator.clipboard.writeText(email);
        window.siteAnalytics?.track('contact_email_copied', {
          source: isNavContact ? 'nav' : 'page',
          page: document.body.dataset.page,
        });
        if (isNavContact) {
          showContactPopover(button, "Email copied!");
        } else {
          showToast('Email copied!');
        }
      } catch {
        if (isNavContact) {
          showContactPopover(button, email);
        } else {
          showToast(email);
        }
      }
    });
  });
}

let workGradientTarget = null;

function bindWorkGradientOrb() {
  unbindWorkGradientOrb();

  const trackTarget = document.querySelector('main') || document.body;
  const container = document.querySelector('.hero-gradient');
  if (!trackTarget || !container || prefersReducedMotion) {
    return;
  }

  function onMove(event) {
    const rect = trackTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    const intensity = Math.min(Math.hypot(x, y) * 1.4, 1);

    orbTargetX = x * 90;
    orbTargetY = y * 70;
    orbTargetScale = 1 + intensity * 0.1;
    orbTargetRotate = x * 14;
    startOrbLoop();
  }

  function onLeave() {
    orbTargetX = 0;
    orbTargetY = 0;
    orbTargetScale = 1;
    orbTargetRotate = 0;
    startOrbLoop();
  }

  trackTarget.addEventListener('mousemove', onMove, { passive: true });
  trackTarget.addEventListener('mouseleave', onLeave);
  workGradientTarget = { trackTarget, onMove, onLeave };
}

function unbindWorkGradientOrb() {
  if (!workGradientTarget) {
    return;
  }

  workGradientTarget.trackTarget.removeEventListener('mousemove', workGradientTarget.onMove);
  workGradientTarget.trackTarget.removeEventListener('mouseleave', workGradientTarget.onLeave);
  workGradientTarget = null;
}

if (contactButton) {
  bindContactButtons();
}

function initCursorBubble() {
  const bubble = document.getElementById('cursor-bubble');
  const ring = bubble?.querySelector('.cursor-bubble__ring');
  const canUseBubble = window.matchMedia('(hover: hover) and (pointer: fine)').matches
    && !prefersReducedMotion;

  if (!bubble || !ring || !canUseBubble) {
    return;
  }

  const DEFAULT_SIZE = 28;
  const HOVER_SCALE = 1.5;
  const INTERACTIVE_SELECTOR = 'button, a, .project-item';

  bubble.hidden = false;

  let cursorX = 0;
  let cursorY = 0;
  let posX = 0;
  let posY = 0;
  let hover = 0;
  let targetHover = 0;
  let hoverType = '';
  let velocityX = 0;
  let velocityY = 0;
  let smoothVx = 0;
  let smoothVy = 0;
  let lastX = 0;
  let lastY = 0;
  let lastTime = performance.now();
  let visible = false;
  let targetPress = 0;
  let press = 0;
  let jiggle = 0;
  let jiggleV = 0;
  let isMouseDown = false;
  let bubbleLoopActive = false;

  function isContactButton(element) {
    return Boolean(element?.closest('.contact-button'));
  }

  function canUsePressEffect() {
    return hoverType !== 'button';
  }

  function triggerJiggle() {
    jiggleV = 0.32;
    startBubbleLoop();
  }

  function getHoverType(element) {
    if (!element) {
      return '';
    }
    if (element.closest('.experience-group')) {
      return 'experience';
    }
    if (element.closest('.project-item')) {
      return 'project';
    }
    if (element.closest('.work-about__panel')) {
      return 'link';
    }
    if (element.matches('button')) {
      return 'button';
    }
    if (element.matches('a')) {
      return 'link';
    }
    return '';
  }

  function getInteractiveElement(target) {
    if (target.closest('.site-nav')) {
      return null;
    }

    if (document.body.dataset.page === 'about') {
      if (target.closest('[data-award-case]')) {
        return null;
      }
      return target.closest('.about-quote')
        || target.closest('.about-traits__list li')
        || target.closest('.about-press__link')
        || target.closest('.about-bento__cell--brand')
        || target.closest(INTERACTIVE_SELECTOR);
    }

    return target.closest('.work-about__panel')
      || target.closest('.project-item')
      || target.closest(INTERACTIVE_SELECTOR);
  }

  function setHoverTarget(element) {
    if (!element) {
      targetHover = 0;
      hoverType = '';
      return;
    }

    targetHover = 1;
    hoverType = getHoverType(element);
  }

  function startBubbleLoop() {
    if (!bubbleLoopActive) {
      bubbleLoopActive = true;
      frameLoop.add(tickBubble);
    }
  }

  function tickBubble() {
    if (!visible) {
      bubbleLoopActive = false;
      frameLoop.remove(tickBubble);
      return;
    }

    hover += (targetHover - hover) * 0.17;

    posX += (cursorX - posX) * 0.2;
    posY += (cursorY - posY) * 0.2;

    smoothVx += (velocityX - smoothVx) * 0.18;
    smoothVy += (velocityY - smoothVy) * 0.18;
    velocityX *= 0.82;
    velocityY *= 0.82;

    const effectiveTargetPress = canUsePressEffect() ? targetPress : 0;
    press += (effectiveTargetPress - press) * 0.1;
    jiggleV += -jiggle * 0.48;
    jiggleV *= 0.8;
    jiggle += jiggleV;

    const hoverScale = 1 + hover * (HOVER_SCALE - 1);
    const pressScale = 1 + press * 0.09;
    const jiggleScale = canUsePressEffect() ? 1 + jiggle * 0.1 : 1;
    const totalScale = hoverScale * pressScale * jiggleScale;

    bubble.style.transform = `translate3d(${posX}px, ${posY}px, 0) translate(-50%, -50%) scale(${totalScale.toFixed(3)})`;
    bubble.classList.toggle('cursor-bubble--pressed', press > 0.04 && canUsePressEffect());

    bubble.classList.toggle('cursor-bubble--project', hoverType === 'project' && hover > 0.2);
    bubble.classList.toggle('cursor-bubble--experience', hoverType === 'experience' && hover > 0.2);
    bubble.classList.toggle('cursor-bubble--button', hoverType === 'button' && hover > 0.2);
    bubble.classList.toggle('cursor-bubble--link', hoverType === 'link' && hover > 0.2);

    const speed = Math.hypot(smoothVx, smoothVy);
    const angle = Math.atan2(smoothVy, smoothVx) * (180 / Math.PI);
    const stretch = Math.min(speed * 0.028, 0.5);

    if (stretch > 0.04) {
      const scaleX = 1 + stretch;
      const scaleY = Math.max(1 - stretch * 0.6, 0.55);
      const radiusShift = Math.min(speed * 0.35, 14);
      const rx = 50 + (smoothVx / (speed || 1)) * radiusShift;
      const ry = 50 + (smoothVy / (speed || 1)) * radiusShift;

      ring.style.transform = `rotate(${angle.toFixed(1)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      ring.style.borderRadius = `${rx.toFixed(1)}% ${(100 - rx).toFixed(1)}% ${rx.toFixed(1)}% ${(100 - rx).toFixed(1)}% / ${ry.toFixed(1)}% ${(100 - ry).toFixed(1)}% ${ry.toFixed(1)}% ${(100 - ry).toFixed(1)}%`;
    } else if (Math.abs(jiggle) > 0.002 && canUsePressEffect()) {
      const jiggleWobble = jiggle * 7;
      const rx = 50 + jiggleWobble;
      const ry = 50 - jiggleWobble * 0.6;

      ring.style.transform = 'none';
      ring.style.borderRadius = `${rx.toFixed(1)}% ${(100 - rx).toFixed(1)}% ${rx.toFixed(1)}% ${(100 - rx).toFixed(1)}% / ${ry.toFixed(1)}% ${(100 - ry).toFixed(1)}% ${ry.toFixed(1)}% ${(100 - ry).toFixed(1)}%`;
    } else {
      ring.style.transform = 'none';
      ring.style.borderRadius = '50%';
    }

    const settled =
      !isMouseDown
      && Math.abs(cursorX - posX) < 0.35
      && Math.abs(cursorY - posY) < 0.35
      && Math.abs(targetHover - hover) < 0.01
      && Math.abs(targetPress - press) < 0.01
      && Math.abs(jiggle) < 0.002
      && Math.hypot(velocityX, velocityY) < 0.05;

    if (settled) {
      bubbleLoopActive = false;
      frameLoop.remove(tickBubble);
    }
  }

  document.addEventListener('mousemove', (event) => {
    const now = performance.now();
    const delta = Math.max(now - lastTime, 1);
    const nextVx = ((event.clientX - lastX) / delta) * 16;
    const nextVy = ((event.clientY - lastY) / delta) * 16;

    velocityX = nextVx;
    velocityY = nextVy;
    lastX = event.clientX;
    lastY = event.clientY;
    lastTime = now;
    cursorX = event.clientX;
    cursorY = event.clientY;

    setHoverTarget(getInteractiveElement(event.target));

    if (!visible) {
      visible = true;
      bubble.classList.add('cursor-bubble--visible');
      posX = cursorX;
      posY = cursorY;
    }

    startBubbleLoop();
  }, { passive: true });

  document.documentElement.addEventListener('mouseleave', () => {
    visible = false;
    targetPress = 0;
    press = 0;
    isMouseDown = false;
    jiggle = 0;
    jiggleV = 0;
    setHoverTarget(null);
    bubble.classList.remove('cursor-bubble--visible', 'cursor-bubble--pressed');
    bubbleLoopActive = false;
    frameLoop.remove(tickBubble);
  });

  document.addEventListener('mousedown', (event) => {
    if (isContactButton(event.target)) {
      return;
    }
    isMouseDown = true;
    targetPress = 1;
    bubble.classList.add('cursor-bubble--pressed');
    startBubbleLoop();
  });

  document.addEventListener('mouseup', () => {
    if (isMouseDown && canUsePressEffect()) {
      triggerJiggle();
    }
    isMouseDown = false;
    targetPress = 0;
    bubble.classList.remove('cursor-bubble--pressed');
    startBubbleLoop();
  });
}

initCursorBubble();

window.sitePages = window.sitePages || {};
function bootPlaygroundPage() {
  if (document.body.dataset.page !== 'playground') {
    return;
  }

  window.TitleStickers?.init();
  bindIntroTitleReplay();
  bindPortfolioMasonry();
  window.MediaSkeleton?.initAll?.();
  initSmoothScroll();
  bindContactButtons();
  bindWorkGradientOrb();

  const startHeavy = () => {
    if (document.body.dataset.page !== 'playground') {
      return;
    }
    window.CreamyOrb?.ensureAlive?.();
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(startHeavy, { timeout: 320 });
  } else {
    window.setTimeout(startHeavy, 0);
  }
}

function stopPlaygroundPage() {
  stopWorkPage();
}

window.sitePages.work = { boot: bootWorkPage, stop: stopWorkPage };
window.sitePages.playground = { boot: bootPlaygroundPage, stop: stopPlaygroundPage };
window.sitePages.about = { boot: bootAboutPage, stop: stopAboutPage };

if (document.body.dataset.page === 'work') {
  bootWorkPage();
} else if (document.body.dataset.page === 'playground') {
  bootPlaygroundPage();
} else if (document.body.dataset.page === 'about') {
  bootAboutPage();
}
