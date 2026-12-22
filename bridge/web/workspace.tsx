// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from "react";
import { isObject, newCell, newNotebook, writeNotebook } from "./documents/ipynb";

type Entry = { name: string; kind: "directory" | "file" };
type Directory = { name: string; root: string; entries: Entry[] };

function decodeDirectory(value: unknown): Directory {
  if (!isObject(value) || typeof value.name !== "string" || typeof value.root !== "string" ||
      !Array.isArray(value.entries))
    throw new Error("The workspace returned an invalid file list.");
  const entries = value.entries.map((entry: unknown): Entry => {
    if (!isObject(entry) || typeof entry.name !== "string" ||
        (entry.kind !== "directory" && entry.kind !== "file"))
      throw new Error("The workspace returned an invalid file entry.");
    return { name: entry.name, kind: entry.kind };
  });
  return { name: value.name, root: value.root, entries };
}

function endpoint(route: "/workspace" | "/workspace/file" | "/workspace/directory", path: string[]): string {
  return route + "?" + new URLSearchParams({ path: path.join("/") });
}

async function responseError(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  return new Error(isObject(body) && typeof body.error === "string"
    ? body.error : `The workspace request failed (${response.status}).`);
}

export type WorkspaceView = { refresh(): void };

const icons = {
  back: "M7 3 2 8l5 5M2 8h12",
  search: "M11 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zm-1.2 2.8L14 14",
  upload: "M8 11V2M5 5l3-3 3 3M3 11v3h10v-3",
  folder: "M2 4h4l2 2h8v7H2z",
  file: "M4 2h6l3 3v9H4zM10 2v4h3",
  refresh: "M13.5 6.5A5.5 5.5 0 1 0 13 11m.5-8v4H9.5",
  download: "M8 2v8m-3-3 3 3 3-3M3 11v3h10v-3",
  copy: "M6 6h7v8H6zM3 11V3h7",
};

function FileIcon({ name }: { name: keyof typeof icons }) {
  return <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor"
              strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={icons[name]} />
  </svg>;
}

interface Props {
  ref: Ref<WorkspaceView>;
  onAvailability(available: boolean): void;
  notebookOpenDisabled: boolean;
  onOpenNotebook(filename: string, read: () => Promise<string>): void;
}

