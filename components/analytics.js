/**
 * Site analytics (PostHog) + the home h1 A/B test.
 *
 * Every event carries `h1_variant`, so any PostHog insight can be broken down by it:
 *   - time on site: PostHog's session duration (pageviews + pageleaves are captured),
 *     plus `site_leave.active_seconds` (visible-tab time only, more honest than wall clock)
 *   - conversion:   `contact_email_copied`
 *
 * With no POSTHOG_KEY set, events are only logged to the console on localhost.
 */
(() => {
  const POSTHOG_KEY = '';
  const POSTHOG_HOST = 'https://us.i.posthog.com';

  const root = document.documentElement;
  const variant = root.dataset.h1Variant || 'ux-motion';
  const isPreview = root.dataset.h1Preview === 'true';
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  let optedOut = false;
  try {
    optedOut = localStorage.getItem('analytics_off') === '1';
  } catch (_) {
    /* storage blocked */
  }

  const enabled = Boolean(POSTHOG_KEY) && !isLocal && !optedOut && !isPreview;

  // Queue-backed stub: calls made before array.js loads are replayed by PostHog.
  function loadPostHog() {
    const stub = [];
    stub._i = [];
    ['capture', 'register', 'register_once', 'opt_out_capturing'].forEach((method) => {
      stub[method] = (...args) => {
        stub.push([method, ...args]);
      };
    });
    stub.init = (key, config, name) => {
      stub._i.push([key, config, name]);
    };
    stub.__SV = 1;
    window.posthog = stub;

    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `${POSTHOG_HOST.replace('.i.posthog.com', '-assets.i.posthog.com')}/static/array.js`;
    document.head.appendChild(script);

    window.posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      person_profiles: 'identified_only',
      capture_pageview: 'history_change',
      capture_pageleave: true,
      autocapture: false,
    });
    window.posthog.register({ h1_variant: variant });
  }

  function track(event, properties = {}) {
    const props = { h1_variant: variant, ...properties };
    if (enabled) {
      window.posthog?.capture(event, props);
    } else if (isLocal) {
      console.debug('[analytics]', event, props);
    }
  }

  if (enabled) loadPostHog();

  // Visible-tab time for the whole visit, reported once when the visit ends.
  let activeMs = 0;
  let visibleSince = document.visibilityState === 'visible' ? performance.now() : null;
  let reported = false;

  function flushActive() {
    if (visibleSince != null) {
      activeMs += performance.now() - visibleSince;
      visibleSince = null;
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (visibleSince == null) visibleSince = performance.now();
      reported = false;
      return;
    }
    flushActive();
    if (!reported) {
      reported = true;
      track('site_leave', { active_seconds: Math.round(activeMs / 1000) });
    }
  });

  window.siteAnalytics = { track, variant };
})();
