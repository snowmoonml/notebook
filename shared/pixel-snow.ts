// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

export interface PixelSnowOptions {
  /** Ordered palette used for flakes. */
  shades?: readonly string[];
  /** Flake count for the current canvas size. */
  count?: (width: number, height: number) => number;
  /** Picks a size in CSS pixels for a newly generated flake. */
  flakeSize?: () => number;
  /** Fall speed range in pixels per 60 Hz frame. */
  speed?: readonly [number, number];
  /** Horizontal sway amplitude. */
  drift?: number;
  /** Scale the backing store for high-DPI displays. */
  pixelRatio?: boolean;
  /** Resize with the canvas element or the full window viewport. */
  observe?: "element" | "window";
}

const DEFAULT_SHADES = ["#b3b8bd", "#c2c3c7", "#d0d3d6"] as const;
const DEFAULT_COUNT = (width: number) => Math.max(6, Math.round(width / 7));
const DEFAULT_FLAKE_SIZE = () => (Math.random() < 0.35 ? 2 : 1);
const DEFAULT_SPEED: readonly [number, number] = [0.12, 0.28];
const DEFAULT_DRIFT = 0.12;

interface Flake {
  x: number;
  y: number;
  speed: number;
  phase: number;
  size: number;
  shade: number;
}

/**
 * Mounts the shared pixel-snow animation on a canvas and returns a cleanup
 * function. Both the Notebook sidebar header and the landing page use this.
 */
export function mountPixelSnow(canvas: HTMLCanvasElement, options: PixelSnowOptions = {}): () => void {
  const context = canvas.getContext("2d");
  if (!context) return () => {};

  const shades = options.shades ?? DEFAULT_SHADES;
  const count = options.count ?? DEFAULT_COUNT;
  const flakeSize = options.flakeSize ?? DEFAULT_FLAKE_SIZE;
  const [minSpeed, maxSpeed] = options.speed ?? DEFAULT_SPEED;
  const drift = options.drift ?? DEFAULT_DRIFT;
  const pixelRatio = options.pixelRatio ?? false;
  const observe = options.observe ?? "element";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 1;
  let height = 1;
  let flakes: Flake[] = [];
  let frame = 0;
  let last = 0;
  let disposed = false;

  const draw = (elapsed: number) => {
    if (disposed) return;
    context.clearRect(0, 0, width, height);
    const phase = performance.now() / 1000;
    for (const flake of flakes) {
      if (!reduced && elapsed > 0) {
        flake.y += flake.speed * elapsed * 60;
        flake.x += Math.sin(phase * 1.4 + flake.phase) * drift * elapsed * 60;
        if (flake.y > height + 2) {
          flake.y = -2;
          flake.x = Math.random() * width;
        }
        if (flake.x < -2) flake.x = width + 2;
        else if (flake.x > width + 2) flake.x = -2;
      }
      context.fillStyle = shades[flake.shade];
      context.fillRect(Math.floor(flake.x), Math.floor(flake.y), flake.size, flake.size);
    }
  };

  const resize = () => {
    if (disposed) return;
    if (observe === "window") {
      width = Math.max(1, Math.floor(window.innerWidth));
      height = Math.max(1, Math.floor(window.innerHeight));
    } else {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(bounds.width));
      height = Math.max(1, Math.floor(bounds.height));
    }
    const ratio = pixelRatio ? Math.min(2, window.devicePixelRatio || 1) : 1;
    canvas.width = Math.floor(width * ratio);
    canvas.height = Math.floor(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const total = Math.max(1, Math.round(count(width, height)));
    flakes = Array.from({ length: total }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      speed: minSpeed + Math.random() * (maxSpeed - minSpeed),
      phase: Math.random() * Math.PI * 2,
      size: flakeSize(),
      shade: Math.floor(Math.random() * shades.length),
    }));
    draw(0);
  };

  const tick = (now: number) => {
    if (disposed) return;
    const elapsed = Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(elapsed);
    frame = requestAnimationFrame(tick);
  };

  resize();
  let observer: ResizeObserver | undefined;
  if (observe === "element") {
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
  } else {
    window.addEventListener("resize", resize);
  }
  if (!reduced) {
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  return () => {
    disposed = true;
    observer?.disconnect();
    if (observe === "window") window.removeEventListener("resize", resize);
    cancelAnimationFrame(frame);
  };
}
