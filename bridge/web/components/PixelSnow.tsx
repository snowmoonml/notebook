// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef } from "react";
import { mountPixelSnow } from "../../../shared/pixel-snow";

export function PixelSnow() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    return mountPixelSnow(surface, {
      shades: ["#b3b8bd", "#c2c3c7", "#d0d3d6"],
      count: (width) => Math.max(6, Math.round(width / 7)),
      flakeSize: () => (Math.random() < 0.35 ? 2 : 1),
      speed: [0.12, 0.28],
      drift: 0.12,
      observe: "element",
    });
  }, []);

  return <canvas ref={canvas} className="pixel-snow" aria-hidden="true" />;
}
