(() => {
  const STICKERS = {
    backpack: 0.819, bluebird: 0.908, camera: 1.25, campfire: 0.79, chili: 0.941,
    controller: 1.312, dumbbell: 1.155, headphones: 0.975, 'iced-coffee': 0.591,
    medal: 0.596, palette: 0.978,
    pencil: 1.099, pizza: 1.027, puppy: 1.353, ramen: 0.936, sneaker: 1.149,
    steak: 1.208, sushi: 0.92, switch: 1.277, trophy: 0.915,
  };
  const NAMES = Object.keys(STICKERS);
  const src = (name) => `/media/stickers/${name}.webp`;

  // Image height in em; with ~8% shadow padding per side the visible sticker
  // matches Crimson Pro's cap height (~0.57em).
  const STICKER_EM = 0.68;
  const SHADOW_INSET = 0.84;
  // Share of the extra sticker width that pushes neighbours; the rest overlaps them.
  const SPREAD = 0.66;

  const MIN_HOLD_MS = 1600;
  const LEAVE_DELAY_MS = 900;
  const INTRO_HOLD_MS = 3000;
  const EXIT_LAYOUT_LAG_MS = 25;
  const EXIT_REVEAL_LAG_MS = 45;
  const REPLAY_HIDE_STAGGER = 0.5;

  // Mass-1 springs { k: stiffness, c: damping }. Damping ratio = c / (2 * sqrt(k)).
  const LAYOUT_IN = { k: 340, c: 24 };      // ζ≈0.65, pushes neighbours with a little overshoot
  const LAYOUT_OUT = { k: 300, c: 34 };     // ζ≈0.98, closes the gap briskly without undershoot
  const POP_IN = { k: 460, c: 17 };         // bouncy sticker pop
  const POP_OUT = { k: 420, c: 40 };        // ζ≈0.98, clean GPU shrink + fade
  const HIDE = { k: 700, c: 53 };           // letter ducks out quickly
  const REVEAL = { k: 220, c: 22 };         // ζ≈0.74, initial / replay letter reveal
  const RETURN_REVEAL = { k: 320, c: 32 };  // ζ≈0.89, crisp return from sticker to letter
  const STEP = 1 / 240;

  // Keep decoded Image objects alive so sticker bitmaps aren't GC'd or re-decoded on hover.
  const preloadCache = new Map();

  function preloadOne(name) {
    let img = preloadCache.get(name);
    if (!img) {
      img = new Image();
      img.decoding = 'async';
      img.src = src(name);
      preloadCache.set(name, img);
    }
    return img.decode ? img.decode().catch(() => {}) : Promise.resolve();
  }

  function preload() {
    NAMES.forEach(preloadOne);
  }

  const clamp01 = (v) => Math.min(1, Math.max(0, v));

  function createSpring(x) {
    return { x, v: 0, target: x, cfg: REVEAL, queue: [] };
  }

  function setTarget(s, target, cfg) {
    s.queue.length = 0;
    s.target = target;
    s.cfg = cfg;
  }

  function scheduleTarget(s, target, cfg, at) {
    s.queue.push({ target, cfg, at });
    s.queue.sort((a, b) => a.at - b.at);
  }

  function stepSpring(s, dt, now) {
    while (s.queue.length && s.queue[0].at <= now) {
      const next = s.queue.shift();
      s.target = next.target;
      s.cfg = next.cfg;
    }
    if (s.x === s.target && s.v === 0) {
      return s.queue.length > 0;
    }
    let t = dt;
    while (t > 0) {
      const h = Math.min(STEP, t);
      const a = -s.cfg.k * (s.x - s.target) - s.cfg.c * s.v;
      s.v += a * h;
      s.x += s.v * h;
      t -= h;
    }
    if (Math.abs(s.x - s.target) < 0.0015 && Math.abs(s.v) < 0.015) {
      s.x = s.target;
      s.v = 0;
      return s.queue.length > 0;
    }
    return true;
  }

  // One instance per stickered title. Options:
  //   reveal       — blur letters in on mount
  //   introSticker — last "e" arrives as a sticker, then reverts
  //   lettersClass — class marking the title as split into letters
  function mount(title, words, options = {}) {
    const {
      reveal: shouldReveal = false,
      introSticker = false,
      lettersClass = 'title-stickers--letters',
      onLayout = null,
    } = options;
    let state = null;

    function pickSticker() {
      const inUse = new Set(state.chars.filter((c) => c.sticker).map((c) => c.sticker));
      let pool = NAMES.filter((n) => !inUse.has(n) && !state.recent.includes(n));
      if (!pool.length) pool = NAMES.filter((n) => !inUse.has(n));
      if (!pool.length) pool = NAMES;
      const name = pool[Math.floor(Math.random() * pool.length)];
      state.recent.push(name);
      if (state.recent.length > 8) state.recent.shift();
      return name;
    }

    function splitWord(word) {
      const text = word.textContent;
      word.dataset.stickerText = text;
      word.textContent = '';
      const chars = [];
      for (const ch of text) {
        const el = document.createElement('span');
        el.className = 'title-sticker-char';
        el.setAttribute('aria-hidden', 'true');
        const glyph = document.createElement('span');
        glyph.className = 'title-sticker-char__glyph';
        glyph.textContent = ch;
        // Pre-blurred twin: its blur radius never changes, only opacity/transform animate.
        const ghost = document.createElement('span');
        ghost.className = 'title-sticker-char__ghost';
        ghost.textContent = ch;
        el.appendChild(glyph);
        el.appendChild(ghost);
        word.appendChild(el);
        chars.push({
          el,
          glyph,
          ghost,
          delay: 0,
          img: null,
          sticker: null,
          baseW: 0,
          extraW: 0,
          tx: 0,
          rot: 0,
          layout: createSpring(0),
          pop: createSpring(0),
          hide: createSpring(0),
          lastHide: NaN,
          lastPop: NaN,
          active: false,
          hovered: false,
          enteredAt: 0,
          leaveTimer: 0,
          animating: false,
        });
      }
      return chars;
    }

    function ensureImg(c) {
      if (c.img) return c.img;
      const img = document.createElement('img');
      img.className = 'title-sticker-char__sticker';
      img.alt = '';
      img.draggable = false;
      img.decoding = 'async';
      c.el.appendChild(img);
      c.img = img;
      return img;
    }

    function getTiming() {
      const styles = getComputedStyle(state.title);
      return {
        fontSize: parseFloat(styles.fontSize) || 96,
        start: (parseFloat(styles.getPropertyValue('--title-start')) || 0.2) * 1000,
        stagger: (parseFloat(styles.getPropertyValue('--title-letter-stagger')) || 0.035) * 1000,
        lineStagger: (parseFloat(styles.getPropertyValue('--title-line-stagger')) || 0.08) * 1000,
      };
    }

    // Batch all DOM geometry reads first, then apply CSS variable writes cleanly.
    function measure() {
      const timing = getTiming();
      state.fontSize = timing.fontSize;
      state.timing = timing;

      const rects = state.chars.map((c) => c.el.getBoundingClientRect());
      const lines = [];
      let lineTop = null;

      state.chars.forEach((c, i) => {
        const rect = rects[i];
        c.baseW = rect.width;
        if (lineTop === null || Math.abs(rect.top - lineTop) > 4) {
          lines.push({ chars: [], shifted: false });
          lineTop = rect.top;
        }
        const line = lines[lines.length - 1];
        if (c.tx !== 0) line.shifted = true;
        const posInLine = line.chars.length;
        line.chars.push(c);
        c.delay = (lines.length - 1) * timing.lineStagger + posInLine * timing.stagger;

        if (c.sticker) {
          const stickerW = STICKER_EM * STICKERS[c.sticker] * SHADOW_INSET * state.fontSize;
          c.extraW = (stickerW - c.baseW) * SPREAD;
        }
      });

      state.lines = lines;
      state.chars.forEach((c) => {
        c.el.style.setProperty('--char-delay', `${c.delay.toFixed(0)}ms`);
      });
    }

    function activate(c, name) {
      window.clearTimeout(c.leaveTimer);
      c.leaveTimer = 0;
      if (c.active) return;

      if (!c.sticker) {
        c.sticker = name || pickSticker();
        c.rot = (Math.random() * 2 - 1) * 11;
        const img = ensureImg(c);
        const wEm = STICKER_EM * STICKERS[c.sticker];
        img.src = src(c.sticker);
        img.style.width = `${wEm.toFixed(4)}em`;
        img.style.height = `${STICKER_EM}em`;
        img.style.marginLeft = `${(-0.5 * wEm).toFixed(4)}em`;
        img.style.marginTop = `${(-0.5 * STICKER_EM).toFixed(4)}em`;
      }
      // Re-hovering mid-exit reuses this sticker, whose image may already be hidden.
      c.img.style.visibility = 'visible';
      c.lastPop = NaN;

      const stickerW = STICKER_EM * STICKERS[c.sticker] * SHADOW_INSET * state.fontSize;
      c.extraW = (stickerW - c.baseW) * SPREAD;
      const slotW = c.baseW + c.extraW;
      if (c.baseW > 0 && slotW > c.baseW) {
        c.el.style.setProperty('--hit-scale', (slotW / c.baseW).toFixed(3));
      }

      c.active = true;
      c.enteredAt = performance.now();
      c.el.style.zIndex = String(++state.zCounter);
      c.el.classList.add('is-stickered');
      setTarget(c.layout, 1, LAYOUT_IN);
      setTarget(c.pop, 1, POP_IN);
      setTarget(c.hide, 1, HIDE);
      wake(c);
    }

    function deactivate(c) {
      if (!c.active) return;
      c.active = false;
      c.el.style.removeProperty('--hit-scale');
      const now = performance.now();
      setTarget(c.pop, 0, POP_OUT);
      setTarget(c.layout, c.layout.x, LAYOUT_OUT);
      scheduleTarget(c.layout, 0, LAYOUT_OUT, now + EXIT_LAYOUT_LAG_MS);
      setTarget(c.hide, c.hide.x, HIDE);
      scheduleTarget(c.hide, 0, RETURN_REVEAL, now + EXIT_REVEAL_LAG_MS);
      wake(c);
    }

    function scheduleLeave(c) {
      window.clearTimeout(c.leaveTimer);
      const held = performance.now() - c.enteredAt;
      const wait = Math.max(LEAVE_DELAY_MS, MIN_HOLD_MS - held);
      c.leaveTimer = window.setTimeout(() => {
        c.leaveTimer = 0;
        deactivate(c);
      }, wait);
    }

    // Blur-to-sharp crossfade: the blurred twin leads in, the crisp glyph takes over.
    function renderGlyph(c) {
      const h = c.hide.x;
      if (h === c.lastHide) return;
      c.lastHide = h;
      const r = clamp01(1 - h);
      const sharp = clamp01((r - 0.3) / 0.7);
      const ghost = clamp01(r / 0.35) * (1 - sharp * sharp);
      const scale = 1 - 0.34 * Math.max(0, h);
      const ty = h * 0.12;
      const transform = `translate3d(0, ${ty.toFixed(4)}em, 0) scale(${scale.toFixed(4)})`;
      c.glyph.style.opacity = sharp.toFixed(3);
      c.glyph.style.transform = transform;
      if (ghost > 0.002) {
        c.ghost.style.visibility = 'visible';
        c.ghost.style.opacity = ghost.toFixed(3);
        c.ghost.style.transform = transform;
      } else if (c.ghost.style.visibility !== 'hidden') {
        c.ghost.style.visibility = 'hidden';
        c.ghost.style.opacity = '0';
      }
    }

    function renderSticker(c) {
      if (!c.sticker || !c.img) return;
      const p = Math.max(0, c.pop.x);
      if (p === c.lastPop) return;
      c.lastPop = p;
      const out = 1 - clamp01(p);
      const liftPx = out * 0.08 * state.fontSize;
      const rot = c.rot - out * 14;
      const scale = 0.42 + 0.58 * p;
      c.img.style.opacity = clamp01(p * 1.35).toFixed(3);
      c.img.style.transform =
        `translate3d(0, ${liftPx.toFixed(2)}px, 0) ` +
        `rotate(${rot.toFixed(2)}deg) scale(${scale.toFixed(4)})`;
    }

    // Displace neighbours horizontally on the GPU without touching layout width.
    function renderLines() {
      for (let l = 0; l < state.lines.length; l += 1) {
        const line = state.lines[l];
        const { chars } = line;
        let totalExtra = 0;
        for (let i = 0; i < chars.length; i += 1) {
          totalExtra += chars[i].extraW * chars[i].layout.x;
        }
        if (totalExtra === 0 && !line.shifted) continue;

        let before = 0;
        for (let i = 0; i < chars.length; i += 1) {
          const c = chars[i];
          const dw = c.extraW * c.layout.x;
          const after = totalExtra - before - dw;
          const tx = 0.5 * (before - after);
          before += dw;
          if (tx !== c.tx) {
            c.tx = tx;
            c.el.style.transform = tx ? `translate3d(${tx.toFixed(2)}px, 0, 0)` : '';
          }
        }
        line.shifted = totalExtra !== 0;
      }
    }

    function settle(c) {
      if (!c.active && c.sticker) {
        if (c.img) {
          c.img.style.visibility = 'hidden';
          c.img.style.opacity = '0';
        }
        c.sticker = null;
        c.extraW = 0;
        c.lastPop = NaN;
        c.el.style.zIndex = '';
        c.el.classList.remove('is-stickered');
      }
      if (!c.active && c.hide.x !== 0) {
        // A letter must never come to rest hidden without its sticker showing.
        setTarget(c.hide, 0, RETURN_REVEAL);
        wake(c);
        return;
      }
      if (!c.sticker && c.hide.x === 0) {
        c.glyph.style.opacity = '';
        c.glyph.style.transform = '';
        c.lastHide = 0;
      }
    }

    // Per-letter slot geometry for listeners (e.g. footer physics).
    function emitLayout() {
      if (!onLayout || !state) return;
      onLayout(state.chars.map((c) => ({
        tx: c.tx,
        w: c.baseW + c.extraW * c.layout.x,
        p: Math.max(0, c.pop.x),
      })));
    }

    function wake(c) {
      c.animating = true;
      if (!state.raf) {
        state.last = performance.now();
        state.raf = requestAnimationFrame(tick);
      }
    }

    function tick(now) {
      state.raf = 0;
      const dt = Math.min(0.05, (now - state.last) / 1000);
      state.last = now;
      let busy = false;

      for (let i = 0; i < state.chars.length; i += 1) {
        const c = state.chars[i];
        if (!c.animating) continue;

        const layoutBusy = stepSpring(c.layout, dt, now);
        const popBusy = stepSpring(c.pop, dt, now);
        const hideBusy = stepSpring(c.hide, dt, now);

        renderGlyph(c);
        renderSticker(c);

        if (!c.active && !popBusy && c.pop.x === 0 && c.img) {
          c.img.style.visibility = 'hidden';
        }

        if (!layoutBusy && !popBusy && !hideBusy) {
          c.animating = false;
          settle(c);
        } else {
          busy = true;
        }
      }

      renderLines();
      emitLayout();

      if (busy && !state.raf) {
        state.raf = requestAnimationFrame(tick);
      }
    }

    function restartColor() {
      state.chars.forEach((c) => {
        c.glyph.style.animation = 'none';
        c.ghost.style.animation = 'none';
      });
      void state.title.offsetWidth;
      state.chars.forEach((c) => {
        c.glyph.style.animation = '';
        c.ghost.style.animation = '';
      });
    }

    // Letter reveal: each glyph rises smoothly into place, staggered per line.
    function reveal() {
      const now = performance.now();
      const { start } = state.timing;
      state.chars.forEach((c) => {
        c.hide.x = 1;
        c.hide.v = 0;
        c.lastHide = NaN;
        setTarget(c.hide, 1, REVEAL);
        scheduleTarget(c.hide, 0, REVEAL, now + start + c.delay);
        renderGlyph(c);
        wake(c);
      });
    }

    function replay() {
      if (!state) return;
      state.title.classList.add('intro-title--replay');
      state.timing = getTiming();
      const now = performance.now();
      const { start } = state.timing;
      state.chars.forEach((c) => {
        if (c.sticker) return;
        const hideAt = now + c.delay * REPLAY_HIDE_STAGGER;
        setTarget(c.hide, c.hide.target, c.hide.cfg);
        scheduleTarget(c.hide, 1, HIDE, hideAt);
        scheduleTarget(c.hide, 0, REVEAL, now + start + c.delay);
        wake(c);
      });
      restartColor();
    }

    // The last "e" of the title arrives as a sticker, holds, then turns back into its letter.
    function playIntroSticker() {
      // A word can pick its sticker letter with data-intro-sticker="<char index>".
      const pinnedWord = state.words.find((w) => w.dataset.introSticker != null);
      const targetWord = pinnedWord ?? state.words[state.words.length - 1];
      const wordChars = state.chars.filter((ch) => targetWord.contains(ch.el));
      const pinnedIndex = Number.parseInt(pinnedWord?.dataset.introSticker ?? '', 10);
      const c = Number.isInteger(pinnedIndex) && wordChars[pinnedIndex]
        ? wordChars[pinnedIndex]
        : [...wordChars].reverse().find((ch) => ch.glyph.textContent.toLowerCase() === 'e')
          ?? wordChars[wordChars.length - 1];
      if (!c) return;

      const name = pickSticker();
      const ready = preloadOne(name);
      const at = performance.now() + state.timing.start + c.delay;
      let holdTimer = 0;
      let cancelled = false;

      ready.then(() => {
        if (cancelled) return;
        const startTimer = window.setTimeout(() => {
          if (cancelled || c.active) return;
          activate(c, name);
          holdTimer = window.setTimeout(() => {
            if (!c.hovered) deactivate(c);
          }, INTRO_HOLD_MS);
        }, Math.max(0, at - performance.now()));
        state.cleanups.push(() => window.clearTimeout(startTimer));
      });
      state.cleanups.push(() => {
        cancelled = true;
        window.clearTimeout(holdTimer);
      });
    }

    function setup() {
      if (!title.hasAttribute('aria-label')) {
        title.setAttribute('aria-label', words.map((w) => w.textContent.trim()).join(' '));
        title.dataset.stickerAria = 'true';
      }

      state = {
        title,
        words,
        chars: [],
        lines: [],
        recent: [],
        fontSize: 96,
        timing: null,
        zCounter: 3,
        raf: 0,
        last: 0,
        cleanups: [],
      };

      words.forEach((word) => {
        state.chars.push(...splitWord(word));
      });
      title.classList.remove('intro-title--replay');
      title.classList.add(lettersClass);
      measure();
      emitLayout();
      if (shouldReveal) reveal();
      if (introSticker) playIntroSticker();

      let resizeTimer = 0;
      const onResize = () => {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(() => {
          if (!state) return;
          measure();
          renderLines();
          emitLayout();
        }, 120);
      };
      window.addEventListener('resize', onResize, { passive: true });
      state.cleanups.push(() => {
        window.removeEventListener('resize', onResize);
        window.clearTimeout(resizeTimer);
      });

      if (document.fonts?.ready) {
        const currentState = state;
        document.fonts.ready.then(() => {
          if (state === currentState) measure();
        });
      }

      if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

      state.chars.forEach((c) => {
        const onEnter = (event) => {
          if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
          c.hovered = true;
          activate(c);
        };
        const onLeave = () => {
          c.hovered = false;
          scheduleLeave(c);
        };
        c.el.addEventListener('pointerenter', onEnter);
        c.el.addEventListener('pointerleave', onLeave);
        state.cleanups.push(() => {
          c.el.removeEventListener('pointerenter', onEnter);
          c.el.removeEventListener('pointerleave', onLeave);
          window.clearTimeout(c.leaveTimer);
        });
      });

      title.addEventListener('pointerenter', preload, { once: true });
      state.cleanups.push(() => title.removeEventListener('pointerenter', preload));
      if (typeof window.requestIdleCallback === 'function') {
        const id = window.requestIdleCallback(preload, { timeout: 1200 });
        state.cleanups.push(() => window.cancelIdleCallback?.(id));
      } else {
        const id = window.setTimeout(preload, 250);
        state.cleanups.push(() => window.clearTimeout(id));
      }
    }

    function teardown() {
      if (!state) return;
      cancelAnimationFrame(state.raf);
      state.cleanups.forEach((fn) => fn());
      state.words.forEach((word) => {
        if (word.dataset.stickerText != null) {
          word.textContent = word.dataset.stickerText;
          delete word.dataset.stickerText;
        }
      });
      state.title.classList.remove(lettersClass, 'intro-title--replay');
      if (state.title.dataset.stickerAria) {
        state.title.removeAttribute('aria-label');
        delete state.title.dataset.stickerAria;
      }
      state = null;
    }

    setup();
    return { destroy: teardown, replay };
  }

  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let heading = null;
  let footer = null;

  // Page h1 (.intro-title): letter reveal, intro sticker, click-to-replay.
  function init() {
    destroy();
    const title = document.querySelector('.intro-title');
    const words = title ? [...title.querySelectorAll('.intro-title__word')] : [];
    if (!words.length || reduceMotion()) return;
    heading = mount(title, words, {
      reveal: true,
      introSticker: true,
      lettersClass: 'intro-title--letters',
    });
  }

  function destroy() {
    heading?.destroy();
    heading = null;
  }

  function replay() {
    heading?.replay();
  }

  // Footer wordmark: hover stickers only.
  function initFooter() {
    destroyFooter();
    const title = document.querySelector('.footer-wordmark');
    const words = title ? [...title.querySelectorAll('.footer-wordmark__word')] : [];
    if (!words.length || reduceMotion()) return;
    footer = mount(title, words, {
      lettersClass: 'footer-wordmark--letters',
      onLayout: (slots) => {
        window.__footerLetterSlots = slots;
        window.__footerPhysics?.setLetterSlots?.(slots);
      },
    });
  }

  function destroyFooter() {
    footer?.destroy();
    footer = null;
    window.__footerLetterSlots = null;
  }

  window.TitleStickers = { init, destroy, replay, initFooter, destroyFooter };
})();
