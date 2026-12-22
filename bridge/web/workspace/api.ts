// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { isObject, newCell, newNotebook, writeNotebook } from "../documents/ipynb";

export type Entry = { name: string; kind: "directory" | "file" };
export type Directory = { name: string; root: string; entries: Entry[] };
export type WorkspaceRoute = "/workspace" | "/workspace/file" | "/workspace/directory";

function decodeDirectory(value: unknown): Directory {
  if (!isObject(value) || typeof value.name !== "string" || typeof value.root !== "string" ||
      !Array.isArray(value.entries)) {
    throw new Error("The workspace returned an invalid file list.");
  }
  const entries = value.entries.map((entry: unknown): Entry => {
    if (!isObject(entry) || typeof entry.name !== "string" ||
        (entry.kind !== "directory" && entry.kind !== "file")) {
      throw new Error("The workspace returned an invalid file entry.");
    }
    return { name: entry.name, kind: entry.kind };
  });
  return { name: value.name, root: value.root, entries };
}

export function endpoint(route: WorkspaceRoute, path: string[]): string {
  return route + "?" + new URLSearchParams({ path: path.join("/") });
}

export async function responseError(response: Response): Promise<Error> {
  const body: unknown = await response.json().catch(() => null);
  return new Error(isObject(body) && typeof body.error === "string"
    ? body.error : `The workspace request failed (${response.status}).`);
}

export async function fetchDirectory(path: string[]): Promise<Directory | undefined> {
  const response = await fetch(endpoint("/workspace", path));
  if (response.status === 204) return undefined;
  if (!response.ok) throw await responseError(response);
  return decodeDirectory(await response.json());
}

export async function fetchNotebookText(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw await responseError(response);
  return response.text();
}

export async function createWorkspaceEntry(kind: "file" | "folder", name: string, target: string[]): Promise<void> {
  const route: WorkspaceRoute = kind === "file" ? "/workspace/file" : "/workspace/directory";
  const body = kind === "file"
    ? (/[.]ipynb$/i.test(name) ? writeNotebook(newNotebook([newCell("lua")])) : new Blob([]))
    : undefined;
  const response = await fetch(endpoint(route, target), {
    method: "POST",
    headers: { "X-Snowmoon-Workspace": "1" },
    body,
  });
  if (!response.ok) throw await responseError(response);
}

export async function uploadWorkspaceFile(directory: string[], file: File): Promise<void> {
  const response = await fetch(endpoint("/workspace/file", [...directory, file.name]), {
    method: "POST",
    headers: { "X-Snowmoon-Workspace": "1" },
    body: file,
  });
  if (!response.ok) throw await responseError(response);
}
