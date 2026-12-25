import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  isolateHistory,
} from '@codemirror/commands';
import { PostgreSQL, sql } from '@codemirror/lang-sql';
import {
  bracketMatching,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { search, searchKeymap } from '@codemirror/search';
import { Annotation, EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from 'react';

import { sqlCompletion, type Catalog } from './completion';

/** The text selected, as offsets in the script; from and to are equal without a selection. */
export interface Selection {
  readonly from: number;
  readonly to: number;
}

/** What the screen may ask of the editor. */
export interface CodeEditorHandle {
  focus(): void;
}

interface CodeEditorProps {
  readonly ref?: Ref<CodeEditorHandle>;
  /** The accessible name of the text area. */
  readonly label: string;
  /** Names the script shown: each one keeps its own undo history and selection. */
  readonly documentId: string;
  /** Its text, with lines that end with \n. */
  readonly value: string;
  /** What names complete from. */
  readonly catalog: Catalog;
  /** The schema whose tables need no schema name. */
  readonly defaultSchema: string;
  readonly onChange: (value: string) => void;
  readonly onSelect: (selection: Selection) => void;
  /** What a key does, by its CodeMirror name, such as Mod-Enter. */
  readonly shortcuts: Readonly<Record<string, () => void>>;
}

/** Marks a change that comes from the screen, which already knows it. */
const fromScreen = Annotation.define<true>();

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: '#6442a4', fontWeight: '500' },
  { tag: [tags.string, tags.special(tags.string)], color: '#00796b' },
  { tag: [tags.number, tags.bool, tags.null], color: '#945309' },
  { tag: [tags.lineComment, tags.blockComment], color: '#5a6a74', fontStyle: 'italic' },
  { tag: tags.typeName, color: '#285d9d' },
]);

const look = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', color: 'var(--text)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.7' },
  '.cm-gutters': {
    backgroundColor: '#f8fafb',
    color: 'var(--text-muted)',
    borderRight: '1px solid var(--line)',
  },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: '#eef6f580' },
  '.cm-tooltip': { border: '1px solid var(--line-strong)', borderRadius: '8px' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)' },
  '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--green-text)',
  },
  '.cm-panels': { backgroundColor: '#f8fafb', color: 'var(--text)' },
});

/** The SQL text area: highlighting, completion, search, and shortcuts. */
export function CodeEditor({ ref, ...props }: CodeEditorProps) {
  const { documentId, value, label, catalog, defaultSchema } = props;
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const shown = useRef(documentId);
  const states = useRef(new Map<string, EditorState>());
  const completion = useMemo(() => sqlCompletion(catalog, defaultSchema), [catalog, defaultSchema]);
  // CodeMirror keeps its extensions: they read here what the last rendering gave.
  const latest = useRef({ props, completion });
  useLayoutEffect(() => {
    latest.current = { props, completion };
  });

  const extensions = useMemo<Extension>(
    () => [
      lineNumbers(),
      highlightActiveLineGutter(),
      highlightActiveLine(),
      history(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      search({ top: true }),
      autocompletion({ override: [(context) => latest.current.completion(context)] }),
      sql({ dialect: PostgreSQL }),
      syntaxHighlighting(colors),
      look,
      EditorView.contentAttributes.of({ 'aria-label': label }),
      // Before the default keys, some of which use the same ones.
      Prec.highest(
        keymap.of(
          Object.keys(latest.current.props.shortcuts).map((key) => ({
            key,
            preventDefault: true,
            run: () => {
              latest.current.props.shortcuts[key]?.();
              return true;
            },
          })),
        ),
      ),
      keymap.of([
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...searchKeymap,
        ...historyKeymap,
        ...defaultKeymap,
        indentWithTab,
      ]),
      EditorView.updateListener.of((update) => {
        const { onChange, onSelect } = latest.current.props;
        const typed = update.transactions.some(
          (transaction) => transaction.docChanged && transaction.annotation(fromScreen) !== true,
        );
        if (typed) {
          onChange(update.state.doc.toString());
        }
        if (update.selectionSet || update.docChanged) {
          const { from, to } = update.state.selection.main;
          onSelect({ from, to });
        }
      }),
    ],
    [label],
  );

  useLayoutEffect(() => {
    const element = host.current;
    if (element === null) {
      return;
    }
    // In a shadow root, CodeMirror gives its styles through the DOM. Outside, it would add a
    // <style> element, which the Content Security Policy of the image refuses.
    const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' });
    const created = new EditorView({
      parent: root,
      root,
      state: EditorState.create({ doc: latest.current.props.value, extensions }),
    });
    view.current = created;
    shown.current = latest.current.props.documentId;
    return () => {
      created.destroy();
      view.current = null;
    };
  }, [extensions]);

  useLayoutEffect(() => {
    const current = view.current;
    if (current === null) {
      return;
    }
    if (shown.current !== documentId) {
      states.current.set(shown.current, current.state);
      shown.current = documentId;
      current.setState(
        states.current.get(documentId) ?? EditorState.create({ doc: value, extensions }),
      );
      const { from, to } = current.state.selection.main;
      latest.current.props.onSelect({ from, to });
    }
    const { doc, selection } = current.state;
    if (doc.toString() !== value) {
      current.dispatch({
        changes: { from: 0, to: doc.length, insert: value },
        selection: { anchor: Math.min(selection.main.head, value.length) },
        // Undone on its own, and not with what was typed just before.
        annotations: [fromScreen.of(true), isolateHistory.of('full')],
      });
    }
  }, [documentId, value, extensions]);

  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        view.current?.focus();
      },
    }),
    [],
  );

  return <div ref={host} className="code-editor" />;
}
