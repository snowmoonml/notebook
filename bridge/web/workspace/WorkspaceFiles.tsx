// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useRef, useState } from "react";
import { endpoint } from "./api";
import { FileIcon } from "./FileIcon";
import { WorkspaceCreateForm } from "./WorkspaceCreateForm";
import { WorkspaceEntryRow } from "./WorkspaceEntryRow";
import { WorkspaceHeader } from "./WorkspaceHeader";
import { useWorkspaceBrowser } from "./useWorkspaceBrowser";

interface Props {
  refreshToken: number;
  onAvailability(available: boolean): void;
  notebookOpenDisabled: boolean;
  onOpenNotebook(filename: string, read: () => Promise<string>): void;
}

export function WorkspaceFiles({ refreshToken, onAvailability, notebookOpenDisabled, onOpenNotebook }: Props) {
  const browser = useWorkspaceBrowser({ refreshToken, onAvailability, onOpenNotebook });
  const [filterOpen, setFilterOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const {
    listing, status, importing, mutating, creating, setCreating, selectedFile, setSelectedFile,
    query, setQuery, path, entries, visible, folderPath, createProblem, refresh, navigate, copyPath,
    openNotebook, startCreate, submitCreate, importFiles, setStatus,
  } = browser;

  function closeFilter() {
    setFilterOpen(false);
    setQuery("");
  }

  return (
    <div className="workspace-files">
      <WorkspaceHeader
        folderPath={folderPath}
        hasListing={Boolean(listing)}
        importing={importing}
        mutating={mutating}
        onStartCreate={startCreate}
      />
      {creating && (
        <WorkspaceCreateForm
          creating={creating}
          problem={createProblem}
          mutating={mutating}
          onChange={(name) => setCreating({ ...creating, name })}
          onSubmit={(event) => void submitCreate(event)}
          onCancel={() => setCreating(undefined)}
        />
      )}
      <div className="workspace-actions" role="group" aria-label="Project file actions">
        <button
          type="button"
          className="project-icon"
          aria-label="Back"
          disabled={path.length === 0}
          title="Back to parent folder"
          onClick={() => navigate(path.slice(0, -1))}
        >
          <FileIcon name="back" />
        </button>
        <button
          type="button"
          className="project-icon"
          aria-label="Filter files"
          title="Filter files"
          ref={filterToggle}
          disabled={!listing}
          aria-expanded={filterOpen}
          onClick={() => filterOpen ? closeFilter() : setFilterOpen(true)}
        >
          <FileIcon name="search" />
        </button>
        <button
          type="button"
          className="project-icon"
          aria-label="Import files"
          title="Import files"
          disabled={importing || !listing}
          onClick={() => input.current?.click()}
        >
          <FileIcon name="upload" />
        </button>
        <button
          type="button"
          className="project-icon"
          aria-label="Refresh files"
          title="Refresh files"
          onClick={refresh}
        >
          <FileIcon name="refresh" />
        </button>
      </div>
      {filterOpen && (
        <input
          className="workspace-filter"
          type="search"
          aria-label="Filter files in this folder"
          placeholder="Filter files"
          value={query}
          autoFocus
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            closeFilter();
            filterToggle.current?.focus();
          }}
        />
      )}
      <input
        ref={input}
        type="file"
        multiple
        hidden
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          void importFiles(files);
        }}
      />
      <ul className="workspace-entries" aria-label="Workspace files">
        {visible.map((entry) => {
          const target = [...path, entry.name];
          const targetPath = target.join("/");
          return (
            <WorkspaceEntryRow
              key={targetPath}
              entry={entry}
              target={target}
              fileUrl={endpoint("/workspace/file", target)}
              selected={selectedFile === targetPath}
              openDisabled={notebookOpenDisabled}
              onNavigate={navigate}
              onOpenNotebook={openNotebook}
              onSelectFile={(selectedPath, filename) => {
                setSelectedFile(selectedPath);
                setStatus(`Selected ${filename}`);
              }}
              onCopyPath={(targetPath) => void copyPath(targetPath)}
            />
          );
        })}
        {listing && !visible.length && (
          <li className="workspace-status">{entries.length ? "No files match your filter." : "This folder is empty."}</li>
        )}
      </ul>
      <p className="workspace-status" role="status">{status}</p>
    </div>
  );
}
