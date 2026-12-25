/**
 * Types in the SQL editor of the tests. CodeMirror is in a shadow root, where Testing Library
 * does not look, and jsdom lays nothing out.
 * @module
 */
import { EditorView } from '@codemirror/view';
import { act } from '@testing-library/react';

// CodeMirror measures the text; jsdom has no layout to give.
Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => new DOMRect();
Element.prototype.scrollIntoView = () => undefined;
// It takes jsdom for Safari, whose selection in a shadow root it reads through this command.
Object.defineProperty(document, 'execCommand', { value: () => false });

/** The CodeMirror view on screen. */
export function editorView(): EditorView {
  const root = document.querySelector('.code-editor')?.shadowRoot;
  const content = root?.querySelector<HTMLElement>('[role=textbox][aria-label="SQL script"]');
  const view = content ? EditorView.findFromDOM(content) : null;
  if (view === null) {
    throw new Error('no SQL editor on screen');
  }
  return view;
}

/** The script on screen. */
export function shownScript(): string {
  return editorView().state.doc.toString();
}

/** Replaces the script on screen, as typing does. */
export function typeScript(script: string): void {
  act(() => {
    const view = editorView();
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: script },
      userEvent: 'input.type',
    });
  });
}

/** Selects part of the script on screen. */
export function selectText(part: string): void {
  act(() => {
    const from = shownScript().indexOf(part);
    editorView().dispatch({ selection: { anchor: from, head: from + part.length } });
  });
}

/** Presses a key in the script. */
export function pressInScript(key: string, options: Readonly<Record<string, unknown>> = {}): void {
  act(() => {
    editorView().contentDOM.dispatchEvent(
      new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        // As a real key does, it leaves the shadow root of the editor.
        composed: true,
        ...options,
      }),
    );
  });
}
