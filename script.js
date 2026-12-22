const tabs = document.querySelectorAll(".folder-tab");
const searchBox = document.getElementById("searchBox");
const searchToggle = document.getElementById("searchToggle");
const searchInput = document.getElementById("searchInput");
const sections = document.querySelectorAll(".searchable");



(() => {
  const canvas = document.getElementById("logo-scatter-canvas");
  const overlay = document.getElementById("loading-screen");
  if (!canvas || !overlay) return;

  const navEntry = performance.getEntriesByType?.("navigation")?.[0];
  const isReload = navEntry?.type === "reload";
  const hasSeenMainLoader = sessionStorage.getItem("cxrdla_main_loader_seen") === "1";

  // Play main spinning-logo loader ONLY on initial open or explicit refresh
  if (hasSeenMainLoader && !isReload) {
    overlay.classList.add("hidden");
    return;
  }
  sessionStorage.setItem("cxrdla_main_loader_seen", "1");

  const ctx = canvas.getContext("2d");
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let centerX = vw / 2;
  let centerY = vh / 2;

  function resizeCanvas() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    centerX = vw / 2;
    centerY = vh / 2;
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${vh}px`;
  }
  resizeCanvas();

  const BG_COLOR = "#ffe8e8";
  const DOT_COLOR = "#dc3765";

  const scatterInDuration = 1050;
  const holdBeforeSpin = 220;
  const spinDuration = 950;
  const outroDuration = 950;

  const logoImg = new Image();
  logoImg.src = "images/logo.png";

  let pageLoaded = false;
  let startTime = null;
  let settledAt = null;
  let spinFinishedAt = null;

  let dots = [];
  let bgTiles = [];
  let logoDrawRect = { x: 0, y: 0, w: 240, h: 240 };

  function isLogoPixel(r, g, b, a) {
    const isBrightBg = r > 225 && g > 225 && b > 225;
    return a > 90 && !isBrightBg;
  }

  function buildBgPixelGrid() {
    const tileSize = 28;
    const cols = Math.ceil(vw / tileSize);
    const rows = Math.ceil(vh / tileSize);
    const tiles = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileSize;
        const y = r * tileSize;
        const dx = (x + tileSize / 2 - centerX) / (vw * 0.5);
        const dy = (y + tileSize / 2 - centerY) / (vh * 0.5);
        const distNorm = Math.min(Math.hypot(dx, dy) / 1.4, 1);

        tiles.push({
          x,
          y,
          size: tileSize,
          delay: (1 - distNorm) * 0.35 + Math.random() * 0.3
        });
      }
    }
    bgTiles = tiles;
  }

  // Traces a circle when small, and gently opens into petals as bloomT goes 0 -> 1
  function traceBloomingFlowerPath(ctx, x, y, baseRadius, bloomRadius, bloomT, rotation, petals) {
    if (bloomT <= 0.04) {
      ctx.moveTo(x + baseRadius, y);
      ctx.arc(x, y, baseRadius, 0, Math.PI * 2);
      return;
    }

    const r = baseRadius + (bloomRadius - baseRadius) * bloomT;
    const petalSpread = bloomT * 0.56;
    const petalDist = r * petalSpread;
    const petalRadius = r * (1 - petalSpread * 0.5);
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);

    for (let p = 0; p < petals; p++) {
      const angle = (p * Math.PI * 2) / petals;
      const lx = Math.cos(angle) * petalDist;
      const ly = Math.sin(angle) * petalDist;
      const px = x + lx * cosR - ly * sinR;
      const py = y + lx * sinR + ly * cosR;

      ctx.moveTo(px + petalRadius, py);
      ctx.arc(px, py, petalRadius, 0, Math.PI * 2);
    }

    if (bloomT > 0.4) {
      const centerT = (bloomT - 0.4) / 0.6;
      const centerRadius = r * 0.22 * centerT;
      if (centerRadius > 0.25) {
        ctx.moveTo(x + centerRadius, y);
        ctx.arc(x, y, centerRadius, 0, Math.PI * 2);
      }
    }
  }

  function buildDotsFromActualLogo() {
    const res = 320;
    const offscreen = document.createElement("canvas");
    offscreen.width = res;
    offscreen.height = res;
    const octx = offscreen.getContext("2d");
    octx.drawImage(logoImg, 0, 0, res, res);

    const { data } = octx.getImageData(0, 0, res, res);

    let minX = res, minY = res, maxX = 0, maxY = 0;
    for (let y = 0; y < res; y++) {
      for (let x = 0; x < res; x++) {
        const idx = (y * res + x) * 4;
        if (isLogoPixel(data[idx], data[idx + 1], data[idx + 2], data[idx + 3])) {
          if (x < minX) minX = x;
          if (y < minY) minY = y;
          if (x > maxX) maxX = x;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) {
      minX = 40; minY = 40; maxX = res - 40; maxY = res - 40;
    }

    const boxW = maxX - minX;
    const boxH = maxY - minY;
    const targetSpan = Math.min(236, Math.round(Math.min(vw, vh) * 0.52));
    const scale = targetSpan / Math.max(boxW, boxH);

    const drawW = boxW * scale;
    const drawH = boxH * scale;
    const drawX = centerX - drawW / 2;
    const drawY = centerY - drawH / 2;
    logoDrawRect = { x: drawX, y: drawY, w: drawW, h: drawH };

    const step = 5;
    const inset = 2;
    const sampled = [];
    let count = 0;

    for (let y = minY + inset; y <= maxY - inset; y += step) {
      for (let x = minX + inset; x <= maxX - inset; x += step) {
        const idx = (y * res + x) * 4;
        if (isLogoPixel(data[idx], data[idx + 1], data[idx + 2], data[idx + 3])) {
          const tx = drawX + (x - minX) * scale;
          const ty = drawY + (y - minY) * scale;

          const inAngle = Math.random() * Math.PI * 2;
          const inSpread = 55 + Math.random() * 120;

          const outAngle = Math.atan2(ty - centerY, tx - centerX) + (Math.random() - 0.5) * 0.9;
          const outSpread = 140 + Math.random() * Math.max(vw, vh) * 0.45;

          // Only every 14th particle blooms into a flower on disperse to keep outro silky smooth
          const isFlower = count % 14 === 0;
          count++;

          sampled.push({
            tx,
            ty,
            sx: centerX + Math.cos(inAngle) * inSpread,
            sy: centerY + Math.sin(inAngle) * inSpread,
            ex: tx + Math.cos(outAngle) * outSpread,
            ey: ty + Math.sin(outAngle) * outSpread,
            delay: Math.random() * 0.22,
            outDelay: Math.random() * 0.25,
            radius: 1.15,
            isFlower,
            bloomRadius: isFlower ? 6.5 + Math.random() * 2.5 : 1.15,
            petals: Math.random() < 0.75 ? 5 : 6,
            rotation: Math.random() * Math.PI * 2,
            spinSpeed: (Math.random() - 0.5) * 1.6
          });
        }
      }
    }

    dots = sampled;
  }

  buildBgPixelGrid();
  requestAnimationFrame(render);

  logoImg.addEventListener("load", () => {
    buildDotsFromActualLogo();
  });

  window.addEventListener("load", () => {
    pageLoaded = true;
  });

  function easeOutQuart(t) {
    return 1 - Math.pow(1 - t, 4);
  }

  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }

  function easeInCubic(t) {
    return t * t * t;
  }

  function render(now) {
    if (!startTime) startTime = now;
    const elapsed = now - startTime;

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vw, vh);

    const rawIn = Math.min(elapsed / scatterInDuration, 1);
    if (rawIn >= 1 && settledAt === null) {
      settledAt = now;
    }

    let spinAngle = 0;
    if (settledAt !== null) {
      const sinceSettled = now - settledAt;
      if (sinceSettled > holdBeforeSpin) {
        const spinT = Math.min((sinceSettled - holdBeforeSpin) / spinDuration, 1);
        spinAngle = easeInOutCubic(spinT) * Math.PI * 2;
        if (spinT >= 1 && pageLoaded && spinFinishedAt === null) {
          spinFinishedAt = now;
        }
      }
    }

    const outroProgress =
      spinFinishedAt !== null ? Math.min((now - spinFinishedAt) / outroDuration, 1) : 0;

    ctx.fillStyle = BG_COLOR;
    if (outroProgress === 0) {
      ctx.fillRect(0, 0, vw, vh);
    } else {
      for (let i = 0; i < bgTiles.length; i++) {
        const tile = bgTiles[i];
        const localT = Math.max(0, Math.min((outroProgress - tile.delay) / (1 - tile.delay), 1));
        const shrink = 1 - easeInCubic(localT);
        if (shrink > 0.02) {
          const s = tile.size * shrink;
          const pad = (tile.size - s) / 2;
          ctx.fillRect(tile.x + pad, tile.y + pad, s + 0.5, s + 0.5);
        }
      }
    }

    ctx.translate(centerX, centerY);
    ctx.rotate(spinAngle);
    ctx.translate(-centerX, -centerY);

    const revealStart = 0.65;
    let logoAlpha = 0;
    if (outroProgress === 0) {
      if (rawIn > revealStart) {
        logoAlpha = Math.min((rawIn - revealStart) / (1 - revealStart), 1);
      }
    } else {
      logoAlpha = Math.max(0, 1 - outroProgress * 3.5);
    }

    const dotAlpha =
      outroProgress === 0
        ? Math.max(0, 1 - logoAlpha)
        : Math.min(1, outroProgress * 3.5) * (1 - easeInCubic(outroProgress));

    if (dotAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = dotAlpha;
      ctx.fillStyle = DOT_COLOR;
      ctx.beginPath();

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        let x, y;
        let bloomT = 0;
        let rot = d.rotation;

        if (outroProgress === 0) {
          const localT = Math.max(0, Math.min((rawIn - d.delay) / (1 - d.delay), 1));
          const eased = easeOutQuart(localT);
          x = d.sx + (d.tx - d.sx) * eased;
          y = d.sy + (d.ty - d.sy) * eased;
        } else {
          const localOut = Math.max(0, Math.min((outroProgress - d.outDelay) / (1 - d.outDelay), 1));
          const easedOut = easeInCubic(localOut);
          x = d.tx + (d.ex - d.tx) * easedOut;
          y = d.ty + (d.ey - d.ty) * easedOut;
          if (d.isFlower) {
            bloomT = Math.min(1, localOut * 1.15);
            rot = d.rotation + easedOut * d.spinSpeed;
          }
        }

        traceBloomingFlowerPath(
          ctx,
          x,
          y,
          d.radius,
          d.bloomRadius,
          bloomT,
          rot,
          d.petals
        );
      }

      ctx.fill("evenodd");
      ctx.restore();
    }

    if (logoAlpha > 0.01 && logoImg.complete && logoImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = logoAlpha;
      ctx.drawImage(
        logoImg,
        logoDrawRect.x,
        logoDrawRect.y,
        logoDrawRect.w,
        logoDrawRect.h
      );
      ctx.restore();
    }

    ctx.restore();

    if (outroProgress >= 1) {
      overlay.classList.add("hidden");
      return;
    }

    requestAnimationFrame(render);
  }
})();

(() => {
  const veil = document.getElementById("tab-veil");
  const navLinks = document.querySelectorAll(".folder-tab, .continue-btn, .view-more-link");
  if (!veil) return;

  const VEIL_PHASE_KEY = "cxrdla_tab_veil_phase";
  const VEIL_SNAP_KEY = "cxrdla_tab_veil_snap";
  const BG_COLOR = "#ffe8e8";
  const DOT_COLOR = "#dc3765";

  const scatterInDuration = 650;
  const holdBeforeNavigate = 200;
  const disperseOutroDuration = 950;

  let animFrameId = null;
  let activeCanvas = null;
  let hideTimeoutId = null;

  function clearArrivalSnapshot() {
    document.documentElement.classList.remove("veil-arriving");
    document.documentElement.style.background = "";
    const snapEl = document.getElementById("veil-snap");
    if (snapEl) snapEl.remove();
    try {
      sessionStorage.removeItem(VEIL_SNAP_KEY);
    } catch (e) {}
  }

  function clearTransition() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (hideTimeoutId) {
      clearTimeout(hideTimeoutId);
      hideTimeoutId = null;
    }
    veil.innerHTML = "";
    activeCanvas = null;
  }

  function hideVeil() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
    if (hideTimeoutId) {
      clearTimeout(hideTimeoutId);
      hideTimeoutId = null;
    }

    veil.classList.remove("active");
    clearArrivalSnapshot();

    veil.style.transition = "opacity 0.28s ease-out";
    veil.style.opacity = "0";

    hideTimeoutId = setTimeout(() => {
      veil.innerHTML = "";
      activeCanvas = null;
      veil.style.transition = "";
      veil.style.background = "";
      veil.style.display = "";
      hideTimeoutId = null;
    }, 290);
  }

  function isLogoPixel(r, g, b, a) {
    const isBrightBg = r > 225 && g > 225 && b > 225;
    return a > 90 && !isBrightBg;
  }

  function easeOutQuart(t) {
    return 1 - Math.pow(1 - t, 4);
  }

  function easeInCubic(t) {
    return t * t * t;
  }

  function buildBgPixelGrid(vw, vh, centerX, centerY) {
    const tileSize = 28;
    const cols = Math.ceil(vw / tileSize);
    const rows = Math.ceil(vh / tileSize);
    const tiles = [];

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * tileSize;
        const y = r * tileSize;
        const dx = (x + tileSize / 2 - centerX) / (vw * 0.5);
        const dy = (y + tileSize / 2 - centerY) / (vh * 0.5);
        const distNorm = Math.min(Math.hypot(dx, dy) / 1.4, 1);

        tiles.push({
          x,
          y,
          size: tileSize,
          delay: (1 - distNorm) * 0.35 + Math.random() * 0.3
        });
      }
    }
    return tiles;
  }

  function traceBloomingFlowerPath(ctx, x, y, baseRadius, bloomRadius, bloomT, rotation, petals) {
    if (bloomT <= 0.04) {
      ctx.moveTo(x + baseRadius, y);
      ctx.arc(x, y, baseRadius, 0, Math.PI * 2);
      return;
    }

    const r = baseRadius + (bloomRadius - baseRadius) * bloomT;
    const petalSpread = bloomT * 0.56;
    const petalDist = r * petalSpread;
    const petalRadius = r * (1 - petalSpread * 0.5);
    const cosR = Math.cos(rotation);
    const sinR = Math.sin(rotation);

    for (let p = 0; p < petals; p++) {
      const angle = (p * Math.PI * 2) / petals;
      const lx = Math.cos(angle) * petalDist;
      const ly = Math.sin(angle) * petalDist;
      const px = x + lx * cosR - ly * sinR;
      const py = y + lx * sinR + ly * cosR;

      ctx.moveTo(px + petalRadius, py);
      ctx.arc(px, py, petalRadius, 0, Math.PI * 2);
    }

    if (bloomT > 0.4) {
      const centerT = (bloomT - 0.4) / 0.6;
      const centerRadius = r * 0.22 * centerT;
      if (centerRadius > 0.25) {
        ctx.moveTo(x + centerRadius, y);
        ctx.arc(x, y, centerRadius, 0, Math.PI * 2);
      }
    }
  }

  function buildSceneData(logoImg, vw, vh) {
    const centerX = vw / 2;
    const centerY = vh / 2;
    const bgTiles = buildBgPixelGrid(vw, vh, centerX, centerY);

    let logoDrawRect = { x: centerX - 118, y: centerY - 118, w: 236, h: 236 };
    let logoSrcRect = null; // cropped area of the original image
    const dots = [];

    if (logoImg.complete && logoImg.naturalWidth > 0) {
      const res = 320;
      const offscreen = document.createElement("canvas");
      offscreen.width = res;
      offscreen.height = res;
      const octx = offscreen.getContext("2d");
      octx.drawImage(logoImg, 0, 0, res, res);

      const { data } = octx.getImageData(0, 0, res, res);

      let minX = res, minY = res, maxX = 0, maxY = 0;
      for (let y = 0; y < res; y++) {
        for (let x = 0; x < res; x++) {
          const idx = (y * res + x) * 4;
          if (isLogoPixel(data[idx], data[idx + 1], data[idx + 2], data[idx + 3])) {
            if (x < minX) minX = x;
            if (y < minY) minY = y;
            if (x > maxX) maxX = x;
            if (y > maxY) maxY = y;
          }
        }
      }

      if (maxX <= minX || maxY <= minY) {
        minX = 40; minY = 40; maxX = res - 40; maxY = res - 40;
      }

      const boxW = maxX - minX;
      const boxH = maxY - minY;
      const targetSpan = 236;
      const scale = targetSpan / Math.max(boxW, boxH);

      const drawW = boxW * scale;
      const drawH = boxH * scale;
      const drawX = centerX - drawW / 2;
      const drawY = centerY - drawH / 2;
      logoDrawRect = { x: drawX, y: drawY, w: drawW, h: drawH };

      // Crop the real image to the same box the dots were sampled from
      logoSrcRect = {
        sx: (minX / res) * logoImg.naturalWidth,
        sy: (minY / res) * logoImg.naturalHeight,
        sw: (boxW / res) * logoImg.naturalWidth,
        sh: (boxH / res) * logoImg.naturalHeight
      };

      const step = 5;
      const inset = 2;
      let count = 0;

      for (let y = minY + inset; y <= maxY - inset; y += step) {
        for (let x = minX + inset; x <= maxX - inset; x += step) {
          const idx = (y * res + x) * 4;
          if (isLogoPixel(data[idx], data[idx + 1], data[idx + 2], data[idx + 3])) {
            const tx = drawX + (x - minX) * scale;
            const ty = drawY + (y - minY) * scale;

            const inAngle = Math.random() * Math.PI * 2;
            const inSpread = 55 + Math.random() * 120;

            const outAngle = Math.atan2(ty - centerY, tx - centerX) + (Math.random() - 0.5) * 0.9;
            const outSpread = 140 + Math.random() * Math.max(vw, vh) * 0.45;

            const isFlower = count % 14 === 0;
            count++;

            dots.push({
              tx,
              ty,
              sx: centerX + Math.cos(inAngle) * inSpread,
              sy: centerY + Math.sin(inAngle) * inSpread,
              ex: tx + Math.cos(outAngle) * outSpread,
              ey: ty + Math.sin(outAngle) * outSpread,
              delay: Math.random() * 0.22,
              outDelay: Math.random() * 0.25,
              radius: 1.15,
              isFlower,
              bloomRadius: isFlower ? 6.5 + Math.random() * 2.5 : 1.15,
              petals: Math.random() < 0.75 ? 5 : 6,
              rotation: Math.random() * Math.PI * 2,
              spinSpeed: (Math.random() - 0.5) * 1.6
            });
          }
        }
      }
    }

    return { bgTiles, logoDrawRect, logoSrcRect, dots };
  }

  function createCanvas(vw, vh, dpr) {
    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    canvas.style.pointerEvents = "none";
    canvas.width = vw * dpr;
    canvas.height = vh * dpr;
    veil.appendChild(canvas);
    activeCanvas = canvas;
    return canvas.getContext("2d");
  }

  function drawLogo(ctx, logoImg, scene) {
    const r = scene.logoDrawRect;
    const s = scene.logoSrcRect;
    if (s) {
      ctx.drawImage(logoImg, s.sx, s.sy, s.sw, s.sh, r.x, r.y, r.w, r.h);
    } else {
      ctx.drawImage(logoImg, r.x, r.y, r.w, r.h);
    }
  }

  function drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, rawIn, outroProgress) {
    const { bgTiles, dots } = scene;

    ctx.fillStyle = BG_COLOR;
    if (outroProgress === 0) {
      for (let i = 0; i < bgTiles.length; i++) {
        const tile = bgTiles[i];
        const localIn = Math.max(0, Math.min((rawIn - tile.delay * 0.65) / (1 - tile.delay * 0.65), 1));
        const grow = easeOutQuart(localIn);
        if (grow > 0.02) {
          const s = tile.size * grow;
          const pad = (tile.size - s) / 2;
          ctx.fillRect(tile.x + pad, tile.y + pad, s + 0.5, s + 0.5);
        }
      }
    } else {
      for (let i = 0; i < bgTiles.length; i++) {
        const tile = bgTiles[i];
        const localT = Math.max(0, Math.min((outroProgress - tile.delay) / (1 - tile.delay), 1));
        const shrink = 1 - easeInCubic(localT);
        if (shrink > 0.02) {
          const s = tile.size * shrink;
          const pad = (tile.size - s) / 2;
          ctx.fillRect(tile.x + pad, tile.y + pad, s + 0.5, s + 0.5);
        }
      }
    }

    const revealStart = 0.65;
    let logoAlpha = 0;
    if (outroProgress === 0) {
      if (rawIn > revealStart) {
        logoAlpha = Math.min((rawIn - revealStart) / (1 - revealStart), 1);
      }
    } else {
      logoAlpha = Math.max(0, 1 - outroProgress * 3.5);
    }

    const dotAlpha =
      outroProgress === 0
        ? Math.max(0, 1 - logoAlpha)
        : Math.min(1, outroProgress * 3.5) * (1 - easeInCubic(outroProgress));

    if (dotAlpha > 0.01 && dots.length > 0) {
      ctx.save();
      ctx.globalAlpha = dotAlpha;
      ctx.fillStyle = DOT_COLOR;
      ctx.beginPath();

      for (let i = 0; i < dots.length; i++) {
        const d = dots[i];
        let x, y;
        let bloomT = 0;
        let rot = d.rotation;

        if (outroProgress === 0) {
          const localT = Math.max(0, Math.min((rawIn - d.delay) / (1 - d.delay), 1));
          const eased = easeOutQuart(localT);
          x = d.sx + (d.tx - d.sx) * eased;
          y = d.sy + (d.ty - d.sy) * eased;
        } else {
          const localOut = Math.max(0, Math.min((outroProgress - d.outDelay) / (1 - d.outDelay), 1));
          const easedOut = easeInCubic(localOut);
          x = d.tx + (d.ex - d.tx) * easedOut;
          y = d.ty + (d.ey - d.ty) * easedOut;
          if (d.isFlower) {
            bloomT = Math.min(1, localOut * 1.15);
            rot = d.rotation + easedOut * d.spinSpeed;
          }
        }

        traceBloomingFlowerPath(
          ctx,
          x,
          y,
          d.radius,
          d.bloomRadius,
          bloomT,
          rot,
          d.petals
        );
      }

      ctx.fill("evenodd");
      ctx.restore();
    }

    if (logoAlpha > 0.01 && logoImg.complete && logoImg.naturalWidth > 0) {
      ctx.save();
      ctx.globalAlpha = logoAlpha;
      drawLogo(ctx, logoImg, scene);
      ctx.restore();
    }
  }

  function runOutroOnly(logoImg, onDone) {
    clearTransition();
    veil.classList.add("active");
    veil.style.transition = "none";
    veil.style.opacity = "1";
    veil.style.setProperty("background", "transparent", "important");
    veil.style.display = "block";

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = createCanvas(vw, vh, dpr);
    const scene = buildSceneData(logoImg, vw, vh);

    // Draw the first frame immediately (identical to the snapshot),
    // THEN remove the snapshot so there is never a gap or a second "pop-in".
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, vw, vh);
    drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, 1, 0);
    ctx.restore();
    clearArrivalSnapshot();

    const startTime = performance.now();

    function render(now) {
      if (!activeCanvas) return;
      const outroProgress = Math.min(Math.max(now - startTime, 0) / disperseOutroDuration, 1);

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, vw, vh);
      drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, 1, outroProgress);
      ctx.restore();

      if (outroProgress >= 1) {
        cancelAnimationFrame(animFrameId);
        animFrameId = null;
        clearTransition();
        veil.classList.remove("active");
        veil.style.transition = "none";
        veil.style.opacity = "0";
        veil.style.removeProperty("background");
        veil.style.display = "none";
        onDone?.();
        return;
      }

      animFrameId = requestAnimationFrame(render);
    }

    animFrameId = requestAnimationFrame(render);
  }

  function runEnterAndHold(logoImg, options = { navigateHref: null, onDone: null }) {
    clearTransition();
    veil.classList.add("active");
    veil.style.transition = "none";
    veil.style.opacity = "1";
    veil.style.background = "transparent";
    veil.style.display = "block";

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const ctx = createCanvas(vw, vh, dpr);
    const scene = buildSceneData(logoImg, vw, vh);

    const startTime = performance.now();
    const settleEnd = scatterInDuration + holdBeforeNavigate;
    let navigated = false;

    function render(now) {
      if (!activeCanvas) return;
      const elapsed = now - startTime;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, vw, vh);

      if (elapsed < settleEnd) {
        const rawIn = Math.min(Math.max(elapsed, 0) / scatterInDuration, 1);
        drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, rawIn, 0);
        ctx.restore();
        animFrameId = requestAnimationFrame(render);
        return;
      }

      if (options.navigateHref) {
        if (!navigated) {
          navigated = true;

          // Final frame = exactly what the outro's first frame will be
          drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, 1, 0);
          try {
            sessionStorage.setItem(VEIL_SNAP_KEY, activeCanvas.toDataURL("image/png"));
          } catch (e) {}
          sessionStorage.setItem(VEIL_PHASE_KEY, "outro");
          window.location.href = options.navigateHref;
        }
        ctx.restore();
        return;
      }

      const outroProgress = Math.min((elapsed - settleEnd) / disperseOutroDuration, 1);
      drawScatterInAndOutro(ctx, logoImg, scene, vw, vh, 1, outroProgress);
      ctx.restore();

      if (outroProgress >= 1) {
        hideVeil();
        options.onDone?.();
        return;
      }

      animFrameId = requestAnimationFrame(render);
    }

    animFrameId = requestAnimationFrame(render);
  }

  function startTransition(mode, options = {}) {
    const logoImg = new Image();
    logoImg.src = "images/logo.png";

    const go = () => {
      if (mode === "outro") {
        runOutroOnly(logoImg, options.onDone);
      } else {
        runEnterAndHold(logoImg, options);
      }
    };

    if (logoImg.complete && logoImg.naturalWidth > 0) {
      go();
    } else {
      logoImg.addEventListener("load", go, { once: true });
      logoImg.addEventListener("error", go, { once: true });
    }
  }

  function isSamePageOrSection(href) {
    if (!href) return true;
    if (href.startsWith("#")) {
      const target = document.querySelector(href);
      if (!target) return true;
      return Math.abs(target.getBoundingClientRect().top) < 80;
    }
    try {
      const targetUrl = new URL(href, window.location.href);
      const current = window.location.pathname.replace(/\/+$/, "") || "/index.html";
      const next = targetUrl.pathname.replace(/\/+$/, "") || "/index.html";
      return current === next && !targetUrl.hash;
    } catch {
      return false;
    }
  }

  navLinks.forEach((link) => {
    link.addEventListener("click", (e) => {
      const href = link.getAttribute("href");
      if (isSamePageOrSection(href)) return;

      e.preventDefault();
      if (href.startsWith("#")) {
        const targetEl = document.querySelector(href);
        if (targetEl) targetEl.scrollIntoView({ behavior: "smooth" });
        startTransition("full", {});
      } else {
        startTransition("enter-and-navigate", { navigateHref: href });
      }
    });
  });

  if (sessionStorage.getItem(VEIL_PHASE_KEY) === "outro") {
    sessionStorage.removeItem(VEIL_PHASE_KEY);
    startTransition("outro", {});
  } else {
    hideVeil();
  }

  window.addEventListener("pageshow", (event) => {
    if (event.persisted) {
      sessionStorage.removeItem(VEIL_PHASE_KEY);
      hideVeil();
    }
  });
})();

(() => {
  const SHARE_ICON_SVG = `
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3"></circle>
      <circle cx="6" cy="12" r="3"></circle>
      <circle cx="18" cy="19" r="3"></circle>
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
    </svg>
  `;

  function showShareToast(message = "Direct link copied!") {
    let toast = document.getElementById("shareToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "shareToast";
      toast.className = "share-toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => toast.classList.remove("is-visible"), 2000);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const temp = document.createElement("input");
      temp.value = text;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      temp.remove();
      return true;
    }
  }

  window.cxrdlaShare = {
    iconSvg: SHARE_ICON_SVG,
    toast: showShareToast,
    async shareEntry(pageFile, id, title = "") {
      const url = new URL(`${pageFile}#${encodeURIComponent(id)}`, window.location.href).href;
      await copyText(url);
      showShareToast("Direct link copied!");
      if (navigator.share && window.matchMedia("(hover: none)").matches) {
        navigator.share({ title: title || document.title, url }).catch(() => {});
      }
    }
  };

  // Inject share icon markup into any pre-rendered buttons that are empty
  document.querySelectorAll(".entry-share-btn:empty").forEach((btn) => {
    btn.innerHTML = SHARE_ICON_SVG;
  });

  // Delegate clicks on any entry share button across index, project, and others
  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".entry-share-btn");
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();

    const id = btn.dataset.shareId || btn.closest("[data-id]")?.dataset.id;
    if (!id) return;

    const source = btn.dataset.shareSource || btn.closest("[data-source]")?.dataset.source;
    const pageFile =
      btn.dataset.sharePage ||
      (source === "other"
        ? "others.html"
        : source === "project"
          ? "project.html"
          : window.location.pathname.includes("others")
            ? "others.html"
            : "project.html");

    const title = btn.dataset.shareTitle || "";
    window.cxrdlaShare.shareEntry(pageFile, id, title);
  });

  // Gmail slide-out Copy button (index.html)
  const copyGmailBtn = document.getElementById("copyGmailBtn");
  if (copyGmailBtn) {
    copyGmailBtn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      await copyText("hana.irlandez@gmail.com");
      showShareToast("Copied hana.irlandez@gmail.com!");
    });
  }
})();




