const DEFAULTS = {
  idle: true,
  click: true,
  pointerBursts: true,
  intensity: 0.82,
  gravityScale: 1,
  idleDelayMs: 140,
  maxParticles: 210,
  lowFidelityCount: 118,
  pixelRatioCap: 1.25,
  palette: {
    burst: [[255, 220, 0], [244, 197, 28], [29, 115, 195], [0, 115, 109], [255, 204, 142]],
    warm: [[255, 220, 0], [244, 197, 28], [255, 206, 68]],
    launch: [[255, 222, 170], [255, 196, 126], [132, 206, 255]],
    spark: [[255, 210, 148], [119, 197, 255]],
    head: [255, 226, 171],
    ghost: [255, 241, 214],
    secondary: [129, 203, 255]
  }
};

const merge = (base, extra = {}) => ({
  ...base,
  ...extra,
  palette: { ...base.palette, ...(extra.palette || {}) }
});
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const rand = (min, max) => min + Math.random() * (max - min);
const roundRadius = (v) => Math.max(0.3, Math.round(v * 4) / 4);

export class HanabiCursorFireworks {
  constructor(target, options = {}) {
    this.target = typeof target === "string" ? document.querySelector(target) : target;
    if (!this.target) throw new Error("HanabiCursorFireworks target was not found.");
    this.options = merge(DEFAULTS, options);
    this.pointer = { x: 0, y: 0, px: 0, py: 0, inside: false, active: false, hasPosition: false };
    this.particles = [];
    this.spriteCache = {};
    this.rgbCache = {};
    this.frameSamples = [];
    this.renderSamples = [];
    this.frameTick = 0;
    this.lastMoveAt = Date.now();
    this.lastFrameTime = 0;
    this.animationFrameId = 0;
    this.pageVisible = !document.hidden;
    this.stageVisible = true;
    this.metrics = { fps: 0, avgFrame: 0, avgRender: 0, particles: 0, peakParticles: 0, quality: "Full", state: "Active", maxParticles: this.options.maxParticles, lowPowerMode: false };
    this.reducedMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    this.coarsePointerQuery = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
    this.lowPowerMode = Boolean((this.reducedMotionQuery && this.reducedMotionQuery.matches) || (this.coarsePointerQuery && this.coarsePointerQuery.matches));
    this.metrics.lowPowerMode = this.lowPowerMode;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.lowPowerMode ? 1 : this.options.pixelRatioCap);
    this.prevPosition = "";

    if (window.getComputedStyle(this.target).position === "static") {
      this.prevPosition = this.target.style.position;
      this.target.style.position = "relative";
    }

    this.canvas = document.createElement("canvas");
    Object.assign(this.canvas.style, {
      position: "absolute",
      inset: "0",
      width: "100%",
      height: "100%",
      pointerEvents: "none",
      zIndex: "1"
    });
    this.canvas.setAttribute("aria-hidden", "true");
    this.target.appendChild(this.canvas);
    this.ctx = this.canvas.getContext("2d");

    this.animate = this.animate.bind(this);
    this.handlePointerEnter = this.handlePointerEnter.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handlePointerLeave = this.handlePointerLeave.bind(this);
    this.handlePointerDown = this.handlePointerDown.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handleVisibility = this.handleVisibility.bind(this);
    this.handleMedia = this.handleMedia.bind(this);

    this.target.addEventListener("pointerenter", this.handlePointerEnter);
    this.target.addEventListener("pointermove", this.handlePointerMove, { passive: true });
    this.target.addEventListener("pointerleave", this.handlePointerLeave);
    this.target.addEventListener("pointerdown", this.handlePointerDown);
    window.addEventListener("resize", this.handleResize);
    document.addEventListener("visibilitychange", this.handleVisibility);
    if (this.reducedMotionQuery && this.reducedMotionQuery.addEventListener) this.reducedMotionQuery.addEventListener("change", this.handleMedia);
    if (this.coarsePointerQuery && this.coarsePointerQuery.addEventListener) this.coarsePointerQuery.addEventListener("change", this.handleMedia);
    if ("IntersectionObserver" in window) {
      this.observer = new IntersectionObserver((entries) => {
        this.stageVisible = Boolean(entries[0] && entries[0].isIntersecting);
        if (this.stageVisible) this.requestTick();
      }, { threshold: 0.08 });
      this.observer.observe(this.target);
    }

