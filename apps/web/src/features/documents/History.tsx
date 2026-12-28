import type { DocumentDetail } from '@cadence/contracts';
import { Button } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, useState } from 'react';
import { queries } from '../../lib/api.ts';
import { clockTime, dayLabel, isoDay } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';

const Compare = lazy(() => import('./TextEditor.tsx').then((module) => ({ default: module.Compare })));

const when = (iso: string) => `${dayLabel(isoDay(new Date(iso)))}, ${clockTime(iso)}`;

interface HistoryProps {
  projectId: string;
  document: DocumentDetail;
  current: { label: string; text: string };
  onRestore: (content: string) => void;
}

/** Earlier versions, each next to the text as it is now. */
export function History({ projectId, document, current, onRestore }: HistoryProps) {
  const versions = useQuery(queries.documentVersions(projectId, document.id));
  const [chosen, setChosen] = useState<number | null>(null);
  const shown = chosen ?? Math.max(document.version - 1, 1);
  const old = useQuery(queries.documentVersion(projectId, document.id, shown));

  return (
    <div className="doc-history">
      <Loaded query={versions}>
        {(list) => (
          <ol className="doc-history__list" aria-label="Versions">
            {list.map(({ version, savedAt, savedBy }) => (
              <li key={version}>
                <button type="button" aria-pressed={version === shown} onClick={() => setChosen(version)}>
                  <span className="body-strong">
                    Version {version}
                    {version === document.version && ' (latest)'}
                  </span>
                  <span className="small pc-muted">
                    {savedBy.name} · {when(savedAt)}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
      </Loaded>
      <div className="doc-history__text">
        <Loaded query={old}>
          {({ content, version }) => (
            <>
              <div className="doc-history__bar">
                <span className="small pc-muted">
                  {content === current.text ? 'The same as the text now.' : 'What differs is marked.'}
                </span>
                <span className="pc-spacer" />
                {document.can.edit && (
                  <Button size="sm" disabled={content === current.text} onClick={() => onRestore(content)}>
                    Restore version {version}
                  </Button>
                )}
              </div>
              <Compare
                key={version}
                type={document.type}
                before={{ label: `Version ${version}`, text: content }}
                after={current}
              />
            </>
          )}
        </Loaded>
      </div>
    </div>
  );
}
