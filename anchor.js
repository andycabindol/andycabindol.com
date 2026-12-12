(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hero entrance — phone → exposure-deal videos (copy is static)
  const hero = document.querySelector('[data-hero-reveal]');
  let playHeroEntrance = () => {};
  if (hero) {
    let heroTimer = 0;
    let videoCueTimer = 0;

    playHeroEntrance = () => {
      window.clearTimeout(heroTimer);
      window.clearTimeout(videoCueTimer);
      if (reduced) {
        hero.classList.remove('is-playing');
        hero.classList.add('is-ready', 'is-done');
        document.dispatchEvent(new CustomEvent('anchor:hero-videos'));
        document.dispatchEvent(new CustomEvent('anchor:hero-ready'));
        return;
      }

      hero.classList.remove('is-playing', 'is-ready', 'is-done');
      void hero.offsetWidth;
      hero.classList.add('is-ready', 'is-playing');

      // Cue videos once the phone has started settling in
      videoCueTimer = window.setTimeout(() => {
        document.dispatchEvent(new CustomEvent('anchor:hero-videos'));
      }, 420);

      heroTimer = window.setTimeout(() => {
        hero.classList.add('is-done');
        hero.classList.remove('is-playing');
        document.dispatchEvent(new CustomEvent('anchor:hero-ready'));
      }, 2000);
    };
  }

  // Footer "Join waitlist" focuses the CTA name field
  document.querySelectorAll('[data-waitlist-focus]').forEach((link) => {
    link.addEventListener('click', () => {
      window.requestAnimationFrame(() => {
        document.querySelector('[data-waitlist-input="name"]')?.focus();
      });
    });
  });

  // Contact → copy email + "Email copied!" bubble (portfolio-style)
  {
    let popover = null;
    let popoverAnchor = null;
    let popoverHideTimer = 0;
    let popoverLeaveTimer = 0;

    const getPopover = () => {
      if (popover) return popover;
      popover = document.createElement('div');
      popover.id = 'contact-popover';
      popover.className = 'contact-popover';
      popover.setAttribute('role', 'status');
      popover.setAttribute('aria-live', 'polite');
      popover.innerHTML = '<span class="contact-popover__text"></span>';
      document.body.appendChild(popover);

      const reposition = () => {
        if (popoverAnchor) positionPopover(popoverAnchor);
      };
      window.addEventListener('scroll', reposition, { passive: true });
      window.addEventListener('resize', reposition, { passive: true });
      return popover;
    };

    const positionPopover = (button) => {
      const el = getPopover();
      const rect = button.getBoundingClientRect();
      const above = Boolean(button.closest('.anchor-cta__footer'));
      el.classList.toggle('contact-popover--above', above);
      el.style.left = `${rect.left + rect.width / 2}px`;
      el.style.top = above ? `${rect.top}px` : `${rect.bottom}px`;
    };

    const hidePopover = () => {
      popoverAnchor = null;
      const el = popover;
      if (!el) return;
      window.clearTimeout(popoverLeaveTimer);
      if (!el.classList.contains('contact-popover--visible')) {
        el.classList.remove('contact-popover--leaving');
        return;
      }
      el.classList.remove('contact-popover--visible');
      el.classList.add('contact-popover--leaving');
      popoverLeaveTimer = window.setTimeout(() => {
        el.classList.remove('contact-popover--leaving');
      }, 240);
    };

    const showPopover = (button, message) => {
      const el = getPopover();
      const text = el.querySelector('.contact-popover__text');
      popoverAnchor = button;
      if (text) text.textContent = message;
      positionPopover(button);
      window.clearTimeout(popoverLeaveTimer);
      el.classList.remove('contact-popover--visible', 'contact-popover--leaving');
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          el.classList.add('contact-popover--visible');
        });
      });
      window.clearTimeout(popoverHideTimer);
      popoverHideTimer = window.setTimeout(hidePopover, 3000);
    };

    document.querySelectorAll('.contact-button').forEach((button) => {
      button.addEventListener('click', async () => {
        const email = button.getAttribute('data-email') || 'hello@andycabindol.com';
        try {
          await navigator.clipboard.writeText(email);
          showPopover(button, 'Email copied!');
        } catch (_) {
          showPopover(button, email);
        }
      });
    });
  }

  // CTA side marquees — videos travel on opposite semi-circle arcs
  const ctaRoot = document.querySelector('[data-cta-marquees]');
  if (ctaRoot) {
    const rails = Array.from(ctaRoot.querySelectorAll('[data-cta-arc]'));
    const ctaVideos = Array.from(ctaRoot.querySelectorAll('[data-cta-video]'));
    const CTA_BASE_SPEED = reduced ? 0 : 0.022;
    const CTA_SETTLE = 2.4;
    let ctaRaf = 0;
    let ctaVisible = false;
    let ctaOffset = 0;
    let ctaSpeed = CTA_BASE_SPEED;
    let ctaLast = 0;
    let ctaDrag = null;
    const arcMetricsCache = new Map();

    const wrap01 = (v) => {
      let x = v % 1;
      if (x < 0) x += 1;
      return x;
    };

    const railDir = (rail) => (rail.getAttribute('data-cta-arc') === 'cw' ? 1 : -1);

    const invalidateArcMetrics = () => {
      arcMetricsCache.clear();
    };

    const getArcMetrics = (rail) => {
      const cached = arcMetricsCache.get(rail);
      if (cached) return cached;

      const clips = Array.from(rail.querySelectorAll('.anchor-cta__clip'));
      const rect = rail.getBoundingClientRect();
      const w = rect.width;
      const h = rect.height;
      if (!clips.length || w < 8 || h < 8) return null;

      const clipW = clips[0].offsetWidth || 96;
      const clipH = clips[0].offsetHeight || clipW * (16 / 9);
      const dir = railDir(rail);
      const isLeft = rail.classList.contains('anchor-cta__rail--left');
      const radius = Math.max(h * 0.88, clipH * 2.9);
      const gap = Math.max(36, clipH * 0.48);
      const step = (clipH + gap) / radius;
      const count = clips.length;
      const travelSpan = Math.max(Math.PI * 0.78, count * step);
      const bow = w * 0.82;
      const cx = isLeft ? bow - radius : w - bow + radius;
      const cy = h * 0.5;
      // Full offset loop length in px along the arc — used for 1:1 drag.
      const arcLength = Math.max(1, radius * travelSpan);

      const metrics = {
        clips,
        clipW,
        clipH,
        dir,
        isLeft,
        radius,
        travelSpan,
        arcLength,
        cx,
        cy,
        count,
      };
      arcMetricsCache.set(rail, metrics);
      return metrics;
    };

    const setCtaPlayback = (on) => {
      ctaVideos.forEach((video, index) => {
        const shouldPlay = on && index % 2 === 0;
        if (shouldPlay) {
          const play = video.play();
          if (play && typeof play.then === 'function') {
            play
              .then(() => video.classList.add('is-ready'))
              .catch(() => {});
          }
        } else {
          video.pause();
          if (!on) video.classList.remove('is-ready');
        }
      });
    };

    const layoutArcRail = (rail, offset) => {
      const m = getArcMetrics(rail);
      if (!m) return;
      const { clips, clipW, clipH, dir, isLeft, radius, travelSpan, cx, cy, count } = m;

      clips.forEach((clip, i) => {
        let t = (i / count + offset * dir) % 1;
        if (t < 0) t += 1;
        const phi = (t - 0.5) * travelSpan;
        const x = cx + (isLeft ? 1 : -1) * radius * Math.cos(phi);
        const y = cy + radius * Math.sin(phi);
        // Portrait at mid-arc; tilt follows the tangent toward the ends.
        const rot = (isLeft ? 1 : -1) * ((phi * 180) / Math.PI);
        const depth = Math.cos(phi);
        const z = 10 + Math.round(Math.max(0, depth) * 20);
        clip.style.transform = `translate3d(${x - clipW / 2}px, ${y - clipH / 2}px, 0) rotate(${rot}deg)`;
        if (clip.dataset.z !== String(z)) {
          clip.dataset.z = String(z);
          clip.style.zIndex = String(z);
        }
      });
    };

    const tickCta = (now) => {
      if (!ctaVisible) {
        ctaRaf = 0;
        return;
      }
      if (!ctaLast) ctaLast = now;
      const dt = Math.min(0.05, (now - ctaLast) / 1000);
      ctaLast = now;

      if (!ctaDrag) {
        // Ease spin velocity back to cruise.
        const k = 1 - Math.exp(-CTA_SETTLE * dt);
        ctaSpeed += (CTA_BASE_SPEED - ctaSpeed) * k;
        if (Math.abs(ctaSpeed - CTA_BASE_SPEED) < 0.00015) ctaSpeed = CTA_BASE_SPEED;
        ctaOffset = wrap01(ctaOffset + dt * ctaSpeed);
      }

      rails.forEach((rail) => layoutArcRail(rail, ctaOffset));
      ctaRaf = window.requestAnimationFrame(tickCta);
    };

    const endCtaDrag = (event) => {
      if (!ctaDrag || ctaDrag.pointerId !== event.pointerId) return;
      const { samples, rail } = ctaDrag;
      ctaDrag = null;
      rail.classList.remove('is-dragging');
      ctaRoot.classList.remove('is-cta-dragging');

      // Flick velocity from recent samples (offset units / sec).
      let flick = 0;
      if (samples.length >= 2) {
        const newest = samples[samples.length - 1];
        const oldest = samples[0];
        const elapsed = (newest.t - oldest.t) / 1000;
        if (elapsed > 0.012) flick = (newest.o - oldest.o) / elapsed;
      }
      // Blend flick into current speed; clamp so it stays fun, not chaotic.
      ctaSpeed = Math.max(-1.35, Math.min(1.35, flick));
      if (Math.abs(ctaSpeed) < 0.04) ctaSpeed = CTA_BASE_SPEED;
      try {
        rail.releasePointerCapture(event.pointerId);
      } catch (_) {}
    };

    rails.forEach((rail) => {
      rail.addEventListener('pointerdown', (event) => {
        if (event.button != null && event.button !== 0) return;
        event.preventDefault();
        ctaDrag = {
          pointerId: event.pointerId,
          rail,
          dir: railDir(rail),
          x: event.clientX,
          y: event.clientY,
          lastT: performance.now(),
          samples: [{ t: performance.now(), o: ctaOffset }],
        };
        ctaSpeed = 0;
        rail.classList.add('is-dragging');
        ctaRoot.classList.add('is-cta-dragging');
        rail.setPointerCapture(event.pointerId);
        if (!ctaVisible) startCta();
        else if (!ctaRaf) {
          ctaLast = 0;
          ctaRaf = window.requestAnimationFrame(tickCta);
        }
      });

      rail.addEventListener('pointermove', (event) => {
        if (!ctaDrag || ctaDrag.pointerId !== event.pointerId) return;
        const now = performance.now();
        const dy = event.clientY - ctaDrag.y;
        ctaDrag.y = event.clientY;
        ctaDrag.x = event.clientX;
        const m = getArcMetrics(ctaDrag.rail);
        if (!m) return;
        // 1:1 — pointer travel in px moves clips the same distance along the arc.
        const delta = (dy / m.arcLength) * m.dir;
        ctaOffset = wrap01(ctaOffset + delta);
        ctaDrag.samples.push({ t: now, o: ctaOffset });
        if (ctaDrag.samples.length > 6) ctaDrag.samples.shift();
        ctaDrag.lastT = now;
        rails.forEach((r) => layoutArcRail(r, ctaOffset));
      });

      rail.addEventListener('pointerup', endCtaDrag);
      rail.addEventListener('pointercancel', endCtaDrag);
    });

    const startCta = () => {
      if (ctaVisible) return;
      ctaVisible = true;
      ctaLast = 0;
      invalidateArcMetrics();
      setCtaPlayback(true);
      rails.forEach((rail) => layoutArcRail(rail, ctaOffset));
      if (!ctaRaf) ctaRaf = window.requestAnimationFrame(tickCta);
    };

    const stopCta = () => {
      if (ctaDrag) return;
      ctaVisible = false;
      setCtaPlayback(false);
      if (ctaRaf) {
        window.cancelAnimationFrame(ctaRaf);
        ctaRaf = 0;
      }
    };

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) startCta();
            else stopCta();
          });
        },
        { threshold: 0.15 },
      );
      io.observe(ctaRoot);
    } else {
      startCta();
    }

    window.addEventListener(
      'resize',
      () => {
        invalidateArcMetrics();
        if (!ctaVisible) return;
        rails.forEach((rail) => layoutArcRail(rail, ctaOffset));
      },
      { passive: true },
    );
  }

  // Typographic waitlist: first name → email → join
  const waitlist = document.querySelector('[data-waitlist]');
  if (waitlist) {
    const nameStep = waitlist.querySelector('[data-waitlist-step="name"]');
    const emailStep = waitlist.querySelector('[data-waitlist-step="email"]');
    const doneEl = waitlist.querySelector('[data-waitlist-done]');
    const doneText = waitlist.querySelector('[data-waitlist-done-text]');
    const nameInput = waitlist.querySelector('[data-waitlist-input="name"]');
    const emailInput = waitlist.querySelector('[data-waitlist-input="email"]');
    let firstName = '';
    let currentStep = 'name';
    let transitioning = false;

    const waitMs = (ms) => new Promise((resolve) => window.setTimeout(resolve, reduced ? Math.min(ms, 40) : ms));

    const syncFieldState = (input) => {
      const field = input?.closest('.anchor-waitlist__field');
      const action = input?.closest('.anchor-waitlist__row')?.querySelector('.anchor-waitlist__action');
      const hasValue = Boolean((input?.value || '').trim());
      field?.classList.toggle('has-value', hasValue);
      action?.classList.toggle('is-ready', hasValue);
      if (hasValue) field?.classList.remove('is-invalid');
    };

    const shakeField = (input) => {
      const field = input?.closest('.anchor-waitlist__field');
      if (!field) return;
      field.classList.remove('is-shake');
      void field.offsetWidth;
      field.classList.add('is-invalid', 'is-shake');
    };

    const showPanel = async (nextStep) => {
      if (transitioning || nextStep === currentStep) return;
      transitioning = true;

      const panels = {
        name: nameStep,
        email: emailStep,
        done: doneEl,
      };
      const current = panels[currentStep];
      const next = panels[nextStep];

      if (current) {
        current.classList.add('is-exit');
        current.classList.remove('is-active', 'is-enter');
        await waitMs(260);
        current.hidden = true;
        current.classList.remove('is-exit');
      }

      if (next) {
        next.hidden = false;
        next.classList.add('is-enter');
        next.classList.add('is-active');
        void next.offsetWidth;
        window.requestAnimationFrame(() => {
          if (nextStep === 'email') {
            emailInput?.focus();
            syncFieldState(emailInput);
          } else if (nextStep === 'name') {
            nameInput?.focus();
            syncFieldState(nameInput);
          }
        });
        await waitMs(520);
        next.classList.remove('is-enter');
      }

      currentStep = nextStep;
      transitioning = false;
    };

    let pinnedInputSize = '';
    const pinInputType = (input, { forceSize = false } = {}) => {
      if (!input) return;
      if (forceSize || !pinnedInputSize) {
        const field = input.closest('.anchor-waitlist__field');
        pinnedInputSize = field ? window.getComputedStyle(field).fontSize : '1.55rem';
      }
      if (input.dataset.typePinned !== pinnedInputSize) {
        input.style.setProperty('font-size', pinnedInputSize, 'important');
        input.style.setProperty('font-family', 'inherit', 'important');
        input.style.setProperty('font-weight', '500', 'important');
        input.style.setProperty('letter-spacing', '-0.04em', 'important');
        input.style.setProperty('line-height', '1.15', 'important');
        input.dataset.typePinned = pinnedInputSize;
      }
      const hasValue = Boolean((input.value || '').trim());
      // Only force white fill when there's a value — otherwise placeholder stays muted.
      if (hasValue) {
        if (input.dataset.fill !== '1') {
          input.style.setProperty('-webkit-text-fill-color', '#ffffff', 'important');
          input.dataset.fill = '1';
        }
      } else if (input.dataset.fill === '1') {
        input.style.removeProperty('-webkit-text-fill-color');
        input.dataset.fill = '0';
      }
    };

    [nameInput, emailInput].forEach((input) => {
      if (!input) return;
      syncFieldState(input);
      pinInputType(input, { forceSize: true });
      input.addEventListener('input', () => {
        syncFieldState(input);
        pinInputType(input);
      });
      input.addEventListener('change', () => pinInputType(input));
      input.addEventListener('focus', () => pinInputType(input));
      input.addEventListener('blur', () => pinInputType(input));
      input.addEventListener('animationstart', (event) => {
        if (event.animationName === 'anchor-waitlist-autofill') pinInputType(input);
      });
    });

    window.addEventListener(
      'resize',
      () => {
        pinnedInputSize = '';
        pinInputType(nameInput, { forceSize: true });
        pinInputType(emailInput, { forceSize: true });
      },
      { passive: true },
    );

    waitlist.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (transitioning) return;

      if (currentStep === 'name') {
        const value = (nameInput?.value || '').trim();
        if (!value) {
          shakeField(nameInput);
          nameInput?.focus();
          return;
        }
        firstName = value;
        await showPanel('email');
        return;
      }

      if (currentStep === 'email') {
        const email = (emailInput?.value || '').trim();
        const valid = Boolean(email) && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
        if (!valid) {
          shakeField(emailInput);
          emailInput?.focus();
          return;
        }
        if (doneText) {
          doneText.textContent = `You're in, ${firstName}.`;
        }
        await showPanel('done');
        const subject = encodeURIComponent('Anchor waitlist');
        const body = encodeURIComponent(`First name: ${firstName}\nEmail: ${email}`);
        window.setTimeout(() => {
          window.location.href = `mailto:hello@andycabindol.com?subject=${subject}&body=${body}`;
        }, reduced ? 0 : 420);
      }
    });
  }

  const root = document.querySelector('[data-hero-ticker]');
  const track = root?.querySelector('[data-ticker-track]');
  if (!root || !track) return;

  const SWIPE_MS = 850;
  const HOLD_MS = 2200;
  const DAYS_PER_WEEK = 4;
  const baseSlides = Array.from(track.querySelectorAll('[data-ticker-slide]'));
  if (baseSlides.length < 2) return;

  const originals = baseSlides.length;

  // Triple the set for seamless infinite: [A][B][C]
  const fragment = document.createDocumentFragment();
  for (let copy = 0; copy < 2; copy += 1) {
    baseSlides.forEach((slide) => {
      fragment.appendChild(slide.cloneNode(true));
    });
  }
  track.appendChild(fragment);

  const slides = Array.from(track.querySelectorAll('[data-ticker-slide]'));
  const weekReel = root.querySelector('[data-week-reel]');
  const dayReel = root.querySelector('[data-day-reel]');

  // Start in the middle set so left + right are filled
  let index = originals;
  let settledIndex = originals; // last committed center (ignores in-flight goTo)
  let step = 0; // Week 1 / Day 1 — last settled
  let weekValue = 1;
  let dayValue = 1;
  let timer = 0;
  let animating = false;
  // Meta scrub anchors: fractional step = baseStep + (visualIndex - baseIndex)
  let baseIndex = settledIndex;
  let baseStep = step;

  const dayAtStep = (s) => (((Math.floor(s) % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK) + 1;
  const weekAtStep = (s) => Math.floor(Math.max(0, s) / DAYS_PER_WEEK) + 1;

  const snapReel = (reel, value, attr) => {
    if (!reel) return;
    reel.classList.add('is-instant');
    delete reel.dataset.scrubFrom;
    delete reel.dataset.scrubTo;
    reel.innerHTML = `<span ${attr}>${value}</span>`;
    reel.style.transform = 'translateY(0)';
    void reel.offsetWidth;
    reel.classList.remove('is-instant');
  };

  const scrubReel = (reel, fromVal, toVal, t, attr) => {
    if (!reel) return;
    const from = String(fromVal);
    const to = String(toVal);
    const same = from === to;
    const needRebuild =
      reel.dataset.scrubFrom !== from || reel.dataset.scrubTo !== to;

    if (needRebuild) {
      reel.dataset.scrubFrom = from;
      reel.dataset.scrubTo = to;
      reel.classList.add('is-instant');
      if (same) {
        reel.innerHTML = `<span ${attr}>${from}</span>`;
      } else {
        // from above, to below — translateY(-t * 50%) scrubs between them
        reel.innerHTML = `<span>${from}</span><span ${attr}>${to}</span>`;
      }
    }

    const p = same ? 0 : Math.max(0, Math.min(1, t));
    reel.style.transform = `translateY(${-p * 50}%)`;
  };

  const scrubMeta = (visualIdx) => {
    const frac = Math.max(0, baseStep + (visualIdx - baseIndex));
    const i0 = Math.floor(frac);
    const t = frac - i0;

    const dayFrom = dayAtStep(i0);
    const dayTo = dayAtStep(i0 + 1);
    scrubReel(dayReel, dayFrom, dayTo, t, 'data-day-curr');

    const weekFrom = weekAtStep(i0);
    const weekTo = weekAtStep(i0 + 1);
    scrubReel(weekReel, weekFrom, weekTo, weekFrom === weekTo ? 0 : t, 'data-week-curr');

    weekValue = t >= 0.5 ? weekTo : weekFrom;
    dayValue = t >= 0.5 ? dayTo : dayFrom;
  };

  const updateMeta = () => {
    const week = weekAtStep(step);
    const day = dayAtStep(step);
    snapReel(weekReel, week, 'data-week-curr');
    snapReel(dayReel, day, 'data-day-curr');
    weekValue = week;
    dayValue = day;
    baseIndex = settledIndex;
    baseStep = step;
  };

  const videos = () => Array.from(track.querySelectorAll('[data-ticker-video]'));

  const markReady = (video) => {
    if (!video) return;
    const show = () => video.setAttribute('data-ready', '');
    if (video.readyState >= 2) show();
    else {
      video.addEventListener('loadeddata', show, { once: true });
      video.addEventListener('canplay', show, { once: true });
    }
  };

  const warmVideos = (center = settledIndex) => {
    const NEAR = 3; // only pull mp4s for neighbors — posters cover the rest
    slides.forEach((slide, i) => {
      const video = slide.querySelector('[data-ticker-video]');
      if (!video) return;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;

      const near = Math.abs(i - center) <= NEAR;
      if (!near) {
        video.preload = 'none';
        if (!video.paused) video.pause();
        return;
      }

      video.preload = 'auto';
      markReady(video);

      // Load once — reloading every settle resets currentTime and re-syncs clips
      if (video.dataset.srcLoaded !== '1') {
        try {
          video.load();
        } catch (_) {
          /* ignore */
        }
        video.dataset.srcLoaded = '1';
      }

      const applyDesync = () => {
        if (video.dataset.desynced === '1') return;
        const dur = video.duration;
        if (!dur || !Number.isFinite(dur) || dur <= 0) return;
        // Stable per-slide phase so neighbors don't loop in lockstep
        const phase = ((i * 0.6180339887) % 1) * dur;
        try {
          video.currentTime = phase;
        } catch (_) {
          /* ignore */
        }
        video.dataset.desynced = '1';
      };

      const tryPlay = () => {
        if (!video.paused) {
          video.play().catch(() => {});
          return;
        }
        // Stagger first play so clips don't hitch in lockstep
        const already = video.dataset.desynced === '1';
        const delay = already ? 0 : (i % 5) * 110 + (i * 37) % 90;
        window.setTimeout(() => {
          applyDesync();
          video.play().catch(() => {});
        }, delay);
      };
      if (video.readyState >= 2) tryPlay();
      else {
        video.addEventListener('canplay', tryPlay, { once: true });
        video.addEventListener('loadeddata', tryPlay, { once: true });
      }
    });
  };

  const playAll = () => warmVideos(settledIndex);

  const metrics = () => {
    const slide = slides[0];
    const viewport = root.querySelector('.anchor-ticker__viewport');
    if (!slide || !viewport) return { pitch: 0, origin: 0 };
    const styles = getComputedStyle(track);
    const gap = parseFloat(styles.columnGap || styles.gap) || 0;
    // offsetWidth ignores CSS transforms — getBoundingClientRect does not,
    // so scaled slides were skewing pitch and centering the wrong card.
    const width = slide.offsetWidth;
    return {
      pitch: width + gap,
      origin: viewport.clientWidth / 2 - width / 2,
    };
  };

  const SCALE_STOPS = [
    [0, 1.1],
    [1, 0.94],
    [2, 0.88],
    [3, 0.82],
  ];

  const scaleForDistance = (dist) => {
    const d = Math.abs(dist);
    if (d <= SCALE_STOPS[0][0]) return SCALE_STOPS[0][1];
    for (let s = 1; s < SCALE_STOPS.length; s += 1) {
      const [x1, y1] = SCALE_STOPS[s - 1];
      const [x2, y2] = SCALE_STOPS[s];
      if (d <= x2) {
        const t = (d - x1) / (x2 - x1);
        return y1 + (y2 - y1) * t;
      }
    }
    return SCALE_STOPS[SCALE_STOPS.length - 1][1];
  };

  // Sit on the top of a large circle: drop + rotate to the tangent.
  // Bigger R = gentler arc. BASE_Y clears Week/Day above the center clip.
  const ARC_BASE_Y = 26;
  const arcPose = (signedDist, pitch) => {
    const x = signedDist * pitch;
    const R = Math.max(pitch * 18, 2200);
    const xc = Math.max(-R * 0.85, Math.min(R * 0.85, x));
    const y = R - Math.sqrt(R * R - xc * xc) + ARC_BASE_Y;
    const angleDeg = (Math.asin(xc / R) * 180) / Math.PI;
    return { y, angleDeg };
  };

  // Scale + arc from the slide under the phone — not the destination index —
  // so the large card stays the one visible in the frame during a swipe.
  const updateScales = (instant, atIndex = index) => {
    const { pitch } = metrics();
    const p = pitch || 240;
    slides.forEach((slide, i) => {
      const signed = i - atIndex;
      const dist = Math.abs(signed);
      const scale = scaleForDistance(dist);
      const { y, angleDeg } = arcPose(signed, p);

      if (instant) {
        slide.style.transition = 'none';
      }
      slide.style.transform =
        `translate3d(0, ${y}px, 0) rotate(${angleDeg}deg) scale(${scale})`;
      slide.classList.toggle('is-active', dist < 0.5);
      if (instant) {
        void slide.offsetWidth;
        slide.style.transition = '';
      }
    });
  };

  const visualCenterIndex = () => {
    const { pitch, origin } = metrics();
    if (!pitch) return index;
    const matrix = new DOMMatrix(getComputedStyle(track).transform);
    return (origin - matrix.m41) / pitch;
  };

  let scaleRaf = 0;
  const stopScaleScrub = () => {
    if (scaleRaf) {
      window.cancelAnimationFrame(scaleRaf);
      scaleRaf = 0;
    }
  };

  const scrubScalesUntil = (endIndex, durationMs) => {
    stopScaleScrub();
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - start) / durationMs);
      const visual = visualCenterIndex();
      updateScales(false, visual);
      scrubMeta(visual);
      if (t < 1) {
        scaleRaf = window.requestAnimationFrame(tick);
      } else {
        scaleRaf = 0;
        updateScales(false, endIndex);
        scrubMeta(endIndex);
      }
    };
    scaleRaf = window.requestAnimationFrame(tick);
  };

  const trackXForIndex = (i) => {
    const { pitch, origin } = metrics();
    return origin - i * pitch;
  };

  const readTrackX = () => {
    const matrix = new DOMMatrix(getComputedStyle(track).transform);
    return matrix.m41;
  };

  const applyTrackX = (x) => {
    track.style.transform = `translate3d(${x}px, 0, 0)`;
  };

  const wrapIndex = (i) => {
    let next = i;
    if (next >= originals * 2) next -= originals;
    if (next < originals) next += originals;
    return next;
  };

  const setX = (i, instant) => {
    const x = trackXForIndex(i);
    if (instant) root.classList.add('is-instant');
    applyTrackX(x);
    if (instant) {
      stopScaleScrub();
      updateScales(true, i);
      void track.offsetWidth;
      root.classList.remove('is-instant');
    } else {
      scrubScalesUntil(i, SWIPE_MS);
    }
  };

  const goTo = (next, instant) => {
    index = next;
    setX(index, instant);
  };

  let settleTimer = 0;

  const settleTo = (next, { resume = true } = {}) => {
    window.clearTimeout(settleTimer);
    const prev = settledIndex;
    const target = next;
    const delta = target - prev;
    // Scrub meta from the last committed step while the track animates
    baseIndex = settledIndex;
    baseStep = step;
    animating = true;
    goTo(target, false);
    settleTimer = window.setTimeout(() => {
      if (delta !== 0) {
        step = Math.max(0, step + delta);
      }
      if (index !== wrapIndex(index)) {
        goTo(wrapIndex(index), true);
      }
      settledIndex = index;
      updateMeta();
      warmVideos(settledIndex);
      animating = false;
      if (resume) schedule();
    }, SWIPE_MS + 30);
  };

  // —— Drag / swipe ——
  let dragging = false;
  let dragPointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginTrackX = 0;
  let dragLastX = 0;
  let dragLastT = 0;
  let dragVelocity = 0;
  let dragMoved = false;
  let dragAxis = ''; // '', 'x', or 'y'

  const advance = () => {
    if (animating || dragging || document.hidden) return;
    settleTo(settledIndex + 1);
  };

  let introLocked = !reduced;
  let vrevealTimer = 0;
  let vrevealGen = 0;
  let vrevealVideosHandler = null;

  const schedule = () => {
    window.clearTimeout(timer);
    if (reduced || dragging || introLocked) return;
    timer = window.setTimeout(advance, HOLD_MS);
  };

  const pauseAutoplay = () => {
    window.clearTimeout(timer);
  };

  const assignVideoRevealOrder = () => {
    const center = settledIndex;
    slides.forEach((slide, i) => {
      const media = slide.querySelector('.anchor-ticker__media');
      if (!media) return;
      media.style.setProperty('--vr-out', String(Math.min(Math.abs(i - center), 5)));
    });
  };

  const finishVideoReveal = () => {
    root.classList.add('is-vreveal-done');
    root.classList.remove('is-vrevealing');
    introLocked = false;
    schedule();
  };

  const clearVideoCue = () => {
    if (vrevealVideosHandler) {
      document.removeEventListener('anchor:hero-videos', vrevealVideosHandler);
      vrevealVideosHandler = null;
    }
  };

  const playExposureReveal = ({ fullHero = true } = {}) => {
    const gen = ++vrevealGen;
    window.clearTimeout(vrevealTimer);
    clearVideoCue();
    pauseAutoplay();
    introLocked = true;

    const runStagger = () => {
      if (gen !== vrevealGen) return;
      if (reduced) {
        finishVideoReveal();
        return;
      }
      assignVideoRevealOrder();
      root.classList.remove('is-vreveal-done', 'is-vrevealing');
      void root.offsetWidth;
      root.classList.add('is-vrevealing');
      vrevealTimer = window.setTimeout(() => {
        if (gen !== vrevealGen) return;
        finishVideoReveal();
      }, 1500);
    };

    if (fullHero && typeof playHeroEntrance === 'function') {
      root.classList.remove('is-vreveal-done', 'is-vrevealing');
      playHeroEntrance();
      vrevealVideosHandler = () => {
        clearVideoCue();
        runStagger();
      };
      document.addEventListener('anchor:hero-videos', vrevealVideosHandler);
      return;
    }

    runStagger();
  };

  const stage = root.querySelector('.anchor-ticker__stage') || root;

  const beginHorizontalDrag = (event) => {
    dragAxis = 'x';
    pauseAutoplay();
    window.clearTimeout(settleTimer);
    stopScaleScrub();
    animating = false;

    dragOriginTrackX = readTrackX();
    // Freeze meta scrub from last committed step (safe if interrupting autoplay)
    baseIndex = settledIndex;
    baseStep = step;
    root.classList.add('is-instant', 'is-dragging');
    applyTrackX(dragOriginTrackX);
    const visual = visualCenterIndex();
    updateScales(true, visual);
    scrubMeta(visual);
    stage.setPointerCapture?.(event.pointerId);
  };

  const onPointerDown = (event) => {
    if (event.button != null && event.button !== 0) return;
    if (event.target.closest('a, button')) return;

    dragging = true;
    dragMoved = false;
    dragAxis = '';
    dragPointerId = event.pointerId;
    dragStartX = event.clientX;
    dragStartY = event.clientY;
    dragLastX = event.clientX;
    dragLastT = performance.now();
    dragVelocity = 0;
  };

  const onPointerMove = (event) => {
    if (!dragging || event.pointerId !== dragPointerId) return;

    const x = event.clientX;
    const y = event.clientY;
    const dx = x - dragStartX;
    const dy = y - dragStartY;

    if (!dragAxis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        // Vertical intent — let the page scroll; abort drag
        dragging = false;
        dragPointerId = null;
        return;
      }
      beginHorizontalDrag(event);
    }

    if (dragAxis !== 'x') return;

    if (Math.abs(dx) > 4) dragMoved = true;

    const now = performance.now();
    const dt = Math.max(1, now - dragLastT);
    dragVelocity = ((x - dragLastX) / dt) * 1000; // px/s
    dragLastX = x;
    dragLastT = now;

    applyTrackX(dragOriginTrackX + dx);
    const visual = visualCenterIndex();
    updateScales(true, visual);
    scrubMeta(visual);
    event.preventDefault();
  };

  const onPointerUp = (event) => {
    if (event.pointerId !== dragPointerId && dragPointerId != null) return;
    const wasDragging = dragging && dragAxis === 'x';
    dragging = false;
    const pointerId = dragPointerId;
    dragPointerId = null;
    root.classList.remove('is-dragging');

    try {
      if (pointerId != null) stage.releasePointerCapture?.(pointerId);
    } catch (_) {
      /* ignore */
    }

    if (!wasDragging) {
      schedule();
      return;
    }

    const visual = visualCenterIndex();
    let target = Math.round(visual);

    // Flick: commit an extra slide when velocity is high
    const FLICK = 650;
    if (Math.abs(dragVelocity) > FLICK) {
      target = dragVelocity < 0 ? Math.floor(visual) + 1 : Math.ceil(visual) - 1;
    }

    // Keep within the padded triple-set while snapping
    target = Math.max(1, Math.min(slides.length - 2, target));

    root.classList.remove('is-instant');
    // Commit relative to last settled center, not an in-flight autoplay target
    settleTo(target, { resume: true });
  };

  stage.addEventListener('pointerdown', onPointerDown, { passive: true });
  stage.addEventListener('pointermove', onPointerMove, { passive: false });
  stage.addEventListener('pointerup', onPointerUp, { passive: true });
  stage.addEventListener('pointercancel', onPointerUp, { passive: true });
  stage.addEventListener(
    'lostpointercapture',
    () => {
      if (!dragging) return;
      onPointerUp({ pointerId: dragPointerId });
    },
    { passive: true },
  );

  // Avoid native image/video drag ghosting
  track.querySelectorAll('video, img').forEach((el) => {
    el.setAttribute('draggable', 'false');
  });

  const layout = () => {
    setX(index, true);
  };

  playAll();
  updateMeta();
  layout();

  // First paint: titles → phone → exposure videos, then autoplay
  window.requestAnimationFrame(() => {
    playExposureReveal({ fullHero: true });
  });

  let resizeTick = 0;
  window.addEventListener(
    'resize',
    () => {
      window.clearTimeout(resizeTick);
      resizeTick = window.setTimeout(() => {
        layout();
        if (!introLocked) schedule();
      }, 120);
    },
    { passive: true },
  );

  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        pauseAutoplay();
        videos().forEach((v) => v.pause());
      } else {
        playAll();
        if (!introLocked) schedule();
      }
    },
    { passive: true },
  );

  // —— Reminder notification stack ——
  const notifyStack = document.querySelector('[data-notify-stack]');
  if (notifyStack) {
    const NOTIFY_COPY = [
      { title: 'Ready for your next set! 🏋️', sub: 'It’s been 10 minutes' },
      { title: 'Don’t lose the pump 💪', sub: '3 minutes left on your timer' },
      { title: 'Warm-up’s done 🔥', sub: 'Time to hit your working sets' },
      { title: 'Rest timer’s up ⏱️', sub: 'Back on the platform' },
      { title: 'One more set 💥', sub: 'You’re almost through today’s work' },
      { title: 'Hydrate, then lift 💧', sub: 'Break’s over in a minute' },
      { title: 'Session starts soon 📍', sub: 'Squats in 15 minutes' },
      { title: 'Keep the streak going ⚡', sub: 'You’ve got a set waiting' },
    ];

    const iconSrc = '/media/anchor/app-icon.png?v=2';
    let notifyIndex = 0;
    let pressing = false;
    let pendingPush = false;

    const cards = () => Array.from(notifyStack.querySelectorAll('.anchor-notify__card'));

    const bindCard = (card) => {
      card.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        if (card.dataset.depth !== '0') return;
        pressing = true;
        card.classList.remove('is-press');
        void card.offsetWidth;
        card.classList.add('is-press');
      });
      card.addEventListener('animationend', (event) => {
        if (event.animationName === 'anchor-notify-press') {
          card.classList.remove('is-press');
          pressing = false;
          if (pendingPush) {
            pendingPush = false;
            pushNotify();
          }
        }
        if (event.animationName === 'anchor-notify-enter') {
          card.classList.remove('is-enter');
        }
      });
    };

    const makeCard = (note, depth, entering) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'anchor-notify__card';
      card.dataset.depth = String(depth);
      if (entering) card.classList.add('is-enter');
      card.innerHTML = `
        <img class="anchor-notify__icon" src="${iconSrc}" alt="" width="32" height="32" draggable="false">
        <div class="anchor-notify__body">
          <p class="anchor-notify__title">${note.title}</p>
          <p class="anchor-notify__sub">${note.sub}</p>
        </div>
      `;
      bindCard(card);
      return card;
    };

    const syncDepths = () => {
      const list = cards();
      list.forEach((card, i) => {
        const depth = list.length - 1 - i;
        card.dataset.depth = String(depth);
        if (depth > 2) {
          card.addEventListener(
            'transitionend',
            () => card.remove(),
            { once: true },
          );
          // Force a frame so opacity/transform can ease out, then drop
          requestAnimationFrame(() => {
            card.style.opacity = '0';
            card.style.filter = 'blur(2px)';
            card.style.transform = 'translateY(2.2rem) scale(0.82)';
            card.style.pointerEvents = 'none';
            window.setTimeout(() => card.remove(), 560);
          });
        }
      });
    };

    const pushNotify = () => {
      if (document.hidden) return;
      if (pressing) {
        pendingPush = true;
        return;
      }
      const next = NOTIFY_COPY[notifyIndex % NOTIFY_COPY.length];
      notifyIndex += 1;
      // Bump existing cards back, keep DOM nodes so press anim isn't destroyed
      cards().forEach((card) => {
        const depth = Number(card.dataset.depth || 0) + 1;
        card.dataset.depth = String(depth);
        card.classList.remove('is-press', 'is-enter');
      });
      const front = makeCard(next, 0, true);
      notifyStack.appendChild(front);
      syncDepths();
    };

    // Seed initial stack (oldest → newest)
    [NOTIFY_COPY[2], NOTIFY_COPY[1], NOTIFY_COPY[0]].forEach((note, i, arr) => {
      notifyStack.appendChild(makeCard(note, arr.length - 1 - i, false));
    });
    notifyIndex = 3;

    if (!reduced) {
      window.setInterval(pushNotify, 3000);
    }
  }

  // —— Focus: blocked apps shake; Anchor presses like notifications ——
  const focusRoot = document.querySelector('[data-focus-apps]');
  if (focusRoot) {
    focusRoot.querySelectorAll('.anchor-focus__app.is-blocked').forEach((btn) => {
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        btn.classList.remove('is-shake');
        void btn.offsetWidth;
        btn.classList.add('is-shake');
      });
      btn.addEventListener('animationend', (event) => {
        if (event.animationName === 'anchor-focus-shake') {
          btn.classList.remove('is-shake');
        }
      });
    });

    const anchorBtn = focusRoot.querySelector('.anchor-focus__app.is-anchor');
    if (anchorBtn) {
      const BLUE = ['#60a5fa', '#3b82f6', '#2563eb', '#93c5fd', '#1d4ed8'];
      let confettiClearId = 0;
      let confettiGen = 0;

      const burstConfetti = () => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        let layer = focusRoot.querySelector('.anchor-focus__confetti');
        if (!layer) {
          layer = document.createElement('div');
          layer.className = 'anchor-focus__confetti';
          layer.setAttribute('aria-hidden', 'true');
          focusRoot.insertBefore(layer, focusRoot.firstChild);
        }
        layer.replaceChildren();

        const gen = ++confettiGen;
        window.clearTimeout(confettiClearId);

        const count = 14;
        for (let i = 0; i < count; i++) {
          const piece = document.createElement('span');
          piece.className = 'anchor-focus__confetti-piece';
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
          const dist = 22 + Math.random() * 28;
          piece.style.setProperty('--x', `${Math.cos(angle) * dist}px`);
          piece.style.setProperty('--y', `${Math.sin(angle) * dist}px`);
          piece.style.setProperty('--r', `${Math.random() * 360}deg`);
          piece.style.setProperty('--d', `${Math.floor(Math.random() * 40)}ms`);
          piece.style.setProperty('--c', BLUE[i % BLUE.length]);
          if (Math.random() > 0.55) {
            piece.style.width = '3px';
            piece.style.height = '9px';
          }
          layer.appendChild(piece);
        }

        confettiClearId = window.setTimeout(() => {
          if (gen === confettiGen && layer.isConnected) layer.replaceChildren();
        }, 750);
      };

      anchorBtn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        anchorBtn.classList.remove('is-press');
        void anchorBtn.offsetWidth;
        anchorBtn.classList.add('is-press');
        burstConfetti();
      });
      anchorBtn.addEventListener('animationend', (event) => {
        if (event.animationName === 'anchor-focus-press') {
          anchorBtn.classList.remove('is-press');
        }
      });
    }
  }

  // —— Storage: drag videos into set slots (card is the mask) ——
  const storageRoot = document.querySelector('[data-storage-magnet]');
  if (storageRoot) {
    const dragLayer = storageRoot.querySelector('[data-storage-drag]');
    const setEl = storageRoot.querySelector('[data-storage-set]');
    const titleEl = storageRoot.querySelector('[data-storage-title]');
    const metaEl = storageRoot.querySelector('[data-storage-meta]');
    const slots = Array.from(storageRoot.querySelectorAll('.anchor-st__slot'));
    const sentEl = storageRoot.querySelector('[data-storage-sent]');
    const CLIPS = ['01', '03', '05', '07', '09', '11'];
    const EXERCISES = [
      { title: 'Bench press', meta: '3 × 185 lb' },
      { title: 'Back squat', meta: '5 × 225 lb' },
      { title: 'Deadlift', meta: '3 × 315 lb' },
      { title: 'Overhead press', meta: '4 × 115 lb' },
      { title: 'Romanian deadlift', meta: '3 × 205 lb' },
      { title: 'Front squat', meta: '4 × 185 lb' },
    ];
    let clipI = 0;
    let exerciseI = 0;
    const nextClip = () => {
      const id = CLIPS[clipI % CLIPS.length];
      clipI += 1;
      return {
        id,
        poster: `/media/anchor/hero-${id}.jpg?v=1`,
        src: `/media/anchor/hero-${id}.mp4?v=6`,
      };
    };

    const ORB_W = 84;
    const ORB_H = 112;
    let alive = false;
    let timers = [];
    let rafId = 0;
    let visible = false;

    const wait = (ms) =>
      new Promise((resolve) => {
        const id = window.setTimeout(resolve, ms);
        timers.push(id);
      });

    const clearTimers = () => {
      timers.forEach((id) => window.clearTimeout(id));
      timers = [];
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    };

    const resetSlots = () => {
      slots.forEach((slot) => {
        slot.classList.remove('is-filled', 'is-bounce', 'is-tap', 'is-hot');
        const img = slot.querySelector('img');
        if (img) img.removeAttribute('src');
      });
      if (sentEl) {
        sentEl.classList.remove('is-on');
      }
      if (dragLayer) dragLayer.replaceChildren();
    };

    const bounceSlot = (slot) => {
      if (!slot?.classList.contains('is-filled') || reduced) return;
      slot.classList.remove('is-tap');
      void slot.offsetWidth;
      slot.classList.add('is-tap');
    };

    slots.forEach((slot) => {
      slot.addEventListener('pointerdown', (event) => {
        if (!slot.classList.contains('is-filled')) return;
        event.preventDefault();
        bounceSlot(slot);
      });
    });

    const applyExercise = (index) => {
      const ex = EXERCISES[index % EXERCISES.length];
      if (titleEl) titleEl.textContent = ex.title;
      if (metaEl) metaEl.textContent = ex.meta;
    };

    const magnetEl = setEl?.parentElement;

    const nextFrame = () =>
      new Promise((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      });

    const advanceExercise = async () => {
      if (!setEl || !magnetEl) {
        resetSlots();
        return;
      }

      // Clone the finished set so the next one can overlap in sooner
      const clone = setEl.cloneNode(true);
      clone.removeAttribute('data-storage-set');
      clone.classList.add('anchor-st__set--clone');
      clone.classList.remove('is-enter', 'is-in', 'is-exit');
      clone.querySelectorAll('.anchor-st__slot').forEach((slot) => {
        slot.classList.remove('is-bounce');
      });
      // Freeze sent state so clone insert doesn't replay reveal animations
      const cloneSent = clone.querySelector('[data-storage-sent]');
      if (cloneSent) {
        cloneSent.classList.add('is-on');
        cloneSent.style.opacity = '1';
        cloneSent.style.transform = 'none';
        clone.querySelectorAll('.anchor-st__sent-check, .anchor-st__sent-text').forEach((el) => {
          el.style.opacity = '1';
          el.style.transform = 'none';
          el.style.animation = 'none';
        });
      }
      const cloneMeta = clone.querySelector('[data-storage-meta]');
      if (cloneMeta) {
        cloneMeta.style.opacity = '0';
      }
      const setRect = setEl.getBoundingClientRect();
      const magRect = magnetEl.getBoundingClientRect();
      clone.style.left = `${setRect.left - magRect.left}px`;
      clone.style.top = `${setRect.top - magRect.top}px`;
      clone.style.width = `${setRect.width}px`;
      magnetEl.appendChild(clone);

      // Hide live sent before parking so it can't flash under the clone
      if (sentEl) sentEl.classList.remove('is-on');
      setEl.querySelectorAll('.anchor-st__slot').forEach((slot) => {
        slot.classList.remove('is-bounce');
      });
      setEl.classList.remove('is-exit', 'is-in');
      setEl.classList.add('is-enter');
      exerciseI = (exerciseI + 1) % EXERCISES.length;
      applyExercise(exerciseI);
      resetSlots();

      await nextFrame();
      if (!alive) {
        clone.remove();
        return;
      }
      clone.classList.add('is-exit');

      // Bring the next exercise in before the previous fully leaves
      await wait(reduced ? 80 : 140);
      if (!alive) {
        clone.remove();
        return;
      }
      await nextFrame();
      if (!alive) {
        clone.remove();
        return;
      }
      setEl.classList.add('is-in');

      await wait(reduced ? 550 : 1100);
      clone.remove();
      if (!alive) return;
      setEl.classList.remove('is-enter', 'is-in', 'is-exit');
    };

    const stop = () => {
      alive = false;
      clearTimers();
      resetSlots();
      if (setEl) setEl.classList.remove('is-exit', 'is-enter', 'is-in');
      magnetEl?.querySelectorAll('.anchor-st__set--clone').forEach((el) => el.remove());
    };

    const showSent = async () => {
      if (!sentEl) return;
      await wait(reduced ? 280 : 480);
      if (!alive) return;
      sentEl.classList.add('is-on');
      // Reward beat in the top-right before sliding away
      await wait(reduced ? 1000 : 1600);
    };

    const placeOrb = (orb, x, y, scale = 1, rot = 0) => {
      orb.style.transform = `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`;
    };

    const easeOutCubic = (t) => 1 - (1 - t) ** 3;

    const lerp = (a, b, t) => a + (b - a) * t;

    const quadPoint = (p0, p1, p2, t) => {
      const u = 1 - t;
      return u * u * p0 + 2 * u * t * p1 + t * t * p2;
    };

    // Bezier tangent — used so the clip swings like it's being dragged along the path.
    const quadDeriv = (p0, p1, p2, t) => 2 * (1 - t) * (p1 - p0) + 2 * t * (p2 - p1);

    const animateArc = (orb, from, mid, to, fromScale, toScale, dur, onProgress, swingBias = 0) =>
      new Promise((resolve) => {
        const start = performance.now();
        let prevX = from.x;
        let prevY = from.y;
        let rot = swingBias * 12;
        const tick = (now) => {
          if (!alive) {
            resolve();
            return;
          }
          const t = Math.min(1, (now - start) / dur);
          const e = easeOutCubic(t);
          const x = quadPoint(from.x, mid.x, to.x, e);
          const y = quadPoint(from.y, mid.y, to.y, e);
          const scale = lerp(fromScale, toScale, e);

          // Velocity + path tangent → lagged swing rotation (drag feel).
          const vx = x - prevX;
          const vy = y - prevY;
          prevX = x;
          prevY = y;
          const tx = quadDeriv(from.x, mid.x, to.x, e);
          const ty = quadDeriv(from.y, mid.y, to.y, e);
          const pathAngle = (Math.atan2(tx, -ty) * 180) / Math.PI;
          const velSwing = Math.max(-16, Math.min(16, vx * 3.4 - vy * 0.35));
          const flight = Math.sin(Math.PI * Math.min(1, Math.max(0, e)));
          const settle = e * e;
          const desired =
            (pathAngle * 0.22 + velSwing + swingBias * 7) * (0.35 + flight * 0.65) * (1 - settle * 0.9);
          rot = lerp(rot, Math.max(-24, Math.min(24, desired)), reduced ? 1 : 0.2);

          placeOrb(orb, x, y, scale, rot);
          if (typeof onProgress === 'function') onProgress(e, x, y, scale);
          if (t < 1) {
            rafId = window.requestAnimationFrame(tick);
          } else {
            // Ease upright as it lands in the hover pose
            placeOrb(orb, x, y, scale, rot * 0.25);
            rafId = 0;
            resolve();
          }
        };
        rafId = window.requestAnimationFrame(tick);
      });

    const dragIntoSlot = async (slot, slotIndex) => {
      const clip = nextClip();
      const card = storageRoot.getBoundingClientRect();
      const sRect = slot.getBoundingClientRect();

      const orb = document.createElement('div');
      orb.className = 'anchor-st__orb';
      const video = document.createElement('video');
      video.muted = true;
      video.playsInline = true;
      video.loop = true;
      video.preload = 'metadata';
      video.poster = clip.poster;
      video.src = clip.src;
      orb.appendChild(video);
      dragLayer.appendChild(orb);

      // Exact slot fit (used only after drop)
      const dropScale = Math.min(sRect.width / ORB_W, sRect.height / ORB_H);
      const dropX = sRect.left - card.left + (sRect.width - ORB_W) / 2;
      const dropY = sRect.top - card.top + (sRect.height - ORB_H) / 2;

      // Hover somewhere in the valid drop area — random, not always top-center
      const hoverScale = Math.min(1, dropScale * (1.04 + Math.random() * 0.05));
      const hoverNudgeX = (Math.random() - 0.5) * sRect.width * 0.55;
      const hoverNudgeY = (Math.random() - 0.35) * sRect.height * 0.45;
      const hoverX = dropX + hoverNudgeX;
      const hoverY = dropY + hoverNudgeY;

      // Origin: below the card (masked by the rounded edge), then arc up near the slot
      const startX = card.width * 0.5 - ORB_W * 0.5 + (slotIndex - 1) * 18;
      const startY = card.height + 16;
      const archSide = slotIndex === 1 ? (Math.random() > 0.5 ? 1 : -1) : slotIndex === 0 ? -1 : 1;
      const midX = lerp(startX, hoverX, 0.45) + archSide * (28 + Math.random() * 16);
      const midY = hoverY - 16 - Math.random() * 10;

      orb.style.transition = 'none';
      orb.style.opacity = '1';
      placeOrb(orb, startX, startY, 1, archSide * 14);
      void orb.offsetWidth;
      video.play().catch(() => {});

      // Highlight the drop slot once the flying clip is near it
      const hotPad = 36;
      const onProgress = (e, x, y, scale) => {
        const w = ORB_W * scale;
        const h = ORB_H * scale;
        const cx = x + w / 2;
        const cy = y + h / 2;
        const slotCx = dropX + ORB_W / 2;
        const slotCy = dropY + ORB_H / 2;
        const over =
          e > 0.4 &&
          Math.abs(cx - slotCx) < hotPad + sRect.width * 0.35 &&
          Math.abs(cy - slotCy) < hotPad + sRect.height * 0.45;
        slot.classList.toggle('is-hot', over && !slot.classList.contains('is-filled'));
      };

      const dur = reduced ? 500 : 1050;
      await animateArc(
        orb,
        { x: startX, y: startY },
        { x: midX, y: midY },
        { x: hoverX, y: hoverY },
        1,
        hoverScale,
        dur,
        onProgress,
        archSide,
      );
      if (!alive) {
        slot.classList.remove('is-hot');
        orb.remove();
        return;
      }

      // Drop: hide highlight + flying clip; bounce once as it seats in the rectangle
      slot.classList.remove('is-hot');
      const slotImg = slot.querySelector('img');
      slotImg.src = clip.poster;
      slot.classList.remove('is-bounce');
      void slot.offsetWidth;
      slot.classList.add('is-filled', 'is-bounce');
      video.pause();
      orb.remove();
      await wait(reduced ? 220 : 400);
    };

    const spawn = async () => {
      let slotI = 0;
      while (alive && visible) {
        const index = slotI % slots.length;
        const slot = slots[index];
        slotI += 1;
        await dragIntoSlot(slot, index);
        if (!alive) return;

        if (slotI % 3 === 0) {
          await showSent();
          if (!alive) return;
          await advanceExercise();
          if (!alive) return;
          slotI = 0;
          await wait(reduced ? 200 : 360);
        } else {
          await wait(reduced ? 220 : 380);
        }
      }
    };

    const start = () => {
      if (alive) return;
      alive = true;
      applyExercise(exerciseI);
      resetSlots();
      if (setEl) setEl.classList.remove('is-exit', 'is-enter', 'is-in');
      spawn();
    };

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              if (!visible) {
                visible = true;
                start();
              }
            } else if (visible) {
              visible = false;
              stop();
            }
          });
        },
        { threshold: 0.25 },
      );
      io.observe(storageRoot);
    } else {
      visible = true;
      start();
    }

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) {
          visible = false;
          stop();
        } else if (storageRoot.getBoundingClientRect().top < window.innerHeight) {
          visible = true;
          start();
        }
      },
      { passive: true },
    );
  }


  // —— Convert to KG: half-bar load with +/- control ——
  const loadRoot = document.querySelector('[data-load-bar]');
  if (loadRoot) {
    const rightEl = loadRoot.querySelector('[data-load-plates-right]');
    const lbEl = loadRoot.querySelector('[data-load-lb]');
    const kgEl = loadRoot.querySelector('[data-load-kg]');
    const minusBtn = loadRoot.querySelector('[data-load-minus]');
    const plusBtn = loadRoot.querySelector('[data-load-plus]');
    const weightRoot = loadRoot.querySelector('.anchor-load__weight');

    // Visual is one sleeve; weight counts both sides.
    const PLATE_KG = { red: 25, blue: 20, green: 10, yellow: 15 };
    const BAR_KG = 20;
    const KG_TO_LB = 2.2046226218;

    // Empty bar first, then two reds, then binary upgrades on each new plate.
    const STEPS = [
      [],
      ['red'],
      ['red', 'red'],
      ['red', 'red', 'green'],
      ['red', 'red', 'blue'],
      ['red', 'red', 'red'],
      ['red', 'red', 'red', 'green'],
      ['red', 'red', 'red', 'blue'],
      ['red', 'red', 'red', 'red'],
      ['red', 'red', 'red', 'red', 'green'],
      ['red', 'red', 'red', 'red', 'blue'],
      ['red', 'red', 'red', 'red', 'red'],
      ['red', 'red', 'red', 'red', 'red', 'green'],
      ['red', 'red', 'red', 'red', 'red', 'blue'],
      ['red', 'red', 'red', 'red', 'red', 'red'],
    ];

    let alive = false;
    let visible = false;
    let animTimers = [];
    let autoTimers = [];
    let stepI = 0;
    let targetI = 0;
    let currentPlates = [];
    let actionGen = 0;
    let autoPausedUntil = 0;
    let loopRunning = false;
    const MANUAL_IDLE_MS = 5000;

    const waitAnim = (ms) =>
      new Promise((resolve) => {
        const entry = {
          id: window.setTimeout(() => {
            animTimers = animTimers.filter((t) => t !== entry);
            resolve();
          }, ms),
          resolve,
        };
        animTimers.push(entry);
      });

    const waitAuto = (ms) =>
      new Promise((resolve) => {
        const id = window.setTimeout(() => {
          autoTimers = autoTimers.filter((t) => t !== id);
          resolve();
        }, ms);
        autoTimers.push(id);
      });

    const clearAnimTimers = () => {
      animTimers.forEach(({ id, resolve }) => {
        window.clearTimeout(id);
        resolve();
      });
      animTimers = [];
    };

    const clearAutoTimers = () => {
      autoTimers.forEach((id) => window.clearTimeout(id));
      autoTimers = [];
    };

    const sharedPrefix = (a, b) => {
      let i = 0;
      while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
      return i;
    };

    const totalFromPlates = (plates) => {
      const sideKg = plates.reduce((sum, c) => sum + (PLATE_KG[c] || 0), 0);
      const kg = BAR_KG + sideKg * 2;
      return {
        kg,
        lb: Math.floor(kg * KG_TO_LB),
      };
    };

    const setWeight = (plates) => {
      const { kg, lb } = totalFromPlates(plates);
      if (lbEl) lbEl.textContent = String(lb);
      if (kgEl) kgEl.textContent = String(kg);
      if (weightRoot && !reduced) {
        weightRoot.classList.remove('is-tick');
        void weightRoot.offsetWidth;
        weightRoot.classList.add('is-tick');
      }
    };

    const makePlate = (color) => {
      const el = document.createElement('span');
      el.className = 'anchor-load__plate is-in';
      el.dataset.color = color;
      return el;
    };

    const stillCurrent = (gen) => alive && visible && gen === actionGen;

    // Removals are near-instant so −/+ always feels responsive
    const removeFrom = async (index, gen) => {
      if (!rightEl) return;
      const kids = Array.from(rightEl.children);
      const outgoing = kids.slice(index).reverse(); // outer plates first
      if (!outgoing.length) return;

      for (const el of outgoing) {
        if (!stillCurrent(gen)) return;
        el.classList.remove('is-in');
        void el.offsetWidth;
        el.classList.add('is-out');
        await waitAnim(reduced ? 20 : 40);
      }
      await waitAnim(reduced ? 30 : 50);
      if (!stillCurrent(gen)) return;
      outgoing.forEach((el) => el.remove());
    };

    const renderPlates = async (nextPlates, prevPlates, gen) => {
      const prev = prevPlates || [];
      const next = nextPlates || [];
      if (!rightEl) return;

      if (next.length === 0) {
        if (prev.length) await removeFrom(0, gen);
        if (!stillCurrent(gen)) return;
        setWeight([]);
        return;
      }

      const prefix = sharedPrefix(prev, next);

      if (prefix < prev.length) {
        await removeFrom(prefix, gen);
        if (!stillCurrent(gen)) return;
      }

      let weighed = false;
      for (let i = rightEl.children.length; i < next.length; i += 1) {
        if (!stillCurrent(gen)) return;
        rightEl.appendChild(makePlate(next[i]));
        setWeight(next.slice(0, i + 1));
        weighed = true;
        await waitAnim(reduced ? 280 : 520);
      }

      if (!stillCurrent(gen)) return;
      // Only tick again when weight changed via removals (no plate-in tick above)
      if (!weighed) setWeight(next);
    };

    const syncPlatesFromDom = () => {
      if (!rightEl) {
        currentPlates = [];
        return;
      }
      Array.from(rightEl.children).forEach((el) => {
        if (el.classList.contains('is-out')) el.remove();
        else el.classList.remove('is-in', 'is-out');
      });
      currentPlates = Array.from(rightEl.children).map((el) => el.dataset.color);
    };

    const clampStep = (index) => Math.max(0, Math.min(STEPS.length - 1, index));

    const goToStep = async (index) => {
      const nextI = clampStep(index);
      const gen = ++actionGen;
      clearAnimTimers();
      syncPlatesFromDom();
      const next = STEPS[nextI].slice();
      const prev = currentPlates.slice();
      await renderPlates(next, prev, gen);
      if (!stillCurrent(gen)) return false;
      currentPlates = next;
      stepI = nextI;
      return true;
    };

    const nudge = (delta) => {
      if (!alive || !visible) return;
      targetI = clampStep(targetI + delta);
      const idleMs = targetI === 0 ? 1000 : MANUAL_IDLE_MS;
      autoPausedUntil = Date.now() + idleMs;
      goToStep(targetI);
    };

    const loop = async () => {
      if (loopRunning) return;
      loopRunning = true;
      while (alive && visible) {
        if (Date.now() < autoPausedUntil) {
          await waitAuto(120);
          continue;
        }
        const nextI = stepI >= STEPS.length - 1 ? 0 : stepI + 1;
        targetI = nextI;
        await goToStep(nextI);
        if (!alive || !visible) break;
        if (Date.now() < autoPausedUntil) continue;
        const hold = nextI === 0 ? (reduced ? 800 : 1400) : reduced ? 700 : 1150;
        const pauseEnd = Date.now() + hold;
        while (alive && visible && Date.now() < pauseEnd) {
          if (Date.now() < autoPausedUntil) break;
          await waitAuto(80);
        }
      }
      loopRunning = false;
    };

    const start = () => {
      if (alive) return;
      alive = true;
      stepI = 0;
      targetI = 0;
      currentPlates = [];
      actionGen += 1;
      autoPausedUntil = 0;
      if (rightEl) rightEl.replaceChildren();
      setWeight([]);
      loop();
    };

    const stop = () => {
      alive = false;
      actionGen += 1;
      clearAnimTimers();
      clearAutoTimers();
      autoPausedUntil = 0;
      if (rightEl) rightEl.replaceChildren();
      currentPlates = [];
      setWeight([]);
      stepI = 0;
      targetI = 0;
    };

    if (minusBtn) {
      minusBtn.addEventListener('click', (e) => {
        e.preventDefault();
        nudge(-1);
      });
    }
    if (plusBtn) {
      plusBtn.addEventListener('click', (e) => {
        e.preventDefault();
        nudge(1);
      });
    }

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              if (!visible) {
                visible = true;
                start();
              }
            } else if (visible) {
              visible = false;
              stop();
            }
          });
        },
        { threshold: 0.3 },
      );
      io.observe(loadRoot);
    } else {
      visible = true;
      start();
    }
  }

  // —— Share stories: one clip, cycling Instagram-style stickers ——
  const storiesRoot = document.querySelector('[data-stories]');
  if (storiesRoot) {
    const stickersRoot = storiesRoot.querySelector('[data-stories-stickers]');
    const video = storiesRoot.querySelector('[data-stories-video]');
    const EXERCISE = 'Squat';
    const LB = '315 lb';
    const KG = '143 kg';
    const chip = (text, tone = '') =>
      `<span class="anchor-stories__chip${tone ? ` ${tone}` : ''}">${text}</span>`;

    const pack = (font, lines, dark = false) =>
      `<div class="anchor-stories__sticker${dark ? ' is-dark' : ''} ${font}">${lines}</div>`;

    const STICKERS = [
      pack('is-sans', `${chip(EXERCISE)}${chip(`${LB} · ${KG}`, 'is-muted')}`),
      pack('is-sans', `${chip(LB)}`),
      pack('is-sans', `${chip(KG)}`, true),
      pack('is-sans', `${chip(LB)}${chip(KG, 'is-muted')}`),
      pack('is-sans', `${chip(EXERCISE)}${chip(LB, 'is-muted')}`, true),
      pack('is-sans', `${chip(EXERCISE, 'is-label')}${chip(KG)}`),
      pack('is-sans', `${chip(`🔥 ${LB}`)}`),
      // type variety
      pack('is-tall', `${chip(EXERCISE)}${chip(LB)}`),
      pack('is-tall', `${chip(LB)}${chip(KG, 'is-muted')}`),
      pack('is-thin', `${chip(EXERCISE)}${chip(`${LB} · ${KG}`, 'is-muted')}`),
      pack('is-thin', `${chip(KG)}`, true),
      pack('is-mono', `${chip(EXERCISE)}${chip(LB)}`),
      pack('is-mono', `${chip(LB)}${chip(KG, 'is-muted')}`, true),
      pack('is-serif', `${chip(EXERCISE)}${chip(`${LB} · ${KG}`, 'is-muted')}`),
      pack('is-serif', `${chip(LB)}`),
      pack('is-serif', `${chip(EXERCISE)}${chip(KG)}`, true),
    ];

    // Shuffle once so the cycle doesn’t feel sorted by font family
    for (let i = STICKERS.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = STICKERS[i];
      STICKERS[i] = STICKERS[j];
      STICKERS[j] = tmp;
    }

    let stickerI = 0;
    let storiesVisible = false;
    let stickerTimer = 0;
    let stickerEls = [];
    let stickerPos = { x: 50, y: 12 }; // percent within the story

    const applyStickerPos = (el) => {
      if (!el) return;
      el.style.setProperty('--sticker-x', `${stickerPos.x}%`);
      el.style.setProperty('--sticker-y', `${stickerPos.y}%`);
    };

    const showSticker = (index) => {
      stickerEls.forEach((el, i) => {
        el.classList.remove('is-on', 'is-dragging');
        applyStickerPos(el);
        if (i === index) {
          void el.offsetWidth;
          el.classList.add('is-on');
        }
      });
    };

    const nextSticker = () => {
      stickerI = (stickerI + 1) % STICKERS.length;
      showSticker(stickerI);
    };

    const restartStickerTimer = () => {
      if (reduced || !storiesVisible) return;
      window.clearInterval(stickerTimer);
      stickerTimer = window.setInterval(nextSticker, 1600);
    };

    if (stickersRoot) {
      stickersRoot.innerHTML = STICKERS.join('');
      stickerEls = Array.from(stickersRoot.querySelectorAll('.anchor-stories__sticker'));
      stickerEls.forEach(applyStickerPos);
      showSticker(0);
    }

    if (video) {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;
    }

    const storyCard = storiesRoot.querySelector('.anchor-stories__card');
    if (storyCard) {
      storyCard.style.cursor = 'pointer';

      let drag = null;

      const onPointerMove = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const dx = event.clientX - drag.startX;
        const dy = event.clientY - drag.startY;
        if (!drag.moved && (Math.abs(dx) > 4 || Math.abs(dy) > 4)) {
          drag.moved = true;
          drag.el.classList.add('is-dragging');
          window.clearInterval(stickerTimer);
        }
        if (!drag.moved) return;
        event.preventDefault();
        const rect = storyCard.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 100;
        const y = ((event.clientY - rect.top) / rect.height) * 100;
        stickerPos = {
          x: Math.max(8, Math.min(92, x)),
          y: Math.max(4, Math.min(88, y)),
        };
        applyStickerPos(drag.el);
      };

      const onPointerUp = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        const wasDrag = drag.moved;
        const el = drag.el;
        el.classList.remove('is-dragging');
        try {
          el.releasePointerCapture?.(drag.pointerId);
        } catch (_) {
          /* ignore */
        }
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
        drag = null;

        if (!wasDrag) {
          nextSticker();
        }
        restartStickerTimer();
      };

      storyCard.addEventListener('pointerdown', (event) => {
        const target = event.target.closest?.('.anchor-stories__sticker.is-on');
        if (target) {
          event.preventDefault();
          event.stopPropagation();
          drag = {
            pointerId: event.pointerId,
            el: target,
            startX: event.clientX,
            startY: event.clientY,
            moved: false,
          };
          target.setPointerCapture?.(event.pointerId);
          window.addEventListener('pointermove', onPointerMove);
          window.addEventListener('pointerup', onPointerUp);
          window.addEventListener('pointercancel', onPointerUp);
          return;
        }

        // Tap empty story area to advance
        event.preventDefault();
        nextSticker();
        restartStickerTimer();
      });
    }

    const playStories = () => {
      if (storiesVisible) return;
      storiesVisible = true;
      if (video) {
        const kick = () => video.play().catch(() => {});
        if (video.readyState >= 2) kick();
        else video.addEventListener('loadeddata', kick, { once: true });
      }
      restartStickerTimer();
    };

    const pauseStories = () => {
      storiesVisible = false;
      window.clearInterval(stickerTimer);
      stickerTimer = 0;
      if (video) video.pause();
    };

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) playStories();
            else pauseStories();
          });
        },
        { threshold: 0.2 },
      );
      io.observe(storiesRoot);
    } else {
      playStories();
    }
  }

  // —— Training data sync: athlete phone ↔ coach sheet ——
  const syncRoot = document.querySelector('[data-sync]');
  if (syncRoot) {
    const sheetEl = syncRoot.querySelector('[data-sync-sheet]');
    const daysEl = syncRoot.querySelector('[data-sync-days]');
    const headersEl = syncRoot.querySelector('.anchor-sync__sheet-headers');
    const monBoard = syncRoot.querySelector('[data-sync-day="mon"]');
    const sheetCursor = syncRoot.querySelector('[data-sync-sheet-cursor]');
    const phoneCursor = syncRoot.querySelector('[data-sync-phone-cursor]');
    const phoneScreen = syncRoot.querySelector('[data-sync-phone]');
    const phoneWrap = syncRoot.querySelector('[data-sync-phone-wrap]');
    const wireSvg = syncRoot.querySelector('[data-sync-wire]');
    const wireBase = syncRoot.querySelector('[data-sync-wire-base]');
    const wireMotions = Array.from(syncRoot.querySelectorAll('[data-sync-wire-motion]'));
    const wireNodeA = syncRoot.querySelector('[data-sync-wire-node="a"]');
    const wireNodeB = syncRoot.querySelector('[data-sync-wire-node="b"]');
    const athletePanel = syncRoot.querySelector('.anchor-sync__panel--athlete');
    const coachPanel = syncRoot.querySelector('.anchor-sync__panel--coach');
    let wireToPhone = false;
    const phoneViewport = syncRoot.querySelector('[data-sync-phone-viewport]');
    const phoneDays = syncRoot.querySelector('[data-sync-phone-days]');
    const phoneDayEls = Array.from(syncRoot.querySelectorAll('[data-sync-phone-day]'));
    const MONDAY_PROGRAM = [
      { name: 'Pause DB Bench', sets: '1 × 8', rpe: '6' },
      { name: 'Pause DB Bench', sets: '1 × 6', rpe: '7' },
      { name: 'Pause DB Bench', sets: '1 × 5', rpe: '8' },
    ];
    const MONDAY_LOGS = [
      { text: '120', rpe: 7, sheet: '120 @ 7' },
      { text: '125', rpe: 8, sheet: '125 @ 8' },
      { text: '130', rpe: 9, sheet: '130 @ 9' },
    ];
    const monday = { key: 'mon', index: 0, program: MONDAY_PROGRAM, logs: MONDAY_LOGS };
    const nextMonday = { key: 'mon2', index: 4, program: MONDAY_PROGRAM, logs: MONDAY_LOGS };
    const laterDays = [
      {
        key: 'tue',
        index: 1,
        program: [
          { name: 'Front Squat', sets: '1 × 5', rpe: '7' },
          { name: 'Front Squat', sets: '1 × 4', rpe: '8' },
          { name: 'Front Squat', sets: '1 × 3', rpe: '9' },
        ],
        logs: [
          { text: '185', rpe: 7, sheet: '185 @ 7' },
          { text: '195', rpe: 8, sheet: '195 @ 8' },
          { text: '205', rpe: 9, sheet: '205 @ 9' },
        ],
      },
      {
        key: 'thu',
        index: 2,
        program: [
          { name: 'Deadlift', sets: '1 × 3', rpe: '7' },
          { name: 'Deadlift', sets: '1 × 2', rpe: '8' },
          { name: 'Deadlift', sets: '1 × 1', rpe: '9' },
        ],
        logs: [
          { text: '315', rpe: 8, sheet: '315 @ 8' },
          { text: '325', rpe: 8, sheet: '325 @ 8' },
          { text: '335', rpe: 9, sheet: '335 @ 9' },
        ],
      },
      {
        key: 'sat',
        index: 3,
        program: [
          { name: 'Competition Bench', sets: '1 × 4', rpe: '7' },
          { name: 'Competition Bench', sets: '1 × 3', rpe: '8' },
          { name: 'Competition Bench', sets: '1 × 2', rpe: '9' },
        ],
        logs: [
          { text: '185', rpe: 8, sheet: '185 @ 8' },
          { text: '195', rpe: 8, sheet: '195 @ 8' },
          { text: '205', rpe: 9, sheet: '205 @ 9' },
        ],
      },
    ];
    const ALL_DAYS = [monday, ...laterDays, nextMonday];
    const bindDayNodes = (day) =>
      day.program.map((_, i) => {
        const row = syncRoot.querySelector(`[data-sync-row="${day.key}-${i}"]`);
        const root = syncRoot.querySelector(`[data-sync-set="${day.key}-${i}"]`);
        return {
          row,
          ex: row?.querySelector('[data-sync-fill="ex"]'),
          sets: row?.querySelector('[data-sync-fill="sets"]'),
          rpeCell: row?.querySelector('[data-sync-fill="rpe"]'),
          load: row?.querySelector('[data-sync-load]'),
          video: row?.querySelector('[data-sync-video]'),
          num: syncRoot.querySelector(`[data-sync-num="${i}"]`),
          root,
          typed: root?.querySelector('[data-sync-typed]'),
          input: root?.querySelector('[data-sync-input]'),
          rpe: root?.querySelector('[data-sync-rpe]'),
          rpeReel: root?.querySelector('[data-sync-rpe-reel]'),
          thumb: root?.querySelector('[data-sync-thumb]'),
        };
      });
    const dayNodes = Object.fromEntries(ALL_DAYS.map((day) => [day.key, bindDayNodes(day)]));

    let syncAlive = false;
    let syncVisible = false;
    let syncTimers = [];
    let syncResolvers = [];
    let syncLooping = false;

    const wait = (ms) =>
      new Promise((resolve) => {
        const id = window.setTimeout(() => {
          syncTimers = syncTimers.filter((t) => t !== id);
          syncResolvers = syncResolvers.filter((r) => r !== resolve);
          resolve();
        }, ms);
        syncTimers.push(id);
        syncResolvers.push(resolve);
      });

    const clearSyncTimers = () => {
      syncTimers.forEach((id) => window.clearTimeout(id));
      const resolvers = syncResolvers.slice();
      syncTimers = [];
      syncResolvers = [];
      resolvers.forEach((resolve) => resolve());
    };

    const resetRpeReel = (node) => {
      if (!node.rpeReel) return;
      node.rpeReel.classList.add('is-instant');
      node.rpeReel.innerHTML = '<span>—</span>';
      node.rpeReel.style.transform = 'translateY(0)';
      void node.rpeReel.offsetWidth;
      node.rpeReel.classList.remove('is-instant');
    };

    const resetAthleteSet = (node) => {
      if (node.typed) node.typed.textContent = '';
      node.input?.classList.remove('is-typing', 'is-done');
      node.root?.classList.remove('is-filled', 'is-editing');
      node.thumb?.classList.remove('is-on');
      resetRpeReel(node);
      if (node.load) {
        node.load.textContent = '—';
        node.load.classList.remove('is-settle');
      }
      node.video?.classList.remove('is-on');
      node.row?.classList.remove('is-flash');
      node.num?.classList.remove('is-flash');
    };

    const resetSheetProgram = (node) => {
      [node.ex, node.sets, node.rpeCell].forEach((cell) => {
        if (!cell) return;
        cell.textContent = '';
        cell.classList.remove('is-settle', 'is-typing');
        cell.closest('td')?.classList.remove('is-editing');
      });
    };

    const resetDayNode = (node) => {
      resetSheetProgram(node);
      resetAthleteSet(node);
    };

    let sheetCursorOn = false;
    let sheetCursorEnterToken = 0;
    let sheetCursorMoveToken = 0;
    let sheetCursorPos = { x: 0, y: 0 };

    let phoneCursorOn = false;
    let phoneCursorEnterToken = 0;
    let phoneCursorMoveToken = 0;
    let phoneCursorPos = { x: 0, y: 0 };

    const readCssPx = (el, prop) => {
      const raw = getComputedStyle(el).getPropertyValue(prop).trim();
      const n = parseFloat(raw);
      return Number.isFinite(n) ? n : 0;
    };

    // Human-ish ease: soft start, quicker middle, lazy settle (not linear/agent).
    const easeHuman = (t) => {
      const x = Math.min(1, Math.max(0, t));
      return 1 - Math.pow(1 - x, 2.6);
    };

    const quad = (a, b, c, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * b + t * t * c;

    const randBetween = (min, max) => min + Math.random() * (max - min);

    const hideSheetCursor = () => {
      sheetCursorEnterToken += 1;
      sheetCursorMoveToken += 1;
      sheetCursorOn = false;
      if (!sheetCursor) return;
      sheetCursor.classList.remove('is-on', 'is-entering');
      sheetCursor.style.setProperty('--cx', '0px');
      sheetCursor.style.setProperty('--cy', '0px');
    };

    const hidePhoneCursor = () => {
      phoneCursorEnterToken += 1;
      phoneCursorMoveToken += 1;
      phoneCursorOn = false;
      if (!phoneCursor) return;
      phoneCursor.classList.remove('is-on', 'is-entering');
      phoneCursor.style.setProperty('--cx', '0px');
      phoneCursor.style.setProperty('--cy', '0px');
    };

    // Sit tip at the middle-bottom of the cell so typed text stays readable above.
    const sheetCursorPoint = (el) => {
      const sheetRect = sheetEl.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return {
        x: rect.left - sheetRect.left + rect.width * 0.45,
        y: rect.top - sheetRect.top + rect.height * 0.78,
      };
    };

    const phoneCursorPoint = (el) => {
      if (!phoneWrap || !el) return { x: 0, y: 0 };
      const wrapRect = phoneWrap.getBoundingClientRect();
      const rect = el.getBoundingClientRect();
      return {
        // Slight horizontal drift toward the field, not a locked rail
        x: rect.left - wrapRect.left + rect.width * 0.22 - wrapRect.width * 0.38,
        y: rect.top - wrapRect.top + rect.height * 0.4,
      };
    };

    const glideCursorOffset = ({ cursor, getToken, token, fromOffset, duration, ctrl }) =>
      new Promise((resolve) => {
        const t0 = performance.now();
        const step = (now) => {
          if (token !== getToken()) {
            resolve(false);
            return;
          }
          const t = Math.min(1, (now - t0) / duration);
          const e = easeHuman(t);
          // Soft overshoot on the last 12% then settle
          const settle =
            t > 0.88 ? 1 + Math.sin(((t - 0.88) / 0.12) * Math.PI) * 0.04 * (1 - e) : 1;
          const x = quad(fromOffset.x, ctrl.x, 0, e) * settle;
          const y = quad(fromOffset.y, ctrl.y, 0, e) * settle;
          cursor.style.setProperty('--cx', `${x}px`);
          cursor.style.setProperty('--cy', `${y}px`);
          if (t < 1) {
            requestAnimationFrame(step);
            return;
          }
          cursor.style.setProperty('--cx', '0px');
          cursor.style.setProperty('--cy', '0px');
          resolve(true);
        };
        requestAnimationFrame(step);
      });

    const moveSheetCursorTo = async (el, { enter = false, instant = false } = {}) => {
      if (!sheetEl || !sheetCursor || !el) return;
      const target = sheetCursorPoint(el);

      if (reduced || instant) {
        sheetCursorMoveToken += 1;
        sheetCursor.style.left = `${target.x}px`;
        sheetCursor.style.top = `${target.y}px`;
        sheetCursor.style.setProperty('--cx', '0px');
        sheetCursor.style.setProperty('--cy', '0px');
        sheetCursor.classList.add('is-on');
        sheetCursor.classList.remove('is-entering');
        sheetCursorOn = true;
        sheetCursorPos = { ...target };
        return;
      }

      const cx = readCssPx(sheetCursor, '--cx');
      const cy = readCssPx(sheetCursor, '--cy');
      const from = sheetCursorOn
        ? { x: sheetCursorPos.x + cx, y: sheetCursorPos.y + cy }
        : enter
          ? { x: target.x - 72, y: target.y + 48 }
          : { x: target.x - 40, y: target.y + 28 };

      const dx = from.x - target.x;
      const dy = from.y - target.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) {
        sheetCursor.style.left = `${target.x}px`;
        sheetCursor.style.top = `${target.y}px`;
        sheetCursor.style.setProperty('--cx', '0px');
        sheetCursor.style.setProperty('--cy', '0px');
        sheetCursorPos = { ...target };
        sheetCursorOn = true;
        return;
      }

      const duration = Math.min(720, Math.max(enter ? 520 : 340, 260 + dist * 0.55));
      const side = Math.sign(dx) || (Math.random() > 0.5 ? 1 : -1);
      const ctrl = {
        x: dx * 0.45 + side * randBetween(10, 28),
        y: dy * 0.35 - randBetween(12, 36),
      };

      const token = ++sheetCursorMoveToken;
      sheetCursor.style.left = `${target.x}px`;
      sheetCursor.style.top = `${target.y}px`;
      sheetCursor.style.setProperty('--cx', `${dx}px`);
      sheetCursor.style.setProperty('--cy', `${dy}px`);
      sheetCursor.classList.toggle('is-entering', enter);
      sheetCursor.classList.add('is-on');
      sheetCursorOn = true;
      sheetCursorPos = { ...target };

      await glideCursorOffset({
        cursor: sheetCursor,
        getToken: () => sheetCursorMoveToken,
        token,
        fromOffset: { x: dx, y: dy },
        duration,
        ctrl,
      });
      if (token === sheetCursorMoveToken) sheetCursor.classList.remove('is-entering');
    };

    const enterSheetCursorTo = async (el) => moveSheetCursorTo(el, { enter: true });

    const showSheetCursorTo = async (el) => {
      if (!el) return;
      // Tiny human hesitation before moving between fields
      if (sheetCursorOn && !reduced) await wait(randBetween(40, 110));
      if (!syncAlive) return;
      await moveSheetCursorTo(el, { enter: !sheetCursorOn });
    };

    const movePhoneCursorTo = async (el, { enter = false, instant = false } = {}) => {
      if (!phoneWrap || !phoneCursor || !el) return;
      const target = phoneCursorPoint(el);
      const topY = target.y;

      if (reduced || instant) {
        phoneCursorMoveToken += 1;
        phoneCursor.style.top = `${topY}px`;
        phoneCursor.style.setProperty('--cx', '0px');
        phoneCursor.style.setProperty('--cy', '0px');
        phoneCursor.classList.add('is-on');
        phoneCursor.classList.remove('is-entering');
        phoneCursorOn = true;
        phoneCursorPos = { x: 0, y: topY };
        return;
      }

      const wrapW = phoneWrap.getBoundingClientRect().width || 280;
      const cx = readCssPx(phoneCursor, '--cx');
      const cy = readCssPx(phoneCursor, '--cy');
      const fromY = phoneCursorOn ? phoneCursorPos.y + cy : enter ? topY + 42 : topY + 24;
      const fromX = phoneCursorOn
        ? cx
        : enter
          ? -wrapW * 0.5
          : randBetween(-10, 10);
      const endX = 0;
      const dx = fromX - endX;
      const dy = fromY - topY;
      const dist = Math.hypot(dx, dy);
      if (dist < 2) {
        phoneCursor.style.top = `${topY}px`;
        phoneCursor.style.setProperty('--cx', '0px');
        phoneCursor.style.setProperty('--cy', '0px');
        phoneCursorPos = { x: 0, y: topY };
        phoneCursorOn = true;
        return;
      }

      const duration = Math.min(700, Math.max(enter ? 540 : 360, 280 + dist * 0.6));
      const ctrl = {
        x: dx * 0.4 + randBetween(-18, 18),
        y: dy * 0.4 - randBetween(10, 30),
      };

      const token = ++phoneCursorMoveToken;
      phoneCursor.style.top = `${topY}px`;
      phoneCursor.style.setProperty('--cx', `${fromX}px`);
      phoneCursor.style.setProperty('--cy', `${dy}px`);
      phoneCursor.classList.toggle('is-entering', enter);
      phoneCursor.classList.add('is-on');
      phoneCursorOn = true;
      phoneCursorPos = { x: 0, y: topY };

      await glideCursorOffset({
        cursor: phoneCursor,
        getToken: () => phoneCursorMoveToken,
        token,
        fromOffset: { x: fromX, y: dy },
        duration,
        ctrl,
      });
      if (token === phoneCursorMoveToken) phoneCursor.classList.remove('is-entering');
    };

    const enterPhoneCursorTo = async (el) => movePhoneCursorTo(el, { enter: true });

    const showPhoneCursorTo = async (el) => {
      if (!el) return;
      if (phoneCursorOn && !reduced) await wait(randBetween(50, 130));
      if (!syncAlive) return;
      await movePhoneCursorTo(el, { enter: !phoneCursorOn });
    };

    let phoneDayIndex = 0;

    const snapScrollHome = () => {
      if (!sheetEl) return;
      sheetEl.classList.add('is-snap');
      sheetEl.style.setProperty('--sync-scroll-x', '0px');
      sheetEl.style.setProperty('--sync-scroll-label-x', '0px');
      sheetEl.classList.remove('is-split');
      void sheetEl.offsetWidth;
      sheetEl.classList.remove('is-snap');
    };

    const snapPhoneHome = () => {
      if (!phoneDays) return;
      phoneDays.classList.add('is-snap');
      phoneDays.style.setProperty('--sync-phone-y', '0px');
      phoneDayIndex = 0;
      void phoneDays.offsetHeight;
      phoneDays.classList.remove('is-snap');
    };

    const measureDayWidth = () => {
      if (!sheetEl || !headersEl) return 0;
      const w = Math.ceil(headersEl.getBoundingClientRect().width);
      if (w) sheetEl.style.setProperty('--sync-day-w', `${w}px`);
      return w;
    };

    const measurePhoneHeight = () => {
      if (!phoneViewport || !phoneDays) return 0;
      const h = Math.ceil(phoneViewport.getBoundingClientRect().height);
      if (!h) return 0;
      phoneDays.style.setProperty('--sync-phone-h', `${h}px`);
      phoneDayEls.forEach((day) => {
        day.style.flex = `0 0 ${h}px`;
        day.style.height = `${h}px`;
        day.style.minHeight = `${h}px`;
        day.style.maxHeight = `${h}px`;
      });
      return h;
    };

    const lockDayWidth = () => {
      snapScrollHome();
      measureDayWidth();
    };

    const lockPhoneHeight = () => {
      snapPhoneHome();
      measurePhoneHeight();
    };

    const scrollSheetToDay = (index) => {
      if (!sheetEl || !headersEl) return;
      const w =
        Number.parseFloat(getComputedStyle(sheetEl).getPropertyValue('--sync-day-w')) ||
        measureDayWidth() ||
        Math.ceil(headersEl.getBoundingClientRect().width);
      const gutter = syncRoot.querySelector('.anchor-sync__sheet-gutter');
      const numW = gutter ? Math.ceil(gutter.getBoundingClientRect().width) : 0;
      sheetEl.style.setProperty('--sync-scroll-x', `${index * w}px`);
      sheetEl.style.setProperty('--sync-scroll-label-x', `${index * (w + numW)}px`);
      sheetEl.classList.toggle('is-split', index > 0);
    };

    const scrollPhoneToDay = (index) => {
      if (!phoneDays || !phoneViewport) return;
      const h =
        Number.parseFloat(getComputedStyle(phoneDays).getPropertyValue('--sync-phone-h')) ||
        measurePhoneHeight() ||
        Math.ceil(phoneViewport.getBoundingClientRect().height);
      phoneDays.style.setProperty('--sync-phone-y', `${index * h}px`);
      phoneDayIndex = index;
    };

    const settleCell = async (el, text) => {
      if (!el) return;
      const td = el.closest('td');
      sheetEl?.querySelectorAll('td.is-editing').forEach((cell) => cell.classList.remove('is-editing'));
      sheetEl?.querySelectorAll('.anchor-sync__cell-fill.is-typing').forEach((cell) => {
        cell.classList.remove('is-typing');
      });

      // Move coach cursor first so it lands before typing starts.
      await showSheetCursorTo(td || el);
      if (!syncAlive) return;

      td?.classList.add('is-editing');
      el.classList.remove('is-settle');
      el.classList.add('is-typing');
      el.textContent = '';
      await wait(reduced ? 20 : 40);
      if (!syncAlive) return;

      for (let i = 0; i < text.length; i += 1) {
        if (!syncAlive) return;
        el.textContent = text.slice(0, i + 1);
        // Keep tip glued while typing — no full glide per character
        moveSheetCursorTo(td || el, { instant: true });
        await wait(reduced ? 12 : 22 + (i % 3) * 4);
      }
      if (!syncAlive) return;

      el.classList.remove('is-typing');
      void el.offsetWidth;
      el.classList.add('is-settle');
      await wait(reduced ? 60 : 110);
      td?.classList.remove('is-editing');
    };

    const phoneDayEl = (key) => syncRoot.querySelector(`[data-sync-phone-day="${key}"]`);

    const setPhoneAwaiting = (key, awaiting) => {
      phoneDayEl(key)?.classList.toggle('is-awaiting', awaiting);
    };

    const paintPhoneProgram = (day) => {
      day.program.forEach((data, i) => {
        const root = syncRoot.querySelector(`[data-sync-set="${day.key}-${i}"]`);
        const meta = root?.querySelector('.anchor-sync__set-meta');
        if (!meta || !data) return;
        meta.innerHTML = `<strong>${data.sets} reps</strong> <span>RPE ${data.rpe}</span>`;
      });
    };

    const paintProgramInstant = (day) => {
      const nodes = dayNodes[day.key] || [];
      day.program.forEach((data, i) => {
        const node = nodes[i];
        if (!node || !data) return;
        const prev = day.program[i - 1];
        // Merged exercise column — only fill the first row of a name group.
        if (node.ex && (!prev || prev.name !== data.name)) {
          node.ex.textContent = data.name;
          node.ex.classList.remove('is-typing');
          node.ex.classList.add('is-settle');
        }
        if (node.sets) {
          node.sets.textContent = data.sets;
          node.sets.classList.remove('is-typing');
          node.sets.classList.add('is-settle');
        }
        if (node.rpeCell) {
          node.rpeCell.textContent = data.rpe;
          node.rpeCell.classList.remove('is-typing');
          node.rpeCell.classList.add('is-settle');
        }
      });
      paintPhoneProgram(day);
    };

    const fillProgramSheetRow = async (dayKey, index, program) => {
      const node = dayNodes[dayKey]?.[index];
      const data = program[index];
      if (!node || !data) return;
      const prev = program[index - 1];
      // Write the exercise name once; later sets only get scheme + RPE.
      if (node.ex && (!prev || prev.name !== data.name)) {
        await settleCell(node.ex, data.name);
        if (!syncAlive) return;
      }
      await settleCell(node.sets, data.sets);
      if (!syncAlive) return;
      await settleCell(node.rpeCell, data.rpe);
    };

    const copyProgram = (fromKey, toKey) => {
      const from = dayNodes[fromKey] || [];
      const to = dayNodes[toKey] || [];
      from.forEach((src, i) => {
        const dst = to[i];
        if (!dst) return;
        ['ex', 'sets', 'rpeCell'].forEach((key) => {
          if (!dst[key] || !src[key]) return;
          dst[key].textContent = src[key].textContent;
          dst[key].classList.remove('is-typing');
          dst[key].classList.add('is-settle');
        });
      });
    };

    const snapSheetToDay = (index) => {
      if (!sheetEl) return;
      sheetEl.classList.add('is-snap');
      scrollSheetToDay(index);
      void sheetEl.offsetWidth;
      sheetEl.classList.remove('is-snap');
    };

    const snapPhoneToDay = (index) => {
      if (!phoneDays) return;
      phoneDays.classList.add('is-snap');
      scrollPhoneToDay(index);
      void phoneDays.offsetHeight;
      phoneDays.classList.remove('is-snap');
    };

    // After scrolling forward onto mon2, teleport back to mon without reversing.
    const wrapForwardToMonday = () => {
      copyProgram('mon2', 'mon');
      (dayNodes.mon || []).forEach(resetAthleteSet);
      laterDays.forEach((day) => (dayNodes[day.key] || []).forEach(resetDayNode));
      (dayNodes.mon2 || []).forEach(resetDayNode);
      setPhoneAwaiting('mon', false);
      laterDays.forEach((day) => setPhoneAwaiting(day.key, true));
      setPhoneAwaiting('mon2', true);
      hidePhoneCursor();
      snapSheetToDay(0);
      snapPhoneToDay(0);
      phoneDayIndex = 0;
      layoutWire();
    };

    const resetSync = () => {
      Object.values(dayNodes).forEach((rows) => rows.forEach(resetDayNode));
      // Monday starts ready for the athlete; later days wait for the coach.
      paintProgramInstant(monday);
      setPhoneAwaiting('mon', false);
      laterDays.forEach((day) => setPhoneAwaiting(day.key, true));
      setPhoneAwaiting('mon2', true);
      hideSheetCursor();
      hidePhoneCursor();
      lockDayWidth();
      lockPhoneHeight();
      phoneDayIndex = 0;
    };

    const tweenRpe = async (node, target) => {
      if (!node.rpe || !node.rpeReel) return;
      const end = Math.round(target);
      const values = ['—'];
      for (let n = 1; n <= end; n += 1) values.push(String(n));

      node.rpeReel.classList.add('is-instant');
      node.rpeReel.innerHTML = values.map((v) => `<span>${v}</span>`).join('');
      node.rpeReel.style.transform = 'translateY(0)';
      void node.rpeReel.offsetWidth;
      node.rpeReel.classList.remove('is-instant');

      await wait(reduced ? 12 : 24);
      if (!syncAlive) return;

      const line = node.rpeReel.querySelector('span')?.getBoundingClientRect().height || 14;
      node.rpeReel.style.transform = `translateY(-${(values.length - 1) * line}px)`;
      await wait(reduced ? 180 : 320);
    };

    const fillSet = async (node, data) => {
      if (!node?.typed || !node.input || !data) return;
      resetAthleteSet(node);
      // Cursor arrives before the field starts typing.
      await showPhoneCursorTo(node.input);
      if (!syncAlive) return;
      node.root?.classList.add('is-editing');
      node.input.classList.add('is-typing');
      await wait(reduced ? 20 : 40);
      if (!syncAlive) return;
      for (let i = 0; i < data.text.length; i += 1) {
        if (!syncAlive) return;
        node.typed.textContent = data.text.slice(0, i + 1);
        movePhoneCursorTo(node.input);
        await wait(reduced ? 10 : 18 + (i % 3) * 4);
      }
      if (!syncAlive) return;
      node.input.classList.remove('is-typing');
      node.input.classList.add('is-done');
      if (node.rpe) movePhoneCursorTo(node.rpe);
      await tweenRpe(node, data.rpe);
      if (!syncAlive) return;
      node.root?.classList.remove('is-editing');
      node.root?.classList.add('is-filled');
      await wait(reduced ? 30 : 50);
      node.thumb?.classList.add('is-on');
      await wait(reduced ? 40 : 80);
    };

    const flashSheetRow = (node) => {
      if (!node) return;
      node.row?.classList.remove('is-flash');
      node.num?.classList.remove('is-flash');
      void node.row?.offsetWidth;
      node.row?.classList.add('is-flash');
      node.num?.classList.add('is-flash');
    };

    const syncSetToSheet = async (node, data) => {
      if (!node || !data) return;
      await wait(reduced ? 120 : 200);
      if (!syncAlive) return;
      flashSheetRow(node);
      if (node.load) {
        node.load.classList.remove('is-settle');
        node.load.textContent = data.sheet;
        void node.load.offsetWidth;
        node.load.classList.add('is-settle');
      }
      node.video?.classList.add('is-on');
      await wait(reduced ? 200 : 400);
    };

    const coachWriteDay = async (day) => {
      const nodes = dayNodes[day.key] || [];
      nodes.forEach(resetDayNode);
      setPhoneAwaiting(day.key, true);

      await wait(reduced ? 180 : 280);
      if (!syncAlive) return;
      scrollSheetToDay(day.index);
      await wait(reduced ? 400 : 700);
      if (!syncAlive) return;
      // Ease coach cursor in while the sheet settles, so the first cell isn't a snap.
      const firstCell = nodes[0]?.ex;
      if (firstCell) {
        await showSheetCursorTo(firstCell.closest('td') || firstCell);
        if (!syncAlive) return;
      } else {
        await wait(reduced ? 200 : 360);
        if (!syncAlive) return;
      }

      setWireDirection('phone');
      for (let i = 0; i < day.program.length; i += 1) {
        await fillProgramSheetRow(day.key, i, day.program);
        if (!syncAlive) return;
        await wait(reduced ? 60 : 100);
      }
      if (!syncAlive) return;
      paintPhoneProgram(day);
      hideSheetCursor();
    };

    const athleteFillDay = async (day) => {
      const nodes = dayNodes[day.key] || [];
      nodes.forEach(resetAthleteSet);
      setPhoneAwaiting(day.key, false);
      scrollSheetToDay(day.index);
      scrollPhoneToDay(day.index);
      // Bring athlete cursor in early so it's on the first field before typing.
      if (nodes[0]?.input) {
        await showPhoneCursorTo(nodes[0].input);
      } else {
        await wait(reduced ? 200 : 360);
      }
      if (!syncAlive) return;

      setWireDirection('sheet');
      for (let i = 0; i < day.logs.length; i += 1) {
        await fillSet(nodes[i], day.logs[i]);
        if (!syncAlive) return;
        await wait(reduced ? 80 : 120);
        await syncSetToSheet(nodes[i], day.logs[i]);
        if (!syncAlive) return;
        await wait(reduced ? 100 : 160);
      }
      hidePhoneCursor();
      await wait(reduced ? 350 : 600);
    };

    const syncLoop = async () => {
      if (syncLooping) return;
      syncLooping = true;

      while (syncAlive && syncVisible) {
        // START: athlete fills Monday → coach receives it
        await athleteFillDay(monday);
        if (!syncAlive) break;

        // Middle: coach writes Tue/Thu/Sat, athlete scrolls forward and fills
        for (const day of laterDays) {
          await coachWriteDay(day);
          if (!syncAlive) break;
          await wait(reduced ? 160 : 240);
          if (!syncAlive) break;
          scrollPhoneToDay(day.index);
          setPhoneAwaiting(day.key, false);
          await wait(reduced ? 500 : 800);
          if (!syncAlive) break;
          await athleteFillDay(day);
          if (!syncAlive) break;
        }
        if (!syncAlive) break;

        // END: coach writes the *next* Monday ahead, athlete scrolls forward to it
        await coachWriteDay(nextMonday);
        if (!syncAlive) break;
        await wait(reduced ? 160 : 240);
        if (!syncAlive) break;
        scrollPhoneToDay(nextMonday.index);
        setPhoneAwaiting(nextMonday.key, false);
        await wait(reduced ? 700 : 1200);
        if (!syncAlive) break;

        // Invisible wrap so the next loop keeps scrolling forward only
        wrapForwardToMonday();
        phoneDayIndex = 0;
        await wait(reduced ? 80 : 120);
      }
      syncLooping = false;
      if (syncAlive && syncVisible) syncLoop();
    };

    const startSync = () => {
      syncAlive = true;
      resetSync();
      if (!syncLooping) syncLoop();
    };

    const stopSync = () => {
      syncAlive = false;
      clearSyncTimers();
      stopWirePulse();
      resetSync();
    };

    const stopWirePulse = () => {
      wireSvg?.classList.remove('is-live');
    };

    const startWirePulse = () => {
      if (reduced || !wireBase || window.matchMedia('(max-width: 800px)').matches) {
        stopWirePulse();
        return;
      }
      wireSvg?.classList.add('is-live');
    };

    const setWireDirection = (to) => {
      if (!wireSvg) return;
      const nextPhone = to === 'phone';
      wireToPhone = nextPhone;
      wireSvg.classList.toggle('is-to-phone', nextPhone);
      wireSvg.classList.toggle('is-to-sheet', !nextPhone);
      layoutWire();
    };

    const layoutWire = () => {
      if (!wireSvg || !wireBase || !phoneWrap || !sheetEl) return;
      if (window.matchMedia('(max-width: 800px)').matches) {
        stopWirePulse();
        wireBase.removeAttribute('d');
        wireMotions.forEach((el) => el.removeAttribute('d'));
        return;
      }
      const stage = syncRoot.getBoundingClientRect();
      const a = phoneWrap.getBoundingClientRect();
      const b = sheetEl.getBoundingClientRect();
      const w = Math.max(1, Math.round(stage.width));
      const h = Math.max(1, Math.round(stage.height));
      wireSvg.setAttribute('viewBox', `0 0 ${w} ${h}`);

      const phoneMid = a.left + a.width * 0.5;
      const sheetMid = b.left + b.width * 0.5;
      const phoneOnLeft = phoneMid <= sheetMid;
      const phoneX = (phoneOnLeft ? a.right - 2 : a.left + 2) - stage.left;
      const sheetX = (phoneOnLeft ? b.left + 2 : b.right - 2) - stage.left;
      const phoneY = a.top - stage.top + a.height * 0.4;
      const sheetY = b.top - stage.top + b.height * 0.48;
      const dx = Math.max(48, Math.abs(sheetX - phoneX) * 0.42);
      const c1x = phoneOnLeft ? phoneX + dx : phoneX - dx;
      const c2x = phoneOnLeft ? sheetX - dx : sheetX + dx;
      const d = `M ${phoneX.toFixed(1)} ${phoneY.toFixed(1)} C ${c1x.toFixed(1)} ${phoneY.toFixed(1)}, ${c2x.toFixed(1)} ${sheetY.toFixed(1)}, ${sheetX.toFixed(1)} ${sheetY.toFixed(1)}`;
      wireBase.setAttribute('d', d);
      wireMotions.forEach((el) => el.setAttribute('d', d));
      wireNodeA?.setAttribute('cx', phoneX.toFixed(1));
      wireNodeA?.setAttribute('cy', phoneY.toFixed(1));
      wireNodeB?.setAttribute('cx', sheetX.toFixed(1));
      wireNodeB?.setAttribute('cy', sheetY.toFixed(1));
      startWirePulse();
    };

    const bindPanelDrag = (panel) => {
      if (!panel) return;
      let dragging = false;
      let ox = 0;
      let oy = 0;
      let scale = 1;
      let startX = 0;
      let startY = 0;
      let baseLeft = 0;
      let baseTop = 0;
      let baseW = 0;
      let baseH = 0;
      const padX = -220;
      const padY = -120;
      const grabScale = 1.05;
      const rubberSoft = 140;
      let releaseTimer = 0;
      let wireFollowRaf = 0;

      const stopWireFollow = () => {
        if (wireFollowRaf) {
          cancelAnimationFrame(wireFollowRaf);
          wireFollowRaf = 0;
        }
      };

      const followWireWhileSettling = (ms = 600) => {
        stopWireFollow();
        const end = performance.now() + ms;
        const tick = (now) => {
          layoutWire();
          if (now < end) {
            wireFollowRaf = requestAnimationFrame(tick);
          } else {
            wireFollowRaf = 0;
            layoutWire();
          }
        };
        wireFollowRaf = requestAnimationFrame(tick);
      };

      const measureBase = () => {
        panel.style.transform = `translate(${ox}px, ${oy}px)`;
        const rect = panel.getBoundingClientRect();
        baseLeft = rect.left - ox;
        baseTop = rect.top - oy;
        baseW = rect.width;
        baseH = rect.height;
      };

      const getBounds = () => {
        const stage = syncRoot.getBoundingClientRect();
        let minX = stage.left + padX - baseLeft;
        let maxX = stage.right - padX - (baseLeft + baseW);
        let minY = stage.top + padY - baseTop;
        let maxY = stage.bottom - padY - (baseTop + baseH);
        if (maxX < minX) {
          minX = 0;
          maxX = 0;
        }
        if (maxY < minY) {
          minY = 0;
          maxY = 0;
        }
        return { minX, maxX, minY, maxY };
      };

      const hardClamp = (x, y) => {
        const { minX, maxX, minY, maxY } = getBounds();
        return {
          x: Math.min(maxX, Math.max(minX, x)),
          y: Math.min(maxY, Math.max(minY, y)),
        };
      };

      // Soft rubber: keeps giving as you pull (diminishing, no hard wall).
      const softClamp = (x, y) => {
        const { minX, maxX, minY, maxY } = getBounds();
        const stretch = (v, min, max) => {
          if (v < min) {
            const over = min - v;
            return min - (over * rubberSoft) / (rubberSoft + over * 0.55);
          }
          if (v > max) {
            const over = v - max;
            return max + (over * rubberSoft) / (rubberSoft + over * 0.55);
          }
          return v;
        };
        return {
          x: stretch(x, minX, maxX),
          y: stretch(y, minY, maxY),
        };
      };

      const apply = () => {
        panel.style.transform = `translate(${ox}px, ${oy}px) scale(${scale})`;
        layoutWire();
      };

      panel.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (window.matchMedia('(max-width: 800px)').matches) return;
        dragging = true;
        window.clearTimeout(releaseTimer);
        stopWireFollow();
        panel.style.transition = 'none';
        measureBase();
        panel.classList.add('is-dragging');
        panel.setPointerCapture(e.pointerId);
        startX = e.clientX - ox;
        startY = e.clientY - oy;
        scale = reduced ? 1 : grabScale;
        if (!reduced) {
          panel.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), filter 0.18s ease';
        }
        apply();
      });

      panel.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        panel.style.transition = 'none';
        const next = softClamp(e.clientX - startX, e.clientY - startY);
        ox = next.x;
        oy = next.y;
        apply();
      });

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        panel.classList.remove('is-dragging');
        const settled = hardClamp(ox, oy);
        ox = settled.x;
        oy = settled.y;
        scale = 1;
        if (!reduced) {
          panel.style.transition = 'transform 0.55s cubic-bezier(0.34, 1.7, 0.48, 1), filter 0.28s ease';
          apply();
          followWireWhileSettling(600);
          releaseTimer = window.setTimeout(() => {
            panel.style.transition = '';
            stopWireFollow();
            layoutWire();
          }, 560);
        } else {
          panel.style.transition = '';
          apply();
        }
      };

      panel.addEventListener('pointerup', endDrag);
      panel.addEventListener('pointercancel', endDrag);

      return () => {
        window.clearTimeout(releaseTimer);
        stopWireFollow();
        ox = 0;
        oy = 0;
        scale = 1;
        panel.style.transform = '';
        panel.style.transition = '';
        panel.classList.remove('is-dragging');
      };
    };

    const resetAthleteDrag = bindPanelDrag(athletePanel);
    const resetCoachDrag = bindPanelDrag(coachPanel);

    const relock = () => {
      lockDayWidth();
      lockPhoneHeight();
      layoutWire();
    };
    window.addEventListener('resize', () => {
      if (window.matchMedia('(max-width: 800px)').matches) {
        resetAthleteDrag?.();
        resetCoachDrag?.();
      }
      relock();
    }, { passive: true });
    requestAnimationFrame(() => {
      relock();
      requestAnimationFrame(layoutWire);
    });

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              if (!syncVisible) {
                syncVisible = true;
                startSync();
              } else {
                relock();
              }
            } else if (syncVisible) {
              syncVisible = false;
              stopSync();
            }
          });
        },
        { threshold: 0.2 },
      );
      io.observe(syncRoot);
    } else {
      syncVisible = true;
      startSync();
    }
  }

})();
