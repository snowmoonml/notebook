// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { FileIcon } from "./FileIcon";

interface Entry {
  name: string;
  kind: "directory" | "file";
}

interface Props {
  entry: Entry;
  target: string[];
  fileUrl: string;
  selected: boolean;
  openDisabled: boolean;
  onNavigate(target: string[]): void;
  onOpenNotebook(filename: string, url: string): void;
  onSelectFile(targetPath: string, filename: string): void;
  onCopyPath(target: string[]): void;
}

export function WorkspaceEntryRow({
  entry,
  target,
  fileUrl,
  selected,
  openDisabled,
  onNavigate,
  onOpenNotebook,
  onSelectFile,
  onCopyPath,
}: Props) {
  const targetPath = target.join("/");

  if (entry.kind === "directory") {
    return (
      <li>
        <button
          type="button"
          className="workspace-entry"
          title={entry.name}
          data-workspace-path={targetPath}
          aria-label={`Open folder ${entry.name}`}
          onClick={() => onNavigate(target)}
        >
          <FileIcon name="folder" /><span>{entry.name}</span>
        </button>
      </li>
    );
  }

  const isNotebook = /\.ipynb$/i.test(entry.name);
  return (
    <li>
      {isNotebook
        ? (
          <button
            type="button"
            className="workspace-entry"
            title={entry.name}
            data-workspace-path={targetPath}
            disabled={openDisabled}
            aria-label={`Open notebook ${entry.name}`}
            aria-current={selected ? "true" : undefined}
            onClick={() => onOpenNotebook(entry.name, fileUrl)}
          >
            <FileIcon name="file" /><span>{entry.name}</span>
          </button>
        )
        : (
          <button
            type="button"
            className="workspace-entry"
            title={entry.name}
            data-workspace-path={targetPath}
            aria-label={`Select file ${entry.name}`}
            aria-current={selected ? "true" : undefined}
            onClick={() => onSelectFile(targetPath, entry.name)}
          >
            <FileIcon name="file" /><span>{entry.name}</span>
          </button>
        )}
      <button
        type="button"
        className="project-icon"
        title="Copy full path"
        aria-label={`Copy full path for ${entry.name}`}
        onClick={() => onCopyPath(target)}
      >
        <FileIcon name="copy" />
      </button>
      <a
        className="project-icon"
        title="Download file"
        aria-label={`Download ${entry.name}`}
        href={fileUrl}
        download={entry.name}
      >
        <FileIcon name="download" />
      </a>
    </li>
  );
}
