# Hanabi Cursor Fireworks

A lightweight, dependency-free canvas effect for small Japanese-firework style bursts.

- Cursor motion emits soft embers
- Idle pointer can produce tiny senko-hanabi style sparks
- Click launches narrow rockets that bloom into a small hanabi burst
- Sleeps when idle, hidden, or scrolled off screen
- Exposes simple live metrics

## Demo

Open [`demo/index.html`](./demo/index.html) in a local server.

## Install

Use it directly in the browser:

```html
<script type="module">
  import { HanabiCursorFireworks } from "./src/hanabi-cursor-fireworks.js";

  const fireworks = new HanabiCursorFireworks("#hero", {
    intensity: 0.9,
    gravityScale: 1.05
  });
</script>
```

Or import it from another ES module:

```js
import { HanabiCursorFireworks } from "hanabi-cursor-fireworks";

const fireworks = new HanabiCursorFireworks(document.querySelector(".stage"));
```

## Usage

```js
import { HanabiCursorFireworks } from "./src/hanabi-cursor-fireworks.js";

const fireworks = new HanabiCursorFireworks("#hero", {
  idle: true,
  click: true,
  intensity: 0.82,
  gravityScale: 1,
  idleDelayMs: 140,
  palette: {
    burst: [
      [255, 220, 0],
      [29, 115, 195],
      [0, 115, 109]
    ]
  }
});

fireworks.setOptions({
  gravityScale: 1.2
});

console.log(fireworks.getMetrics());

fireworks.destroy();
```

## Options

| Option | Type | Default | Notes |
| --- | --- | --- | --- |
| `idle` | `boolean` | `true` | Enables idle embers and sparks |
| `click` | `boolean` | `true` | Enables rocket launch on click / tap |
| `pointerBursts` | `boolean` | `true` | Emits particles while the cursor moves |
| `intensity` | `number` | `0.82` | Global strength multiplier |
| `gravityScale` | `number` | `1` | Controls how much the burst drapes downward |
| `idleDelayMs` | `number` | `140` | Delay before idle sparks begin |
| `maxParticles` | `number` | `210` | Particle cap |
| `palette` | `object` | Built-in hanabi palette | Override `burst`, `warm`, `launch`, `spark`, `head`, `ghost`, `secondary` |

## API

### `new HanabiCursorFireworks(target, options?)`

Creates a new effect inside the target element.

### `setOptions(nextOptions)`

Merges new options and updates the effect.

### `getMetrics()`

Returns:

```js
{
  fps,
  avgFrame,
  avgRender,
  particles,
  peakParticles,
  quality,
  state,
  maxParticles,
  lowPowerMode
}
```

### `destroy()`

Removes listeners, cancels animation, and detaches the canvas.

## Notes

- The target element should be visible and have some height.
- If the target uses `position: static`, the library changes it to `relative` so the canvas can overlay correctly.
- For accessibility and battery life, the effect automatically scales down on reduced motion or coarse pointers.


## Developer / 開発・運営元

- 開発・運営: [株式会社こころび（Cocorobi Inc.）公式サイト](https://cocorobi.co.jp)
- 提供ソリューション: 紹介AIエージェント、営業支援DXソリューション
