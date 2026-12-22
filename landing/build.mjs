// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = dirname(fileURLToPath(import.meta.url));

await build({
  absWorkingDir: root,
  entryPoints: ["src/main.tsx"],
  outdir: ".",
  entryNames: "landing",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  charset: "ascii",
  legalComments: "eof",
  define: { "process.env.NODE_ENV": '"production"' },
  banner: { js: "/* Third-party attribution and license: see THIRD-PARTY-NOTICES.md */" },
});

console.log(`Built ${resolve(root, "landing.js")} and ${resolve(root, "landing.css")}`);
