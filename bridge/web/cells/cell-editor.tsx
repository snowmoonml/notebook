// SPDX-FileCopyrightText: Copyright (c) 2026 Snowmoon contributors
// SPDX-FileCopyrightText: Copyright 2026 Marimo. All rights reserved.
// SPDX-License-Identifier: Apache-2.0

/* Modified by Snowmoon. Third-party attribution: third-party/editor-notice.txt. */
import { autocompletion, completionKeymap, type CompletionContext } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { indentUnit, StreamLanguage } from "@codemirror/language";
import { lua } from "@codemirror/legacy-modes/mode/lua";
import { Compartment, EditorState } from "@codemirror/state";
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view";
import { useLayoutEffect, useRef } from "react";
import { editorTheme } from "./editor-theme";

export interface CellInput {
  readonly value: string;
  focus(): void;
  setReadOnly(readOnly: boolean): void;
}

export type CompletionResultData = { matches: string[]; cursorStart: number; cursorEnd: number };

interface Props {
  code: string;
  label: string;
  onRun(): void;
  onChange(): void;
  onMount(input: CellInput): void;
  complete(code: string, cursor: number): Promise<CompletionResultData>;
}

const luaLanguage = StreamLanguage.define(lua);
const accessibility = new Compartment();

export function CellEditor({ code, label, onRun, onChange, onMount, complete }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const completeRef = useRef(complete);
  completeRef.current = complete;
  useLayoutEffect(() => {
    if (!host.current) return;
    const readOnly = new Compartment();
    const nonce = document.querySelector<HTMLMetaElement>('meta[name="editor-style-nonce"]')?.content ?? "";
    const completionSource = async (context: CompletionContext) => {
      const source = context.state.doc.toString();
      const prefix = source.slice(0, context.pos);
      if (!context.explicit && !/[A-Za-z_][\w.:]*$/.test(prefix)) return null;
      const bytes = new TextEncoder().encode(prefix);
      let result;
      try {
        result = await completeRef.current(source, bytes.length);
      } catch {
        return null;
      }
      if (!result.matches.length) return null;
      const length = (byteOffset: number) =>
        new TextDecoder().decode(bytes.slice(0, Math.max(0, Math.min(byteOffset, bytes.length)))).length;
      const from = length(result.cursorStart);
      const to = length(result.cursorEnd);
      if (from < 0 || to < from || to > source.length) return null;
      return {
        from, to,
        options: result.matches.map((label) => ({ label, type: "text" })),
        validFor: /^[\w.]*$/,
      };
    };
    const state = EditorState.create({
      doc: code,
      extensions: [
        lineNumbers(), highlightActiveLine(), highlightActiveLineGutter(), drawSelection(), history(),
        luaLanguage, editorTheme, indentUnit.of("    "), EditorState.tabSize.of(4), EditorView.lineWrapping,
        autocompletion({ override: [completionSource], activateOnTyping: true, icons: false, maxRenderedOptions: 100 }),
        readOnly.of(EditorState.readOnly.of(false)), EditorView.cspNonce.of(nonce),
        EditorView.contentAttributes.of({ "aria-multiline": "true", spellcheck: "false" }),
        accessibility.of([]),
        keymap.of([{
          key: "Shift-Enter",
          run: (view) => {
            if (!view.state.readOnly) onRun();
            return true;
          },
        }, indentWithTab, ...completionKeymap, ...defaultKeymap, ...historyKeymap]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChange();
        }),
      ],
    });
    const view = new EditorView({ state, parent: host.current });
    editor.current = view;
    onMount({
      get value() { return view.state.doc.toString(); },
      focus: () => view.focus(),
      setReadOnly: (value) => {
        if (view.state.readOnly !== value)
          view.dispatch({ effects: readOnly.reconfigure(EditorState.readOnly.of(value)) });
      },
    });
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [code, onRun, onChange, onMount]);
  useLayoutEffect(() => {
    editor.current?.dispatch({
      effects: accessibility.reconfigure(EditorView.contentAttributes.of({ "aria-label": label })),
    });
  }, [label, code, onRun, onChange, onMount]);
  return <div ref={host} className="cm-host" />;
}
