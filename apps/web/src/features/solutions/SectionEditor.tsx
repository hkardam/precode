import { codeLanguages, newId, type Section } from '@precode/contracts';
import { Button, Diagram, Icon } from '@precode/ui';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AutoTextarea } from '../../lib/AutoTextarea.tsx';

interface EditorProps<T extends Section> {
  section: T;
  onChange: (section: T) => void;
}

/** A section as its author edits it. */
export function SectionEditor({ section, onChange }: EditorProps<Section>) {
  switch (section.type) {
    case 'text':
      return (
        <AutoTextarea
          className="pad-in"
          aria-label={section.title || 'Text'}
          placeholder="Write here"
          value={section.body}
          onChange={(event) => onChange({ ...section, body: event.target.value })}
        />
      );
    case 'callout': {
      const isWarning = section.tone === 'warning';
      return (
        <div className={isWarning ? 'callout callout--warn' : 'callout'}>
          <span className="callout__ic">
            <Icon name={isWarning ? 'warning' : 'callout'} />
          </span>
          <div className="callout__body">
            <AutoTextarea
              className="pad-in"
              aria-label={section.title || 'Callout'}
              placeholder="What should stand out?"
              value={section.body}
              onChange={(event) => onChange({ ...section, body: event.target.value })}
            />
          </div>
          <select
            className="pc-select"
            aria-label="Callout tone"
            value={section.tone}
            onChange={(event) => onChange({ ...section, tone: event.target.value === 'warning' ? 'warning' : 'note' })}
          >
            <option value="note">Note</option>
            <option value="warning">Warning</option>
          </select>
        </div>
      );
    }
    case 'checklist':
      return <ChecklistEditor section={section} onChange={onChange} />;
    case 'code':
      return (
        <>
          <div className="code-tag">
            <select
              className="pc-select"
              aria-label="Language"
              value={section.language}
              onChange={(event) =>
                onChange({ ...section, language: codeLanguages.find((l) => l === event.target.value) ?? 'ts' })
              }
            >
              {codeLanguages.map((language) => (
                <option key={language}>{language}</option>
              ))}
            </select>
          </div>
          <AutoTextarea
            className="pc-textarea code-in"
            spellCheck={false}
            aria-label={section.title || 'Code'}
            value={section.body}
            onChange={(event) => onChange({ ...section, body: event.target.value })}
          />
        </>
      );
    case 'diagram':
      return (
        <div className="diagram-edit">
          <figure className="pc-diagram">
            <Diagram source={section.body} caption={section.caption} />
          </figure>
          <div className="field-row">
            <AutoTextarea
              className="pc-textarea code-in"
              spellCheck={false}
              aria-label="Diagram lines"
              placeholder={'*request -> service\nservice -> store'}
              value={section.body}
              onChange={(event) => onChange({ ...section, body: event.target.value })}
            />
            <div className="stack-sm">
              <input
                className="pc-input"
                aria-label="Caption"
                placeholder="Caption, also read by screen readers and agents"
                maxLength={300}
                value={section.caption}
                onChange={(event) => onChange({ ...section, caption: event.target.value })}
              />
              <p className="hint">
                One arrow per line, like <span className="pc-mono">api -&gt; queue</span>. Start a step with{' '}
                <span className="pc-mono">*</span> to highlight it.
              </p>
            </div>
          </div>
        </div>
      );
  }
}

function ChecklistEditor({ section, onChange }: EditorProps<Extract<Section, { type: 'checklist' }>>) {
  const { items } = section;
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (focusId) inputs.current.get(focusId)?.focus();
  }, [focusId]);

  function addAfter(index: number) {
    const item = { id: newId(), text: '', done: false };
    onChange({ ...section, items: items.toSpliced(index + 1, 0, item) });
    setFocusId(item.id);
  }

  function remove(index: number) {
    onChange({ ...section, items: items.toSpliced(index, 1) });
    setFocusId(items[index - 1]?.id ?? items[index + 1]?.id ?? null);
  }

  function onKeyDown(event: KeyboardEvent, index: number) {
    // Enter also confirms a word in Japanese, Chinese and Korean input. That is not a new item.
    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
      event.preventDefault();
      addAfter(index);
    } else if (event.key === 'Backspace' && items[index]?.text === '' && items.length > 1) {
      event.preventDefault();
      remove(index);
    }
  }

  return (
    <>
      <ul className="todo">
        {items.map((item, index) => {
          const update = (change: Partial<typeof item>) =>
            onChange({ ...section, items: items.with(index, { ...item, ...change }) });
          return (
            <li key={item.id} className={item.done ? 'is-done' : undefined}>
              <input
                type="checkbox"
                aria-label={`Done: ${item.text || 'new item'}`}
                checked={item.done}
                onChange={(event) => update({ done: event.target.checked })}
              />
              <input
                ref={(element) => {
                  if (element) inputs.current.set(item.id, element);
                  else inputs.current.delete(item.id);
                }}
                className="pad-line"
                aria-label="Checklist item"
                placeholder="To do"
                maxLength={1000}
                value={item.text}
                onChange={(event) => update({ text: event.target.value })}
                onKeyDown={(event) => onKeyDown(event, index)}
              />
              <Button
                variant="ghost"
                size="sm"
                icon="close"
                className="todo__rm"
                aria-label="Remove item"
                onClick={() => remove(index)}
              />
            </li>
          );
        })}
      </ul>
      <button type="button" className="pad-ghost" onClick={() => addAfter(items.length - 1)}>
        <Icon name="plus" />
        Add item
      </button>
    </>
  );
}
