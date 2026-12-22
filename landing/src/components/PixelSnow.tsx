import { useEffect, useRef } from "react";
import { mountPixelSnow } from "../../../shared/pixel-snow";
import styles from "./PixelSnow.module.css";

export function PixelSnow() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    return mountPixelSnow(surface, {
      shades: ["#aab0b7", "#b9bdc3", "#c8cbd0"],
      count: (width, height) => Math.max(32, Math.round((width * height) / 7000)),
      flakeSize: () => (Math.random() < 0.22 ? 3 : 2),
      speed: [0.14, 0.3],
      pixelRatio: true,
      observe: "window",
    });
  }, []);

  return <canvas ref={canvas} className={styles.pixelSnow} aria-hidden="true" />;
}
