// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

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

export type FileIconName = keyof typeof icons;

export function FileIcon({ name }: { name: FileIconName }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
