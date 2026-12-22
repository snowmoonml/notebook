// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, type ReactNode } from "react";

export function ToolbarMenu({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);

  function close(restoreFocus = false) {
    if (details.current) details.current.open = false;
    if (restoreFocus) trigger.current?.focus();
  }

  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      const menu = details.current;
      if (menu?.open && event.target instanceof Node && !menu.contains(event.target)) menu.open = false;
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  return (
    <details
      className="toolbar-menu"
      ref={details}
      onBlur={(event) => {
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !details.current?.open) return;
        event.preventDefault();
        close(true);
      }}
    >
      <summary className="toolbar-button toolbar-icon" ref={trigger} aria-label={label} title={label}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <circle cx="5" cy="12" r="1.6" /><circle cx="12" cy="12" r="1.6" /><circle cx="19" cy="12" r="1.6" />
        </svg>
      </summary>
      <div
        className="toolbar-menu-items"
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("button")) close(true);
        }}
      >
        {children}
      </div>
    </details>
  );
}
