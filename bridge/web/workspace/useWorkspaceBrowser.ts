// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  createWorkspaceEntry,
  fetchDirectory,
  fetchNotebookText,
  uploadWorkspaceFile,
  type Directory,
} from "./api";

interface Options {
  refreshToken: number;
  onAvailability(available: boolean): void;
  onOpenNotebook(filename: string, read: () => Promise<string>): void;
}

export type CreateKind = "file" | "folder";
export type CreateDraft = { kind: CreateKind; name: string };

function createNameProblem(creating: CreateDraft | undefined): string {
  if (!creating) return "";
  const name = creating.name.trim();
  return !name || /[\\/]/.test(name) || name === "." || name === ".."
    ? "Use a name without / or \\, ., or .."
    : "";
}

export function useWorkspaceBrowser({ refreshToken, onAvailability, onOpenNotebook }: Options) {
  const [listing, setListing] = useState<{ directory: Directory; path: string[] }>();
  const [status, setStatus] = useState("");
  const [importing, setImporting] = useState(false);
  const [mutating, setMutating] = useState(false);
  const [creating, setCreating] = useState<CreateDraft>();
  const [selectedFile, setSelectedFile] = useState<string>();
  const [query, setQuery] = useState("");
  const pendingFocus = useRef<string | undefined>(undefined);
  const location = useRef({ currentPath: [] as string[], destination: [] as string[], request: 0, enabled: false });
  const lastRefresh = useRef(refreshToken);
  const path = listing?.path ?? [];
  const entries = listing?.directory.entries ?? [];
  const normalized = query.trim().toLowerCase();
  const visible = entries.filter((entry) => entry.name.toLowerCase().includes(normalized));
  const folderPath = listing && [listing.directory.name, ...path].join("/");
  const createProblem = createNameProblem(creating);

  const browse = useCallback(async (target: string[], clearStatus = false) => {
    const state = location.current;
    state.destination = target;
    const sequence = ++state.request;
    try {
      const directory = await fetchDirectory(target);
      if (directory === undefined) return;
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
    if (refreshToken === lastRefresh.current) return;
    lastRefresh.current = refreshToken;
    if (location.current.enabled) void browse(location.current.destination);
  }, [refreshToken, browse]);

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

  function navigate(target: string[]) {
    setQuery("");
    void browse(target, true);
  }

  function refresh() {
    void browse(location.current.destination, true);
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
    onOpenNotebook(filename, () => fetchNotebookText(url));
  }

  function startCreate(kind: CreateKind) {
    setCreating({ kind, name: kind === "file" ? "untitled.ipynb" : "new-folder" });
  }

  async function submitCreate(event: FormEvent) {
    event.preventDefault();
    if (!creating || createProblem || importing || mutating) return;
    const kind = creating.kind;
    const name = creating.name.trim();
    const target = [...path, name];
    const targetPath = target.join("/");
    setMutating(true);
    setStatus(kind === "file" ? "Creating file…" : "Creating folder…");
    try {
      await createWorkspaceEntry(kind, name, target);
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
          await uploadWorkspaceFile(directory, file);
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

  return {
    listing,
    status,
    importing,
    mutating,
    creating,
    setCreating,
    selectedFile,
    setSelectedFile,
    query,
    setQuery,
    path,
    entries,
    visible,
    folderPath,
    createProblem,
    browse,
    refresh,
    navigate,
    copyPath,
    openNotebook,
    startCreate,
    submitCreate,
    importFiles,
    setStatus,
  };
}
