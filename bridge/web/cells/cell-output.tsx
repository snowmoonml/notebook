// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { renderMarkdown } from "../documents/html";
import { isObject, type JsonObject } from "../documents/ipynb";
import { displayOutput } from "../documents/output";

type WidgetBase = { id: string; label: string; active: boolean };
export type SliderWidget = WidgetBase & { kind: "slider"; min: number; max: number; step: number; value: number };
export type NumberWidget = WidgetBase & { kind: "number"; min: number; max: number; step: number; value: number };
export type ToggleWidget = WidgetBase & { kind: "toggle"; value: boolean };
export type SelectWidget = WidgetBase & { kind: "select"; options: string[]; value: string };
export type TextWidget = WidgetBase & { kind: "text"; value: string };
export type Widget = SliderWidget | NumberWidget | ToggleWidget | SelectWidget | TextWidget;
export type Slider = SliderWidget;
export type WidgetValue = string | number | boolean;
export type OutputItem = { entry: JsonObject } | { widget: Widget };
type Commit = (id: string, value: WidgetValue) => Promise<void>;

const formatter = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 12 });

function validLabel(label: unknown): label is string {
  return typeof label === "string" && label.length > 0 && label.length <= 120;
}

export function readWidget({ comm_id: id, target_name: target, data }: JsonObject): Widget | undefined {
  if (typeof id !== "string" || !isObject(data) || !validLabel(data.label)) return;
  if (target === "snowmoon.slider" || target === "snowmoon.number") {
    const { label, min, max, step, value } = data;
    if (!validLabel(label) || typeof min !== "number" || typeof max !== "number" ||
        typeof step !== "number" || typeof value !== "number" ||
        ![min, max, step, value].every(Number.isFinite) || max <= min || step <= 0) return;
    return { kind: target === "snowmoon.slider" ? "slider" : "number", id, label, min, max, step, value, active: true };
  }
  if (target === "snowmoon.toggle") {
    if (typeof data.value !== "boolean") return;
    return { kind: "toggle", id, label: data.label, value: data.value, active: true };
  }
  if (target === "snowmoon.select") {
    const { options, value } = data;
    if (!Array.isArray(options) || options.length < 1 || options.length > 64 ||
        !options.every((option) => typeof option === "string" && option.length > 0 && option.length <= 120) ||
        new Set(options).size !== options.length || typeof value !== "string" || !options.includes(value)) return;
    return { kind: "select", id, label: data.label, options: options as string[], value, active: true };
  }
  if (target === "snowmoon.text") {
    if (typeof data.value !== "string" || data.value.length > 500) return;
    return { kind: "text", id, label: data.label, value: data.value, active: true };
  }
}

export function readSlider(payload: JsonObject): Slider | undefined {
  const widget = readWidget(payload);
  return widget?.kind === "slider" ? widget : undefined;
}

function SliderOutput({ widget, disabled, onCommit }: {
  widget: SliderWidget | NumberWidget; disabled: boolean; onCommit: Commit;
}) {
  const label = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number>();
  const [text, setText] = useState<string>();
  useEffect(() => {
    const field = input.current;
    if (!field) return;
    // Commit once when the user releases the slider. Input events only update the readout.
    function change() {
      if (!field) return;
      void onCommit(widget.id, field.valueAsNumber).finally(() => setDraft(undefined));
    }
    field.addEventListener("change", change);
    return () => field.removeEventListener("change", change);
  }, [widget.id, onCommit]);

  if (widget.kind === "number") {
    const value = text ?? String(widget.value);
    function commit() {
      if (text === undefined) return;
      const parsed = Number(text);
      if (text.trim() === "" || !Number.isFinite(parsed)) {
        setText(undefined);
        return;
      }
      void onCommit(widget.id, parsed).finally(() => setText(undefined));
    }
    return (
      <div className="widget number-widget">
        <label htmlFor={label}>{widget.label}</label>
        <input id={label} type="number" min={widget.min} max={widget.max} step={widget.step}
               disabled={disabled || !widget.active} value={value}
               onChange={(event) => setText(event.currentTarget.value)}
               onBlur={commit}
               onKeyDown={(event) => {
                 if (event.key === "Enter") { event.preventDefault(); commit(); }
               }} />
      </div>
    );
  }

  const value = draft ?? widget.value;
  return (
    <div className="slider widget">
      <label htmlFor={label}>{widget.label}</label>
      <input ref={input} id={label} type="range" min={widget.min} max={widget.max} step={widget.step}
             disabled={disabled || !widget.active} value={value}
             onInput={(event) => setDraft(event.currentTarget.valueAsNumber)} readOnly />
      <span className="slider-value">{formatter.format(value)}</span>
    </div>
  );
}

function ToggleOutput({ widget, disabled, onCommit }: {
  widget: ToggleWidget; disabled: boolean; onCommit: Commit;
}) {
  const label = useId();
  const [value, setValue] = useState(widget.value);
  useEffect(() => { setValue(widget.value); }, [widget.value]);
  return (
    <div className="widget toggle-widget">
      <label htmlFor={label}><input id={label} type="checkbox" checked={value}
        disabled={disabled || !widget.active} onChange={(event) => {
          const next = event.currentTarget.checked;
          setValue(next);
          void onCommit(widget.id, next);
        }} />{widget.label}</label>
    </div>
  );
}

