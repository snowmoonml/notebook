// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import type { CellLink } from "../app/types";

interface Props {
  cellLinks: readonly CellLink[];
  showHeading: boolean;
  onFocusCell(id: string): void;
}

export function NotebookOutline({ cellLinks, showHeading, onFocusCell }: Props) {
  return (
    <nav className="outline" aria-label="Notebook outline">
      {showHeading && <h2>Cells</h2>}
      <ol>
        {cellLinks.map(({ id, title, kind, status, current }, index) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current ? "location" : undefined}
              aria-label={title ? `Cell ${index + 1}: ${title}` : `Cell ${index + 1}`}
              data-state={status}
              title={title || undefined}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                onFocusCell(id);
              }}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {kind === "lua"
                  ? <path d="m6 6-4 4 4 4m8-8 4 4-4 4m-3-9-2 10" />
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
  );
}
