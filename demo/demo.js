import { HanabiCursorFireworks } from "../src/hanabi-cursor-fireworks.js";

const intensityInput = document.getElementById("intensity");
const gravityInput = document.getElementById("gravity");
const idleToggle = document.getElementById("idle-toggle");
const intensityValue = document.getElementById("intensity-value");
const gravityValue = document.getElementById("gravity-value");
const metricFps = document.getElementById("metric-fps");
const metricFrame = document.getElementById("metric-frame");
const metricRender = document.getElementById("metric-render");
const metricParticles = document.getElementById("metric-particles");
const metricPeak = document.getElementById("metric-peak");
const metricState = document.getElementById("metric-state");

const fireworks = new HanabiCursorFireworks("#stage", {
  intensity: Number(intensityInput.value) / 100,
  gravityScale: Number(gravityInput.value) / 100,
  idle: idleToggle.checked,
});

function updateMetrics() {
  const metrics = fireworks.getMetrics();
  metricFps.textContent = String(Math.round(metrics.fps || 0));
  metricFrame.textContent = `${(metrics.avgFrame || 0).toFixed(1)}ms`;
  metricRender.textContent = `${(metrics.avgRender || 0).toFixed(1)}ms`;
  metricParticles.textContent = String(metrics.particles);
  metricPeak.textContent = String(metrics.peakParticles);
  metricState.textContent = metrics.state;
}

intensityInput.addEventListener("input", () => {
  intensityValue.textContent = `${intensityInput.value}%`;
  fireworks.setOptions({ intensity: Number(intensityInput.value) / 100 });
});

gravityInput.addEventListener("input", () => {
  gravityValue.textContent = `${gravityInput.value}%`;
  fireworks.setOptions({ gravityScale: Number(gravityInput.value) / 100 });
});

idleToggle.addEventListener("change", () => {
  fireworks.setOptions({ idle: idleToggle.checked });
});

setInterval(updateMetrics, 180);
updateMetrics();
