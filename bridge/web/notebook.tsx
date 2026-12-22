// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { NotebookApp } from "./app/NotebookApp";
import { NotebookController } from "./app/NotebookController";
import { createNotebookStore, initialNotebookState } from "./app/types";

const host = document.getElementById("app");
if (!host) throw new Error("Notebook root element is missing");

const store = createNotebookStore(initialNotebookState);
const controller = new NotebookController(store);
const root = createRoot(host);

// Commit the shell DOM before mounting the imperative CodeMirror cell views,
// which create their own React roots.
flushSync(() => {
  root.render(<NotebookApp store={store} actions={controller.notebookActions} />);
});
controller.start();
