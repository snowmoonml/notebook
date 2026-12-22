// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { CellKind } from "../cells/notebook-cell";
import type { RunState } from "../cells/run-button";
import { defaultNotebookTitle, type FileState } from "../documents/files";

export type CellLink = {
  id: string;
  title: string;
  kind: CellKind;
  status: RunState;
  current: boolean;
};

export type SidebarTab = "cells" | "files";

export interface NotebookUiState {
  file: FileState;
  cellLinks: CellLink[];
  message: string;
  ready: boolean;
  working: boolean;
  executing: boolean;
  stopping: boolean;
  workspaceRefresh: number;
}

export interface NotebookActions {
  create(): void;
  rename(title: string): boolean;
  open(chooseFile: () => void): void;
  openFile(file: File): void;
  openWorkspaceNotebook(filename: string, read: () => Promise<string>): void;
  save(asCopy: boolean): void;
  exportNotebook(): void;
  exportHtml(): void;
  run(restart: boolean): void;
  reset(): void;
  stop(): void;
  appendCell(kind: CellKind): void;
  focusCell(id: string): void;
}

export interface NotebookStore {
  getState(): NotebookUiState;
  subscribe(listener: () => void): () => void;
  update(patch: Partial<NotebookUiState>): void;
}

export function createNotebookStore(initial: NotebookUiState): NotebookStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(patch) {
      state = { ...state, ...patch };
      for (const listener of [...listeners]) listener();
    },
  };
}

export const initialNotebookState: NotebookUiState = {
  file: { name: defaultNotebookTitle, message: "", busy: false },
  cellLinks: [],
  message: "Connecting…",
  ready: false,
  working: false,
  executing: false,
  stopping: false,
  workspaceRefresh: 0,
};
