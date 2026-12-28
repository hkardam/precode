import { MergeView } from '@codemirror/merge';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import type { DocumentType } from '@cadence/contracts';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { setup } from './editor-setup.ts';

export interface TextEditorProps {
  type: DocumentType;
  label: string;
  /** Only read when the editor opens. Give it another key to start over with other text. */
  initialText: string;
  isReadOnly: boolean;
  onChange: (text: string) => void;
  onSave: () => void;
}

/** The latest callbacks, for an editor that is created once. */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useLayoutEffect(() => {
    ref.current = value;
  });
  return ref;
}

export default function TextEditor({ type, label, initialText, isReadOnly, ...callbacks }: TextEditorProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useLatest(callbacks);
  const start = useRef(initialText);

  useEffect(() => {
    const view = new EditorView({
      parent: root.current!,
      state: EditorState.create({
        doc: start.current,
        extensions: [
          keymap.of([
            {
              key: 'Mod-s',
              preventDefault: true,
              run: () => {
                latest.current.onSave();
                return true;
              },
            },
          ]),
          setup({ type, label, isReadOnly, text: start.current }),
          EditorView.updateListener.of((update) => {
            if (!update.docChanged) return;
            // Kept, so that a changed type or name doesn't throw away what was typed.
            start.current = update.state.sliceDoc();
            latest.current.onChange(start.current);
          }),
        ],
      }),
    });
    return () => view.destroy();
  }, [type, label, isReadOnly, latest]);

  return <div ref={root} className="doc-editor" />;
}

export interface CompareProps {
  type: DocumentType;
  before: { label: string; text: string };
  after: { label: string; text: string };
  /** Makes the right side editable. */
  onChange?: (text: string) => void;
}

/** Two texts side by side, with what differs marked. */
export function Compare({ type, before, after, onChange }: CompareProps) {
  const root = useRef<HTMLDivElement>(null);
  const latest = useLatest(onChange);
  const start = useRef(after.text);
  const isReadOnly = onChange === undefined;

  useEffect(() => {
    const view = new MergeView({
      parent: root.current!,
      a: { doc: before.text, extensions: setup({ type, label: before.label, isReadOnly: true, text: before.text }) },
      b: {
        doc: start.current,
        extensions: [
          setup({ type, label: after.label, isReadOnly, text: start.current }),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) latest.current?.(update.state.sliceDoc());
          }),
        ],
      },
      collapseUnchanged: {},
    });
    return () => view.destroy();
  }, [type, before.label, before.text, after.label, isReadOnly, latest]);

  return (
    <div className="doc-compare">
      <div className="doc-compare__heads">
        <span>{before.label}</span>
        <span>{after.label}</span>
      </div>
      <div ref={root} className="doc-compare__texts" />
    </div>
  );
}
