import { StreamLanguage } from "@codemirror/language";
import { toml } from "@codemirror/legacy-modes/mode/toml";
import { Compartment, EditorState } from "@codemirror/state";
import { Decoration, EditorView, lineNumbers } from "@codemirror/view";
import { minimalSetup } from "codemirror";
import { useLayoutEffect, useRef } from "react";

import type { TokenSpan } from "../contracts";
import { SourceIndex } from "../source-index";

interface PreviewEditorProps {
  value: string;
  tokens: readonly TokenSpan[];
  label: string;
}

export function PreviewEditor({ value, tokens, label }: PreviewEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const accessibilityRef = useRef<Compartment | null>(null);
  const tokensRef = useRef<Compartment | null>(null);
  if (accessibilityRef.current === null) {
    accessibilityRef.current = new Compartment();
  }
  if (tokensRef.current === null) {
    tokensRef.current = new Compartment();
  }
  const accessibility = accessibilityRef.current;
  const tokenDecorations = tokensRef.current;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (host === null) {
      return;
    }
    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: value,
        extensions: [
          minimalSetup,
          lineNumbers(),
          StreamLanguage.define(toml),
          EditorState.readOnly.of(true),
          EditorView.editable.of(false),
          accessibility.of(
            EditorView.contentAttributes.of(contentAttributes(label)),
          ),
          tokenDecorations.of(tokenDecorationExtension(value, tokens)),
          EditorView.theme({
            "&": { height: "100%" },
            ".cm-scroller": { overflow: "auto" },
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // The EditorView is deliberately created once and updated transactionally.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (view === null) {
      return;
    }
    view.dispatch({
      effects: accessibility.reconfigure(
        EditorView.contentAttributes.of(contentAttributes(label)),
      ),
    });
  }, [accessibility, label]);

  useLayoutEffect(() => {
    const view = viewRef.current;
    if (view === null) {
      return;
    }
    const current = view.state.doc.toString();
    view.dispatch({
      changes:
        current === value
          ? undefined
          : { from: 0, to: view.state.doc.length, insert: value },
      effects: tokenDecorations.reconfigure(
        tokenDecorationExtension(value, tokens),
      ),
    });
  }, [tokenDecorations, tokens, value]);

  return (
    <div
      className="preview-editor"
      data-preview-editor
      ref={hostRef}
    />
  );
}

function contentAttributes(label: string): Record<string, string> {
  return {
    "aria-label": label,
    "aria-multiline": "true",
    "aria-readonly": "true",
    autocapitalize: "off",
    spellcheck: "false",
    tabindex: "0",
  };
}

function tokenDecorationExtension(
  source: string,
  tokens: readonly TokenSpan[],
) {
  const byteMap = new SourceIndex(source);
  const marks = tokens.flatMap((token) => {
    const from = byteMap.editorOffset(token.range.start);
    const to = byteMap.editorOffset(token.range.end);
    if (from >= to) {
      return [];
    }
    return [
      Decoration.mark({
        class: `cm-token cm-token--${token.kind}`,
        attributes: { "data-byte-start": String(token.range.start) },
      }).range(from, to),
    ];
  });
  return EditorView.decorations.of(Decoration.set(marks, true));
}
