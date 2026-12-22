// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useMemo } from "react";
import { renderMarkdown } from "../../documents/html";
import type { JsonObject } from "../../documents/ipynb";
import { displayOutput } from "../../documents/output";
import { StreamOutput } from "./StreamOutput";

export function OutputView({ entry }: { entry: JsonObject }) {
  const output = useMemo(() => displayOutput(entry), [entry]);
  if (!output) return null;
  if (output.kind === "image") {
    const image = <img src={output.url} alt={output.alt} />;
    return output.caption
      ? <figure className="line-plot"><figcaption>{output.caption}</figcaption>{image}</figure>
      : image;
  }
  if (output.kind === "audio") {
    return (
      <figure className="audio-output">
        <figcaption>{output.label}</figcaption>
        <audio controls preload="metadata" src={output.url} aria-label={output.label} />
      </figure>
    );
  }
  if (output.kind === "table") {
    return (
      <figure className="table-output">
        {output.title && <figcaption>{output.title}</figcaption>}
        <div className="table-values">
          <table>
            <thead><tr>{output.columns.map((column, index) => <th key={index}>{column}</th>)}</tr></thead>
            <tbody>
              {output.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((value, column) => <td key={column}>{value}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </figure>
    );
  }
  if (output.kind === "html") {
    return <div className="html-output" dangerouslySetInnerHTML={{ __html: output.html }} />;
  }
  if (output.kind === "markdown") {
    return (
      <div className="markdown-preview markdown-output"
           dangerouslySetInnerHTML={{ __html: renderMarkdown(output.text) }} />
    );
  }
  if (output.kind === "tensor") {
    return (
      <figure className="tensor-output">
        <figcaption>{output.label}</figcaption>
        {output.rows.length > 0 && (
          <div className="tensor-values">
            <table aria-label="Tensor values">
              <tbody>
                {output.rows.map((row, index) => (
                  <tr key={index}>
                    {row.map((value, column) => <td key={column}>{value}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {output.symbolic ? <small>Symbolic tensor</small>
          : output.omitted > 0 ? <small>{output.omitted} values omitted</small>
          : output.rows.length === 0 && <small>Empty tensor</small>}
      </figure>
    );
  }
  if (output.kind === "text") {
    if (entry.output_type === "stream") return <StreamOutput text={output.text} error={output.error} />;
    return <pre>{output.text}</pre>;
  }
  const location = /^cell (\d+):(\d+):\s*/.exec(output.message);
  return (
    <>
      <strong className="error-heading">{output.name === "SyntaxError" ? "Lua syntax error" : "Lua error"}</strong>
      <pre className="error">{location ? output.message.slice(location[0].length) : output.message}</pre>
      {location && <small className="error-location">Execution {location[1]} · line {location[2]}</small>}
      {output.trace && (
        <details className="error-trace"><summary>Stack trace</summary><pre>{output.trace}</pre></details>
      )}
    </>
  );
}
