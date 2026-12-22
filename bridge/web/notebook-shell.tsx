// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useLayoutEffect, useRef, useState, type Ref } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { InsertControls } from "./cells/insert-controls";
import type { CellKind } from "./cells/notebook-cell";
import type { RunState } from "./cells/run-button";
import { defaultNotebookTitle, type FileState } from "./documents/files";
import { NotebookToolbar, type NotebookActions } from "./notebook-toolbar";
import { WorkspaceFiles, type WorkspaceView } from "./workspace";

type CellLink = { id: string; title: string; kind: CellKind; status: RunState; current: boolean };
type SidebarTab = "cells" | "files";

const SIDEBAR_WIDTH_KEY = "snowmoon.sidebar-width";
const DEFAULT_SIDEBAR_WIDTH = 212;
const MIN_SIDEBAR_WIDTH = 150;
const MAX_SIDEBAR_WIDTH = 520;

function clampSidebarWidth(value: number): number {
  const mainMin = Math.max(220, Math.min(360, window.innerWidth * 0.48));
  const available = Math.max(MIN_SIDEBAR_WIDTH, Math.min(MAX_SIDEBAR_WIDTH, window.innerWidth - mainMin));
  return Math.round(Math.min(Math.max(value, MIN_SIDEBAR_WIDTH), available));
}

function storedSidebarWidth(): number {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (Number.isFinite(value) && value >= MIN_SIDEBAR_WIDTH && value <= MAX_SIDEBAR_WIDTH)
      return clampSidebarWidth(value);
  } catch {
    // Browser storage may be unavailable.
  }
  return DEFAULT_SIDEBAR_WIDTH;
}

function persistSidebarWidth(width: number) {
  try { localStorage.setItem(SIDEBAR_WIDTH_KEY, String(Math.round(width))); }
  catch { /* Width still applies for this session. */ }
}

interface State {
  file: FileState;
  cellLinks: CellLink[];
  message: string;
  ready: boolean;
  working: boolean;
  executing: boolean;
  stopping: boolean;
}

interface Actions extends NotebookActions {
  appendCell(kind: CellKind): void;
  focusCell(id: string): void;
  openWorkspaceNotebook(filename: string, read: () => Promise<string>): void;
}

function PixelSnow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const surface = canvas.current;
    const context = surface?.getContext("2d");
    if (!surface || !context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const shades = ["#b3b8bd", "#c2c3c7", "#d0d3d6"];
    let width = 1, height = 1, flakes: { x: number; y: number; speed: number; phase: number; size: number; shade: number }[] = [];
    let frame = 0, last = 0;

    const draw = (elapsed: number) => {
      context.clearRect(0, 0, width, height);
      const phase = performance.now() / 1000;
      for (const flake of flakes) {
        if (!reduced && elapsed > 0) {
          flake.y += flake.speed * elapsed * 60;
          flake.x += Math.sin(phase * 1.4 + flake.phase) * 0.12 * elapsed * 60;
          if (flake.y > height + 2) { flake.y = -2; flake.x = Math.random() * width; }
          if (flake.x < -2) flake.x = width + 2;
          else if (flake.x > width + 2) flake.x = -2;
        }
        context.fillStyle = shades[flake.shade];
        context.fillRect(Math.floor(flake.x), Math.floor(flake.y), flake.size, flake.size);
      }
    };

    const resize = () => {
      const bounds = surface.getBoundingClientRect();
      width = Math.max(1, Math.floor(bounds.width));
      height = Math.max(1, Math.floor(bounds.height));
      surface.width = width;
      surface.height = height;
      const count = Math.max(6, Math.round(width / 7));
      flakes = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        speed: 0.12 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
        size: Math.random() < 0.35 ? 2 : 1,
        shade: Math.floor(Math.random() * shades.length),
      }));
      draw(0);
    };

    const tick = (now: number) => {
      const elapsed = Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(elapsed);
      frame = requestAnimationFrame(tick);
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(surface);
    if (!reduced) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={canvas} className="pixel-snow" aria-hidden="true" />;
}

function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button type="button" id="theme-toggle" className="theme-toggle" aria-label={label} title={label}
            onClick={() => {
              const theme = dark ? "light" : "dark";
              document.documentElement.dataset.theme = theme;
              setDark(!dark);
              try { localStorage.setItem("snowmoon-theme", theme); }
              catch { /* The theme still applies to the current page. */ }
            }}>
      <svg className="moon-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13z" />
      </svg>
      <svg className="sun-icon" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42" />
      </svg>
    </button>
  );
}

