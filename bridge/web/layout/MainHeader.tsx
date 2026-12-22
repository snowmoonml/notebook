// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { Ref } from "react";
import type { NotebookActions, NotebookUiState } from "../app/types";
import { NotebookToolbar } from "./NotebookToolbar";
import { ThemeToggle } from "./ThemeToggle";

interface Props {
  state: NotebookUiState;
  actions: NotebookActions;
  sidebarOpen: boolean;
  openButtonRef?: Ref<HTMLButtonElement>;
  onOpenSidebar(): void;
}

export function MainHeader({ state, actions, sidebarOpen, openButtonRef, onOpenSidebar }: Props) {
  return (
    <header className="main-header">
      {!sidebarOpen && (
        <button
          type="button"
          ref={openButtonRef}
          className="sidebar-toggle"
          aria-controls="notebook-sidebar"
          aria-expanded={sidebarOpen}
          aria-pressed={sidebarOpen}
          aria-label="Open sidebar"
          title="Open sidebar"
          onClick={onOpenSidebar}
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
      )}
      <NotebookToolbar
        file={state.file}
        actions={actions}
        working={state.working}
        ready={state.ready}
        executing={state.executing}
        stopping={state.stopping}
      />
      <ThemeToggle />
    </header>
  );
}