function SelectOutput({ widget, disabled, onCommit }: {
  widget: SelectWidget; disabled: boolean; onCommit: Commit;
}) {
  const label = useId();
  const [value, setValue] = useState(widget.value);
  useEffect(() => { setValue(widget.value); }, [widget.value]);
  return (
    <div className="widget select-widget">
      <label htmlFor={label}>{widget.label}</label>
      <select id={label} value={value} disabled={disabled || !widget.active}
              onChange={(event) => {
                const next = event.currentTarget.value;
                setValue(next);
                void onCommit(widget.id, next);
              }}>
        {widget.options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  );
}

function TextOutput({ widget, disabled, onCommit }: {
  widget: TextWidget; disabled: boolean; onCommit: Commit;
}) {
  const label = useId();
  const input = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<string>();
  useEffect(() => { setDraft(undefined); }, [widget.value]);
  function commit() {
    const field = input.current;
    if (!field || field.value === widget.value) return;
    void onCommit(widget.id, field.value).finally(() => setDraft(undefined));
  }
  return (
    <div className="widget text-widget">
      <label htmlFor={label}>{widget.label}</label>
      <input ref={input} id={label} type="text" maxLength={500} disabled={disabled || !widget.active}
        value={draft ?? widget.value} onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit} onKeyDown={(event) => {
          if (event.key === "Enter") { event.preventDefault(); commit(); }
        }} />
    </div>
  );
}

function WidgetOutput({ widget, disabled, onCommit }: { widget: Widget; disabled: boolean; onCommit: Commit }) {
  if (widget.kind === "slider" || widget.kind === "number")
    return <SliderOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  if (widget.kind === "toggle")
    return <ToggleOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  if (widget.kind === "text")
    return <TextOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  return <SelectOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
}

function StreamOutput({ text, error }: { text: string; error?: boolean }) {
  const log = useRef<HTMLPreElement>(null);
  const follow = useRef(true);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const element = log.current;
    if (!element) return;
    const onScroll = () => {
      follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 8;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, []);
  useLayoutEffect(() => {
    const element = log.current;
    const content = element?.firstElementChild;
    if (!element || !content) return;
    const measure = () => setScrollable(element.scrollHeight > element.clientHeight);
    measure();
    if (follow.current) element.scrollTop = element.scrollHeight;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(content);
    return () => observer.disconnect();
  }, [text]);
  return <pre ref={log} className={error ? "stream-output error" : "stream-output"}
              tabIndex={scrollable ? 0 : undefined} aria-label={scrollable ? "Cell log" : undefined}><span>{text}</span></pre>;
}

function Output({ entry }: { entry: JsonObject }) {
  const output = useMemo(() => displayOutput(entry), [entry]);
  if (!output) return null;
  if (output.kind === "image") {
    const image = <img src={output.url} alt={output.alt} />;
    return output.caption ? <figure className="line-plot"><figcaption>{output.caption}</figcaption>{image}</figure> : image;
  }
  if (output.kind === "audio") return (
    <figure className="audio-output">
      <figcaption>{output.label}</figcaption>
      <audio controls preload="metadata" src={output.url} aria-label={output.label} />
    </figure>
  );
  if (output.kind === "table") return (
    <figure className="table-output">
      {output.title && <figcaption>{output.title}</figcaption>}
      <div className="table-values">
        <table>
          <thead><tr>{output.columns.map((column, index) => <th key={index}>{column}</th>)}</tr></thead>
          <tbody>
            {output.rows.map((row, rowIndex) => <tr key={rowIndex}>
              {row.map((value, column) => <td key={column}>{value}</td>)}
            </tr>)}
          </tbody>
        </table>
      </div>
    </figure>
  );
  if (output.kind === "html") return (
    <div className="html-output" dangerouslySetInnerHTML={{ __html: output.html }} />
  );
  if (output.kind === "markdown") return (
    <div className="markdown-preview markdown-output" dangerouslySetInnerHTML={{ __html: renderMarkdown(output.text) }} />
  );
  if (output.kind === "tensor") return (
    <figure className="tensor-output">
      <figcaption>{output.label}</figcaption>
      {output.rows.length > 0 && <div className="tensor-values">
        <table aria-label="Tensor values"><tbody>
          {output.rows.map((row, index) => <tr key={index}>
            {row.map((value, column) => <td key={column}>{value}</td>)}
          </tr>)}
        </tbody></table>
      </div>}
      {output.symbolic ? <small>Symbolic tensor</small>
        : output.omitted > 0 ? <small>{output.omitted} values omitted</small>
        : output.rows.length === 0 && <small>Empty tensor</small>}
    </figure>
  );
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
      {output.trace && <details className="error-trace"><summary>Stack trace</summary><pre>{output.trace}</pre></details>}
    </>
  );
}

export function CellOutput({ items, disabled, onCommit }: {
  items: readonly OutputItem[];
  disabled: boolean;
  onCommit: Commit;
}) {
  return (
    <div className="output" aria-live="polite">
      {items.map((item, index) => "widget" in item
        ? <WidgetOutput key={item.widget.id} widget={item.widget} disabled={disabled} onCommit={onCommit} />
        : <Output key={index} entry={item.entry} />)}
    </div>
  );
}
