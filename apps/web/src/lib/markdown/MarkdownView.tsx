import { renderToReactElement } from '@tiptap/static-renderer/pm/react';
import { useMemo, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { extensions, markdown } from './extensions.ts';

/** Markdown as readers see it. Built from the editor's own schema, so HTML that people type is never run. */
export function MarkdownView({ text }: { text: string }) {
  const navigate = useNavigate();
  const content = useMemo(() => renderToReactElement({ extensions, content: markdown.parse(text) }), [text]);

  /** Opens tasks without reloading the app. */
  function onClick(event: MouseEvent) {
    const link = (event.target as Element).closest('a[data-reference=task]');
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    void navigate(link.getAttribute('href')!);
  }

  return (
    <div className="md" onClick={onClick}>
      {content}
    </div>
  );
}