function NotebookShell({ state, actions, workspaceRef }: {
  state: State; actions: Actions; workspaceRef: Ref<WorkspaceView>;
}) {
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tab, setTab] = useState<SidebarTab>("cells");
  const [sidebarWidth, setSidebarWidth] = useState(storedSidebarWidth);
  const sidebarWidthRef = useRef(sidebarWidth);
  sidebarWidthRef.current = sidebarWidth;
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const sidebarToggle = useRef<HTMLButtonElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const resizer = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    document.documentElement.style.setProperty("--sidebar-width", `${sidebarWidth}px`);
  }, [sidebarWidth]);

  useEffect(() => {
    const fitSidebar = () => resizeSidebar(sidebarWidthRef.current);
    window.addEventListener("resize", fitSidebar);
    return () => window.removeEventListener("resize", fitSidebar);
  }, []);

  function resizeSidebar(width: number, persist = false) {
    const next = clampSidebarWidth(width);
    sidebarWidthRef.current = next;
    setSidebarWidth(next);
    if (persist) persistSidebarWidth(next);
  }

  function finishDrag() {
    if (!drag.current) return;
    drag.current = null;
    delete document.body.dataset.resizing;
    persistSidebarWidth(sidebarWidthRef.current);
  }

  function closeSidebar() {
    setSidebarOpen(false);
    window.requestAnimationFrame(() => sidebarToggle.current?.focus());
  }
  return (
    <>
      <div className="editor-layout" data-sidebar-open={sidebarOpen}>
        <aside className="sidebar" id="notebook-sidebar" aria-label="Notebook sidebar" aria-hidden={!sidebarOpen}
               inert={!sidebarOpen ? true : undefined}
               onKeyDown={(event) => {
                 if (event.key === "Escape") { event.preventDefault(); closeSidebar(); }
               }}>
          <div className="sidebar-header">
            <a className="sidebar-logo" href="/" aria-label="Snowmoon notebook">
              <img src="/snowmoon-logo.png" alt="Snowmoon" />
            </a>
            <PixelSnow />
            <button type="button" ref={sidebarToggle} className="sidebar-toggle" aria-controls="notebook-sidebar"
                    aria-expanded={sidebarOpen} aria-pressed={sidebarOpen}
                    aria-label={sidebarOpen ? "Close sidebar" : "Open sidebar"}
                    title={sidebarOpen ? "Close sidebar" : "Open sidebar"} onClick={() => setSidebarOpen(!sidebarOpen)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path fillRule="evenodd" clipRule="evenodd"
                  d="M9 6V18H18C19.1046 18 20 17.1046 20 16V8C20 6.89543 19.1046 6 18 6H9ZM2 8C2 5.79086 3.79086 4 6 4H18C20.2091 4 22 5.79086 22 8V16C22 18.2091 20.2091 20 18 20H6C3.79086 20 2 18.2091 2 16V8Z"
                  fill="currentColor" />
              </svg>
            </button>
          </div>
          <div className="sidebar-body">
            {hasWorkspace && (
              <div className="sidebar-tabs" role="tablist" aria-label="Sidebar views" ref={tabs}
                   onKeyDown={(event) => {
                     let next: SidebarTab;
                     if (event.key === "Home") next = "cells";
                     else if (event.key === "End") next = "files";
                     else if (event.key === "ArrowLeft" || event.key === "ArrowRight")
                       next = tab === "cells" ? "files" : "cells";
                     else return;
                     event.preventDefault();
                     setTab(next);
                     tabs.current?.querySelector<HTMLButtonElement>(`#${next}-tab`)?.focus();
                   }}>
                {(["cells", "files"] as const).map((item) => (
                  <button key={item} type="button" role="tab" id={`${item}-tab`} aria-controls={`${item}-panel`}
                          aria-selected={tab === item} tabIndex={tab === item ? 0 : -1} onClick={() => setTab(item)}>
                    {item === "cells" ? "Cells" : "Project files"}
                  </button>
                ))}
              </div>
            )}
            <div id="cells-panel" role={hasWorkspace ? "tabpanel" : undefined}
                 aria-labelledby={hasWorkspace ? "cells-tab" : undefined} hidden={tab !== "cells"}>
              <nav className="outline" aria-label="Notebook outline">
                {!hasWorkspace && <h2>Cells</h2>}
                <ol>
                  {state.cellLinks.map(({ id, title, kind, status, current }, index) => (
                    <li key={id}>
                      <a href={`#${id}`} aria-current={current ? "location" : undefined}
                         aria-label={title ? `Cell ${index + 1}: ${title}` : `Cell ${index + 1}`}
                         data-state={status} title={title || undefined} onClick={(event) => {
                           if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                           event.preventDefault();
                           actions.focusCell(id);
                         }}>
                        <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor"
                             strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          {kind === "lua" ? <path d="m6 6-4 4 4 4m8-8 4 4-4 4m-3-9-2 10" />
                            : <path d="M5 5h10M5 10h10M5 15h7" />}
                        </svg>
                        <span className={kind === "lua" && title ? "outline-code" : undefined}>
                          {title || `Cell ${index + 1}`}
                        </span>
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            </div>
            <div id="files-panel" role={hasWorkspace ? "tabpanel" : undefined}
                 aria-labelledby={hasWorkspace ? "files-tab" : undefined} hidden={tab !== "files"}>
              <WorkspaceFiles ref={workspaceRef} onAvailability={setHasWorkspace}
                notebookOpenDisabled={state.working || state.file.busy}
                onOpenNotebook={actions.openWorkspaceNotebook} />
            </div>
          </div>
          {sidebarOpen && <button type="button" ref={resizer} className="sidebar-resizer"
          aria-label="Resize sidebar" data-slot="sidebar-rail" title="Resize sidebar" tabIndex={0}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { startX: event.clientX, startWidth: sidebarWidthRef.current };
            document.body.dataset.resizing = "true";
          }}
          onPointerMove={(event) => {
            if (!drag.current) return;
            resizeSidebar(drag.current.startWidth + event.clientX - drag.current.startX);
          }}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onDoubleClick={() => resizeSidebar(DEFAULT_SIDEBAR_WIDTH, true)}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") resizeSidebar(sidebarWidthRef.current - 16, true);
            else if (event.key === "ArrowRight") resizeSidebar(sidebarWidthRef.current + 16, true);
            else if (event.key === "Home") resizeSidebar(DEFAULT_SIDEBAR_WIDTH, true);
            else return;
            event.preventDefault();
          }} />}
        </aside>
        <div className="main-column">
          <header className="main-header">
            {!sidebarOpen && (
              <button type="button" ref={sidebarToggle} className="sidebar-toggle" aria-controls="notebook-sidebar"
                      aria-expanded={sidebarOpen} aria-pressed={sidebarOpen}
                      aria-label="Open sidebar" title="Open sidebar" onClick={() => setSidebarOpen(true)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path fillRule="evenodd" clipRule="evenodd"
                    d="M9 6V18H18C19.1046 18 20 17.1046 20 16V8C20 6.89543 19.1046 6 18 6H9ZM2 8C2 5.79086 3.79086 4 6 4H18C20.2091 4 22 5.79086 22 8V16C22 18.2091 20.2091 20 18 20H6C3.79086 20 2 18.2091 2 16V8Z"
                    fill="currentColor" />
                </svg>
              </button>
            )}
            <NotebookToolbar {...state} actions={actions} />
            <ThemeButton />
          </header>
          <main className="canvas">
            <div id="cells">
              <div className="cell-gap" id="end-gap">
                <InsertControls onInsert={actions.appendCell} disabled={state.working} />
              </div>
            </div>
          </main>
        </div>
      </div>
      <footer className="statusbar">
        <div className="status-messages">
          <span id="status" role="status">{state.message}</span>
          <span id="file-status" role="status">{state.file.message}</span>
        </div>
        <div className="status-tools">
          <span className="shortcut"><kbd>Shift</kbd> <kbd>Enter</kbd> Run cell</span>
          <span className="connection" id="connection" data-connected={state.ready}
                title={state.ready ? "Local LuaJIT connected" : "Local LuaJIT disconnected"}>Local LuaJIT</span>
        </div>
      </footer>
    </>
  );
}

export function mountNotebookShell(host: HTMLElement, actions: Actions) {
  const root = createRoot(host);
  const workspaceRef = { current: null as WorkspaceView | null };
  let state: State = {
    file: { name: defaultNotebookTitle, message: "", busy: false },
    cellLinks: [],
    message: "Connecting…",
    ready: false,
    working: false,
    executing: false,
    stopping: false,
  };
  function render() { root.render(<NotebookShell state={state} actions={actions} workspaceRef={workspaceRef} />); }
  flushSync(render);
  return {
    update(patch: Partial<State>) {
      state = { ...state, ...patch };
      render();
    },
    refreshWorkspace() { workspaceRef.current?.refresh(); },
  };
}
