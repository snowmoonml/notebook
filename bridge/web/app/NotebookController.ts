// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { readWidget, type OutputItem, type Widget, type WidgetValue } from "../cells/cell-output";
import { mountCell, type CellView } from "../cells/mount-cell";
import type { CellKind } from "../cells/notebook-cell";
import type { CompletionResultData } from "../cells/cell-editor";
import type { RunState } from "../cells/run-button";
import { notebookFiles } from "../documents/files";
import {
  isObject,
  newCell,
  newNotebook,
  type NotebookCell as NotebookCellModel,
  type NotebookDocument,
} from "../documents/ipynb";
import { captureOutput, mergeStreams } from "../documents/output";
import { ExecutionStopped, NotebookSession, type CellEvent } from "../session";
import type { NotebookActions, NotebookStore } from "./types";

interface WidgetRecord {
  cell: CellRuntime;
  item: { widget: Widget };
}

interface CellRuntime {
  kind: CellKind;
  model: NotebookCellModel;
  view: CellView;
  output: OutputItem[];
  status: RunState;
  section: HTMLElement;
  gap: HTMLElement;
  title: string;
  pendingClear: boolean;
}

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing notebook element #${id}`);
  return element as T;
}

function cellTitle(kind: CellKind, source: string): string {
  const line = source.split(/\r?\n/).find((candidate) =>
    candidate.trim() && (kind !== "lua" || !candidate.trimStart().startsWith("--")));
  const title = line?.trim() ?? "";
  return (kind === "markdown" ? title.replace(/^#{1,6}\s+/, "").replace(/\s+#+$/, "") : title).slice(0, 120);
}

const DEFAULT_CELLS = [
  newCell("lua", 'value = 42\ngain = snowmoon.slider("Gain", 0, 10, 1, 3)\nprint(jit.version)'),
  newCell("lua", 'print("Value from cell 1:", value)\nprint("Gain:", gain:get())'),
  newCell("lua", [
    "local loss = {1.20, 0.92, 0.71, 0.55, 0.44, 0.36, 0.30, 0.26, 0.23, 0.21}",
    'snowmoon.plot(loss, "Training loss by epoch")',
  ].join("\n")),
];

/**
 * Owns the notebook document, kernel session, imperative cell views, and file
 * lifecycle. The React shell observes UI-ready state through NotebookStore.
 */
export class NotebookController {
  private readonly store: NotebookStore;
  private readonly session: NotebookSession;
  private readonly files: ReturnType<typeof notebookFiles>;
  private readonly actions: NotebookActions;
  private readonly widgets = new Map<string, WidgetRecord>();
  private readonly cells: CellRuntime[] = [];
  private nextCellId = 1;
  private activeCell?: CellRuntime;
  private working = false;
  private executing = false;
  private stopping = false;
  private started = false;
  private documentModel: NotebookDocument = newNotebook();

  constructor(store: NotebookStore) {
    this.store = store;
    this.files = notebookFiles({
      snapshot: () => ({
        ...this.documentModel,
        cells: this.cells.map((cell) => ({ ...cell.model, source: cell.view.input.value })),
      }),
      replace: async (notebook) => {
        this.working = true;
        this.refreshControls();
        try {
          if (this.session.ready) await this.session.request({ type: "reset" });
          this.loadNotebook(notebook);
          this.setStatus(this.session.ready ? "Ready · LuaJIT starts with the first cell" : "Disconnected");
        } finally {
          this.working = false;
          this.refreshControls();
        }
      },
      canReplace: () => !this.working,
      create: () => newNotebook([newCell("lua")]),
      onState: (file) => {
        document.title = `${file.name} · Snowmoon`;
        this.store.update({ file });
      },
    });
    this.session = new NotebookSession((ready) => {
      this.setStatus(ready ? "Ready · LuaJIT starts with the first cell" : "Disconnected. Reload for a new session.");
      this.refreshControls();
    });
    this.actions = {
      create: () => this.files.create(),
      rename: (title) => this.files.rename(title),
      open: (chooseFile) => this.files.open(chooseFile),
      openFile: (file) => this.files.openFile(file),
      openWorkspaceNotebook: (filename, read) => this.files.openWorkspaceNotebook(filename, read),
      save: (asCopy) => this.files.save(asCopy),
      exportNotebook: () => this.files.exportNotebook(),
      exportHtml: () => this.files.exportHtml(),
      run: (restart) => {
        void this.work(async () => {
          if (restart) {
            await this.reset();
            this.files.changed();
          }
          return this.runCells();
        }, true);
      },
      reset: () => {
        void this.work(async () => {
          await this.reset();
          this.files.changed();
          return "Kernel reset";
        });
      },
      stop: () => {
        if (!this.session.stop()) return;
        this.stopping = true;
        this.refreshControls();
        this.setStatus("Stopping…");
      },
      appendCell: (kind) => this.insertCell(this.cells.length, kind),
      focusCell: (id) => {
        const cell = this.cells.find((item) => item.section.id === id);
        if (cell) this.focusCell(cell);
      },
    };
  }

  get notebookActions(): NotebookActions {
    return this.actions;
  }

  readonly start = () => {
    if (this.started) return;
    this.started = true;
    this.loadNotebook(this.files.restored ?? newNotebook(DEFAULT_CELLS));
  };

  private async complete(code: string, cursor: number): Promise<CompletionResultData> {
    const empty = { matches: [], cursorStart: cursor, cursorEnd: cursor };
    if (!this.session.ready || this.working) return empty;
    try {
      const result = await this.session.request({ type: "complete", code, cursor });
      return {
        matches: result.matches ?? [],
        cursorStart: result.cursorStart ?? cursor,
        cursorEnd: result.cursorEnd ?? cursor,
      };
    } catch {
      return empty;
    }
  }

  private async commitWidget(id: string, value: WidgetValue): Promise<void> {
    const active = this.widgets.get(id);
    if (!active) return;
    await this.work(async () => {
      const result = await this.session.request({ type: "widget", id, value }, this.receive());
      if (!result.succeeded) throw new Error("The kernel did not accept the widget update");
      this.markStale(this.cells.indexOf(active.cell) + 1);
      return "Widget updated";
    });
  }

  private clearOutput(cell: CellRuntime): void {
    for (const item of cell.output) {
      if ("widget" in item) this.widgets.delete(item.widget.id);
    }
    cell.output = [];
    cell.view.setOutput(cell.output);
  }

  private resetOutput(cell: CellRuntime): void {
    this.clearOutput(cell);
    if (cell.model.cell_type === "code") {
      cell.model.outputs = [];
      cell.model.execution_count = null;
    }
    cell.pendingClear = false;
  }

  private refreshControls(): void {
    const disabled = this.working || !this.session.ready;
    document.querySelectorAll<HTMLButtonElement>("[data-run-control]").forEach((button) => {
      button.disabled = disabled;
    });
    document.querySelectorAll<HTMLButtonElement>("[data-edit-control]").forEach((button) => {
      button.disabled = this.working;
    });
    for (const cell of this.cells) {
      cell.view.setDisabled(disabled);
      cell.view.input.setReadOnly(this.working);
    }
    this.store.update({
      ready: this.session.ready,
      working: this.working,
      executing: this.executing,
      stopping: this.stopping,
    });
  }

  private receive(cell?: CellRuntime) {
    return (event: CellEvent) => {
      if (cell?.pendingClear) this.resetOutput(cell);
      const { type, content } = event;
      if (type === "comm_msg") {
        const active = this.widgets.get(typeof content.comm_id === "string" ? content.comm_id : "");
        if (active && isObject(content.data) && "value" in content.data) {
          const widget = active.item.widget;
          const value = content.data.value;
          let valid = false;
          if (widget.kind === "toggle" && typeof value === "boolean") {
            widget.value = value;
            valid = true;
          } else if (widget.kind === "select" && typeof value === "string" && widget.options.includes(value)) {
            widget.value = value;
            valid = true;
          } else if (widget.kind === "text" && typeof value === "string" && value.length <= 500) {
            widget.value = value;
            valid = true;
          } else if ((widget.kind === "slider" || widget.kind === "number") &&
            typeof value === "number" && Number.isFinite(value)) {
            widget.value = value;
            valid = true;
          }
          if (valid) active.cell.view.setOutput(active.cell.output);
        }
      }
      if (!cell) return;
      const entry = captureOutput(event);
      if (entry) {
        const last = cell.output.at(-1);
        const merged = last && "entry" in last ? mergeStreams(last.entry, entry) : undefined;
        if (merged && last && "entry" in last) {
          const modelOutputs = cell.model.cell_type === "code" ? cell.model.outputs : undefined;
          if (modelOutputs) modelOutputs[modelOutputs.length - 1] = merged;
          last.entry = merged;
        } else {
          if (cell.model.cell_type === "code") cell.model.outputs.push(entry);
          cell.output.push({ entry });
        }
        cell.view.setOutput(cell.output);
      }
      if (type === "comm_open") {
        const widget = readWidget(content);
        if (!widget) return;
        const previous = this.widgets.get(widget.id);
        if (previous) {
          previous.cell.output = previous.cell.output.filter((item) => item !== previous.item);
          previous.cell.view.setOutput(previous.cell.output);
        }
        const item = { widget };
        this.widgets.set(widget.id, { cell, item });
        cell.output.push(item);
        cell.view.setOutput(cell.output);
      }
    };
  }

  private setStatus(message: string): void {
    this.store.update({ message });
  }

  private refreshWorkspace(): void {
    const { workspaceRefresh } = this.store.getState();
    this.store.update({ workspaceRefresh: workspaceRefresh + 1 });
  }

  private async work(action: () => Promise<string>, cancellable = false): Promise<void> {
    if (this.working || !this.session.ready) return;
    this.working = true;
    this.executing = cancellable;
    this.stopping = false;
    this.refreshControls();
    this.setStatus("Running…");
    try {
      this.setStatus(await action());
    } catch (error) {
      if (error instanceof ExecutionStopped && error.reset) {
        for (const { cell, item } of this.widgets.values()) {
          item.widget.active = false;
          cell.view.setOutput(cell.output);
        }
        this.widgets.clear();
        this.markStale(0);
      }
      this.setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      this.working = false;
      this.executing = false;
      this.refreshControls();
      this.refreshWorkspace();
    }
  }

  private async run(cell: CellRuntime): Promise<boolean> {
    const { view, model } = cell;
    const index = this.cells.indexOf(cell);
    this.markStale(index + 1);
    this.setCellState(cell, "running");
    cell.section.scrollIntoView({ block: "nearest" });
    cell.pendingClear = true;
    try {
      const result = await this.session.request({ type: "execute", code: view.input.value }, this.receive(cell));
      if (model.cell_type === "code") model.execution_count = result.executionCount;
      this.setCellState(cell, result.succeeded ? "ran" : "error", result.elapsedMs);
      return result.succeeded;
    } catch (error) {
      this.setCellState(cell, error instanceof ExecutionStopped ? "stale" : "error");
      throw error;
    } finally {
      if (cell.pendingClear) this.resetOutput(cell);
      this.files.changed();
      const reveal = () => {
        if (!cell.section.isConnected) return;
        const footer = document.querySelector(".statusbar")?.getBoundingClientRect();
        const limit = (footer?.top ?? window.innerHeight) - 40;
        const rect = cell.section.getBoundingClientRect();
        if (rect.bottom > limit || rect.top < 0) {
          const tall = rect.height > limit - 50;
          cell.section.scrollIntoView({ block: tall ? "end" : "nearest" });
        }
      };
      window.requestAnimationFrame(() => window.requestAnimationFrame(reveal));
      window.setTimeout(reveal, 50);
    }
  }

  private async reset(): Promise<void> {
    await this.session.request({ type: "reset" });
    for (const cell of this.cells) {
      this.clearOutput(cell);
      if (cell.model.cell_type === "code") {
        cell.model.outputs = [];
        cell.model.execution_count = null;
      }
      this.setCellState(cell, "idle");
    }
  }

  private setCellState(cell: CellRuntime, state: RunState, elapsedMs?: number): void {
    cell.status = state;
    cell.view.setStatus(state, elapsedMs);
    this.updateCellLinks();
  }

  private markStale(index: number): void {
    for (const cell of this.cells.slice(index)) {
      if (cell.status === "ran" || cell.status === "error") this.setCellState(cell, "stale");
    }
  }

  private selectCell(cell: CellRuntime): void {
    if (this.activeCell === cell) return;
    const previous = this.activeCell;
    this.activeCell = cell;
    previous?.section.removeAttribute("data-active");
    previous?.view.setSelected(false);
    cell.section.dataset.active = "";
    cell.view.setSelected(true);
    this.updateCellLinks();
  }

  private focusCell(cell: CellRuntime): void {
    this.selectCell(cell);
    cell.section.scrollIntoView({ block: "nearest" });
    cell.view.input.focus();
  }

  private insertCell(position: number, kind: CellKind): void {
    if (this.working) return;
    this.focusCell(this.addCell("", position, kind));
    this.files.changed();
  }

  private renumberCells(start: number): void {
    for (let offset = start; offset < this.cells.length; offset++) {
      const item = this.cells[offset];
      const number = offset + 1;
      item.section.setAttribute("aria-label", `Cell ${number}`);
      item.view.setIndex(number);
    }
    this.updateCellLinks();
  }

  private updateCellLinks(): void {
    this.store.update({
      cellLinks: this.cells.map((cell) => ({
        id: cell.section.id,
        title: cell.title,
        kind: cell.kind,
        status: cell.status,
        current: cell === this.activeCell,
      })),
    });
  }

  private deleteCell(cell: CellRuntime): void {
    const index = this.cells.indexOf(cell);
    if (this.working || index < 0) return;
    if ((cell.view.input.value.trim() || cell.output.length) &&
      !window.confirm(`Delete cell ${index + 1} and its contents?`)) return;
    if (this.activeCell === cell) this.activeCell = undefined;
    this.cells.splice(index, 1);
    this.removeCellView(cell);
    this.renumberCells(index);
    if (cell.kind === "lua") this.markStale(index);
    const neighbor = this.cells[index] ?? this.cells[index - 1];
    if (neighbor) this.focusCell(neighbor);
    else {
      this.activeCell = undefined;
      const child = byId("end-gap").firstElementChild;
      if (child instanceof HTMLElement) child.focus();
    }
    this.setStatus(cell.kind === "lua"
      ? "Cell deleted. Use Notebook options → Restart and run all to rebuild LuaJIT state."
      : "Markdown cell deleted.");
    this.files.changed();
  }

  private removeCellView(cell: CellRuntime): void {
    this.clearOutput(cell);
    cell.view.destroy();
    cell.section.remove();
    cell.gap.remove();
  }

  private moveCell(cell: CellRuntime, direction: -1 | 1): void {
    const index = this.cells.indexOf(cell);
    const target = index + direction;
    const neighbor = this.cells[target];
    if (this.working || !neighbor) return;
    [this.cells[index], this.cells[target]] = [neighbor, cell];
    const [first, second] = direction < 0 ? [cell, neighbor] : [neighbor, cell];
    second.gap.before(first.gap, first.section);
    this.renumberCells(Math.min(index, target));
    if (cell.kind === "lua" && neighbor.kind === "lua") this.markStale(Math.min(index, target));
    this.focusCell(cell);
    this.files.changed();
  }

  private duplicateCell(cell: CellRuntime): void {
    if (this.working) return;
    const code = cell.view.input.value;
    const model = { ...cell.model, ...newCell(cell.kind, code), metadata: cell.model.metadata };
    this.focusCell(this.addCell(code, this.cells.indexOf(cell) + 1, cell.kind, model));
    this.files.changed();
  }

  private addCell(
    code = "",
    position = this.cells.length,
    kind: CellKind = "lua",
    model: NotebookCellModel = newCell(kind, code),
  ): CellRuntime {
    const next = this.cells[position];
    const section = document.createElement("section");
    section.id = `cell-${this.nextCellId++}`;
    const gap = document.createElement("div");
    gap.className = "cell-gap";
    const cellsContainer = byId("cells");
    cellsContainer.insertBefore(gap, next?.gap ?? byId("end-gap"));
    gap.after(section);
    let cell!: CellRuntime;
    const view = mountCell(section, gap, {
      kind,
      index: position + 1,
      code,
      onRun: () => {
        void this.work(async () => (await this.run(cell) ? "Cell completed" : "Cell failed"), true);
      },
      onRunFromHere: () => {
        void this.work(() => this.runCells(this.cells.indexOf(cell)), true);
      },
      onDelete: () => this.deleteCell(cell),
      onMove: (direction) => this.moveCell(cell, direction),
      onDuplicate: () => this.duplicateCell(cell),
      onInsert: (insertKind) => this.insertCell(this.cells.indexOf(cell), insertKind),
      onWidget: (id, value) => this.commitWidget(id, value),
      onComplete: (source, cursor) => this.complete(source, cursor),
      onChange: () => {
        if (kind === "lua") {
          if (cell.status === "idle") this.setCellState(cell, "edited");
          this.markStale(this.cells.indexOf(cell));
        }
        const title = cellTitle(kind, cell.view.input.value);
        if (title !== cell.title) {
          cell.title = title;
          this.updateCellLinks();
        }
        this.files.changed();
      },
    });
    const output: OutputItem[] = model.cell_type === "code" ? model.outputs.map((entry) => ({ entry })) : [];
    cell = { kind, model, view, output, status: "idle", section, gap, title: cellTitle(kind, code), pendingClear: false };
    if (output.length) view.setOutput(output);
    section.addEventListener("focusin", (event) => {
      if (!(event.target instanceof Element)) return;
      if (!event.target.closest(".markdown-preview a")) this.selectCell(cell);
    });
    section.addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest(".markdown-preview a")) return;
      if (kind === "markdown" && this.activeCell !== cell) this.focusCell(cell);
      else this.selectCell(cell);
    }, { capture: true });
    this.cells.splice(position, 0, cell);
    if (model.cell_type === "code" && (model.execution_count !== null || output.length)) {
      this.setCellState(cell, "stale");
    }
    this.renumberCells(position);
    if (kind === "lua") this.markStale(position + 1);
    this.refreshControls();
    return cell;
  }

  private loadNotebook(notebook: NotebookDocument): void {
    for (const cell of this.cells) this.removeCellView(cell);
    this.cells.length = 0;
    this.activeCell = undefined;
    this.documentModel = notebook;
    for (const model of notebook.cells) {
      this.addCell(model.source, this.cells.length, model.cell_type === "code" ? "lua" : "markdown", model);
    }
    if (this.cells[0]?.kind === "lua") this.selectCell(this.cells[0]);
    this.updateCellLinks();
  }

  private async runCells(start = 0): Promise<string> {
    for (let index = start; index < this.cells.length; index++) {
      if (this.stopping) return "Run stopped. LuaJIT state was preserved.";
      const cell = this.cells[index];
      if (cell.kind === "lua" && !await this.run(cell)) return "Stopped on cell error";
    }
    return start === 0 ? "All cells completed" : "Finished running from here";
  }
}
