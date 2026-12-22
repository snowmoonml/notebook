// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef, useState } from "react";
import type { NotebookActions, NotebookUiState } from "../app/types";
import { InsertControls } from "../cells/insert-controls";
import { MainHeader } from "./MainHeader";
import { Sidebar } from "./Sidebar";
import { StatusBar } from "./StatusBar";

interface Props {
  state: NotebookUiState;
  actions: NotebookActions;
}

export function NotebookShell({ state, actions }: Props) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const sidebarToggle = useRef<HTMLButtonElement>(null);

  function closeSidebar() {
    setSidebarOpen(false);
    window.requestAnimationFrame(() => sidebarToggle.current?.focus());
  }

  return (
    <>
      <div className="editor-layout" data-sidebar-open={sidebarOpen}>
        <Sidebar
          state={state}
          actions={actions}
          open={sidebarOpen}
          onClose={closeSidebar}
          onOpen={() => setSidebarOpen(true)}
          toggleRef={sidebarOpen ? sidebarToggle : undefined}
        />
        <div className="main-column">
          <MainHeader
            state={state}
            actions={actions}
            sidebarOpen={sidebarOpen}
            openButtonRef={sidebarOpen ? undefined : sidebarToggle}
            onOpenSidebar={() => setSidebarOpen(true)}
          />
          <main className="canvas">
            <div id="cells">
              <div className="cell-gap" id="end-gap">
                <InsertControls onInsert={actions.appendCell} disabled={state.working} />
              </div>
            </div>
          </main>
        </div>
      </div>
      <StatusBar state={state} />
    </>
  );
}
