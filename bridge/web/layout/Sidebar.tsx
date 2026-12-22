// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useState, type Ref } from "react";
import type { NotebookActions, NotebookUiState, SidebarTab } from "../app/types";
import { WorkspaceFiles } from "../workspace/WorkspaceFiles";
import { NotebookOutline } from "./NotebookOutline";
import { SidebarHeader } from "./SidebarHeader";
import { SidebarTabs } from "./SidebarTabs";
import { useSidebarWidth } from "./useSidebarWidth";

interface Props {
  state: NotebookUiState;
  actions: NotebookActions;
  open: boolean;
  onClose(): void;
  onOpen(): void;
  toggleRef?: Ref<HTMLButtonElement>;
}

export function Sidebar({ state, actions, open, onClose, onOpen, toggleRef }: Props) {
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [tab, setTab] = useState<SidebarTab>("cells");
  const { resizerProps } = useSidebarWidth();

  return (
    <aside
      className="sidebar"
      id="notebook-sidebar"
      aria-label="Notebook sidebar"
      aria-hidden={!open}
      inert={!open ? true : undefined}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
        }
      }}
    >
      <SidebarHeader
        open={open}
        onToggle={open ? onClose : onOpen}
        toggleRef={toggleRef}
      />
      <div className="sidebar-body">
        {hasWorkspace && <SidebarTabs tab={tab} onChange={setTab} />}
        <div
          id="cells-panel"
          role={hasWorkspace ? "tabpanel" : undefined}
          aria-labelledby={hasWorkspace ? "cells-tab" : undefined}
          hidden={tab !== "cells"}
        >
          <NotebookOutline
            cellLinks={state.cellLinks}
            showHeading={!hasWorkspace}
            onFocusCell={actions.focusCell}
          />
        </div>
        <div
          id="files-panel"
          role={hasWorkspace ? "tabpanel" : undefined}
          aria-labelledby={hasWorkspace ? "files-tab" : undefined}
          hidden={tab !== "files"}
        >
          <WorkspaceFiles
            refreshToken={state.workspaceRefresh}
            onAvailability={setHasWorkspace}
            notebookOpenDisabled={state.working || state.file.busy}
            onOpenNotebook={actions.openWorkspaceNotebook}
          />
        </div>
      </div>
      {open && (
        <button
          type="button"
          className="sidebar-resizer"
          aria-label="Resize sidebar"
          data-slot="sidebar-rail"
          title="Resize sidebar"
          tabIndex={0}
          {...resizerProps}
        />
      )}
    </aside>
  );
}
