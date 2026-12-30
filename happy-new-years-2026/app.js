(() => {
  const stage = document.getElementById("stage");
  const memoriesEl = document.getElementById("memories");
  const hintEl = document.getElementById("hint");
  const announceEl = document.getElementById("announce");
  const canvas = document.getElementById("sky");
  const ctx = canvas.getContext("2d", { alpha: false });
  const burstCanvas = document.getElementById("burst");
  const burstCtx = burstCanvas.getContext("2d", { alpha: true });

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const HOLD_MS = 4200;
  const MAX_VISIBLE = 4;
  const SPAWN_DIST = 160;
  const SPAWN_DIST_MOBILE = 80;
  const ENTER_MS = 400;

  let photos = [];
  let bag = [];
  let lastIndex = -1;
  let revealed = 0;
  let stackOrder = 0;
  let cycleComplete = false;
  let holdTimer = 0;
  let holdPaused = false;
  let viewerOpen = false;
  let pointer = null;
  let running = false;
  let pageVisible = !document.hidden;
  let musicShouldResume = false;
  const viewerEl = document.getElementById("viewer");
  const viewerImage = document.getElementById("viewer-image");
  const viewerClose = document.getElementById("viewer-close");

  const stars = [];
  const particles = [];
  const flashes = [];
  const pending = [];

  const PALETTES = [
    ["#ffd36a", "#ffb347", "#ffe9a8", "#ff8a3d", "#fff4d2"],
    ["#ff7aa2", "#ffb3c7", "#ffd0dc", "#ff5d8f", "#ffe3ea"],
    ["#7ec8ff", "#b7e0ff", "#4ea3ea", "#e8f6ff", "#ffd36a"],
    ["#7dffc1", "#ffd36a", "#ff8fb8", "#c8ffe6", "#ffffff"],
    ["#ff9a62", "#ffd36a", "#ff7aa2", "#ffe0c2", "#fff6e8"],
  ];

  function shuffle(list) {
    const next = list.slice();
    for (let i = next.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [next[i], next[j]] = [next[j], next[i]];
    }
    return next;
  }

  function refillBag() {
    bag = shuffle(photos.map((_, index) => index));
    if (bag.length > 1 && bag[bag.length - 1] === lastIndex) {
      const swapWith = Math.floor(Math.random() * (bag.length - 1));
      [bag[bag.length - 1], bag[swapWith]] = [bag[swapWith], bag[bag.length - 1]];
    }
  }

  function takePhoto() {
    if (!bag.length) {
      refillBag();
      revealed = 0;
      cycleComplete = false;
    }
    const index = bag.pop();
    lastIndex = index;
    revealed += 1;
    return { index, photo: photos[index] };
  }

  function displaySrc(photo) {
    return photo.src.replace("photos/", "photos/sm/");
  }

  function preloadUpcoming() {
    bag.slice(-1).forEach((index) => {
      const img = new Image();
      img.decoding = "async";
      img.src = displaySrc(photos[index]);
    });
  }

  let compactView = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;
  const skyCache = document.createElement("canvas");
  const skyCacheCtx = skyCache.getContext("2d", { alpha: false });
  let skyDirty = true;
  let lastFrame = 0;
  let drawCost = 8;
  let showStarted = false;

  function particleCap() {
    for (let i = 0; i < particles.length; i += 1) {
      if (particles[i].shape) return compactView ? 150 : 210;
    }
    return compactView ? 70 : 100;
  }

  function burstCap() {
    return compactView ? 20 : 28;
  }

  function canvasDpr() {
    const maxSide = compactView ? 820 : 1280;
    return Math.min(1, maxSide / Math.max(window.innerWidth, window.innerHeight, 1));
  }

  function sizeCanvas(target, context) {
    const dpr = canvasDpr();
    target.width = Math.floor(window.innerWidth * dpr);
    target.height = Math.floor(window.innerHeight * dpr);
    target.style.width = `${window.innerWidth}px`;
    target.style.height = `${window.innerHeight}px`;
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function resizeCanvas() {
    compactView = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 760;
    sizeCanvas(canvas, ctx);
    sizeCanvas(burstCanvas, burstCtx);
    sizeCanvas(skyCache, skyCacheCtx);
    seedStars();
    skyDirty = true;
    paintCachedSky();
  }

  function seedStars() {
    stars.length = 0;
    const count = Math.round((window.innerWidth * window.innerHeight) / 9000);
    for (let i = 0; i < count; i += 1) {
      stars.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        r: Math.random() * 1.1 + 0.2,
        a: Math.random() * 0.45 + 0.12,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  const SKYLINE = [
    { x: -0.01, w: 0.05, h: 0.18, kind: "low", z: 0 },
    { x: 0.03, w: 0.04, h: 0.26, kind: "slab", z: 0 },
    { x: 0.065, w: 0.035, h: 0.22, kind: "low", z: 0 },
    { x: 0.095, w: 0.045, h: 0.34, kind: "setback", z: 0 },
    { x: 0.135, w: 0.038, h: 0.28, kind: "slab", z: 0 },
    { x: 0.168, w: 0.042, h: 0.4, kind: "slab", z: 1 },
    { x: 0.198, w: 0.092, h: 0.94, kind: "willis", z: 2 },
    { x: 0.278, w: 0.036, h: 0.42, kind: "slab", z: 1 },
    { x: 0.31, w: 0.04, h: 0.5, kind: "wacker", z: 2 },
    { x: 0.348, w: 0.034, h: 0.36, kind: "slab", z: 0 },
    { x: 0.378, w: 0.048, h: 0.58, kind: "crown", z: 2 },
    { x: 0.424, w: 0.036, h: 0.4, kind: "slab", z: 1 },
    { x: 0.456, w: 0.042, h: 0.52, kind: "setback", z: 1 },
    { x: 0.496, w: 0.05, h: 0.66, kind: "aon", z: 2 },
    { x: 0.544, w: 0.034, h: 0.38, kind: "slab", z: 0 },
    { x: 0.574, w: 0.04, h: 0.48, kind: "prudential", z: 2 },
    { x: 0.612, w: 0.036, h: 0.34, kind: "slab", z: 0 },
    { x: 0.638, w: 0.078, h: 0.8, kind: "hancock", z: 2 },
    { x: 0.712, w: 0.038, h: 0.42, kind: "slab", z: 1 },
    { x: 0.746, w: 0.046, h: 0.54, kind: "curve", z: 2 },
    { x: 0.79, w: 0.04, h: 0.36, kind: "slab", z: 0 },
    { x: 0.826, w: 0.052, h: 0.6, kind: "curve", z: 2 },
    { x: 0.876, w: 0.04, h: 0.4, kind: "setback", z: 1 },
    { x: 0.912, w: 0.046, h: 0.3, kind: "slab", z: 0 },
    { x: 0.954, w: 0.05, h: 0.24, kind: "low", z: 0 },
    { x: 0.0, w: 0.03, h: 0.14, kind: "low", z: 1 },
    { x: 0.15, w: 0.028, h: 0.2, kind: "low", z: 1 },
    { x: 0.292, w: 0.026, h: 0.24, kind: "low", z: 1 },
    { x: 0.47, w: 0.03, h: 0.22, kind: "low", z: 1 },
    { x: 0.69, w: 0.028, h: 0.2, kind: "low", z: 1 },
    { x: 0.86, w: 0.03, h: 0.18, kind: "low", z: 1 },
    { x: 0.048, w: 0.028, h: 0.3, kind: "slab", z: 1 },
    { x: 0.112, w: 0.03, h: 0.32, kind: "slab", z: 1 },
    { x: 0.186, w: 0.024, h: 0.36, kind: "slab", z: 1 },
    { x: 0.268, w: 0.022, h: 0.46, kind: "slab", z: 1 },
    { x: 0.332, w: 0.024, h: 0.44, kind: "slab", z: 1 },
    { x: 0.408, w: 0.022, h: 0.34, kind: "slab", z: 1 },
    { x: 0.486, w: 0.02, h: 0.4, kind: "slab", z: 1 },
    { x: 0.558, w: 0.024, h: 0.42, kind: "slab", z: 1 },
    { x: 0.624, w: 0.022, h: 0.38, kind: "slab", z: 1 },
    { x: 0.728, w: 0.024, h: 0.4, kind: "slab", z: 1 },
    { x: 0.812, w: 0.022, h: 0.34, kind: "slab", z: 1 },
    { x: 0.9, w: 0.026, h: 0.28, kind: "slab", z: 1 },
  ];

  const SKYLINE_DENSE = SKYLINE.concat([
    { x: 0.018, w: 0.024, h: 0.2, kind: "slab", z: 0 },
    { x: 0.118, w: 0.022, h: 0.24, kind: "slab", z: 0 },
    { x: 0.25, w: 0.02, h: 0.3, kind: "slab", z: 0 },
    { x: 0.4, w: 0.022, h: 0.28, kind: "setback", z: 0 },
    { x: 0.53, w: 0.02, h: 0.32, kind: "slab", z: 0 },
    { x: 0.63, w: 0.02, h: 0.26, kind: "slab", z: 0 },
    { x: 0.77, w: 0.022, h: 0.3, kind: "slab", z: 0 },
    { x: 0.9, w: 0.02, h: 0.22, kind: "slab", z: 0 },
    { x: 0.98, w: 0.03, h: 0.2, kind: "low", z: 1 },
  ]);

  const SKYLINE_LANDMARKS = [
    { x: 0.04, w: 0.08, h: 0.22, kind: "low", z: 0 },
    { x: 0.16, w: 0.1, h: 0.92, kind: "willis", z: 2 },
    { x: 0.3, w: 0.05, h: 0.34, kind: "slab", z: 1 },
    { x: 0.4, w: 0.07, h: 0.64, kind: "aon", z: 2 },
    { x: 0.5, w: 0.05, h: 0.4, kind: "prudential", z: 1 },
    { x: 0.6, w: 0.09, h: 0.78, kind: "hancock", z: 2 },
    { x: 0.74, w: 0.06, h: 0.36, kind: "curve", z: 1 },
    { x: 0.84, w: 0.08, h: 0.26, kind: "low", z: 0 },
  ];

  const SKYLINE_STYLES = [
    { sky: ["#070914", "#12182a"], fill: "#1a2234", stroke: "rgba(186, 202, 226, 0.22)", windows: null, lake: false, fog: false, moon: false, stars: 1, buildings: "base" },
    { sky: ["#070914", "#141a2c"], fill: "#101624", stroke: null, windows: "#ffd789", lake: false, fog: false, moon: false, stars: 1, buildings: "base" },
    { sky: ["#070914", "#101626"], fill: null, stroke: "rgba(244, 239, 230, 0.88)", windows: null, lake: false, fog: false, moon: false, stars: 0.7, buildings: "base" },
    { sky: ["#08070d", "#14110c"], fill: null, stroke: "rgba(232, 196, 122, 0.92)", windows: null, lake: false, fog: false, moon: false, stars: 0.45, buildings: "base" },
    { sky: ["#10182c", "#24324c"], fill: "#121a2c", stroke: null, windows: "#c9ddff", lake: false, fog: false, moon: false, stars: 0.35, buildings: "base" },
    { sky: ["#070914", "#10182a"], fill: "#0d1320", stroke: null, windows: "#ffd089", lake: true, fog: false, moon: false, stars: 1, buildings: "base" },
    { sky: ["#070914", "#151b2c"], fill: "#101622", stroke: null, windows: "#ffe0a3", lake: false, fog: true, moon: false, stars: 0.8, buildings: "base" },
    { sky: ["#060812", "#10182a"], fill: "#121a2b", stroke: "rgba(186, 202, 226, 0.16)", windows: "#ffd36a", lake: false, fog: false, moon: false, stars: 1, buildings: "landmarks" },
    { sky: ["#070914", "#13192b"], fill: "#0e1422", stroke: null, windows: "#ffcc7a", lake: false, fog: false, moon: false, stars: 0.85, buildings: "dense" },
    { sky: ["#050814", "#0d1528"], fill: "#0c1220", stroke: null, windows: "#d7e7ff", lake: true, fog: false, moon: true, stars: 1, buildings: "base" },
  ];

  const skylineStyle = 7;

  function skylineBuildings(style) {
    if (style.buildings === "dense") return SKYLINE_DENSE;
    if (style.buildings === "landmarks") return SKYLINE_LANDMARKS;
    return SKYLINE;
  }

  function litChance(seed) {
    const n = Math.sin(seed * 12.9898) * 43758.5453;
    return n - Math.floor(n);
  }

  function buildingBox(building, baseY, band) {
    const w = Math.max(7, building.w * window.innerWidth);
    const h = building.h * band;
    return {
      x: building.x * window.innerWidth,
      w,
      h,
      top: baseY - h,
      baseY,
    };
  }

  function traceBuilding(target, building, baseY, band) {
    const box = buildingBox(building, baseY, band);
    const { x, w, h, top } = box;
    target.beginPath();
    if (building.kind === "willis") {
      const inset = w * 0.12;
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * 0.16);
      target.lineTo(x + inset, top + h * 0.16);
      target.lineTo(x + inset, top);
      target.lineTo(x + w - inset, top);
      target.lineTo(x + w - inset, top + h * 0.16);
      target.lineTo(x + w, top + h * 0.16);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "hancock") {
      const taper = w * 0.07;
      target.moveTo(x, baseY);
      target.lineTo(x + taper, top);
      target.lineTo(x + w - taper, top);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "setback" || building.kind === "crown") {
      const inset = w * 0.18;
      const mid = building.kind === "crown" ? 0.22 : 0.28;
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * mid);
      target.lineTo(x + inset, top + h * mid);
      target.lineTo(x + inset, top + (building.kind === "crown" ? 0 : h * 0.08));
      target.lineTo(x + w - inset, top + (building.kind === "crown" ? 0 : h * 0.08));
      target.lineTo(x + w - inset, top + h * mid);
      target.lineTo(x + w, top + h * mid);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "prudential") {
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * 0.16);
      target.lineTo(x + w * 0.5, top);
      target.lineTo(x + w, top + h * 0.16);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "wacker") {
      const notch = w * 0.22;
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * 0.08);
      target.lineTo(x + notch, top + h * 0.08);
      target.lineTo(x + notch, top);
      target.lineTo(x + w - notch, top);
      target.lineTo(x + w - notch, top + h * 0.08);
      target.lineTo(x + w, top + h * 0.08);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "curve") {
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * 0.12);
      target.quadraticCurveTo(x + w * 0.5, top - h * 0.02, x + w, top + h * 0.12);
      target.lineTo(x + w, baseY);
    } else if (building.kind === "low") {
      target.moveTo(x, baseY);
      target.lineTo(x, top + h * 0.18);
      target.lineTo(x + w * 0.12, top);
      target.lineTo(x + w * 0.88, top);
      target.lineTo(x + w, top + h * 0.18);
      target.lineTo(x + w, baseY);
    } else {
      target.rect(x, top, w, h);
    }
    target.closePath();
  }

  function drawAntennas(target, building, baseY, band, color) {
    if (building.kind !== "willis" && building.kind !== "hancock") return;
    const box = buildingBox(building, baseY, band);
    const antennaH = band * (building.kind === "willis" ? 0.28 : 0.18);
    const antennaW = Math.max(1, window.innerWidth * 0.0008);
    const spots = building.kind === "willis" ? [0.34, 0.66] : [0.38, 0.62];
    target.fillStyle = color;
    spots.forEach((spot) => {
      const ax = box.x + box.w * spot;
      target.fillRect(ax - antennaW / 2, box.top - antennaH, antennaW, antennaH);
      target.beginPath();
      target.arc(ax, box.top - antennaH, Math.max(1.2, antennaW), 0, Math.PI * 2);
      target.fill();
    });
  }

  function drawHancockBraces(target, building, baseY, band, color) {
    if (building.kind !== "hancock" || !color) return;
    const box = buildingBox(building, baseY, band);
    const taper = box.w * 0.07;
    target.strokeStyle = color;
    target.lineWidth = 1;
    target.globalAlpha = 0.55;
    for (let i = 1; i <= 4; i += 1) {
      const t0 = i / 5;
      const t1 = (i + 1) / 5;
      const y0 = box.top + box.h * t0;
      const y1 = box.top + box.h * t1;
      const left0 = box.x + taper * (1 - t0);
      const right0 = box.x + box.w - taper * (1 - t0);
      const left1 = box.x + taper * (1 - t1);
      const right1 = box.x + box.w - taper * (1 - t1);
      target.beginPath();
      target.moveTo(left0, y0);
      target.lineTo(right1, y1);
      target.moveTo(right0, y0);
      target.lineTo(left1, y1);
      target.stroke();
    }
    target.globalAlpha = 1;
  }

  function drawWindows(target, building, baseY, band, color) {
    if (!color) return;
    const box = buildingBox(building, baseY, band);
    const cols = Math.max(2, Math.floor(box.w / 7));
    const rows = Math.max(3, Math.floor((box.h - 8) / 8));
    const gapX = box.w / (cols + 1);
    const gapY = (box.h - 10) / (rows + 1);
    const winW = Math.max(1.4, Math.min(2.4, box.w / 18));
    const winH = Math.max(1.8, Math.min(3.2, box.h / 40));
    target.save();
    traceBuilding(target, building, baseY, band);
    target.clip();
    target.fillStyle = color;
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        if (litChance(building.x * 90 + row * 11 + col * 5 + building.h * 20) < 0.38) continue;
        target.globalAlpha = 0.28 + litChance(building.w * 50 + row * 3 + col) * 0.62;
        target.fillRect(box.x + gapX * (col + 1) - winW / 2, box.top + 5 + gapY * (row + 1), winW, winH);
      }
    }
    target.restore();
    target.globalAlpha = 1;
  }

  function paintSkyline(target, style, baseY, band) {
    const buildings = skylineBuildings(style).slice().sort((a, b) => (a.z || 0) - (b.z || 0));
    buildings.forEach((building) => {
      const depth = building.z === 0 ? 0.7 : building.z === 1 ? 0.88 : 1;
      target.globalAlpha = depth;
      traceBuilding(target, building, baseY, band);
      if (style.fill) {
        target.fillStyle = style.fill;
        target.fill();
      }
      if (style.stroke) {
        target.strokeStyle = style.stroke;
        target.lineWidth = building.z === 2 ? 1.4 : 1.05;
        target.stroke();
      }
      if (building.kind === "willis" && style.fill) {
        const box = buildingBox(building, baseY, band);
        target.fillStyle = style.windows || "rgba(210, 230, 255, 0.7)";
        target.globalAlpha = 0.85;
        target.fillRect(box.x + box.w * 0.16, box.top + 2, box.w * 0.68, 2.2);
      }
      target.globalAlpha = depth;
      drawHancockBraces(target, building, baseY, band, style.stroke || style.windows || "rgba(190, 210, 235, 0.45)");
      drawAntennas(target, building, baseY, band, style.stroke || style.windows || "#d7e4f7");
      if (style.fill) drawWindows(target, building, baseY, band, style.windows);
      target.globalAlpha = 1;
    });
    if (style.fill) {
      target.fillStyle = style.windows || "rgba(186, 214, 255, 0.8)";
      for (let i = 0; i < 42; i += 1) {
        const lx = (i / 41) * window.innerWidth;
        target.globalAlpha = 0.35 + litChance(i * 4.2) * 0.5;
        target.fillRect(lx, baseY - 2, 2, 2);
      }
      target.globalAlpha = 1;
    }
  }

  function drawSkyline(target) {
    const style = SKYLINE_STYLES[skylineStyle - 1];
    const band = style.lake
      ? Math.min(window.innerHeight * 0.3, Math.max(170, window.innerWidth * 0.22))
      : Math.min(window.innerHeight * 0.46, Math.max(240, window.innerWidth * 0.3));
    const baseY = style.lake ? window.innerHeight * 0.8 : window.innerHeight;
    if (style.moon) {
      const mx = window.innerWidth * 0.82;
      const my = window.innerHeight * 0.16;
      const glow = target.createRadialGradient(mx, my, 8, mx, my, 70);
      glow.addColorStop(0, "rgba(244, 239, 230, 0.28)");
      glow.addColorStop(1, "rgba(244, 239, 230, 0)");
      target.fillStyle = glow;
      target.beginPath();
      target.arc(mx, my, 70, 0, Math.PI * 2);
      target.fill();
      target.fillStyle = "#f3efe4";
      target.beginPath();
      target.arc(mx, my, 16, 0, Math.PI * 2);
      target.fill();
    }
    paintSkyline(target, style, baseY, band);
    if (style.lake) {
      target.save();
      target.beginPath();
      target.rect(0, baseY, window.innerWidth, window.innerHeight - baseY);
      target.clip();
      target.translate(0, baseY);
      target.scale(1, -0.38);
      target.translate(0, -baseY);
      target.globalAlpha = 0.34;
      paintSkyline(target, style, baseY, band);
      target.restore();
      const water = target.createLinearGradient(0, baseY, 0, window.innerHeight);
      water.addColorStop(0, "rgba(8, 14, 28, 0.15)");
      water.addColorStop(1, "rgba(5, 8, 18, 0.92)");
      target.fillStyle = water;
      target.fillRect(0, baseY, window.innerWidth, window.innerHeight - baseY);
    }
    if (style.fog) {
      const fog = target.createLinearGradient(0, window.innerHeight * 0.62, 0, window.innerHeight);
      fog.addColorStop(0, "rgba(18, 24, 40, 0)");
      fog.addColorStop(0.55, "rgba(28, 34, 52, 0.28)");
      fog.addColorStop(1, "rgba(16, 20, 34, 0.72)");
      target.fillStyle = fog;
      target.fillRect(0, window.innerHeight * 0.62, window.innerWidth, window.innerHeight * 0.38);
    }
  }

  function paintSky(target) {
    const style = SKYLINE_STYLES[skylineStyle - 1];
    const sky = target.createLinearGradient(0, 0, 0, window.innerHeight);
    sky.addColorStop(0, style.sky[0]);
    sky.addColorStop(1, style.sky[1]);
    target.fillStyle = sky;
    target.fillRect(0, 0, window.innerWidth, window.innerHeight);
    target.fillStyle = "#e7eefc";
    for (const star of stars) {
      target.globalAlpha = star.a * style.stars;
      target.beginPath();
      target.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      target.fill();
    }
    target.globalAlpha = 1;
    drawSkyline(target);
  }

  function paintCachedSky() {
    if (skyDirty) {
      paintSky(skyCacheCtx);
      skyDirty = false;
    }
    ctx.drawImage(skyCache, 0, 0, window.innerWidth, window.innerHeight);
  }

  function spawnSpark(x, y, angle, speed, color, options = {}) {
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - (options.lift || 0),
      life: options.life || 1,
      decay: options.decay || 0.0064,
      size: options.size || 2,
      color,
      prevX: x,
      prevY: y,
      gravity: options.gravity ?? 0.055,
      drag: options.drag || 0.98,
      glow: options.glow || 1,
      twinkle: Math.random() * Math.PI * 2,
      spin: options.spin || 0,
      strobe: Boolean(options.strobe),
      burstOnEnd: options.burstOnEnd || 0,
      apexY: options.apexY,
      comet: Boolean(options.comet),
      palette: options.palette || null,
      smoke: Boolean(options.smoke),
      shape: Boolean(options.shape),
    });
  }

  function flashAt(x, y, size, color) {
    flashes.push({ x, y, life: 0.9, size, ring: 10, color });
  }

  function later(ms, fn) {
    pending.push({ at: performance.now() + ms, fn });
  }

  function burstPeony(x, y, power, palette, count) {
    flashAt(x, y, 168 * power, palette[0]);
    for (let i = 0; i < count; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const shell = 0.55 + Math.random() * 0.45;
      const speed = (4.2 + Math.random() * 7.6) * power * shell;
      spawnSpark(x, y, angle, speed, Math.random() < 0.18 ? "#fff6df" : palette[i % palette.length], {
        life: 1.05,
        decay: 0.008 + Math.random() * 0.003,
        size: 1.8 + Math.random() * 1.6,
        gravity: 0.042 + Math.random() * 0.03,
        drag: 0.976,
        lift: 0.15,
        glow: 1.25,
        trailMax: 4,
      });
    }

    for (let i = 0; i < 6; i += 1) {
      spawnSpark(x, y, Math.random() * Math.PI * 2, (1.1 + Math.random() * 2.8) * power, palette[Math.floor(Math.random() * palette.length)], {
        life: 0.9,
        decay: 0.012,
        size: 1.3 + Math.random() * 0.8,
        gravity: 0.07,
        drag: 0.984,
        glow: 0.9,
        trailMax: 3,
      });
    }
  }

  function liftSpeed(distance, frames, gravity, drag) {
    let lo = 3;
    let hi = 34;
    for (let step = 0; step < 14; step += 1) {
      const mid = (lo + hi) / 2;
      let vy = -mid;
      let traveled = 0;
      for (let frame = 0; frame < frames; frame += 1) {
        vy = vy * drag + gravity;
        traveled -= vy;
      }
      if (traveled < distance) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  function trimParticles(cap) {
    if (particles.length <= cap) return;
    let overflow = particles.length - cap;
    const drop = (keep) => {
      for (let i = 0; i < particles.length && overflow > 0; ) {
        if (keep(particles[i])) {
          i += 1;
        } else {
          particles.splice(i, 1);
          overflow -= 1;
        }
      }
    };
    drop((particle) => particle.comet || particle.shape);
    drop((particle) => particle.comet);
  }

  let resumeMusic = () => {};
  let fireworkCtx = null;
  let fireworkBus = null;
  let noiseClip = null;

  function fireworkAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!fireworkCtx) {
      fireworkCtx = new AudioCtx();
      fireworkBus = fireworkCtx.createGain();
      fireworkBus.gain.value = compactView ? 1.05 : 0.72;
      const compressor = fireworkCtx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 16;
      compressor.ratio.value = 3.4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.16;
      fireworkBus.connect(compressor);
      compressor.connect(fireworkCtx.destination);
    }
    if (fireworkCtx.state === "suspended") fireworkCtx.resume().catch(() => {});
    return fireworkCtx;
  }

  function noiseBuffer(ctx) {
    if (noiseClip && noiseClip.sampleRate === ctx.sampleRate) return noiseClip;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2.4), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    noiseClip = buffer;
    return buffer;
  }

  function stereoOut(ctx, x) {
    const panner = ctx.createStereoPanner();
    const width = Math.max(1, window.innerWidth);
    panner.pan.value = Math.max(-0.8, Math.min(0.8, (x / width) * 2 - 1));
    panner.connect(fireworkBus);
    return panner;
  }

  function playNoise(ctx, dest, options) {
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = options.type || "bandpass";
    filter.frequency.value = options.freq;
    filter.Q.value = options.q || 0.9;
    const gain = ctx.createGain();
    const now = ctx.currentTime + (options.delay || 0);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(options.volume, now + (options.attack || 0.01));
    gain.gain.exponentialRampToValueAtTime(0.0001, now + options.duration);
    if (options.sweepTo) {
      filter.frequency.setValueAtTime(options.freq, now);
      filter.frequency.exponentialRampToValueAtTime(options.sweepTo, now + options.duration);
    }
    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start(now);
    source.stop(now + options.duration + 0.03);
  }

  function withFireworkAudio(play) {
    if (reducedMotion || !pageVisible) return;
    const ctx = fireworkAudio();
    if (!ctx) return;
    if (ctx.state === "running") {
      play(ctx);
      return;
    }
    const queuedAt = performance.now();
    ctx.resume().then(() => {
      if (ctx.state !== "running") return;
      if (performance.now() - queuedAt > 180) return;
      play(ctx);
    }).catch(() => {});
  }

  function playLaunchSound(x) {
    withFireworkAudio((ctx) => {
      const dest = stereoOut(ctx, x);
      playNoise(ctx, dest, {
        type: "bandpass",
        freq: 420,
        sweepTo: 1680,
        q: 1.4,
        volume: 0.22,
        attack: 0.08,
        duration: 1.55,
      });
      playNoise(ctx, dest, {
        type: "highpass",
        freq: 2400,
        q: 0.7,
        volume: 0.06,
        attack: 0.12,
        duration: 1.35,
      });
    });
  }

  function playBurstSound(x, power) {
    withFireworkAudio((ctx) => {
      const dest = stereoOut(ctx, x);
      const boom = ctx.createOscillator();
      const boomGain = ctx.createGain();
      const now = ctx.currentTime;
      const level = 0.28 + power * 0.12;
      boom.type = "sine";
      boom.frequency.setValueAtTime(92 + Math.random() * 18, now);
      boom.frequency.exponentialRampToValueAtTime(38, now + 0.38);
      boomGain.gain.setValueAtTime(level, now);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
      boom.connect(boomGain);
      boomGain.connect(dest);
      boom.start(now);
      boom.stop(now + 0.5);

      playNoise(ctx, dest, {
        type: "lowpass",
        freq: 220,
        q: 0.6,
        volume: 0.34 * power,
        attack: 0.004,
        duration: 0.42,
      });
      playNoise(ctx, dest, {
        type: "bandpass",
        freq: 1800 + Math.random() * 700,
        q: 1.1,
        volume: 0.2 * power,
        attack: 0.002,
        duration: 0.16,
      });

      const crackles = compactView ? 2 : 3;
      for (let i = 0; i < crackles; i += 1) {
        playNoise(ctx, dest, {
          type: "bandpass",
          freq: 2200 + Math.random() * 2800,
          q: 2.4,
          volume: 0.05 + Math.random() * 0.05,
          attack: 0.002,
          delay: 0.08 + Math.random() * 0.55,
          duration: 0.03 + Math.random() * 0.04,
        });
      }
    });
  }

  function launchComet(x, apexY, shape, quick) {
    const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
    const startY = window.innerHeight + 14;
    const distance = Math.max(220, startY - apexY);
    const frames = quick ? 54 + Math.random() * 8 : 108 + Math.random() * 22;
    const gravity = 0.092;
    const drag = 0.995;
    const speed = liftSpeed(distance, frames, gravity, drag);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.11;
    const launchY = window.innerHeight - 4;
    flashAt(x, launchY, 38, "#ffd089");
    playLaunchSound(x);
    for (let i = 0; i < 4; i += 1) {
      spawnSpark(x, launchY, -Math.PI / 2 + (Math.random() - 0.5) * 1.5, 1.4 + Math.random() * 4.2, i % 3 === 0 ? "#fff4d2" : "#ffb24a", {
        life: 0.38,
        decay: 0.032,
        size: 0.9 + Math.random() * 0.7,
        gravity: 0.09,
        drag: 0.96,
        trailMax: 3,
      });
    }
    spawnSpark(x, startY, angle, speed, "#fff6df", {
      life: 4.6,
      decay: 0.0006,
      size: 1.5,
      gravity,
      drag,
      glow: 1.15,
      trailMax: 16,
      burstOnEnd: shape || 1,
      apexY,
      comet: true,
      palette,
    });
    startLoop();
  }

  function openingShow() {
    if (showStarted) return;
    if (reducedMotion) {
      showStarted = true;
      return;
    }
    if (!pageVisible) return;
    showStarted = true;
    let delay = 260;
    const launches = compactView ? 3 : 4;
    for (let i = 0; i < launches; i += 1) {
      later(delay, () => {
        const x = window.innerWidth * (0.14 + Math.random() * 0.72);
        const apexY = window.innerHeight * (0.14 + Math.random() * 0.28);
        launchComet(x, apexY);
      });
      delay += 240 + Math.random() * 220;
    }
    startLoop();
  }

  const shapeTrail = [];
  let shapeWait = 0;
  let shapeCoolUntil = 0;
  let shapeShowUntil = 0;
  let circleGrace = false;

  function shapeBounds(points) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      if (point.x < minX) minX = point.x;
      if (point.y < minY) minY = point.y;
      if (point.x > maxX) maxX = point.x;
      if (point.y > maxY) maxY = point.y;
    }
    return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
  }

  function shapeCenter(points) {
    let x = 0;
    let y = 0;
    for (let i = 0; i < points.length; i += 1) {
      x += points[i].x;
      y += points[i].y;
    }
    return { x: x / points.length, y: y / points.length };
  }

  function shapePathLength(points) {
    let length = 0;
    for (let i = 1; i < points.length; i += 1) {
      length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    }
    return length;
  }

  function resampleShape(points, count) {
    if (points.length < 2) return points.slice();
    const step = shapePathLength(points) / (count - 1);
    const sampled = [{ x: points[0].x, y: points[0].y }];
    let carried = 0;
    let index = 1;
    let prev = points[0];
    while (sampled.length < count && index < points.length) {
      const next = points[index];
      const span = Math.hypot(next.x - prev.x, next.y - prev.y);
      if (carried + span >= step && span > 0) {
        const t = (step - carried) / span;
        prev = { x: prev.x + (next.x - prev.x) * t, y: prev.y + (next.y - prev.y) * t };
        sampled.push(prev);
        carried = 0;
      } else {
        carried += span;
        prev = next;
        index += 1;
      }
    }
    while (sampled.length < count) sampled.push({ x: points[points.length - 1].x, y: points[points.length - 1].y });
    return sampled;
  }

  function normalizeShape(points) {
    const center = shapeCenter(points);
    let scale = 0;
    const centered = points.map((point) => {
      const x = point.x - center.x;
      const y = point.y - center.y;
      scale = Math.max(scale, Math.hypot(x, y));
      return { x, y };
    });
    scale = scale || 1;
    return centered.map((point) => ({ x: point.x / scale, y: point.y / scale }));
  }

  function rotateShape(points, angle) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    return points.map((point) => ({
      x: point.x * cos - point.y * sin,
      y: point.x * sin + point.y * cos,
    }));
  }

  function shapeChamfer(points, template) {
    const nearest = (from, to) => {
      let total = 0;
      for (let i = 0; i < from.length; i += 1) {
        let best = Infinity;
        for (let j = 0; j < to.length; j += 1) {
          const dist = Math.hypot(from[i].x - to[j].x, from[i].y - to[j].y);
          if (dist < best) best = dist;
        }
        total += best;
      }
      return total / from.length;
    };
    return (nearest(points, template) + nearest(template, points)) / 2;
  }

  function heartTemplate(count) {
    const raw = [];
    for (let i = 0; i < count; i += 1) {
      const t = (i / count) * Math.PI * 2;
      raw.push({
        x: 16 * Math.sin(t) ** 3,
        y: -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)),
      });
    }
    return normalizeShape(raw);
  }

  function starTemplate(count) {
    const corners = [];
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? 1 : 0.42;
      corners.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    const path = [];
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      for (let step = 0; step < 4; step += 1) {
        const t = step / 4;
        path.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return normalizeShape(resampleShape(path.concat(path[0]), count));
  }

  function circleTemplate(count) {
    const raw = [];
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      raw.push({ x: Math.cos(angle), y: Math.sin(angle) });
    }
    return raw;
  }

  function triangleTemplate(count) {
    const corners = [
      { x: 0, y: -1 },
      { x: 0.866, y: 0.5 },
      { x: -0.866, y: 0.5 },
    ];
    const path = [];
    for (let i = 0; i < corners.length; i += 1) {
      const a = corners[i];
      const b = corners[(i + 1) % corners.length];
      for (let step = 0; step < 8; step += 1) {
        const t = step / 8;
        path.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      }
    }
    return normalizeShape(resampleShape(path.concat(path[0]), count));
  }

  function bestChamfer(points, template, turns) {
    let best = Infinity;
    for (let i = 0; i < turns.length; i += 1) {
      best = Math.min(best, shapeChamfer(rotateShape(points, turns[i]), template));
    }
    return best;
  }

  function circleStats(points) {
    const center = shapeCenter(points);
    const radii = points.map((point) => Math.hypot(point.x - center.x, point.y - center.y));
    const mean = radii.reduce((sum, radius) => sum + radius, 0) / radii.length;
    const variance = radii.reduce((sum, radius) => sum + (radius - mean) ** 2, 0) / radii.length;
    const angles = points
      .map((point) => Math.atan2(point.y - center.y, point.x - center.x))
      .sort((a, b) => a - b);
    let gap = angles[0] + Math.PI * 2 - angles[angles.length - 1];
    for (let i = 1; i < angles.length; i += 1) gap = Math.max(gap, angles[i] - angles[i - 1]);
    const box = shapeBounds(points);
    return { center, mean, cv: mean ? Math.sqrt(variance) / mean : 1, gap, aspect: box.w / Math.max(1, box.h) };
  }

  function starPeaks(points) {
    const center = shapeCenter(points);
    const bins = new Array(20).fill(0);
    for (let i = 0; i < points.length; i += 1) {
      const angle = Math.atan2(points[i].y - center.y, points[i].x - center.x);
      const index = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * bins.length) % bins.length;
      const radius = Math.hypot(points[i].x - center.x, points[i].y - center.y);
      if (radius > bins[index]) bins[index] = radius;
    }
    for (let i = 0; i < bins.length; i += 1) {
      if (bins[i]) continue;
      let prev = i;
      let next = i;
      while (!bins[prev]) prev = (prev + bins.length - 1) % bins.length;
      while (!bins[next]) next = (next + 1) % bins.length;
      bins[i] = (bins[prev] + bins[next]) / 2;
    }
    const mean = bins.reduce((sum, radius) => sum + radius, 0) / bins.length;
    let peaks = 0;
    let max = 0;
    let min = Infinity;
    for (let i = 0; i < bins.length; i += 1) {
      const radius = bins[i];
      max = Math.max(max, radius);
      min = Math.min(min, radius);
      const prev = bins[(i + bins.length - 1) % bins.length];
      const next = bins[(i + 1) % bins.length];
      if (radius > prev && radius >= next && radius > mean * 1.06) peaks += 1;
    }
    return { peaks, spread: min ? max / min : 1 };
  }

  function looksLikeHeart(points, box) {
    let tip = points[0];
    for (let i = 1; i < points.length; i += 1) {
      if (points[i].y > tip.y) tip = points[i];
    }
    const mid = box.minX + box.w / 2;
    if (Math.abs(tip.x - mid) > box.w * 0.34) return false;
    const top = points.filter((point) => point.y < box.minY + box.h * 0.46);
    if (top.length < 3) return false;
    const left = top.filter((point) => point.x < mid - box.w * 0.16);
    const right = top.filter((point) => point.x > mid + box.w * 0.16);
    const cleft = top.filter((point) => Math.abs(point.x - mid) <= box.w * 0.14);
    if (!left.length || !right.length || !cleft.length) return false;
    const lobeY = Math.min(...left.map((point) => point.y), ...right.map((point) => point.y));
    const cleftY = Math.max(...cleft.map((point) => point.y));
    return cleftY > lobeY + box.h * 0.06;
  }

  function recognizeSmiley(points) {
    if (points.length < 8) return false;
    const star = starPeaks(points);
    if (star.peaks >= 4 && star.spread > 1.35) return false;
    const stats = circleStats(points);
    const face = points.filter((point) => Math.hypot(point.x - stats.center.x, point.y - stats.center.y) > stats.mean * 0.72);
    if (face.length < 5) return false;
    const faceStats = circleStats(face);
    if (faceStats.cv > 0.24 || faceStats.gap > 1.7 || faceStats.aspect < 0.68 || faceStats.aspect > 1.42) return false;
    const inside = points.filter((point) => Math.hypot(point.x - faceStats.center.x, point.y - faceStats.center.y) < faceStats.mean * 0.7);
    const eyes = inside.filter((point) => point.y < faceStats.center.y + faceStats.mean * 0.06);
    const mouth = inside.filter((point) => point.y > faceStats.center.y + faceStats.mean * 0.12);
    if (eyes.length < 2 || mouth.length < 2) return false;
    const eyeSpan = Math.max(...eyes.map((point) => point.x)) - Math.min(...eyes.map((point) => point.x));
    return eyeSpan > faceStats.mean * 0.28;
  }

  function recognizeShape(points) {
    if (points.length < 5) return "";
    const box = shapeBounds(points);
    const span = Math.min(box.w, box.h);
    const spawnDist = compactView ? SPAWN_DIST_MOBILE : SPAWN_DIST;
    if (span < Math.max(150, spawnDist * 1.7)) return "";
    if (recognizeSmiley(points)) return "smiley";

    const closed = points.concat(
      Math.hypot(points[0].x - points[points.length - 1].x, points[0].y - points[points.length - 1].y) < span * 0.45
        ? [points[0]]
        : []
    );
    const diagonal = Math.hypot(box.w, box.h) || 1;
    if (shapePathLength(closed) < diagonal * 1.35) return "";

    const sample = normalizeShape(resampleShape(closed, 28));
    const upright = [-0.45, -0.22, 0, 0.22, 0.45];
    const turned = [];
    for (let i = 0; i < 12; i += 1) turned.push((i * Math.PI) / 6);
    const heartScore = bestChamfer(sample, heartTemplate(28), upright);
    const starScore = bestChamfer(sample, starTemplate(28), turned);
    const triangleScore = bestChamfer(sample, triangleTemplate(28), turned);
    const circleScore = shapeChamfer(sample, circleTemplate(28));
    const circle = circleStats(points);
    const star = starPeaks(points);

    if (points.length >= 7 && star.peaks >= 4 && star.peaks <= 6 && star.spread > 1.28 && starScore < 0.34 && starScore + 0.04 < circleScore) {
      return "star";
    }
    if (heartScore < 0.24 && heartScore + 0.05 < circleScore && heartScore < starScore && (heartScore < 0.16 || looksLikeHeart(points, box))) {
      return "heart";
    }
    if (
      triangleScore < 0.26 &&
      triangleScore + 0.03 < circleScore &&
      triangleScore < heartScore &&
      triangleScore < starScore + 0.03 &&
      star.peaks >= 2 &&
      star.peaks <= 4 &&
      star.spread > 1.16
    ) {
      return "triangle";
    }
    if (circle.cv < 0.22 && circle.gap < 1.55 && circle.aspect > 0.7 && circle.aspect < 1.38 && circleScore < 0.28) return "circle";
    return "";
  }

  function noteShapeSpawn(x, y) {
    const now = performance.now();
    if (shapeTrail.length && now - shapeTrail[shapeTrail.length - 1].t > 1700) shapeTrail.length = 0;
    shapeTrail.push({ x, y, t: now });
    if (shapeTrail.length > 56) shapeTrail.shift();
    circleGrace = false;
    window.clearTimeout(shapeWait);
    shapeWait = 0;
  }

  function launchShapeShow(shape) {
    if (reducedMotion || !pageVisible) return;
    shapeShowUntil = performance.now() + 6800;
    const launches = compactView ? 3 : 4;
    let delay = 0;
    for (let i = 0; i < launches; i += 1) {
      later(delay, () => {
        const x = window.innerWidth * (0.2 + (i + 0.5) * (0.6 / launches) + (Math.random() - 0.5) * 0.04);
        const apexY = window.innerHeight * (0.16 + Math.random() * 0.12);
        launchComet(x, apexY, shape, true);
      });
      delay += 140 + Math.random() * 80;
    }
    startLoop();
  }

  function checkShapeTrail() {
    shapeWait = 0;
    if (performance.now() < shapeCoolUntil) {
      shapeTrail.length = 0;
      circleGrace = false;
      return;
    }
    const shape = recognizeShape(shapeTrail);
    if (shape === "circle" && !circleGrace) {
      circleGrace = true;
      shapeWait = window.setTimeout(checkShapeTrail, 420);
      return;
    }
    shapeTrail.length = 0;
    circleGrace = false;
    if (!shape) return;
    shapeCoolUntil = performance.now() + 4800;
    launchShapeShow(shape);
  }

  function scheduleShapeCheck() {
    window.clearTimeout(shapeWait);
    shapeWait = window.setTimeout(checkShapeTrail, 120);
  }

  function shapePalette(shape) {
    if (shape === "heart") return ["#ff7aa2", "#ffb3c7", "#ffd0dc", "#ff5d8f", "#ffe3ea"];
    if (shape === "star") return ["#ffd36a", "#ffe9a8", "#fff4d2", "#ffb347", "#ffffff"];
    if (shape === "smiley") return ["#ffd36a", "#ffe08a", "#fff6df", "#ffb347", "#ffffff"];
    if (shape === "triangle") return ["#7dffc1", "#c8ffe6", "#ffffff", "#8dffb0", "#e7fff4"];
    return ["#7ec8ff", "#b7e0ff", "#ffe9a8", "#e8f6ff", "#ffffff"];
  }

  function shapeOutline(shape, count) {
    if (shape === "heart") return heartTemplate(count);
    if (shape === "star") return starTemplate(count);
    if (shape === "circle") return circleTemplate(count);
    if (shape === "triangle") return triangleTemplate(count);
    const points = circleTemplate(Math.round(count * 0.62));
    points.push({ x: -0.34, y: -0.28 }, { x: -0.28, y: -0.34 }, { x: 0.34, y: -0.28 }, { x: 0.28, y: -0.34 });
    const smile = Math.max(6, count - points.length);
    for (let i = 0; i < smile; i += 1) {
      const t = i / (smile - 1);
      const angle = Math.PI * (0.18 + t * 0.64);
      points.push({ x: Math.cos(angle) * 0.46, y: 0.16 + Math.sin(angle) * 0.34 });
    }
    return points;
  }

  function burstShaped(x, y, shape, palette) {
    const colors = palette || shapePalette(shape);
    const points = shapeOutline(shape, compactView ? 38 : 54);
    const reach = (compactView ? 7.6 : 9.4) * (shape === "smiley" ? 1.06 : 1);
    flashAt(x, y, compactView ? 128 : 164, colors[0]);
    playBurstSound(x, 1.35);
    for (let i = 0; i < points.length; i += 1) {
      const point = points[i];
      const dist = Math.hypot(point.x, point.y) || 0.2;
      spawnSpark(x, y, Math.atan2(point.y, point.x), dist * reach, colors[i % colors.length], {
        life: 1.55,
        decay: 0.0046,
        size: 2.45,
        gravity: 0.008,
        drag: 0.989,
        glow: 1.25,
        shape: true,
      });
    }
    startLoop();
  }

  function burstWillow(x, y, power, palette) {
    flashAt(x, y, 120 * power, "#d4a017");
    for (let i = 0; i < 52; i += 1) {
      const angle = (Math.PI * 2 * i) / 52 + (Math.random() - 0.5) * 0.25;
      const speed = (2.6 + Math.random() * 4.4) * power;
      spawnSpark(x, y, angle, speed, i % 3 === 0 ? "#f0c56a" : "#d4a017", {
        life: 1.35,
        decay: 0.0042,
        size: 2.1,
        gravity: 0.12,
        drag: 0.986,
        lift: 0.8,
        glow: 1,
        trailMax: 18,
      });
    }
  }

  function burstRing(x, y, power, palette) {
    flashAt(x, y, 110 * power, palette[0]);
    const speed = 7.4 * power;
    for (let i = 0; i < 64; i += 1) {
      const angle = (Math.PI * 2 * i) / 64;
      spawnSpark(x, y, angle, speed, palette[i % palette.length], {
        life: 1,
        decay: 0.01,
        size: 2.3,
        gravity: 0.018,
        drag: 0.978,
        glow: 1.15,
        trailMax: 4,
      });
    }
  }

  function burstMum(x, y, power, palette) {
    flashAt(x, y, 130 * power, palette[1]);
    for (let i = 0; i < 108; i += 1) {
      const angle = (Math.PI * 2 * i) / 108 + (Math.random() - 0.5) * 0.08;
      const speed = (4.2 + Math.random() * 7.4) * power;
      spawnSpark(x, y, angle, speed, palette[i % palette.length], {
        life: 1.15,
        decay: 0.0062,
        size: 1.55,
        gravity: 0.04,
        drag: 0.982,
        lift: 0.2,
        glow: 0.9,
        trailMax: 11,
      });
    }
  }

  function burstPalm(x, y, power, palette) {
    flashAt(x, y, 100 * power, palette[0]);
    for (let frond = 0; frond < 8; frond += 1) {
      const base = -Math.PI / 2 + (frond - 3.5) * 0.34;
      for (let k = 0; k < 8; k += 1) {
        const angle = base + (Math.random() - 0.5) * 0.08;
        const speed = (3.2 + k * 0.85) * power;
        spawnSpark(x, y, angle, speed, palette[frond % palette.length], {
          life: 1.25,
          decay: 0.0054,
          size: 3.1,
          gravity: 0.1,
          drag: 0.98,
          lift: 0.3,
          glow: 1.2,
          trailMax: 14,
        });
      }
    }
  }

  function burstCrackle(x, y, power, palette) {
    burstPeony(x, y, power * 0.85, palette, 42);
    for (let i = 0; i < 5; i += 1) {
      const delay = 140 + i * 55;
      later(delay, () => {
        const angle = Math.random() * Math.PI * 2;
        const dist = 36 + Math.random() * 54;
        const px = x + Math.cos(angle) * dist;
        const py = y + Math.sin(angle) * dist;
        flashAt(px, py, 78, palette[i % palette.length]);
        for (let s = 0; s < 22; s += 1) {
          spawnSpark(px, py, Math.random() * Math.PI * 2, 2.4 + Math.random() * 5.2, palette[s % palette.length], {
            life: 1,
            decay: 0.01,
            size: 2.6,
            gravity: 0.05,
            drag: 0.965,
            trailMax: 5,
          });
        }
      });
    }
  }

  function burstComet(x, y, power, palette) {
    flashAt(x, y, 70 * power, palette[0]);
    spawnSpark(x, y, -Math.PI / 2 + (Math.random() - 0.5) * 0.16, 10.2 * power, palette[0], {
      life: 1.15,
      decay: 0.02,
      size: 6.4,
      gravity: 0.07,
      drag: 0.993,
      glow: 1.8,
      trailMax: 24,
      burstOnEnd: 1,
    });
    for (let i = 0; i < 6; i += 1) {
      spawnSpark(x, y, -Math.PI / 2 + (Math.random() - 0.5) * 0.35, (7.2 + Math.random() * 2) * power, palette[(i % 3) + 1] || palette[0], {
        life: 0.7,
        decay: 0.03,
        size: 2.4,
        gravity: 0.06,
        drag: 0.99,
        trailMax: 10,
      });
    }
  }

  function burstSpiral(x, y, power, palette) {
    flashAt(x, y, 120 * power, palette[2]);
    for (let arm = 0; arm < 4; arm += 1) {
      for (let i = 0; i < 16; i += 1) {
        const angle = (arm * Math.PI) / 2 + i * 0.16;
        const speed = (2.4 + i * 0.38) * power;
        spawnSpark(x, y, angle, speed, palette[arm % palette.length], {
          life: 1.15,
          decay: 0.007,
          size: 2.2,
          gravity: 0.03,
          drag: 0.984,
          spin: 0.07,
          trailMax: 10,
        });
      }
    }
  }

  function burstStar(x, y, power, palette) {
    flashAt(x, y, 100 * power, palette[0]);
    const points = [];
    for (let i = 0; i < 10; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const radius = i % 2 === 0 ? 1 : 0.42;
      points.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    }
    for (let i = 0; i < points.length; i += 1) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      for (let step = 0; step < 7; step += 1) {
        const t = step / 7;
        const px = a.x + (b.x - a.x) * t;
        const py = a.y + (b.y - a.y) * t;
        const dist = Math.hypot(px, py) || 1;
        spawnSpark(x, y, Math.atan2(py, px), dist * 8.2 * power, palette[i % palette.length], {
          life: 1.05,
          decay: 0.009,
          size: 2.2,
          gravity: 0.012,
          drag: 0.99,
          trailMax: 5,
        });
      }
    }
  }

  function burstStrobe(x, y, power, palette) {
    flashAt(x, y, 90 * power, palette[3] || palette[0]);
    for (let i = 0; i < 46; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.4 + Math.random() * 4.6) * power;
      spawnSpark(x, y, angle, speed, palette[i % palette.length], {
        life: 1.4,
        decay: 0.005,
        size: 2.6,
        gravity: 0.045,
        drag: 0.988,
        lift: 0.5,
        strobe: true,
        trailMax: 2,
      });
    }
  }

  function burst(x, y, options = {}) {
    if (reducedMotion) return;
    const power = options.power || 1.35;
    const room = Math.max(8, particleCap() - particles.length);
    const count = Math.min(options.count || burstCap(), burstCap(), room);
    const palette = options.palette || PALETTES[Math.floor(Math.random() * PALETTES.length)];
    burstPeony(x, y, power, palette, count);
    playBurstSound(x, power);
    trimParticles(particleCap());
    startLoop();
  }

  function finale() {
    burst(window.innerWidth * 0.5, window.innerHeight * 0.28, { count: 42, power: 1.45 });
  }

  function startLoop() {
    if (running || !pageVisible) return;
    running = true;
    lastFrame = 0;
    requestAnimationFrame(frame);
  }

  function frame(now) {
    if (!pageVisible) {
      running = false;
      return;
    }
    if (lastFrame && now - lastFrame < 15.5) {
      requestAnimationFrame(frame);
      return;
    }
    const started = performance.now();
    lastFrame = now;
    const lite = drawCost > 12 || particles.length > particleCap() * 0.85;
    burstCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    burstCtx.globalCompositeOperation = "lighter";

    for (let i = pending.length - 1; i >= 0; i -= 1) {
      if (now < pending[i].at) continue;
      const job = pending.splice(i, 1)[0];
      job.fn();
    }

    for (let i = flashes.length - 1; i >= 0; i -= 1) {
      const flash = flashes[i];
      flash.life -= 0.034;
      if (flash.life <= 0) {
        flashes.splice(i, 1);
        continue;
      }
      const radius = flash.size * (1.2 - flash.life * 0.4);
      const glow = burstCtx.createRadialGradient(flash.x, flash.y, 0, flash.x, flash.y, radius);
      glow.addColorStop(0, "rgba(255, 244, 214, 0.95)");
      glow.addColorStop(0.28, "rgba(255, 196, 110, 0.38)");
      glow.addColorStop(1, "rgba(255, 160, 70, 0)");
      burstCtx.globalAlpha = Math.min(1, flash.life + 0.15);
      burstCtx.fillStyle = glow;
      burstCtx.beginPath();
      burstCtx.arc(flash.x, flash.y, radius, 0, Math.PI * 2);
      burstCtx.fill();
    }

    const shed = !lite && particles.length < particleCap() - 8;
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.prevX = p.x;
      p.prevY = p.y;
      p.vx *= p.drag;
      p.vy = p.vy * p.drag + p.gravity;
      if (p.comet) p.vx += (Math.random() - 0.5) * 0.045;
      p.x += p.vx;
      p.y += p.vy;
      p.life -= p.decay;
      p.twinkle += 0.35;

      if (p.comet) {
        if (shed && Math.random() < (shapeShowUntil > now ? 0.08 : compactView ? 0.18 : 0.28)) {
          spawnSpark(
            p.x + (Math.random() - 0.5) * 2.4,
            p.y + 2 + Math.random() * 6,
            Math.PI / 2 + (Math.random() - 0.5) * 0.85,
            0.18 + Math.random() * 1.05,
            Math.random() < 0.35 ? "#fff8e8" : "#ffd089",
            {
              life: 0.45,
              decay: 0.02,
              size: 1.1,
              gravity: 0.045,
              drag: 0.986,
              glow: 1,
            }
          );
        }
        if (p.y - p.apexY < 90) p.vy *= 0.985;
      }

      const reachedApex = p.comet && (p.y <= p.apexY || p.vy >= -0.45);
      if (p.life <= 0 || reachedApex) {
        const endX = p.x;
        const endY = p.y;
        const endBurst = p.burstOnEnd;
        const endPalette = p.palette;
        particles.splice(i, 1);
        if (endBurst === 1) burst(endX, endY, { power: 1.3, count: burstCap(), palette: endPalette });
        else if (endBurst) burstShaped(endX, endY, endBurst, endPalette);
        continue;
      }

      const flicker = p.life < 0.38 ? 0.55 + Math.sin(p.twinkle) * 0.45 : 1;

      if (p.comet) {
        burstCtx.globalAlpha = 0.7;
        burstCtx.strokeStyle = "#ffbf62";
        burstCtx.lineWidth = 2.2;
        burstCtx.lineCap = "round";
        burstCtx.beginPath();
        burstCtx.moveTo(p.prevX, p.prevY);
        burstCtx.lineTo(p.x, p.y);
        burstCtx.stroke();
        burstCtx.globalAlpha = 0.35;
        burstCtx.fillStyle = "#ffb24a";
        burstCtx.beginPath();
        burstCtx.arc(p.x, p.y, 5, 0, Math.PI * 2);
        burstCtx.fill();
        burstCtx.globalAlpha = 1;
        burstCtx.fillStyle = "#fffdf8";
        burstCtx.beginPath();
        burstCtx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
        burstCtx.fill();
        continue;
      }

      if (!lite) {
        burstCtx.strokeStyle = p.color;
        burstCtx.globalAlpha = Math.min(0.75, p.life * 0.7 * flicker);
        burstCtx.lineWidth = Math.max(1.1, p.size * 0.85);
        burstCtx.beginPath();
        burstCtx.moveTo(p.prevX, p.prevY);
        burstCtx.lineTo(p.x, p.y);
        burstCtx.stroke();
      }

      const head = Math.max(1.4, p.size * p.life);
      burstCtx.globalAlpha = Math.min(1, (p.life + 0.12) * flicker);
      burstCtx.fillStyle = p.color;
      burstCtx.fillRect(p.x - head, p.y - head, head * 2, head * 2);
    }

    trimParticles(particleCap());
    burstCtx.globalAlpha = 1;
    burstCtx.globalCompositeOperation = "source-over";
    drawCost = drawCost * 0.8 + (performance.now() - started) * 0.2;

    if (particles.length || flashes.length || pending.length) {
      requestAnimationFrame(frame);
    } else {
      running = false;
      burstCtx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  function layoutMemory(card, photo, x, y) {
    const pad = compactView ? 8 : 10;
    const maxW = compactView
      ? Math.min(window.innerWidth * 0.46, 184)
      : Math.min(window.innerWidth * 0.54, 280);
    const maxH = compactView
      ? Math.min(window.innerHeight * 0.31, 240)
      : Math.min(window.innerHeight * 0.4, 340);
    const scale = Math.min(maxW / photo.w, maxH / photo.h, 1);
    const imgW = Math.round(photo.w * scale);
    const imgH = Math.round(photo.h * scale);
    const cardW = imgW + pad * 2;
    const cardH = imgH + pad * 2;
    const rot = Number((Math.random() * 10 - 5).toFixed(2));
    const radians = Math.abs(rot) * Math.PI / 180;
    const halfW = Math.abs(Math.cos(radians)) * (cardW / 2) + Math.abs(Math.sin(radians)) * (cardH / 2);
    const halfH = Math.abs(Math.sin(radians)) * (cardW / 2) + Math.abs(Math.cos(radians)) * (cardH / 2);
    const edgeRight = compactView ? 30 : 18;
    const edgeTop = compactView ? 34 : 22;
    const edge = 10;
    const minX = edge + halfW;
    const maxX = window.innerWidth - edgeRight - halfW;
    const minY = edgeTop + halfH;
    const maxY = window.innerHeight - edge - halfH;
    const cx = Math.min(Math.max(x, minX), Math.max(minX, maxX));
    const cy = Math.min(Math.max(y, minY), Math.max(minY, maxY));
    const img = card.querySelector("img");

    card.style.width = `${cardW}px`;
    card.style.height = `${cardH}px`;
    if (img) {
      img.width = imgW;
      img.height = imgH;
    }
    card.style.setProperty("--x", `${cx}px`);
    card.style.setProperty("--y", `${cy}px`);
    card.style.setProperty("--rot", `${rot}deg`);
    card.dataset.cx = String(cx);
    card.dataset.cy = String(cy);
    card.style.setProperty("--scale", "1");
  }

  function retireCard(card, immediate) {
    if (!card || card.classList.contains("is-out")) return;
    card.classList.remove("is-in", "is-hold", "is-rest");
    card.classList.add("is-out");
    window.setTimeout(() => {
      const img = card.querySelector("img");
      if (img) img.removeAttribute("src");
      card.remove();
    }, immediate ? 80 : 300);
  }

  function retireAllMemories() {
    [...memoriesEl.querySelectorAll(".memory")].forEach((item) => retireCard(item));
    document.body.classList.remove("has-memory");
  }

  function scheduleHold() {
    window.clearTimeout(holdTimer);
    if (holdPaused || viewerOpen) return;
    holdTimer = window.setTimeout(retireAllMemories, HOLD_MS);
  }

  function openViewer(card) {
    const img = card.querySelector("img");
    if (!img) return;
    viewerOpen = true;
    holdPaused = true;
    window.clearTimeout(holdTimer);
    viewerImage.src = card.dataset.full || img.currentSrc || img.src;
    viewerImage.alt = img.alt || "Fullscreen photo";
    viewerEl.hidden = false;
    viewerClose.focus();
  }

  function closeViewer() {
    if (!viewerOpen) return;
    viewerOpen = false;
    viewerEl.hidden = true;
    viewerImage.removeAttribute("src");
    holdPaused = false;
    if (memoriesEl.querySelector(".memory:not(.is-out)")) scheduleHold();
  }

  function raiseMemory(card) {
    if (!card || card.classList.contains("is-out")) return;
    if (!card.dataset.z) card.dataset.z = card.style.zIndex || "1";
    card.style.zIndex = "1000";
  }

  function lowerMemory(card) {
    if (!card || viewerOpen) return;
    if (card.matches(":hover") || card.contains(document.activeElement)) return;
    if (card.dataset.z) card.style.zIndex = card.dataset.z;
  }

  function bringNewestToFront() {
    const cards = [...memoriesEl.querySelectorAll(".memory")].filter(
      (card) => !card.classList.contains("is-out"),
    );
    cards.forEach((card, index) => {
      const z = String(index + 1);
      card.dataset.z = z;
      card.style.zIndex = z;
    });
    stackOrder = cards.length;
  }

  function restOlderCards(except) {
    const cards = [...memoriesEl.querySelectorAll(".memory")].filter(
      (card) => card !== except && !card.classList.contains("is-out"),
    );
    cards.forEach((card, index) => {
      const age = cards.length - index;
      if (age >= MAX_VISIBLE) {
        retireCard(card);
        return;
      }
      card.classList.remove("is-in", "is-hold");
      card.classList.add("is-rest");
      const depth = cards.length - index;
      const scale = Math.max(0.62, 1 - depth * 0.08);
      card.style.setProperty("--scale", scale.toFixed(3));
      card.style.opacity = "1";
    });
  }

  function updateHint() {
    hintEl.textContent = cycleComplete ? "Tap to begin again" : "Drag anywhere to reveal memories of 2026";
  }

  function reveal(x, y, options = {}) {
    if (!photos.length) return;

    const { photo } = takePhoto();
    preloadUpcoming();
    document.body.classList.add("has-memory");

    burst(x, y, {
      count: revealed % 10 === 0 ? 42 : 34,
      power: revealed % 10 === 0 ? 1.5 : 1.35,
    });

    restOlderCards();

    const card = document.createElement("figure");
    card.className = "memory";
    stackOrder += 1;
    card.style.zIndex = String(stackOrder);
    card.dataset.full = photo.src;
    const img = document.createElement("img");
    img.alt = "";
    img.decoding = "async";
    img.src = displaySrc(photo);
    img.addEventListener("error", () => {
      if (img.src.indexOf("/sm/") !== -1) img.src = photo.src;
    }, { once: true });
    const expand = document.createElement("button");
    expand.className = "memory-expand";
    expand.type = "button";
    expand.setAttribute("aria-label", "View photo fullscreen");
    expand.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5"/></svg>';
    expand.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openViewer(card);
    });
    card.appendChild(img);
    card.appendChild(expand);
    card.addEventListener("pointerenter", () => raiseMemory(card));
    card.addEventListener("pointerleave", () => lowerMemory(card));
    card.addEventListener("focusin", () => raiseMemory(card));
    card.addEventListener("focusout", () => {
      window.setTimeout(() => lowerMemory(card), 0);
    });
    memoriesEl.appendChild(card);

    layoutMemory(card, photo, x, y);
    bringNewestToFront();
    card.classList.add("is-in");
    window.setTimeout(() => {
      if (!card.classList.contains("is-out") && !card.classList.contains("is-rest")) {
        card.classList.remove("is-in");
        card.classList.add("is-hold");
      }
    }, reducedMotion ? 20 : ENTER_MS);

    scheduleHold();

    if (revealed === photos.length) {
      cycleComplete = true;
      finale();
      announceEl.textContent = "All memories from the year have been shown.";
    } else {
      announceEl.textContent = `Memory ${revealed} of ${photos.length}`;
    }
    updateHint();
  }

  function onPointerDown(event) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (viewerOpen) return;
    if (event.target instanceof Element && event.target.closest(".memory-expand, .viewer")) return;
    event.preventDefault();
    pointer = {
      id: event.pointerId,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    document.body.classList.add("is-dragging");
    try {
      event.target.setPointerCapture(event.pointerId);
    } catch (error) {
      // Capture is optional; dragging still works if the pointer stays on the page.
    }
    reveal(event.clientX, event.clientY);
    noteShapeSpawn(event.clientX, event.clientY);
  }

  function onPointerMove(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = event.clientX - pointer.lastX;
    const dy = event.clientY - pointer.lastY;
    const spawnDist = compactView ? SPAWN_DIST_MOBILE : SPAWN_DIST;
    if (dx * dx + dy * dy < spawnDist * spawnDist) return;
    pointer.lastX = event.clientX;
    pointer.lastY = event.clientY;
    reveal(event.clientX, event.clientY);
    noteShapeSpawn(event.clientX, event.clientY);
  }

  function onPointerUp(event) {
    if (!pointer || pointer.id !== event.pointerId) return;
    pointer = null;
    document.body.classList.remove("is-dragging");
    scheduleShapeCheck();
  }

  function onKeyDown(event) {
    if (viewerOpen) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeViewer();
      }
      return;
    }
    if (event.target instanceof Element && event.target.closest("button")) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    reveal(window.innerWidth / 2, window.innerHeight / 2);
  }

  function startMusic() {
    const music = document.getElementById("bg-music");
    if (!music) return;
    const startAt = 92;
    let started = false;
    let cueApplied = false;

    music.playsInline = true;
    music.setAttribute("playsinline", "");
    if (!music.getAttribute("src")) music.src = "dynamite.mp3";

    const applyCue = () => {
      if (music.readyState < 1 || cueApplied) return;
      if (music.currentTime < startAt - 0.5) {
        try {
          music.currentTime = startAt;
        } catch (error) {
          return;
        }
      }
      cueApplied = true;
    };

    const playFromCue = () => {
      if (!pageVisible) return;
      applyCue();
      const attempt = music.play();
      if (attempt && typeof attempt.then === "function") {
        attempt
          .then(() => {
            started = true;
            applyCue();
          })
          .catch(() => {});
      }
    };

    resumeMusic = playFromCue;
    music.addEventListener("loadedmetadata", () => {
      applyCue();
      if (started || !music.paused) playFromCue();
    });
    music.addEventListener("playing", () => {
      started = true;
      applyCue();
    });
    playFromCue();

    const unlock = () => {
      if (!pageVisible) return;
      fireworkAudio();
      if (!music.paused && started && cueApplied) return;
      playFromCue();
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("touchend", unlock);
    window.addEventListener("keydown", unlock);
  }

  async function init() {
    resizeCanvas();
    paintCachedSky();
    openingShow();
    startMusic();

    const response = await fetch("photos.json");
    photos = await response.json();
    refillBag();
    preloadUpcoming();
    updateHint();

    const pauseBackground = () => {
      pageVisible = false;
      running = false;
      const music = document.getElementById("bg-music");
      if (fireworkCtx && fireworkCtx.state === "running") fireworkCtx.suspend().catch(() => {});
      if (music && !music.paused) {
        musicShouldResume = true;
        music.pause();
      }
    };
    const resumeForeground = () => {
      if (document.hidden) return;
      pageVisible = true;
      paintCachedSky();
      openingShow();
      const music = document.getElementById("bg-music");
      if (music && (musicShouldResume || music.paused)) {
        musicShouldResume = false;
        resumeMusic();
      }
      if (particles.length || flashes.length || pending.length) startLoop();
    };
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseBackground();
      else resumeForeground();
    });
    window.addEventListener("pagehide", pauseBackground);
    window.addEventListener("pageshow", resumeForeground);
    let resizeTimer = 0;
    const scheduleResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resizeCanvas, 140);
    };
    window.addEventListener("resize", scheduleResize);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", scheduleResize);
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    stage.addEventListener("dragstart", (event) => event.preventDefault());
    hintEl.addEventListener("click", (event) => {
      if (event.detail !== 0 || viewerOpen) return;
      reveal(window.innerWidth / 2, window.innerHeight / 2);
    });
    viewerClose.addEventListener("click", closeViewer);
    viewerEl.addEventListener("click", (event) => {
      if (event.target === viewerClose || viewerClose.contains(event.target)) return;
      closeViewer();
    });
    memoriesEl.addEventListener("pointerover", (event) => {
      if (!(event.target instanceof Element) || !event.target.closest(".memory")) return;
      holdPaused = true;
      window.clearTimeout(holdTimer);
    });
    memoriesEl.addEventListener("pointerout", (event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && memoriesEl.contains(next)) return;
      if (viewerOpen) return;
      holdPaused = false;
      if (memoriesEl.querySelector(".memory:not(.is-out)")) scheduleHold();
    });
  }

  init().catch(() => {
    hintEl.textContent = "Photos could not be loaded.";
  });
})();
