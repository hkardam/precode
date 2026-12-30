import type { AgentReport, AgentSource } from '@cadence/contracts';
import { Badge, Icon } from '@cadence/ui';
import { clockTime, plural, timeAgo } from '../../lib/format.ts';
import { MarkdownText } from '../../lib/markdown/index.tsx';

/** What an agent wrote about a task. It opens and closes, and starts open. */
export function AgentReportView({ title, report, version }: { title: string; report: AgentReport; version: number }) {
  return (
    <details className="agent-report" open>
      <summary>
        <Icon name="down" />
        <span className="body-strong">{title}</span>
        {report.taskVersion !== version && <Badge tone="pending">Plan changed since</Badge>}
        <span className="pc-spacer" />
        <span className="small pc-muted" title={clockTime(report.finishedAt)}>
          Last run by {report.startedBy.name} · {timeAgo(report.finishedAt)}
        </span>
      </summary>
      <div className="agent-report__body">
        <MarkdownText text={report.text} />
        <Sources sources={report.sources} />
      </div>
    </details>
  );
}

function Sources({ sources }: { sources: AgentSource[] }) {
  if (!sources.length) {
    return <p className="small pc-muted">This project had no coding rules or documents to compare with.</p>;
  }
  return (
    <details className="small pc-muted">
      <summary>Compared with {plural(sources.length, 'file')}</summary>
      <ul>
        {sources.map(({ kind, name, isPartial }) => (
          <li key={`${kind} ${name}`}>
            {name} · {kind}
            {isPartial && ', only the first part'}
          </li>
        ))}
      </ul>
    </details>
  );
}
