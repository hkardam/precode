import { plainText } from '@cadence/contracts';
import { lazy, Suspense } from 'react';
import type { MarkdownEditorProps } from './MarkdownEditor.tsx';

// The editor would double the size of the app, so it is only loaded where it is needed.
const LazyEditor = lazy(() => import('./MarkdownEditor.tsx').then((module) => ({ default: module.MarkdownEditor })));
const LazyView = lazy(() => import('./MarkdownView.tsx').then((module) => ({ default: module.MarkdownView })));

/** A form field for formatted text. It submits Markdown under its name. */
export function MarkdownField(props: MarkdownEditorProps) {
  return (
    <Suspense
      fallback={
        <div className="field">
          <span className={props.isLabelHidden ? 'visually-hidden' : undefined}>{props.label}</span>
          {/* If the form is sent before the editor has loaded, the text must not be lost. */}
          <input type="hidden" name={props.name} defaultValue={props.defaultValue} />
          <div className={props.isSmall ? 'md-editor md-editor--loading md-editor--small' : 'md-editor md-editor--loading'} aria-busy="true" />
        </div>
      }
    >
      <LazyEditor {...props} />
    </Suspense>
  );
}

export function MarkdownText({ text }: { text: string }) {
  return (
    <Suspense fallback={<p className="rich">{plainText(text)}</p>}>
      <LazyView text={text} />
    </Suspense>
  );
}
