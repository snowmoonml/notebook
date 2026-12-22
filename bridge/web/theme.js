// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

(() => {
  const key = "snowmoon-theme";
  const root = document.documentElement;
  try {
    if (localStorage.getItem(key) === "dark") root.dataset.theme = "dark";
  } catch {
    // The page still works when storage is unavailable.
  }
})();
