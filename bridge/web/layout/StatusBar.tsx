// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { NotebookUiState } from "../app/types";

export function StatusBar({ state }: { state: NotebookUiState }) {
  return (
    <footer className="statusbar">
      <div className="status-messages">
        <span id="status" role="status">{state.message}</span>
        <span id="file-status" role="status">{state.file.message}</span>
      </div>
      <div className="status-tools">
        <span className="shortcut"><kbd>Shift</kbd> <kbd>Enter</kbd> Run cell</span>
        <span
          className="connection"
          id="connection"
          data-connected={state.ready}
          title={state.ready ? "Local LuaJIT connected" : "Local LuaJIT disconnected"}
        >
          Local LuaJIT
        </span>
      </div>
    </footer>
  );
}
