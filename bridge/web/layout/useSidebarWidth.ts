// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

const SIDEBAR_WIDTH_KEY = "snowmoon.sidebar-width";
export const DEFAULT_SIDEBAR_WIDTH = 212;
const MIN_SIDEBAR_WIDTH = 150;
const MAX_SIDEBAR_WIDTH = 520;

function clampSidebarWidth(value: number): number {
  const mainMin = Math.max(220, Math.min(360, window.innerWidth * 0.48));
  const available = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - mainMin));
  return Math.round(Math.min(Math.max(value, MIN_SIDEBAR_WIDTH), available));
}

function storedSidebarWidth(): number {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (Number.isFinite(value) && value >= MIN_SIDEBAR_WIDTH && value <= MAX_SIDEBAR_WIDTH) {
      return clampSidebarWidth(value);
    }
  } catch {
    // Browser storage may be unavailable.
  }
  return DEFAULT_SIDEBAR_WIDTH;
}

function persistSidebarWidth(width: number) {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(width)));
  } catch {
    // Width still applies for this session.
  }
}

export function useSidebarWidth() {
  const [sidebarWidth, setSidebarWidth] = useState(storedSidebarWidth);
  const widthRef = useRef(sidebarWidth);
  widthRef.current = sidebarWidth;
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
  }, [sidebarWidth]);

  const resizeSidebar = useCallback((width: number, persist = false) => {
    const next = clampSidebarWidth(width);
    widthRef.current = next;
    setSidebarWidth(next);
    if (persist) persistSidebarWidth(next);
  }, []);

  useEffect(() => {
    const fitSidebar = () => resizeSidebar(widthRef.current);
    window.addEventListener("resize", fitSidebar);
    return () => window.removeEventListener("resize", fitSidebar);
  }, [resizeSidebar]);

  const finishDrag = useCallback(() => {
    if (!drag.current) return;
    drag.current = null;
    delete document.body.dataset.resizing;
    persistSidebarWidth(widthRef.current);
  }, []);

  const resizerProps = {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      drag.current = { startX: event.clientX, startWidth: widthRef.current };
      document.body.dataset.resizing = "true";
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      if (!drag.current) return;
      resizeSidebar(drag.current.startWidth + event.clientX - drag.current.startX);
    },
    onPointerUp: finishDrag,
    onPointerCancel: finishDrag,
    onLostPointerCapture: finishDrag,
    onDoubleClick() {
      resizeSidebar(DEFAULT_SIDEBAR_WIDTH, true);
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key === "ArrowLeft") resizeSidebar(widthRef.current - 16, true);
      else if (event.key === "ArrowRight") resizeSidebar(widthRef.current + 16, true);
      else if (event.key === "Home") resizeSidebar(DEFAULT_SIDEBAR_WIDTH, true);
      else return;
      event.preventDefault();
    },
  };

  return { resizerProps };
}
