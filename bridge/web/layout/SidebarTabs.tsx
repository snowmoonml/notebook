// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef, type KeyboardEvent } from "react";
import type { SidebarTab } from "../app/types";

interface Props {
  tab: SidebarTab;
  onChange(tab: SidebarTab): void;
}

const TABS: readonly SidebarTab[] = ["cells", "files"];

export function SidebarTabs({ tab, onChange }: Props) {
  const tabs = useRef<HTMLDivElement>(null);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    let next: SidebarTab;
    if (event.key === "Home") next = "cells";
    else if (event.key === "End") next = "files";
    else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      next = tab === "cells" ? "files" : "cells";
    } else return;
    event.preventDefault();
    onChange(next);
    tabs.current?.querySelector<HTMLButtonElement>(`#${next}-tab`)?.focus();
  }

  return (
    <div
      className="sidebar-tabs"
      role="tablist"
      aria-label="Sidebar views"
      ref={tabs}
      onKeyDown={onKeyDown}
    >
      {TABS.map((item) => (
        <button
          key={item}
          type="button"
          role="tab"
          id={`${item}-tab`}
          aria-controls={`${item}-panel`}
          aria-selected={tab === item}
          tabIndex={tab === item ? 0 : -1}
          onClick={() => onChange(item)}
        >
          {item === "cells" ? "Cells" : "Project files"}
        </button>
      ))}
    </div>
  );
}