// Highlight active folder tab on click
tabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    tabs.forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
  });
});

// Toggle expandable search bar
searchToggle.addEventListener("click", () => {
  const isOpen = searchBox.classList.toggle("open");
  searchToggle.setAttribute("aria-expanded", String(isOpen));

  if (isOpen) {
    searchInput.focus();
  } else {
    searchInput.value = "";
    sections.forEach((section) => section.classList.remove("hidden-by-search"));
  }
});

// Filter page sections live when typing in the search bar
searchInput.addEventListener("input", (e) => {
  const query = e.target.value.toLowerCase().trim();

  sections.forEach((section) => {
    const matches = section.textContent.toLowerCase().includes(query);
    section.classList.toggle("hidden-by-search", !matches);
  });
});

// Subtle twinkling data-point sparkles in the background
const sparkleLayer = document.createElement("div");
sparkleLayer.className = "sparkle-layer";
sparkleLayer.setAttribute("aria-hidden", "true");
document.body.prepend(sparkleLayer);

const sparkleCount = 26;
for (let i = 0; i < sparkleCount; i++) {
  const dot = document.createElement("span");
  dot.className = "data-sparkle";
  dot.style.left = `${Math.random() * 100}%`;
  dot.style.top = `${Math.random() * 100}%`;
  dot.style.animationDelay = `${(Math.random() * 4).toFixed(2)}s`;
  dot.style.animationDuration = `${(2.2 + Math.random() * 2.8).toFixed(2)}s`;
  sparkleLayer.appendChild(dot);
}

