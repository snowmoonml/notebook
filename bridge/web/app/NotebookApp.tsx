// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { NotebookShell } from "../layout/NotebookShell";
import type { NotebookActions, NotebookStore } from "./types";
import { useNotebookState } from "./useNotebookState";

interface Props {
  store: NotebookStore;
  actions: NotebookActions;
}

export function NotebookApp({ store, actions }: Props) {
  const state = useNotebookState(store);
  return <NotebookShell state={state} actions={actions} />;
}
