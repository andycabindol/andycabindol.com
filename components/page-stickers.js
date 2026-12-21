(() => {
  const NAMES = [
    'backpack', 'bluebird', 'camera', 'campfire', 'chili', 'controller', 'dumbbell',
    'headphones', 'iced-coffee', 'medal', 'palette',
    'pencil', 'pizza', 'puppy', 'ramen', 'sneaker', 'steak', 'sushi', 'switch',
    'trophy',
  ];
  const src = (name) => `/media/stickers/${name}.webp`;

  const SIZE_MIN = 88;   // longest side in px, includes the white outline + shadow
  const SIZE_MAX = 120;
  const MAX_TILT = 14;
  const DRAG_SLOP = 6;

  // Anything clickable, draggable or part of the site chrome is left alone.
  const IGNORE = [
    'a', 'button', 'input', 'textarea', 'select', 'label', 'summary', 'video', 'audio',
    'iframe', 'canvas', '[role="button"]', '[role="link"]', '[contenteditable]',
    '.project-item', '.lightbox', '.site-header', '.site-nav', '.toast', '.footer',
    '[data-no-sticker]',
  ].join(',');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  const SUPPORTS_LINEAR = window.CSS?.supports?.('animation-timing-function', 'linear(0, 1)');
  const EASE_OUT = 'cubic-bezier(0, 0.55, 0.45, 1)';

  // Spring → CSS linear() easing, so the motion runs on the compositor.
  const springCache = new Map();
  function spring(k, c) {
    const key = `${k}:${c}`;
    if (springCache.has(key)) return springCache.get(key);
    const fps = 120;
    let x = 0;
    let v = 0;
    const xs = [0];
    for (let t = 0; t < 2; t += 1 / fps) {
      v += (-k * (x - 1) - c * v) / fps;
      x += v / fps;
      xs.push(x);
      if (Math.abs(1 - x) < 0.0008 && Math.abs(v) < 0.008) break;
    }
    xs[xs.length - 1] = 1;
    const duration = ((xs.length - 1) / fps) * 1000;
    let result;
    if (SUPPORTS_LINEAR) {
      const count = Math.min(64, xs.length);
      const pts = [];
      for (let i = 0; i < count; i += 1) {
        pts.push(xs[Math.round((i / (count - 1)) * (xs.length - 1))].toFixed(4));
      }
      result = { easing: `linear(${pts.join(', ')})`, duration };
    } else {
      result = { easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)', duration: Math.min(duration, 560) };
    }
    springCache.set(key, result);
    return result;
  }

  function haptic(delay = 0) {
    if (!coarsePointer.matches || !navigator.vibrate) return;
    window.setTimeout(() => navigator.vibrate(8), delay);
  }

  const rot = (tilt, sx = 1, sy = sx) => `rotate(${tilt.toFixed(2)}deg) scale(${sx}, ${sy})`;
  const shadowFrame = (opacity, y = 0, s = 1) => ({ opacity, transform: `translateY(${y}px) scale(${s})` });

  let layer = null;
  let bag = [];
  let downAt = null;
  let pending = null;
  const decoded = new Map();

  function load(name) {
    if (!decoded.has(name)) {
      const img = new Image();
      img.src = src(name);
      decoded.set(name, (img.decode ? img.decode() : Promise.resolve()).catch(() => {}).then(() => img));
    }
    return decoded.get(name);
  }

  function ensureLayer() {
    if (layer?.isConnected) return layer;
    layer = document.createElement('div');
    layer.className = 'page-stickers';
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-liquid-ignore', '');
    document.body.appendChild(layer);
    return layer;
  }

  // Shuffle bag: every sticker shows once before any repeats.
  function nextName() {
    if (!bag.length) {
      bag = [...NAMES];
      for (let i = bag.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
    }
    return bag.pop();
  }

  function isPlaceable(event) {
    if (event.button !== 0) return false;
    const target = event.target;
    if (!(target instanceof Element)) return false;
    const { classList } = document.body;
    if (classList.contains('lightbox-open') || classList.contains('lightbox-locked')
      || classList.contains('lightbox-closing')) return false;
    if (target.closest(IGNORE)) return false;
    // Anything that advertises itself as interactive (pointer, grab, ...) is off limits.
    if (!['auto', 'default', 'text'].includes(getComputedStyle(target).cursor)) return false;
    if (window.getSelection?.().toString()) return false;
    return true;
  }

  async function build(clientX, clientY) {
    const source = await load(nextName());
    if (!document.body.isConnected) return null;

    const bodyRect = document.body.getBoundingClientRect();
    const longest = SIZE_MIN + Math.random() * (SIZE_MAX - SIZE_MIN);
    const ratio = (source.naturalWidth || 1) / (source.naturalHeight || 1);
    const w = ratio >= 1 ? longest : longest * ratio;
    const h = ratio >= 1 ? longest / ratio : longest;
    const half = Math.max(w, h) / 2;
    const x = Math.min(Math.max(clientX - bodyRect.left, half), Math.max(bodyRect.width - half, half));
    const y = clientY - bodyRect.top;
    const tilt = (Math.random() * 2 - 1) * MAX_TILT;

    const root = document.createElement('div');
    root.className = 'page-stickers__item';
    root.style.width = `${w.toFixed(1)}px`;
    root.style.height = `${h.toFixed(1)}px`;
    root.style.left = `${x.toFixed(1)}px`;
    root.style.top = `${y.toFixed(1)}px`;

    const shadow = document.createElement('div');
    shadow.className = 'page-stickers__shadow';
    const body = document.createElement('div');
    body.className = 'page-stickers__body';
    const img = document.createElement('img');
    img.className = 'page-stickers__img';
    img.alt = '';
    img.draggable = false;
    img.src = source.src;
    img.style.transform = rot(tilt);

    body.appendChild(img);
    root.append(shadow, body);
    ensureLayer().appendChild(root);
    return { root, body, img, shadow, tilt };
  }

  // Pointer down: the sticker peels up under the cursor with a lifted shadow.
  function lift({ body, shadow }) {
    const s = spring(520, 26);
    body.animate(
      [
        { transform: 'translateY(0) scale(0.6)', opacity: 0 },
        { transform: 'translateY(-10px) scale(1.12)', opacity: 1 },
      ],
      { duration: s.duration, easing: s.easing, fill: 'both' },
    );
    shadow.animate(
      [shadowFrame(0, 4, 0.8), shadowFrame(0.34, 18, 1.12)],
      { duration: 220, easing: EASE_OUT, fill: 'both' },
    );
  }

  // Pointer up: it presses flat onto the page with a little squash.
  function press({ body, img, shadow, tilt }) {
    const s = spring(600, 20);
    const style = getComputedStyle(body);
    const from = style.transform;
    const fromOpacity = style.opacity;
    body.getAnimations().forEach((a) => a.cancel());
    body.animate(
      [
        { transform: from === 'none' ? 'translateY(-10px) scale(1.12)' : from, opacity: fromOpacity },
        { transform: 'translateY(0) scale(1)', opacity: 1 },
      ],
      { duration: s.duration, easing: s.easing },
    );
    img.animate(
      [{ transform: rot(tilt) }, { transform: rot(tilt, 1.04, 0.95), offset: 0.25 }, { transform: rot(tilt) }],
      { duration: 260, easing: 'ease-out' },
    );
    shadow.getAnimations().forEach((a) => a.cancel());
    shadow.animate(
      [shadowFrame(0.34, 18, 1.12), { ...shadowFrame(0.3, 2, 1), offset: 0.3 }, shadowFrame(0, 0, 1)],
      { duration: 380, easing: 'ease-out' },
    );
    haptic(60);
  }

  async function startPress(event) {
    const token = { released: false, cancelled: false, parts: null };
    pending = token;
    const parts = await build(event.clientX, event.clientY);
    if (!parts) return;
    token.parts = parts;
    if (token.cancelled) {
      parts.root.remove();
      return;
    }
    if (reduceMotion.matches) {
      parts.body.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, fill: 'backwards' });
      return;
    }
    lift(parts);
    if (token.released) {
      window.setTimeout(() => press(parts), 90);
    }
  }

  function commitPress(token) {
    if (!token.parts) {
      token.released = true;
      return;
    }
    if (!reduceMotion.matches) press(token.parts);
  }

  function cancelPress(token) {
    token.cancelled = true;
    const parts = token.parts;
    if (!parts) return;
    parts.root.animate(
      [
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0.6)' },
      ],
      { duration: 160, easing: 'ease-in', fill: 'forwards' },
    ).onfinish = () => parts.root.remove();
  }

  function onPointerDown(event) {
    downAt = { x: event.clientX, y: event.clientY };
    if (isPlaceable(event)) startPress(event);
  }

  // Dragging (text selection, scrolling) peels the sticker back off.
  function onPointerMove(event) {
    if (!pending || !downAt) return;
    if (Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > DRAG_SLOP) {
      cancelPress(pending);
      pending = null;
    }
  }

  function onPointerUp() {
    if (!pending) return;
    commitPress(pending);
    pending = null;
  }

  function onPointerCancel() {
    if (!pending) return;
    cancelPress(pending);
    pending = null;
  }

  function clear() {
    layer?.remove();
    layer = null;
  }

  document.addEventListener('pointerdown', onPointerDown, { passive: true });
  document.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerup', onPointerUp, { passive: true });
  document.addEventListener('pointercancel', onPointerCancel, { passive: true });

  const warm = () => NAMES.forEach(load);
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(warm, { timeout: 2500 });
  } else {
    window.setTimeout(warm, 1200);
  }

  // Called by nav.js when a new page is swapped in.
  window.__clearPageStickers = clear;
})();