// Light pink sparkle + flower trail on the dark background only
let lastSparkleTime = 0;
let trailStep = 0;
const flowerSymbols = ["✿", "❀", "❁"];

document.addEventListener("mousemove", (e) => {
  // Skip the light cards and folder tabs
  if (e.target.closest(".card-section, .folder-nav")) return;

  const now = Date.now();
  if (now - lastSparkleTime < 30) return;
  lastSparkleTime = now;
  trailStep++;

  const zoomFactor = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
  const offsetX = (Math.random() - 0.5) * 14;
  const offsetY = (Math.random() - 0.5) * 14;
  const posX = (e.clientX + offsetX) / zoomFactor;
  const posY = (e.clientY + offsetY) / zoomFactor;

  // Every 4th trail particle is a little flower; the rest are soft pink sparkles
  if (trailStep % 4 === 0) {
    const flower = document.createElement("span");
    flower.className = "cursor-flower";
    flower.textContent = flowerSymbols[Math.floor(Math.random() * flowerSymbols.length)];
    flower.style.left = `${posX}px`;
    flower.style.top = `${posY}px`;
    flower.style.setProperty("--drift-x", `${(Math.random() - 0.5) * 24}px`);
    document.body.appendChild(flower);

    flower.addEventListener("animationend", () => flower.remove());
  } else {
    const sparkle = document.createElement("span");
    sparkle.className = "cursor-sparkle";
    sparkle.style.left = `${posX}px`;
    sparkle.style.top = `${posY}px`;
    document.body.appendChild(sparkle);

    sparkle.addEventListener("animationend", () => sparkle.remove());
  }
});

(() => {
function hydrateShareButtons(root = document) {
    root.querySelectorAll(".entry-share-btn:empty").forEach((btn) => {
      btn.innerHTML = SHARE_ICON_SVG;
    });
  }

  hydrateShareButtons();
  new MutationObserver((mutations) => {
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (node.nodeType === 1) hydrateShareButtons(node);
      });
    }
  }).observe(document.body, { childList: true, subtree: true });

  const hoverBlocks = document.querySelectorAll(".cv-block");
  hoverBlocks.forEach((block) => {
    block.addEventListener("mouseenter", () => {
      document.body.classList.add("about-block-hover");
    });

    block.addEventListener("mouseleave", () => {
      document.body.classList.remove("about-block-hover");
    });
  });
})();