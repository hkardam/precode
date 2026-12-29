import type { DocumentDetail, DocumentSummary } from '@cadence/contracts';
import { Button } from '@cadence/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { messageOf, queries } from '../../lib/api.ts';
import { MarkdownText } from '../../lib/markdown/index.tsx';
import { useDebounced } from '../../lib/useDebounced.ts';
import { splitFrontMatter } from './front-matter.ts';
import { buildPage, maxConsoleLines, samplePage, usesFile, type ConsoleLine } from './page.ts';

export const hasPreview = ({ type }: DocumentSummary) => ['md', 'html', 'css', 'js'].includes(type);

interface PreviewProps {
  projectId: string;
  document: DocumentDetail;
  text: string;
}

export function Preview({ projectId, document, text }: PreviewProps) {
  const settled = useDebounced(text, 300);
  if (document.type === 'md') return <MarkdownPreview text={text} />;
  return <PagePreview projectId={projectId} document={document} text={settled} />;
}

export function MarkdownPreview({ text }: { text: string }) {
  const { settings, body } = splitFrontMatter(useDebounced(text, 300));
  return (
    <div className="doc-preview doc-preview--text">
      {settings !== null && <pre className="code-view">{settings}</pre>}
      <MarkdownText text={body} />
    </div>
  );
}

/**
 * Shows a page in a sandbox: it has no address of its own, so it can't reach the session or anything in Cadence.
 * Scripts only run when someone asks, and only the ones that were there at that moment.
 */
function PagePreview({ projectId, document, text }: PreviewProps) {
  const client = useQueryClient();
  const tree = useQuery(queries.documents(projectId));
  const frame = useRef<HTMLIFrameElement>(null);
  const [running, setRunning] = useState<{ html: string; text: string; run: number } | null>(null);
  const [lines, setLines] = useState<ConsoleLine[]>([]);

  const siblings = (tree.data?.documents ?? []).filter(({ folderId }) => folderId === document.folderId);
  const page = useQuery({
    queryKey: ['page-preview', document.id, document.name, text, siblings.map(({ id, name, version }) => [id, name, version])],
    enabled: tree.isSuccess,
    gcTime: 0,
    staleTime: Infinity,
    placeholderData: (previous) => previous,
    queryFn: async () => {
      const read = async ({ id }: DocumentSummary) =>
        id === document.id ? text : (await client.fetchQuery(queries.document(projectId, id))).content;
      if (document.type === 'html') return { html: await buildPage(text, siblings, read), within: null };
      for (const candidate of siblings.filter(({ type }) => type === 'html').slice(0, 20)) {
        const html = await read(candidate);
        if (usesFile(html, document)) return { html: await buildPage(html, siblings, read), within: candidate.name };
      }
      return { html: await buildPage(samplePage(document), [document], read), within: null };
    },
  });

  useEffect(() => {
    function onMessage({ source, data }: MessageEvent) {
      if (!source || source !== frame.current?.contentWindow || data?.cadencePreview !== true) return;
      const level = (['log', 'warn', 'error'] as const).find((known) => known === data.level) ?? 'log';
      setLines((all) => (all.length < maxConsoleLines ? [...all, { level, text: String(data.text) }] : all));
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (tree.isError || page.isError) {
    return (
      <p className="doc-preview doc-preview--text form-error" role="alert">
        {messageOf(tree.error ?? page.error)}
      </p>
    );
  }

  const start = (html: string) => {
    setLines([]);
    setRunning((last) => ({ html, text, run: (last?.run ?? 0) + 1 }));
  };
  const isOutdated = running !== null && running.text !== text;

  return (
    <div className="doc-preview">
      <div className="doc-preview__bar">
        <Button size="sm" disabled={!page.data || page.isPlaceholderData} onClick={() => start(page.data!.html)}>
          {running ? 'Run again' : 'Run scripts'}
        </Button>
        {running && (
          <Button size="sm" variant="ghost" onClick={() => setRunning(null)}>
            Stop
          </Button>
        )}
        <span className="small pc-muted">
          {isOutdated
            ? 'The text changed since it ran.'
            : page.data?.within
              ? `Shown in ${page.data.within}`
              : !running && 'Scripts are off until you run them.'}
        </span>
      </div>
      <iframe
        key={running ? `run-${running.run}` : 'still'}
        ref={frame}
        className="doc-preview__page"
        title={`Preview of ${document.name}`}
        sandbox={running ? 'allow-scripts' : ''}
        referrerPolicy="no-referrer"
        srcDoc={running?.html ?? page.data?.html ?? ''}
      />
      {running && (
        <div className="doc-preview__console" role="log" aria-label="Console">
          {lines.length ? (
            lines.map((line, index) => (
              <div key={index} className={line.level === 'log' ? undefined : `is-${line.level}`}>
                {line.text}
              </div>
            ))
          ) : (
            <span className="pc-muted">Nothing logged yet.</span>
          )}
        </div>
      )}
    </div>
  );
}
