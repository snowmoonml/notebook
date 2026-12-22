// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useLayoutEffect, useRef, useState } from "react";
import type { NotebookActions } from "../app/types";
import type { FileState } from "../documents/files";

export function NotebookTitle({ file, rename }: { file: FileState; rename: NotebookActions["rename"] }) {
  const [draft, setDraft] = useState<string | null>(null);
  const titleButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useLayoutEffect(() => {
    if (draft === null && restoreFocus.current) {
      restoreFocus.current = false;
      titleButton.current?.focus();
    }
  }, [draft]);

  function finish(refocus: boolean) {
    restoreFocus.current = refocus;
    setDraft(null);
  }

  if (draft !== null) {
    return (
      <form
        className="notebook-title-edit"
        onSubmit={(event) => {
          event.preventDefault();
          if (rename(draft)) finish(true);
        }}
      >
        <input
          aria-label="Notebook title"
          value={draft}
          enterKeyHint="done"
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setDraft(event.currentTarget.value)}
          onBlur={(event) => {
            if (rename(event.currentTarget.value)) finish(false);
          }}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            finish(true);
          }}
        />
      </form>
    );
  }

  return (
    <h1 id="notebook-title">
      <button
        type="button"
        ref={titleButton}
        className="notebook-title-button"
        title="Rename notebook"
        disabled={file.busy}
        onClick={() => setDraft(file.name)}
      >
        <span>{file.name}</span>
      </button>
    </h1>
  );
}