export function WorkspaceFiles({ ref, onAvailability, notebookOpenDisabled, onOpenNotebook }: Props) {
  const [listing, setListing] = useState<{ directory: Directory; path: string[] }>();
  const [status, setStatus] = useState("");
  const [importing, setImporting] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [creating, setCreating] = useState<{ kind: "file" | "folder"; name: string }>();
  const [selectedFile, setSelectedFile] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const filterToggle = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | undefined>(undefined);
  const location = useRef({ currentPath: [] as string[], destination: [] as string[], request: 0, enabled: false });
  const path = listing?.path ?? [];
  const entries = listing?.directory.entries ?? [];
  const normalized = query.trim().toLowerCase();
  const visible = entries.filter((entry) => entry.name.toLowerCase().includes(normalized));
  const folderPath = listing && [listing.directory.name, ...path].join("/");

  const browse = useCallback(async (target: string[], clearStatus = false) => {
    const state = location.current;
    state.destination = target;
    const sequence = ++state.request;
    try {
      const response = await fetch(endpoint("/workspace", target));
      if (response.status === 204) return;
      if (!response.ok) throw await responseError(response);
      const directory = decodeDirectory(await response.json());
      if (sequence !== state.request) return;
      state.enabled = true;
      state.currentPath = target;
      onAvailability(true);
      setListing({ directory, path: target });
      if (clearStatus) setStatus("");
    } catch (error) {
      if (sequence !== state.request) return;
      state.destination = state.currentPath;
      onAvailability(true);
      setStatus(error instanceof Error ? error.message : "Could not list workspace files.");
    }
  }, [onAvailability]);

  useEffect(() => { void browse([]); }, [browse]);
  useEffect(() => {
    const target = pendingFocus.current;
    if (!listing || !target) return;
    pendingFocus.current = undefined;
    const element = Array.from(document.querySelectorAll<HTMLElement>("[data-workspace-path]"))
      .find((candidate) => candidate.dataset.workspacePath === target);
    if (element) {
      element.scrollIntoView({ block: "nearest" });
      element.focus();
    }
  }, [listing]);
  useEffect(() => {
    if (!menuOpen) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);
  useImperativeHandle(ref, () => ({
    refresh() {
      if (location.current.enabled) void browse(location.current.destination);
    },
  }), [browse]);

  function navigate(target: string[]) {
    setQuery("");
    void browse(target, true);
  }

  function closeFilter() {
    setFilterOpen(false);
    setQuery("");
  }

  async function copyPath(target: string[]) {
    const root = listing?.directory.root?.replace(/\/+$/, "") ?? "";
    const fullPath = root ? `${root}/${target.join("/")}` : target.join("/");
    try {
      await navigator.clipboard.writeText(fullPath);
      setStatus("Full path copied");
    } catch {
      setStatus(`Full path: ${fullPath}`);
    }
  }

  function openNotebook(filename: string, url: string) {
    const target = [...path, filename];
    setSelectedFile(target.join("/"));
    onOpenNotebook(filename, async () => {
      const response = await fetch(url);
      if (!response.ok) throw await responseError(response);
      return response.text();
    });
  }

  function startCreate(kind: "file" | "folder") {
    setMenuOpen(false);
    setCreating({ kind, name: kind === "file" ? "untitled.ipynb" : "new-folder" });
  }

  const createName = creating?.name.trim() ?? "";
  const createProblem = creating
    ? (!createName || /[\\/]/.test(createName) || createName === "." || createName === ".."
      ? "Use a name without / or \\, ., or .." : "")
    : "";

  async function submitCreate(event: FormEvent) {
    event.preventDefault();
    if (!creating || createProblem || importing || mutating) return;
    const kind = creating.kind;
    const name = createName;
    const target = [...path, name];
    const targetPath = target.join("/");
    setMutating(true);
    setStatus(kind === "file" ? "Creating file…" : "Creating folder…");
    try {
      const route = kind === "file" ? "/workspace/file" : "/workspace/directory";
      const body = kind === "file"
        ? (/[.]ipynb$/i.test(name) ? writeNotebook(newNotebook([newCell("lua")])) : new Blob([]))
        : undefined;
      const response = await fetch(endpoint(route, target), {
        method: "POST", headers: { "X-Snowmoon-Workspace": "1" },
        body,
      });
      if (!response.ok) throw await responseError(response);
      setCreating(undefined);
      setQuery("");
      setSelectedFile(kind === "file" ? targetPath : undefined);
      pendingFocus.current = targetPath;
      await browse(location.current.destination);
      setStatus(kind === "file" ? `Created file ${name}` : `Created folder ${name}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message
        : kind === "file" ? "Could not create file." : "Could not create folder.");
    } finally {
      setMutating(false);
    }
  }

  async function importFiles(selected: File[]) {
    if (!selected.length) return;
    const directory = path;
    setImporting(true);
    setStatus("Importing…");
    const failures: string[] = [];
    let imported = 0;
    try {
      for (const file of selected) {
        try {
          const response = await fetch(endpoint("/workspace/file", [...directory, file.name]), {
            method: "POST",
            headers: { "X-Snowmoon-Workspace": "1" },
            body: file,
          });
          if (!response.ok) throw await responseError(response);
          imported++;
        } catch (error) {
          failures.push(`${file.name}: ${error instanceof Error ? error.message : "Import failed."}`);
        }
      }
      await browse(location.current.destination);
      const success = imported === 1 ? "Imported 1 file." : `Imported ${imported} files.`;
      setStatus([imported ? success : "", ...failures].filter(Boolean).join(" "));
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="workspace-files">
      <div className="workspace-section-header">
        <span className="workspace-path" aria-label="Current folder">{folderPath ?? "Project files"}</span>
        <div className="workspace-header-actions">
          <button type="button" className="workspace-header-button" aria-label="New file" title="New file"
                  disabled={!listing || importing || mutating} onClick={() => startCreate("file")}>
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
              <path d="M12 4V12M12 12V20M12 12H4M12 12H20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <div className="workspace-menu" ref={menu}>
            <button type="button" className="workspace-header-button" aria-label="Project options"
                    title="Project options" aria-haspopup="menu" aria-expanded={menuOpen}
                    disabled={!listing || importing || mutating} onClick={() => setMenuOpen(!menuOpen)}>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M12 13C12.5523 13 13 12.5523 13 12C13 11.4477 12.5523 11 12 11C11.4477 11 11 11.4477 11 12C11 12.5523 11.4477 13 12 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M20 13C20.5523 13 21 12.5523 21 12C21 11.4477 20.5523 11 20 11C19.4477 11 19 11.4477 19 12C19 12.5523 19.4477 13 20 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M4 13C4.55228 13 5 12.5523 5 12C5 11.4477 4.55228 11 4 11C3.44772 11 3 11.4477 3 12C3 12.5523 3.44772 13 4 13Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {menuOpen && (
              <div className="workspace-menu-items" role="menu">
                <button type="button" role="menuitem" onClick={() => startCreate("folder")}>New folder</button>
              </div>
            )}
          </div>
        </div>
      </div>
      {creating && (
        <form className="workspace-create" onSubmit={(event) => void submitCreate(event)}>
          <input className="workspace-create-input" autoFocus
                 aria-label={creating.kind === "file" ? "New file name" : "New folder name"}
                 placeholder={creating.kind === "file" ? "File name" : "Folder name"}
                 value={creating.name}
                 onFocus={(event) => event.currentTarget.select()}
                 onChange={(event) => setCreating({ ...creating, name: event.currentTarget.value })}
                 onKeyDown={(event) => {
                   if (event.key === "Escape") { event.preventDefault(); setCreating(undefined); }
                 }} />
          <button type="submit" className="workspace-create-submit" disabled={Boolean(createProblem) || mutating}>Create</button>
          <button type="button" className="workspace-create-cancel" onClick={() => setCreating(undefined)}>Cancel</button>
          {createProblem && <small className="workspace-create-error">{createProblem}</small>}
        </form>
      )}
      <div className="workspace-actions" role="group" aria-label="Project file actions">
        <button type="button" className="project-icon" aria-label="Back" disabled={path.length === 0}
                title="Back to parent folder" onClick={() => navigate(path.slice(0, -1))}>
          <FileIcon name="back" />
        </button>
        <button type="button" className="project-icon" aria-label="Filter files" title="Filter files"
                ref={filterToggle} disabled={!listing} aria-expanded={filterOpen}
                onClick={() => filterOpen ? closeFilter() : setFilterOpen(true)}>
          <FileIcon name="search" />
        </button>
        <button type="button" className="project-icon" aria-label="Import files" title="Import files"
                disabled={importing || !listing} onClick={() => input.current?.click()}>
          <FileIcon name="upload" />
        </button>
        <button type="button" className="project-icon" aria-label="Refresh files" title="Refresh files"
                onClick={() => void browse(location.current.destination, true)}><FileIcon name="refresh" /></button>
      </div>
      {filterOpen && (
        <input className="workspace-filter" type="search" aria-label="Filter files in this folder"
               placeholder="Filter files" value={query} autoFocus onChange={(event) => setQuery(event.currentTarget.value)}
               onKeyDown={(event) => {
                 if (event.key !== "Escape") return;
                 event.preventDefault();
                 event.stopPropagation();
                 closeFilter();
                 filterToggle.current?.focus();
               }} />
      )}
      <input ref={input} type="file" multiple hidden onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        void importFiles(files);
      }} />
      <ul className="workspace-entries" aria-label="Workspace files">
        {visible.map((entry) => {
          const target = [...path, entry.name];
          const fileUrl = endpoint("/workspace/file", target);
          return (
            <li key={target.join("/")}>
              {entry.kind === "directory"
                ? <button type="button" className="workspace-entry" title={entry.name}
                          data-workspace-path={target.join("/")}
                          aria-label={`Open folder ${entry.name}`} onClick={() => navigate(target)}>
                    <FileIcon name="folder" /><span>{entry.name}</span>
                  </button>
                : <>
                    {/\.ipynb$/i.test(entry.name)
                      ? <button type="button" className="workspace-entry" title={entry.name}
                                data-workspace-path={target.join("/")} disabled={notebookOpenDisabled}
                                aria-label={`Open notebook ${entry.name}`} aria-current={selectedFile === target.join("/") ? "true" : undefined}
                                onClick={() => openNotebook(entry.name, fileUrl)}>
                          <FileIcon name="file" /><span>{entry.name}</span>
                        </button>
                      : <button type="button" className="workspace-entry" title={entry.name}
                                data-workspace-path={target.join("/")}
                                aria-label={`Select file ${entry.name}`} aria-current={selectedFile === target.join("/") ? "true" : undefined}
                                onClick={() => {
                                  setSelectedFile(target.join("/"));
                                  setStatus(`Selected ${entry.name}`);
                                }}>
                          <FileIcon name="file" /><span>{entry.name}</span>
                        </button>}
                    <button type="button" className="project-icon" title="Copy full path"
                            aria-label={`Copy full path for ${entry.name}`} onClick={() => void copyPath(target)}><FileIcon name="copy" /></button>
                    <a className="project-icon" title="Download file" aria-label={`Download ${entry.name}`}
                       href={fileUrl} download={entry.name}><FileIcon name="download" /></a>
                  </>}
            </li>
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
