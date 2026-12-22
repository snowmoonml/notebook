// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export function StreamOutput({ text, error }: { text: string; error?: boolean }) {
  const log = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const element = log.current;
    if (!element) return;
    const onScroll = () => {
      follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 8;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, []);

  useLayoutEffect(() => {
    const element = log.current;
    const content = element?.firstElementChild;
    if (!element || !content) return;
    const measure = () => setScrollable(element.scrollHeight > element.clientHeight);
    measure();
    if (follow.current) element.scrollTop = element.scrollHeight;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(content);
    return () => observer.disconnect();
  }, [text]);

  return (
    <pre
      ref={log}
      className={error ? "stream-output error" : "stream-output"}
      tabIndex={scrollable ? 0 : undefined}
      aria-label={scrollable ? "Cell log" : undefined}
    >
      <span>{text}</span>
    </pre>
  );
}
