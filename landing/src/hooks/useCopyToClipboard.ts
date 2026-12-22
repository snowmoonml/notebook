import { useCallback, useEffect, useRef, useState } from "react";
import { writeClipboard } from "../lib/clipboard";

export type CopyState = "idle" | "copied" | "failed";

export function useCopyToClipboard(resetDelay = 1800) {
  const [state, setState] = useState<CopyState>("idle");
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = useCallback(async (text: string) => {
    const copied = await writeClipboard(text);
    setState(copied ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), resetDelay);
    return copied;
  }, [resetDelay]);

  return { state, copy };
}
