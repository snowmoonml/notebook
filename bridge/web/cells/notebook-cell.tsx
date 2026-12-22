// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-FileCopyrightText: Copyright 2026 Marimo. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/* Modified by Snowmoon. Third-party attribution: third-party/editor-notice.txt. */
import { useEffect, useState } from "react";
import { CellActions } from "./cell-actions";
import { CellEditor, type CellInput, type CompletionResultData } from "./cell-editor";
import { CellOutput, type OutputItem, type WidgetValue } from "./cell-output";
import { MarkdownEditor } from "./markdown-editor";
import { RunButton, type RunState } from "./run-button";

export type CellKind = "lua" | "markdown";

const statusLabel: Record<RunState, string> = {
  idle: "", edited: "Edited", running: "Running", ran: "ran", stale: "Stale", error: "Error",
};

interface Props {
  kind: CellKind;
  index: number;
  code: string;
  status: RunState;
  elapsedMs?: number;
  disabled: boolean;
  selected: boolean;
  onRun(): void;
  onRunFromHere(): void;
  onDelete(): void;
  onChange(): void;
  onMove(direction: -1 | 1): void;
  onDuplicate(): void;
  onMount(input: CellInput): void;
  output: readonly OutputItem[];
  onWidget(id: string, value: WidgetValue): Promise<void>;
  onComplete(code: string, cursor: number): Promise<CompletionResultData>;
}

export function NotebookCell({
  kind, index, status, elapsedMs, disabled, selected, code, onRun, onRunFromHere, onDelete, onChange, onMove, onDuplicate,
  onMount, output, onWidget, onComplete,
}: Props) {
  const language = kind === "lua" ? "Lua" : "Markdown";
  const label = `${language} cell ${index}`;
  const [runningMs, setRunningMs] = useState(0);
  useEffect(() => {
    if (status !== "running") {
      setRunningMs(0);
      return;
    }
    const started = performance.now();
    setRunningMs(0);
    const timer = window.setInterval(() => setRunningMs(performance.now() - started), 100);
    return () => window.clearInterval(timer);
  }, [status]);
  const stateLabel = status === "running" ? "running"
    : status === "ran" && elapsedMs !== undefined ? "ran in"
    : statusLabel[status];
  const stateTime = status === "running" ? `${(runningMs / 1000).toFixed(1)}s`
    : status === "ran" && elapsedMs !== undefined ? `${(elapsedMs / 1000).toFixed(2)}s`
    : "";
  return (
    <div className="notebook-cell" data-status={status} data-kind={kind}>
      <div className="cell-meta">
        {kind === "markdown" && <span className="cell-label">{language}</span>}
        <span className="cell-state">
          <span className="cell-state-label">{stateLabel}</span>
          {stateTime && <> <span className="cell-state-time">{stateTime}</span></>}
        </span>
        <CellActions index={index} runDisabled={disabled} onRunFromHere={kind === "lua" ? onRunFromHere : undefined}
                     onMove={onMove} onDuplicate={onDuplicate} onDelete={onDelete} />
      </div>
      {kind === "lua" && (
        <div className="cell-gutter"><RunButton status={status} disabled={disabled} onClick={onRun} /></div>
      )}
      <div className="cell-content">
        {kind === "lua"
        ? <div className="tray">
            <CellEditor code={code} label={label} onRun={onRun} onChange={onChange} onMount={onMount} complete={onComplete} />
          </div>
        : <MarkdownEditor code={code} label={label} editing={selected} onChange={onChange} onMount={onMount} />}
        <CellOutput items={output} disabled={disabled} onCommit={onWidget} />
      </div>
    </div>
  );
}