    this.resize();
    this.requestTick();
  }

  setOptions(next = {}) {
    this.options = merge(this.options, next);
    this.metrics.maxParticles = this.options.maxParticles;
    this.spriteCache = {};
    this.rgbCache = {};
    this.trimParticles(this.options.maxParticles);
    this.resize();
    this.requestTick();
  }

  getMetrics() {
    return { ...this.metrics };
  }

  destroy() {
    if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
    this.target.removeEventListener("pointerenter", this.handlePointerEnter);
    this.target.removeEventListener("pointermove", this.handlePointerMove);
    this.target.removeEventListener("pointerleave", this.handlePointerLeave);
    this.target.removeEventListener("pointerdown", this.handlePointerDown);
    window.removeEventListener("resize", this.handleResize);
    document.removeEventListener("visibilitychange", this.handleVisibility);
    if (this.reducedMotionQuery && this.reducedMotionQuery.removeEventListener) this.reducedMotionQuery.removeEventListener("change", this.handleMedia);
    if (this.coarsePointerQuery && this.coarsePointerQuery.removeEventListener) this.coarsePointerQuery.removeEventListener("change", this.handleMedia);
    if (this.observer) this.observer.disconnect();
    this.canvas.remove();
    if (this.prevPosition !== "") this.target.style.position = this.prevPosition;
  }

  resize() {
    this.bounds = this.target.getBoundingClientRect();
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, this.lowPowerMode ? 1 : this.options.pixelRatioCap);
    this.canvas.width = Math.max(1, Math.floor(this.bounds.width * this.pixelRatio));
    this.canvas.height = Math.max(1, Math.floor(this.bounds.height * this.pixelRatio));
    this.canvas.style.width = `${this.bounds.width}px`;
    this.canvas.style.height = `${this.bounds.height}px`;
    this.ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
  }

  rgb(color, alpha) {
    const key = `${color.join(",")}|${alpha.toFixed(3)}`;
    if (!this.rgbCache[key]) this.rgbCache[key] = `rgba(${color[0]},${color[1]},${color[2]},${alpha})`;
    return this.rgbCache[key];
  }

  average(list) {
    if (!list.length) return 0;
    let total = 0;
    for (let i = 0; i < list.length; i += 1) total += list[i];
    return total / list.length;
  }

  sample(list, value, max = 36) {
    list.push(value);
    if (list.length > max) list.shift();
  }

  idleCadence() {
    const idleMs = Date.now() - this.lastMoveAt;
    if (idleMs > 4200) return { ember: 10, spark: 16, hanabi: 24 };
    if (idleMs > 2200) return { ember: 7, spark: 11, hanabi: 16 };
    return { ember: 5, spark: 8, hanabi: 12 };
  }

  stateLabel() {
    if (!this.pageVisible) return "Hidden";
    if (!this.stageVisible) return "Offscreen";
    if (!this.animationFrameId && !this.particles.length) return "Sleeping";
    if (this.lowPowerMode) return "Eco";
    return "Active";
  }

  updateMetrics() {
    this.metrics.particles = this.particles.length;
    this.metrics.peakParticles = Math.max(this.metrics.peakParticles, this.particles.length);
    this.metrics.quality = (this.particles.length > this.options.lowFidelityCount || this.lowPowerMode) ? "Light" : "Full";
    this.metrics.state = this.stateLabel();
    this.metrics.maxParticles = this.options.maxParticles;
    this.metrics.lowPowerMode = this.lowPowerMode;
  }

  shouldIdleEmit() {
    return this.options.idle && !this.lowPowerMode && this.pointer.inside && this.pointer.hasPosition && Date.now() - this.lastMoveAt > this.options.idleDelayMs;
  }

  shouldAnimate() {
    return this.pageVisible && this.stageVisible && (this.particles.length > 0 || (this.pointer.inside && this.pointer.active) || this.shouldIdleEmit());
  }

  requestTick() {
    this.updateMetrics();
    if (!this.animationFrameId && this.shouldAnimate()) this.animationFrameId = requestAnimationFrame(this.animate);
  }

  trimParticles(limit) {
    if (this.particles.length > limit) this.particles.splice(0, this.particles.length - limit);
  }

  ensureCapacity(count, preserveRockets = true) {
    let required = Math.max(0, this.particles.length + count - this.options.maxParticles);
    for (let i = 0; i < this.particles.length && required > 0;) {
      if (preserveRockets && this.particles[i].kind === "rocket") {
        i += 1;
        continue;
      }
      this.particles.splice(i, 1);
      required -= 1;
    }
  }

  pushParticle(particle, force = false) {
    if (this.particles.length >= this.options.maxParticles) {
      if (!force) return false;
      this.ensureCapacity(1, true);
      if (this.particles.length >= this.options.maxParticles) return false;
    }
    this.particles.push(particle);
    return true;
  }

  getSprite(color, radius, emberCore = false, grow = false) {
    const spriteRadius = roundRadius(radius);
    const key = `${color.join("-")}|${spriteRadius}|${emberCore ? "e" : "g"}|${grow ? "grow" : "base"}`;
    if (this.spriteCache[key]) return this.spriteCache[key];
    const glowScale = emberCore ? 2.9 : 3.5;
    const maxRadius = Math.max(4, spriteRadius * (glowScale + 0.9));
    const size = Math.ceil(maxRadius * 2 + 4);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const center = size / 2;
    const glow = ctx.createRadialGradient(center, center, 0, center, center, maxRadius);
    glow.addColorStop(0, this.rgb(color, emberCore ? 0.52 : 0.54));
    glow.addColorStop(0.22, this.rgb(color, emberCore ? 0.18 : 0.24));
    glow.addColorStop(1, this.rgb(color, 0));
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(center, center, maxRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = this.rgb(color, emberCore ? 0.34 : 0.46);
    ctx.beginPath();
    ctx.arc(center, center, Math.max(0.45, spriteRadius * 0.72), 0, Math.PI * 2);
    ctx.fill();
    this.spriteCache[key] = { canvas, radius: size / 2 };
    return this.spriteCache[key];
  }

  getIdleOrigin() {
    if (!this.bounds) this.resize();
    if (!this.pointer.inside || !this.pointer.hasPosition) return null;
    return {
      x: this.pointer.x + rand(-6, 6),
      y: this.pointer.y + rand(-6, 6)
    };
  }

  emitIdle(origin) {
    this.pushParticle({ x: origin.x + rand(-4, 4), y: origin.y + rand(-4, 4), px: origin.x, py: origin.y, vx: rand(-0.04, 0.04), vy: -rand(0.01, 0.06), age: 0, life: Math.round(rand(30, 46)), size: rand(1.4, 2.2), color: pick(this.options.palette.warm), trailAlpha: rand(0.08, 0.14), gravity: -rand(0.0006, 0.0015), drape: rand(0.0012, 0.0022), drapeDelay: rand(11, 16), growThenFade: true, minScale: 0.3, maxScale: 0.72, idleSpark: true, idleEmberCore: true });
    for (let i = 0; i < 4; i += 1) this.pushParticle({ x: origin.x + rand(-10, 10), y: origin.y + rand(-10, 10), px: origin.x, py: origin.y, vx: rand(-0.28, 0.28), vy: -rand(0.1, 0.34), age: 0, life: Math.round(rand(20, 34)), size: rand(0.68, 1.2), color: pick(this.options.palette.burst), trailAlpha: rand(0.18, 0.3), gravity: -rand(0.001, 0.003), drape: rand(0.0026, 0.0052), drapeDelay: rand(8, 14), growThenFade: true, minScale: 0.04, maxScale: 0.3, idleSpark: true });
    for (let i = 0; i < 5; i += 1) this.pushParticle({ x: origin.x, y: origin.y, px: origin.x, py: origin.y, vx: Math.sin(rand(-1.15, 1.15)) * rand(0.14, 0.84) * rand(0.45, 1.4), vy: -rand(0.12, 0.55), age: 0, life: Math.round(rand(20, 36)), size: rand(1.1, 2.3), color: pick(this.options.palette.burst), trailAlpha: rand(0.26, 0.42), gravity: -rand(0.004, 0.018) });
  }

  emitPointerBurst(x, y, motion) {
    if (!this.options.pointerBursts) return;
    const count = Math.max(3, Math.round(18 * this.options.intensity * 0.72 * Math.min(1.1, 0.55 + motion / 16)));
    this.ensureCapacity(count + 4, true);
    for (let i = 0; i < count; i += 1) {
      const angle = (i % 6) / 6 * Math.PI * 2 + rand(-0.16, 0.16);
      const speed = rand(0.9, 2.5) * (0.45 + this.options.intensity * 0.9) * (0.75 + motion / 30);
      this.pushParticle({ x, y, px: x, py: y, vx: Math.cos(angle) * speed + (this.pointer.x - this.pointer.px) * 0.03, vy: Math.sin(angle) * speed * 0.92 - rand(0.08, 0.42), age: 0, life: Math.round(rand(28, 54) * (0.85 + this.options.intensity * 0.4)), size: rand(1.2, 4.6) * (0.9 + this.options.intensity * 0.4), color: pick(this.options.palette.burst), trailAlpha: 0.6, gravity: rand(0.001, 0.012) });
    }
  }

  emitClickFirework(x, y, scale = 1) {
    const gravityWeight = this.options.gravityScale;
    const ringCount = Math.max(12, Math.round((15 + this.options.intensity * 11) * scale));
    const sparkleCount = Math.max(9, Math.round((10 + this.options.intensity * 6) * scale));
    const starterCount = Math.max(5, Math.round((5 + this.options.intensity * 4) * scale));
    this.ensureCapacity(starterCount + ringCount + sparkleCount, true);
    for (let i = 0; i < starterCount; i += 1) {
      const angle = rand(0, Math.PI * 2);
      this.pushParticle({ x: x + rand(-3, 3), y: y + rand(-3, 3), px: x, py: y, vx: Math.cos(angle) * rand(0.12, 0.65) * scale, vy: Math.sin(angle) * rand(0.12, 0.65) * scale, age: 0, life: Math.round(rand(14, 22)), size: rand(0.6, 1.4), color: pick(this.options.palette.burst), trailAlpha: rand(0.1, 0.2), gravity: -rand(0.002, 0.006) * gravityWeight, drape: rand(0.004, 0.009) * gravityWeight, drapeDelay: Math.max(3, Math.round(rand(4, 7) / Math.max(0.72, gravityWeight))), drapeDrag: Math.max(0.975, 1 - (0.01 * gravityWeight)), growThenFade: true, minScale: 0.22, maxScale: 0.78 }, true);
    }
    for (let i = 0; i < ringCount; i += 1) {
      const angle = (i / ringCount) * Math.PI * 2 + rand(-0.05, 0.05);
      const speed = rand(1.1, 3.3) * (0.94 + this.options.intensity * 0.58) * scale;
      this.pushParticle({ x, y, px: x, py: y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed + rand(-0.06, 0.1), age: 0, life: Math.round(rand(30, 54) * (0.98 + this.options.intensity * 0.26)), size: rand(1.5, 3.4) * (1 + this.options.intensity * 0.34) * scale, color: pick(this.options.palette.burst), trailAlpha: rand(0.18, 0.42), gravity: -rand(0.002, 0.007) * gravityWeight, drape: rand(0.008, 0.016) * gravityWeight, drapeDelay: Math.max(4, Math.round(rand(5, 10) / Math.max(0.76, gravityWeight))), drapeDrag: Math.max(0.968, 1 - (0.012 * gravityWeight)), growThenFade: true, minScale: 0.18, maxScale: 1.45 }, true);
    }
    for (let i = 0; i < sparkleCount; i += 1) {
      const angle = rand(0, Math.PI * 2);
      this.pushParticle({ x: x + rand(-8, 8), y: y + rand(-8, 8), px: x, py: y, vx: Math.cos(angle) * rand(0.6, 2.4) * scale, vy: Math.sin(angle) * rand(0.6, 2.4) * scale + rand(-0.08, 0.14), age: 0, life: Math.round(rand(24, 40)), size: rand(1.1, 2.4) * scale, color: pick(this.options.palette.burst), trailAlpha: rand(0.12, 0.28), gravity: -rand(0.003, 0.01) * gravityWeight, drape: rand(0.012, 0.02) * gravityWeight, drapeDelay: Math.max(3, Math.round(rand(4, 9) / Math.max(0.8, gravityWeight))), drapeDrag: Math.max(0.96, 1 - (0.016 * gravityWeight)), growThenFade: true, minScale: 0.16, maxScale: 1.12 }, true);
    }
  }

  emitRocketSalvo(x, y) {
    if (!this.options.click) return;
    const rocketCount = Math.max(2, Math.round(2 + this.options.intensity * 1.4));
    this.ensureCapacity(rocketCount, true);
    for (let i = 0; i < rocketCount; i += 1) {
      const startX = x + rand(-8, 8);
      const targetX = x + rand(-72, 72);
      const targetY = Math.max(54, y - rand(96, 232) - i * rand(10, 28));
      const life = Math.round(rand(28, 44));
      this.pushParticle({ kind: "rocket", x: startX, y: y + rand(-10, 10), px: startX, py: y, vx: (targetX - startX) / life, vy: (targetY - y) / life, age: 0, life, size: rand(2.8, 4.4), color: this.options.palette.head, burstScale: rand(0.82, 1.2), trailColorA: pick(this.options.palette.launch), trailColorB: pick(this.options.palette.launch), trailGhost: this.options.palette.ghost, trailSecondary: this.options.palette.secondary, wobbleAmp: rand(0.24, 0.72), wobbleFreq: rand(0.2, 0.34), wobblePhase: rand(0, Math.PI * 2), wobbleOffset: 0 });
    }
  }

  drawParticle(p) {
    const ctx = this.ctx;
    if (p.kind === "rocket") {
      const g = ctx.createLinearGradient(p.px, p.py, p.x, p.y);
      g.addColorStop(0, this.rgb(p.trailGhost || p.trailColorA || p.color, 0.16));
      g.addColorStop(0.38, this.rgb(p.trailColorA || p.color, 0.34));
      g.addColorStop(0.72, this.rgb(p.trailColorB || p.color, 0.54));
      g.addColorStop(1, this.rgb(p.color, 0.88));
      ctx.strokeStyle = g;
      ctx.lineCap = "round";
      ctx.lineWidth = Math.max(1.6, p.size * 0.9);
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.strokeStyle = this.rgb(p.trailSecondary || p.trailColorA || p.color, 0.24);
      ctx.lineWidth = Math.max(0.8, p.size * 0.34);
      ctx.beginPath();
      ctx.moveTo(p.px + rand(-0.6, 0.6), p.py);
      ctx.lineTo(p.x + rand(-0.6, 0.6), p.y);
      ctx.stroke();
      ctx.fillStyle = this.rgb(p.color, 0.95);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const progress = p.age / p.life;
    const alpha = Math.max(0, 1 - progress);
    const growth = p.growThenFade ? (p.minScale || 0.18) + Math.sin(Math.min(1, progress) * Math.PI) * (p.maxScale || 1.2) : (1 - progress * 0.55);
    const radius = p.size * Math.max(0.12, growth);
    if (p.idleSpark) {
      if (p.idleEmberCore) {
        const sprite = this.getSprite(p.color, radius, true, true);
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = alpha;
        ctx.drawImage(sprite.canvas, p.x - sprite.radius, p.y - sprite.radius);
        ctx.globalAlpha = prevAlpha;
      }
      ctx.strokeStyle = this.rgb(p.color, alpha * Math.max(0.22, p.trailAlpha || 0.16));
      ctx.lineWidth = Math.max(0.5, radius * 0.92);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.fillStyle = this.rgb(p.color, alpha * 0.48);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.1, radius * 0.24), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    if (p.trailAlpha && p.age > 1) {
      ctx.strokeStyle = this.rgb(p.color, alpha * p.trailAlpha);
      ctx.lineWidth = Math.max(0.6, radius * 0.65);
      ctx.beginPath();
      ctx.moveTo(p.px, p.py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
    if (this.particles.length > this.options.lowFidelityCount || radius < 1.15 || alpha < 0.28) {
      ctx.fillStyle = this.rgb(p.color, alpha * 0.62);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(0.35, radius * 0.72), 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    const sprite = this.getSprite(p.color, radius, false, Boolean(p.growThenFade));
    const prevAlpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite.canvas, p.x - sprite.radius, p.y - sprite.radius);
    ctx.globalAlpha = prevAlpha;
  }

  updateParticles() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.bounds.width, this.bounds.height);
    if (!this.particles.length) {
      ctx.globalCompositeOperation = "source-over";
      return;
    }
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "rgba(8, 20, 36, 0.16)";
    ctx.fillRect(0, 0, this.bounds.width, this.bounds.height);
    ctx.globalCompositeOperation = "lighter";
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i];
      p.age += 1;
      p.px = p.x;
      p.py = p.y;
      if (p.kind === "rocket") {
        p.vx *= 0.996;
        p.vy += 0.024;
        const wobble = Math.sin(p.age * p.wobbleFreq + p.wobblePhase) * p.wobbleAmp;
        p.x += p.vx + (wobble - (p.wobbleOffset || 0));
        p.y += p.vy;
        p.wobbleOffset = wobble;
        if (p.age % (this.particles.length > this.options.lowFidelityCount ? 4 : (this.lowPowerMode ? 4 : 3)) === 0) this.pushParticle({ x: p.x + rand(-1.8, 1.8), y: p.y + rand(-1.8, 1.8), px: p.x, py: p.y, vx: rand(-0.18, 0.18), vy: rand(0.12, 0.56), age: 0, life: Math.round(rand(14, 28)), size: rand(1.1, 2.2), color: pick(this.options.palette.spark), trailAlpha: rand(0.08, 0.16), gravity: -rand(0.003, 0.01), drape: rand(0.006, 0.014), drapeDelay: rand(4, 8) });
        if (p.age >= p.life || p.vy > -0.18) {
          this.emitClickFirework(p.x, p.y, p.burstScale || 0.7);
          this.particles.splice(i, 1);
          continue;
        }
        this.drawParticle(p);
        continue;
      }
      p.vx *= 0.952;
      p.vy *= 0.952;
      p.vy -= p.gravity || 0.012;
      if (p.drape && p.age > (p.drapeDelay || p.life * 0.28)) {
        p.vy += p.drape;
        p.vx *= p.drapeDrag || 0.994;
      }
      p.x += p.vx;
      p.y += p.vy;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      this.drawParticle(p);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  animate(timestamp) {
    this.animationFrameId = 0;
    this.frameTick += 1;
    if (this.lastFrameTime) {
      this.sample(this.frameSamples, timestamp - this.lastFrameTime);
      this.metrics.avgFrame = this.average(this.frameSamples);
      this.metrics.fps = this.metrics.avgFrame ? 1000 / this.metrics.avgFrame : 0;
    }
    this.lastFrameTime = timestamp;
    if (this.pointer.inside && this.pointer.active) {
      const dx = this.pointer.x - this.pointer.px;
      const dy = this.pointer.y - this.pointer.py;
      const motion = Math.sqrt(dx * dx + dy * dy);
      const burstInterval = this.particles.length > Math.round(this.options.maxParticles * 0.72) ? 3 : 2;
      if (motion > 1.1 && this.frameTick % burstInterval === 0) this.emitPointerBurst(this.pointer.x, this.pointer.y, motion);
      this.pointer.px += dx * 0.18;
      this.pointer.py += dy * 0.18;
    }
    if (this.shouldIdleEmit()) {
      const cadence = this.idleCadence();
      const origin = this.getIdleOrigin();
      if (origin) {
        if (this.frameTick % cadence.ember === 0) this.emitIdle(origin);
      }
    }
    const renderStart = performance.now();
    this.updateParticles();
    this.sample(this.renderSamples, performance.now() - renderStart);
    this.metrics.avgRender = this.average(this.renderSamples);
    this.updateMetrics();
    if (this.shouldAnimate()) this.requestTick();
    else this.lastFrameTime = 0;
  }

  handlePointerEnter(event) {
    this.resize();
    this.handlePointerMove(event);
    this.emitPointerBurst(this.pointer.x, this.pointer.y, 12);
    this.requestTick();
  }

  handlePointerMove(event) {
    if (!this.bounds) this.resize();
    this.pointer.inside = true;
    this.pointer.active = true;
    this.pointer.hasPosition = true;
    this.lastMoveAt = Date.now();
    this.pointer.x = event.clientX - this.bounds.left;
    this.pointer.y = event.clientY - this.bounds.top;
    if (!this.pointer.px && !this.pointer.py) {
      this.pointer.px = this.pointer.x;
      this.pointer.py = this.pointer.y;
    }
    this.requestTick();
  }

  handlePointerLeave() {
    this.pointer.active = false;
    this.pointer.inside = false;
    this.lastMoveAt = Date.now();
    this.requestTick();
  }

  handlePointerDown(event) {
    if (!this.options.click) return;
    if (!this.bounds) this.resize();
    const x = event.clientX - this.bounds.left;
    const y = event.clientY - this.bounds.top;
    this.lastMoveAt = Date.now();
    this.pointer.inside = true;
    this.pointer.hasPosition = true;
    this.pointer.x = x;
    this.pointer.y = y;
    this.emitRocketSalvo(x, y);
    this.requestTick();
  }

  handleResize() {
    this.resize();
    this.requestTick();
  }

  handleVisibility() {
    this.pageVisible = !document.hidden;
    if (this.pageVisible) this.requestTick();
  }

  handleMedia() {
    this.lowPowerMode = Boolean((this.reducedMotionQuery && this.reducedMotionQuery.matches) || (this.coarsePointerQuery && this.coarsePointerQuery.matches));
    this.resize();
    this.requestTick();
  }
}

if (typeof window !== "undefined") window.HanabiCursorFireworks = HanabiCursorFireworks;

export default HanabiCursorFireworks;
