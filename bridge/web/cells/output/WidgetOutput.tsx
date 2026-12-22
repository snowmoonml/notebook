// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-License-Identifier: Apache-2.0

import { useEffect, useId, useRef, useState } from "react";
import type {
  NumberWidget,
  SelectWidget,
  SliderWidget,
  TextWidget,
  ToggleWidget,
  Widget,
  WidgetCommit,
} from "./types";

const formatter = new Intl.NumberFormat(undefined, { maximumSignificantDigits: 12 });

function SliderOutput({ widget, disabled, onCommit }: {
  widget: SliderWidget | NumberWidget;
  disabled: boolean;
  onCommit: WidgetCommit;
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
        <input
          id={label}
          type="number"
          min={widget.min}
          max={widget.max}
          step={widget.step}
          disabled={disabled || !widget.active}
          value={value}
          onChange={(event) => setText(event.currentTarget.value)}
          onBlur={commit}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              commit();
            }
          }}
        />
      </div>
    );
  }

  const value = draft ?? widget.value;
  return (
    <div className="slider widget">
      <label htmlFor={label}>{widget.label}</label>
      <input
        ref={input}
        id={label}
        type="range"
        min={widget.min}
        max={widget.max}
        step={widget.step}
        disabled={disabled || !widget.active}
        value={value}
        onInput={(event) => setDraft(event.currentTarget.valueAsNumber)}
        readOnly
      />
      <span className="slider-value">{formatter.format(value)}</span>
    </div>
  );
}

function ToggleOutput({ widget, disabled, onCommit }: {
  widget: ToggleWidget;
  disabled: boolean;
  onCommit: WidgetCommit;
}) {
  const label = useId();
  const [value, setValue] = useState(widget.value);
  useEffect(() => { setValue(widget.value); }, [widget.value]);
  return (
    <div className="widget toggle-widget">
      <label htmlFor={label}>
        <input
          id={label}
          type="checkbox"
          checked={value}
          disabled={disabled || !widget.active}
          onChange={(event) => {
            const next = event.currentTarget.checked;
            setValue(next);
            void onCommit(widget.id, next);
          }}
        />
        {widget.label}
      </label>
    </div>
  );
}

function SelectOutput({ widget, disabled, onCommit }: {
  widget: SelectWidget;
  disabled: boolean;
  onCommit: WidgetCommit;
}) {
  const label = useId();
  const [value, setValue] = useState(widget.value);
  useEffect(() => { setValue(widget.value); }, [widget.value]);
  return (
    <div className="widget select-widget">
      <label htmlFor={label}>{widget.label}</label>
      <select
        id={label}
        value={value}
        disabled={disabled || !widget.active}
        onChange={(event) => {
          const next = event.currentTarget.value;
          setValue(next);
          void onCommit(widget.id, next);
        }}
      >
        {widget.options.map((option) => <option key={option} value={option}>{option}</option>)}
      </select>
    </div>
  );
}

function TextOutput({ widget, disabled, onCommit }: {
  widget: TextWidget;
  disabled: boolean;
  onCommit: WidgetCommit;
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
      <input
        ref={input}
        id={label}
        type="text"
        maxLength={500}
        disabled={disabled || !widget.active}
        value={draft ?? widget.value}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
        }}
      />
    </div>
  );
}

export function WidgetOutput({ widget, disabled, onCommit }: {
  widget: Widget;
  disabled: boolean;
  onCommit: WidgetCommit;
}) {
  if (widget.kind === "slider" || widget.kind === "number") {
    return <SliderOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  }
  if (widget.kind === "toggle") {
    return <ToggleOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  }
  if (widget.kind === "text") {
    return <TextOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
  }
  return <SelectOutput widget={widget} disabled={disabled} onCommit={onCommit} />;
}
