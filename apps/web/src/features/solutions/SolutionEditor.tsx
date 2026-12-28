import {
  createSection,
  isSectionEmpty,
  newId,
  openChangeRequests,
  plainText,
  sectionTypeLabels,
  type Section,
  type SectionType,
  type TaskDetail,
} from '@cadence/contracts';
import { Button, Dialog, Icon, Menu, type MenuItem } from '@cadence/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { api, queries, storeTask, useTaskChange } from '../../lib/api.ts';
import { clockTime, plural, timeAgo } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';
import { OrphanedNotes, PadFrame, sectionElementId, SectionNotes, SectionTag } from './PadFrame.tsx';
import { SectionEditor } from './SectionEditor.tsx';
import { sectionTypes } from './section-types.ts';
import type { SolutionPadProps } from './SolutionPad.tsx';
import { SolutionDraft, type DraftState } from './solution-draft.ts';

export type SaveRef = RefObject<(() => Promise<number>) | null>;

export function SolutionEditor({ task, showNotes, saveRef }: SolutionPadProps) {
  const client = useQueryClient();
  const change = useTaskChange(task.key);
  const { draft, state } = useSolutionDraft(task);
  const { sections } = state;

  useEffect(() => {
    saveRef.current = () => draft.flush();
    return () => {
      saveRef.current = null;
    };
  }, [draft, saveRef]);

  const addedId = useRef<string | null>(null);

  const add = (type: SectionType, index: number) => {
    const section = createSection(type);
    addedId.current = section.id;
    draft.edit((current) => current.toSpliced(index, 0, section));
  };
  const addItems = (index: number): MenuItem[] =>
    (Object.keys(sectionTypes) as SectionType[]).map((type) => ({
      label: sectionTypeLabels[type],
      description: sectionTypes[type].description,
      icon: sectionTypes[type].icon,
      onSelect: () => add(type, index),
    }));

  const openRequests = openChangeRequests(task);
  const [isWarning, setIsWarning] = useState(false);
  const submit = () =>
    change.mutate(async () => api.submit(task.key, { version: await draft.flush() }), {
      onSuccess: () => showToast(`Submitted. ${task.reviewer.name} can review it now.`),
      onSettled: () => setIsWarning(false),
    });

  async function loadLatest() {
    const latest = await client.fetchQuery({ ...queries.task(task.key), staleTime: 0 });
    draft.replace(latest.sections, latest.version);
  }

  return (
    <PadFrame
      task={task}
      saveStatus={<SaveStatus state={state} savedAt={task.savedAt} />}
      banner={
        state.status === 'conflict' && (
          <div className="pad__banner" role="alert">
            <Icon name="warning" />
            <span>
              This solution was changed somewhere else, so your latest edits aren’t saved. Copy anything you want to
              keep, then load the latest version.
            </span>
            <Button size="sm" onClick={() => void loadLatest().catch(() => showToast('That didn’t load. Try again.', 'error'))}>
              Load latest version
            </Button>
          </div>
        )
      }
      footer={
        <>
          <span className="small pc-muted">Reviewer: {task.reviewer.name}</span>
          <span className="pc-spacer" />
          <Button
            variant="primary"
            disabled={change.isPending || sections.every(isSectionEmpty)}
            onClick={() => (openRequests.length ? setIsWarning(true) : submit())}
          >
            {task.status === 'changes' ? 'Submit again' : 'Submit for review'}
          </Button>
          {isWarning && (
            <Dialog
              title={`${plural(openRequests.length, 'change request')} still open`}
              onClose={() => setIsWarning(false)}
              actions={
                <>
                  <span className="pc-spacer" />
                  <Button variant="ghost" onClick={() => setIsWarning(false)}>
                    Keep editing
                  </Button>
                  <Button variant="primary" disabled={change.isPending} onClick={submit}>
                    Submit anyway
                  </Button>
                </>
              }
            >
              <p>Resolve what you have dealt with, so {task.reviewer.name} can see what is left. You can also submit now.</p>
              <ul className="open-requests">
                {openRequests.map((request) => (
                  <li key={request.id}>
                    <b>{request.author.name}:</b> {plainText(request.text)}
                  </li>
                ))}
              </ul>
            </Dialog>
          )}
        </>
      }
    >
      {!sections.length && (
        <p className="pad-hint">
          Start with a section. Keep one idea per section, written so a developer or an agent can follow it.
        </p>
      )}
      {sections.map((section, index) => (
        <EditableSection
          key={section.id}
          section={section}
          index={index}
          count={sections.length}
          autoFocus={addedId.current === section.id}
          addItems={addItems(index + 1)}
          draft={draft}
          tag={<SectionTag section={section} notes={task.notes} />}
          notes={<SectionNotes task={task} sectionId={section.id} showNotes={showNotes} saveFirst={() => draft.flush()} />}
        />
      ))}
      <div className="sec-add">
        <Menu
          label="Add a section"
          triggerClassName="pad-ghost"
          trigger={
            <>
              <Icon name="plus" />
              Add a section
            </>
          }
          items={addItems(sections.length)}
        />
      </div>
      {showNotes && <OrphanedNotes task={task} sections={sections} />}
    </PadFrame>
  );
}

