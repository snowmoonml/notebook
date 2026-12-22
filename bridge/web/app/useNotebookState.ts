// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useSyncExternalStore } from "react";
import type { NotebookStore, NotebookUiState } from "./types";

export function useNotebookState(store: NotebookStore): NotebookUiState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
