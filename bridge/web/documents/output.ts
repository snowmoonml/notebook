import type { CellEvent } from "../session";
import { isObject, multiline, type JsonObject } from "./ipynb";

export type DisplayOutput =
  | { kind: "text"; text: string; error?: boolean }
  | { kind: "error"; name: string; message: string; trace: string }
  | { kind: "image"; url: string; caption?: string; alt: string }
  | { kind: "audio"; url: string; label: string }
  | { kind: "tensor"; label: string; rows: string[][]; omitted: number };

function tensorOutput(value: unknown): DisplayOutput | undefined {
  if (!isObject(value)) return;
  const { label, rows, omitted } = value;
  if (typeof label !== "string" || label.length > 256 || !Array.isArray(rows) || rows.length > 6 ||
      typeof omitted !== "number" || !Number.isSafeInteger(omitted) || omitted < 0) return;
  if (!rows.every((row): row is string[] => Array.isArray(row) && row.length <= 8 &&
      row.every((item) => typeof item === "string" && item.length <= 24))) return;
  return { kind: "tensor", label, rows, omitted };
}

export function captureOutput(event: CellEvent): JsonObject | undefined {
  const { type, content } = event;
  switch (type) {
    case "stream": return {
      output_type: "stream", name: content.name === "stderr" ? "stderr" : "stdout", text: content.text,
    };
    case "error": return {
      output_type: "error", ename: content.name, evalue: content.message, traceback: content.traceback,
    };
    case "display_data": return { output_type: "display_data", data: content.data, metadata: {} };
    case "execute_result": return {
      output_type: "execute_result", data: content.data, execution_count: content.executionCount, metadata: {},
    };
  }
}

export function mergeStreams(previous: JsonObject, next: JsonObject): JsonObject | undefined {
  if (previous.output_type === "stream" && next.output_type === "stream" && previous.name === next.name &&
      typeof previous.text === "string" && typeof next.text === "string") {
    return { ...previous, text: previous.text + next.text };
  }
}

export function displayOutput(output: JsonObject): DisplayOutput | undefined {
  if (output.output_type === "stream") {
    const text = multiline(output.text);
    if (text !== undefined) return { kind: "text", text, error: output.name === "stderr" };
  }
  if (output.output_type === "error" && typeof output.evalue === "string") {
    const name = typeof output.ename === "string" ? output.ename : "";
    let message = output.evalue;
    const lines = Array.isArray(output.traceback)
      ? output.traceback.filter((line): line is string => typeof line === "string") : [];
    if (lines[0] === message) lines.shift();
    let trace = lines.join("\n");
    const legacyStack = !trace && name === "LuaError" ? message.lastIndexOf("\nstack traceback:\n") : -1;
    if (legacyStack >= 0) {
      trace = message.slice(legacyStack + 1);
      message = message.slice(0, legacyStack);
    }
    return { kind: "error", name, message, trace };
  }
  if (!isObject(output.data) || (output.output_type !== "display_data" && output.output_type !== "execute_result"))
    return;
  const plot = output.data["application/vnd.snowmoon.lineplot+json"];
  const text = multiline(output.data["text/plain"]);
  const wav = multiline(output.data["audio/wav"])?.replace(/\s/g, "");
  if (wav && wav.length <= 4 * Math.ceil(1048576 / 3) && /^UklGR[A-Za-z0-9+/]+={0,2}$/.test(wav))
    return { kind: "audio", url: `data:audio/wav;base64,${wav}`, label: text || "WAV audio" };
  for (const type of ["image/png", "image/jpeg"]) {
    const payload = multiline(output.data[type])?.replace(/\s/g, "");
    if (payload && /^[A-Za-z0-9+/]+={0,2}$/.test(payload)) {
      const caption = isObject(plot) && typeof plot.title === "string" ? plot.title : undefined;
      return { kind: "image", url: `data:${type};base64,${payload}`, caption, alt: text || "Lua cell output" };
    }
  }
  const tensor = tensorOutput(output.data["application/vnd.snowmoon.tensor+json"]);
  if (tensor) return tensor;
  if ("application/json" in output.data)
    return { kind: "text", text: JSON.stringify(output.data["application/json"], null, 2) };
  if (text !== undefined) return { kind: "text", text };
}
