// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { FormEvent } from "react";
import type { CreateDraft } from "./useWorkspaceBrowser";

interface Props {
  creating: CreateDraft;
  problem: string;
  mutating: boolean;
  onChange(name: string): void;
  onSubmit(event: FormEvent): void;
  onCancel(): void;
}

export function WorkspaceCreateForm({ creating, problem, mutating, onChange, onSubmit, onCancel }: Props) {
  return (
    <form className="workspace-create" onSubmit={onSubmit}>
      <input
        className="workspace-create-input"
        autoFocus
        aria-label={creating.kind === "file" ? "New file name" : "New folder name"}
        placeholder={creating.kind === "file" ? "File name" : "Folder name"}
        value={creating.name}
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => onChange(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <button type="submit" className="workspace-create-submit" disabled={Boolean(problem) || mutating}>Create</button>
      <button type="button" className="workspace-create-cancel" onClick={onCancel}>Cancel</button>
      {problem && <small className="workspace-create-error">{problem}</small>}
    </form>
  );
}
