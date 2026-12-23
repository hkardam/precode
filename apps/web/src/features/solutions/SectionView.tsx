import type { Section } from '@cadence/contracts';
import { Diagram, Icon } from '@cadence/ui';
import { RichText } from '../../lib/RichText.tsx';

/** A section as readers see it. */
export function SectionView({ section }: { section: Section }) {
  switch (section.type) {
    case 'text':
      return <div className="pad-p">{section.body.trim() ? <RichText text={section.body} /> : <Empty />}</div>;
    case 'callout': {
      const isWarning = section.tone === 'warning';
      return (
        <div className={isWarning ? 'callout callout--warn' : 'callout'}>
          <span className="callout__ic">
            <Icon name={isWarning ? 'warning' : 'callout'} />
          </span>
          <div className="callout__body">{section.body.trim() ? <RichText text={section.body} /> : <Empty />}</div>
        </div>
      );
    }
    case 'checklist': {
      const items = section.items.filter((item) => item.text.trim());
      if (!items.length) return <Empty />;
      return (
        <>
          <ul className="todo">
            {items.map((item) => (
              <li key={item.id} className={item.done ? 'is-done' : undefined}>
                <input type="checkbox" checked={item.done} disabled aria-label={item.text} />
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
          <div className="hint">
            {items.filter((item) => item.done).length} of {items.length} done
          </div>
        </>
      );
    }
    case 'code':
      return (
        <>
          <div className="code-tag">{section.language}</div>
          <pre className="code-view" tabIndex={0}>
            {section.body}
          </pre>
        </>
      );
    case 'diagram':
      return (
        <figure className="pc-diagram">
          <Diagram source={section.body} caption={section.caption} />
          {section.caption && <figcaption>{section.caption}</figcaption>}
        </figure>
      );
  }
}

const Empty = () => <p className="pc-muted">Empty</p>;
