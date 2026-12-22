// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef } from "react";
import type { NotebookActions } from "../app/types";
import type { FileState } from "../documents/files";
import { NotebookTitle } from "./NotebookTitle";
import { ToolbarMenu } from "./ToolbarMenu";

interface Props {
  file: FileState;
  actions: NotebookActions;
  working: boolean;
  ready: boolean;
  executing: boolean;
  stopping: boolean;
}

export function NotebookToolbar({ file, actions, working, ready, executing, stopping }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const run = useRef<HTMLButtonElement>(null);
  const stop = useRef<HTMLButtonElement>(null);
  const focusRunGroup = useRef(false);
  const runDisabled = working || !ready;

  useLayoutEffect(() => {
    if (!focusRunGroup.current) return;
    if (executing) stop.current?.focus();
    else {
      run.current?.focus();
      focusRunGroup.current = false;
    }
  }, [executing]);

  return (
    <div className="notebook-header">
      <NotebookTitle file={file} rename={actions.rename} />
      <div className="notebook-actions" role="group" aria-label="Notebook actions">
        <button
          type="button"
          className="toolbar-button"
          id="save-notebook"
          aria-label="Save"
          title="Save"
          disabled={file.busy}
          onClick={() => actions.save(false)}
        >
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor"
               strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 2.5h8l2.5 2.5v8.5h-11v-11zM5.5 2.5v4h5v-4M5 13.5v-4h6v4" />
          </svg>
          <span className="toolbar-caption">Save</span>
        </button>
        <input
          type="file"
          ref={input}
          accept=".ipynb"
          hidden
          onChange={(event) => {
            const selected = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (selected) actions.openFile(selected);
          }}
        />
        <button
          type="button"
          ref={run}
          className="toolbar-button"
          id="run-all"
          disabled={runDisabled}
          aria-label="Run all"
          title="Run all"
          hidden={executing}
          onClick={() => {
            focusRunGroup.current = true;
            actions.run(false);
          }}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <path fill="currentColor" d="M5 2.8a.5.5 0 0 0-.75.43v9.54a.5.5 0 0 0 .75.43l8-4.77a.5.5 0 0 0 0-.86z" />
          </svg>
          <span className="toolbar-caption">Run all</span>
        </button>
        <button
          type="button"
          ref={stop}
          className="toolbar-button"
          id="stop"
          disabled={stopping}
          hidden={!executing}
          onClick={() => {
            focusRunGroup.current = true;
            actions.stop();
          }}
        >
          Stop
        </button>
        <ToolbarMenu label="Notebook options">
          <span className="toolbar-menu-label">Notebook</span>
          <button type="button" disabled={file.busy || working}
                  onClick={() => actions.open(() => input.current?.click())}>Open…</button>
          <button type="button" disabled={file.busy || working} onClick={actions.create}>New notebook</button>
          <button type="button" disabled={file.busy} onClick={() => actions.save(true)}>Save As…</button>
          <button type="button" disabled={file.busy} onClick={actions.exportNotebook}>Export .ipynb</button>
          <button type="button" disabled={file.busy} onClick={actions.exportHtml}>Export HTML</button>
          <hr />
          <span className="toolbar-menu-label">LuaJIT</span>
          <button type="button" id="restart-run-all" disabled={runDisabled}
                  onClick={() => actions.run(true)}>Restart and run all</button>
          <button type="button" id="reset" disabled={runDisabled} onClick={actions.reset}>Reset kernel</button>
        </ToolbarMenu>
      </div>
    </div>
  );
}
