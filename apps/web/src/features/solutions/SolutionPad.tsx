import { sectionTypeLabels, type NoteKind, type TaskDetail } from '@cadence/contracts';
import { Button, EmptyState } from '@cadence/ui';
import { useState } from 'react';
import { PlanEval } from '../agents/PlanEval.tsx';
import { NoteForm } from './Notes.tsx';
import { OrphanedNotes, PadFrame, sectionElementId, SectionNotes, SectionTag } from './PadFrame.tsx';
import { SectionView } from './SectionView.tsx';
import { SolutionEditor, type SaveRef } from './SolutionEditor.tsx';

export interface SolutionPadProps {
  task: TaskDetail;
  /** Off when the notes are shown next to the solution instead. */
  showNotes: boolean;
  /** Filled while the solution can be edited: saves what is on screen and returns its version. */
  saveRef: SaveRef;
}

/** The solution, pinned to the top of the task: an editor for its author, a review copy for everyone else. */
export function SolutionPad({ task, showNotes, saveRef }: SolutionPadProps) {
  return task.can.editSolution ? (
    <SolutionEditor task={task} showNotes={showNotes} saveRef={saveRef} />
  ) : (
    <SolutionReader task={task} showNotes={showNotes} />
  );
}

function SolutionReader({ task, showNotes }: { task: TaskDetail; showNotes: boolean }) {
  const [writing, setWriting] = useState<{ sectionId: string; kind: NoteKind } | null>(null);
  return (
    // Without a rhythm, Cadence is off in the project.
    <PadFrame task={task} after={task.status === 'submitted' && task.rhythm && <PlanEval task={task} />}>
      {!task.sections.length && (
        <EmptyState
          title={
            task.status === 'in_progress' || task.status === 'done'
              ? 'Started without a solution'
              : `Waiting for ${task.assignee.name} to write a solution`
          }
        >
          Solutions are made of sections: text, checklists, callouts, code and diagrams.
        </EmptyState>
      )}
      {task.sections.map((section) => (
        <section key={section.id} id={sectionElementId(section.id)} className="sec" tabIndex={-1} aria-label={section.title || sectionTypeLabels[section.type]}>
          <div className="sec__main">
            <div className="sec__head">
              <h3 className="sec__title">{section.title || sectionTypeLabels[section.type]}</h3>
              <SectionTag section={section} notes={task.notes} />
              <span className="pc-spacer" />
              {task.can.addNotes && (
                <span className="sec__review">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="question"
                    onClick={() => setWriting({ sectionId: section.id, kind: 'question' })}
                  >
                    Question
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="suggest"
                    onClick={() => setWriting({ sectionId: section.id, kind: 'suggestion' })}
                  >
                    Suggest
                  </Button>
                </span>
              )}
            </div>
            <div className="sec__body">
              <SectionView section={section} />
            </div>
            <SectionNotes task={task} sectionId={section.id} showNotes={showNotes}>
              {task.can.addNotes && writing?.sectionId === section.id && (
                <NoteForm
                  key={writing.kind}
                  task={task}
                  section={section}
                  kind={writing.kind}
                  onClose={() => setWriting(null)}
                />
              )}
            </SectionNotes>
          </div>
        </section>
      ))}
      {showNotes && <OrphanedNotes task={task} sections={task.sections} />}
    </PadFrame>
  );
}
