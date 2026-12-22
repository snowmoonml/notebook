// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useRef, useState } from "react";
import type { CreateKind } from "./useWorkspaceBrowser";

interface Props {
  folderPath?: string;
  hasListing: boolean;
  importing: boolean;
  mutating: boolean;
  onStartCreate(kind: CreateKind): void;
}

export function WorkspaceHeader({ folderPath, hasListing, importing, mutating, onStartCreate }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const disabled = !hasListing || importing || mutating;

  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  function startCreate(kind: CreateKind) {
    setMenuOpen(false);
    onStartCreate(kind);
  }

  return (
    <div className="workspace-section-header">
      <span className="workspace-path" aria-label="Current folder">{folderPath ?? "Project files"}</span>
      <div className="workspace-header-actions">
        <button
          type="button"
          className="workspace-header-button"
          aria-label="New file"
          title="New file"
          disabled={disabled}
          onClick={() => startCreate("file")}
        >
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
            <path d="M12 4V12M12 12V20M12 12H4M12 12H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
        <div className="workspace-menu" ref={menu}>
          <button
            type="button"
            className="workspace-header-button"
            aria-label="Project options"
            title="Project options"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            disabled={disabled}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M20 13C20.5523 13 21 12.5523 21 12C21 11.4477 20.5523 11 20 11C19.4477 11 19 11.4477 19 12C19 12.5523 19.4477 13 20 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 13C4.55228 13 5 12.5523 5 12C5 11.4477 4.55228 11 4 11C3.44772 11 3 11.4477 3 12C3 12.5523 3.44772 13 4 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {menuOpen && (
            <div className="workspace-menu-items" role="menu">
              <button type="button" role="menuitem" onClick={() => startCreate("folder")}>New folder</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
