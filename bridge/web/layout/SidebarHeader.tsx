// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { Ref } from "react";
import { PixelSnow } from "../components/PixelSnow";

interface Props {
  open: boolean;
  onToggle(): void;
  toggleRef?: Ref<HTMLButtonElement>;
}

export function SidebarHeader({ open, onToggle, toggleRef }: Props) {
  return (
    <div className="sidebar-header">
      <a className="sidebar-logo" href="/" aria-label="Snowmoon notebook">
        <img src="/snowmoon-logo.png" alt="Snowmoon" />
      </a>
      <PixelSnow />
      <button
        type="button"
        ref={toggleRef}
        className="sidebar-toggle"
        aria-controls="notebook-sidebar"
        aria-expanded={open}
        aria-pressed={open}
        aria-label={open ? "Close sidebar" : "Open sidebar"}
        title={open ? "Close sidebar" : "Open sidebar"}
        onClick={onToggle}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            fillRule="evenodd"
            clipRule="evenodd"
            d="M9 6V18H18C19.1046 18 20 17.1046 20 16V8C20 6.89543 19.1046 6 18 6H9ZM2 8C2 5.79086 3.79086 4 6 4H18C20.2091 4 22 5.79086 22 8V16C22 18.2091 20.2091 20 18 20H6C3.79086 20 2 18.2091 2 16V8Z"
            fill="currentColor"
          />
        </svg>
      </button>
    </div>
  );
}