function useSolutionDraft(task: TaskDetail) {
  const client = useQueryClient();
  const [draft] = useState(
    () =>
      new SolutionDraft({
        sections: task.sections,
        version: task.version,
        save: async (input) => {
          const saved = await api.saveSolution(task.key, input);
          storeTask(client, saved);
          return saved;
        },
      }),
  );
  const state = useSyncExternalStore(draft.subscribe, draft.getState);

  useEffect(() => draft.accept(task.sections, task.version), [draft, task.sections, task.version]);

  useEffect(() => {
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      if (draft.hasUnsavedText) event.preventDefault();
    };
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeLeaving);
      // Moving to another page inside the app: save what's left instead of asking.
      draft.flush().catch(() => showToast(`Your last edits to ${task.key} could not be saved.`, 'error'));
    };
  }, [draft, task.key]);

  return { draft, state };
}

function SaveStatus({ state, savedAt }: { state: DraftState; savedAt: string | null }) {
  switch (state.status) {
    case 'unsaved':
    case 'saving':
      return <span className="pc-muted">Saving…</span>;
    case 'failed':
      return <span className="form-error">Not saved. {state.error}</span>;
    case 'conflict':
      return <span className="form-error">Not saved</span>;
    case 'saved':
      return <span>{savedAt ? `Saved ${timeAgo(savedAt)} · ${clockTime(savedAt)}` : 'Not started'}</span>;
  }
}

interface EditableSectionProps {
  section: Section;
  index: number;
  count: number;
  autoFocus: boolean;
  addItems: MenuItem[];
  draft: SolutionDraft;
  tag: ReactNode;
  notes: ReactNode;
}

function EditableSection({ section, index, count, autoFocus, addItems, draft, tag, notes }: EditableSectionProps) {
  const root = useRef<HTMLElement>(null);
  useEffect(() => {
    if (autoFocus) root.current?.querySelector<HTMLElement>('.sec__body textarea, .sec__body .pad-line')?.focus();
  }, [autoFocus]);

  const update = (next: Section) =>
    draft.edit((sections) => sections.map((current) => (current.id === next.id ? next : current)));
  const move = (by: -1 | 1) =>
    draft.edit((sections) => sections.toSpliced(index, 1).toSpliced(index + by, 0, section));

  return (
    <section
      ref={root}
      id={sectionElementId(section.id)}
      className="sec sec--edit"
      tabIndex={-1}
      aria-label={section.title || sectionTypeLabels[section.type]}
    >
      <div className="sec__gutter">
        <Menu
          label="Add a section below"
          triggerClassName="sec__btn"
          trigger={<Icon name="plus" />}
          items={addItems}
        />
        <Menu
          label="Section options"
          triggerClassName="sec__btn sec__btn--grip"
          trigger={<Icon name="grip" />}
          items={[
            { label: 'Move up', icon: 'up', disabled: index === 0, onSelect: () => move(-1) },
            { label: 'Move down', icon: 'down', disabled: index === count - 1, onSelect: () => move(1) },
            {
              label: 'Duplicate',
              icon: 'copy',
              onSelect: () => draft.edit((sections) => sections.toSpliced(index + 1, 0, { ...section, id: newId() })),
            },
            {
              label: 'Delete',
              icon: 'trash',
              danger: true,
              onSelect: () => draft.edit((sections) => sections.filter((current) => current.id !== section.id)),
            },
          ]}
        />
      </div>
      <div className="sec__main">
        <div className="sec__head">
          <input
            className="sec__title"
            aria-label="Section heading"
            placeholder="Heading"
            maxLength={200}
            value={section.title}
            onChange={(event) => update({ ...section, title: event.target.value })}
          />
          {tag}
        </div>
        <div className="sec__body">
          <SectionEditor section={section} onChange={update} />
        </div>
        {notes}
      </div>
    </section>
  );
}
