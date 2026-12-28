import {
  isSectionEmpty,
  sectionText,
  withSectionText,
  type atVersionSchema,
  type createNoteSchema,
  type messageSchema,
  type requestChangesSchema,
  type saveSolutionSchema,
  type Section,
  type TaskDetail,
} from '@cadence/contracts';
import { and, eq, isNull } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { comments, noteReplies, notes, tasks } from '../../db/schema.ts';
import { conflict, forbidden, invalid, notFound } from '../../lib/errors.ts';
import { queueWriting } from '../notices/outbox.ts';
import { branchName } from '../tasks/branch.ts';
import { assertCan, assertVersion } from '../tasks/guards.ts';
import type { Actor, ProjectActor } from '../tasks/policy.ts';
import { canResolve, getTask, keyOf, lockTask, numberFrom, record, type TaskRow } from '../tasks/repository.ts';

type AtVersion = z.output<typeof atVersionSchema>;

/** Runs one change against a locked task, then returns the task as the actor now sees it. */
function changeTask(
  db: Db,
  actor: Actor,
  key: string,
  change: (tx: Db, task: TaskRow, member: ProjectActor) => Promise<void>,
): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, numberFrom(key));
    await change(tx, task, member);
    return getTask(tx, actor, task.number);
  });
}

async function updateTaskRow(tx: Db, task: TaskRow, values: Partial<typeof tasks.$inferInsert>) {
  await tx.update(tasks).set(values).where(eq(tasks.number, task.number));
}

async function writeSections(tx: Db, actor: Actor, task: TaskRow, sections: Section[]) {
  if (task.status === 'open') await record(tx, task.number, actor, 'solution_started');
  await updateTaskRow(tx, task, {
    sections,
    version: task.version + 1,
    savedAt: new Date(),
    status: task.status === 'open' ? 'draft' : task.status,
  });
}

export function saveSolution(db: Db, actor: Actor, key: string, input: z.output<typeof saveSolutionSchema>) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'editSolution', 'edit this solution');
    assertVersion(task, input.version);
    await writeSections(tx, actor, task, input.sections);
  });
}

export function submitSolution(db: Db, actor: Actor, key: string, { version }: AtVersion) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'editSolution', 'submit this solution');
    assertVersion(task, version);
    if (task.sections.every(isSectionEmpty)) throw invalid('Write at least one section before you submit.');
    await updateTaskRow(tx, task, { status: 'submitted', submittedAt: new Date(), submittedById: actor.id });
    await record(tx, task.number, actor, 'submitted');
  });
}

export function withdrawSolution(db: Db, actor: Actor, key: string) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'withdraw', 'withdraw this solution');
    await updateTaskRow(tx, task, { status: 'draft' });
    await record(tx, task.number, actor, 'withdrawn');
  });
}

export function approveSolution(db: Db, actor: Actor, key: string, { version }: AtVersion) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'review', 'approve this solution');
    assertVersion(task, version);
    await updateTaskRow(tx, task, { status: 'approved', approvedAt: new Date(), approvedById: actor.id });
    // Approving says the requested changes are good now.
    await tx
      .update(comments)
      .set({ resolvedAt: new Date() })
      .where(and(eq(comments.taskNumber, task.number), eq(comments.kind, 'change_request'), isNull(comments.resolvedAt)));
    await record(tx, task.number, actor, 'approved');
  });
}

export function requestChanges(db: Db, actor: Actor, key: string, input: z.output<typeof requestChangesSchema>) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'review', 'request changes on this solution');
    assertVersion(task, input.version);
    await updateTaskRow(tx, task, { status: 'changes' });
    await tx.insert(comments).values({ taskNumber: task.number, kind: 'change_request', authorId: actor.id, text: input.text });
    await record(tx, task.number, actor, 'changes_requested');
  });
}

export function revokeApproval(db: Db, actor: Actor, key: string) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'revoke', 'revoke this approval');
    await updateTaskRow(tx, task, { status: 'submitted', approvedAt: null, approvedById: null });
    await record(tx, task.number, actor, 'approval_revoked');
  });
}

export function startWork(db: Db, actor: Actor, key: string) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'start', 'start work on this task');
    const branch = task.branch ?? branchName(keyOf(task.number), task.title);
    await updateTaskRow(tx, task, { status: 'in_progress', branch });
    await record(tx, task.number, actor, 'started', branch);
  });
}

export function finishWork(db: Db, actor: Actor, key: string) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'finish', 'mark this task done');
    await updateTaskRow(tx, task, { status: 'done' });
    await record(tx, task.number, actor, 'done');
  });
}

export function addNote(db: Db, actor: Actor, key: string, input: z.output<typeof createNoteSchema>) {
  return changeTask(db, actor, key, async (tx, task, member) => {
    assertCan(task, member, 'addNotes', 'add review notes to this solution');
    const section = task.sections.find((s) => s.id === input.sectionId);
    if (!section) throw conflict('section_gone', 'That section was removed. Reload to see the latest version.');
    const [note] = await tx
      .insert(notes)
      .values({
        taskNumber: task.number,
        sectionId: section.id,
        sectionTitle: section.title,
        kind: input.kind,
        authorId: actor.id,
        text: input.text,
        proposed: input.proposed,
      })
      .returning({ id: notes.id });
    if (note) await queueWriting(tx, { noteId: note.id });
    await record(
      tx,
      task.number,
      actor,
      input.kind === 'question' ? 'question_asked' : 'change_suggested',
      section.title,
    );
  });
}

type NoteRow = typeof notes.$inferSelect;

async function changeNote(
  db: Db,
  actor: Actor,
  noteId: string,
  change: (tx: Db, task: TaskRow, member: ProjectActor, note: NoteRow) => Promise<void>,
): Promise<TaskDetail> {
  const [found] = await db.select({ taskNumber: notes.taskNumber }).from(notes).where(eq(notes.id, noteId));
  if (!found) throw notFound('Note');
  return changeTask(db, actor, keyOf(found.taskNumber), async (tx, task, member) => {
    // Read again under the task's lock: someone may have closed the note in the meantime.
    const [note] = await tx.select().from(notes).where(eq(notes.id, noteId));
    if (!note) throw notFound('Note');
    if (note.resolvedAt) throw conflict('note_closed', 'This note is already resolved.');
    await change(tx, task, member, note);
  });
}

async function closeNote(tx: Db, task: TaskRow, note: NoteRow, applied: boolean) {
  const section = task.sections.find((s) => s.id === note.sectionId);
  await tx
    .update(notes)
    .set({ resolvedAt: new Date(), applied, before: section ? sectionText(section) : null })
    .where(eq(notes.id, note.id));
}

export function replyToNote(db: Db, actor: Actor, noteId: string, { text }: z.output<typeof messageSchema>) {
  return changeNote(db, actor, noteId, async (tx, task, member, note) => {
    assertCan(task, member, 'comment', 'reply to this note');
    const [reply] = await tx
      .insert(noteReplies)
      .values({ noteId: note.id, authorId: actor.id, text })
      .returning({ id: noteReplies.id });
    if (reply) await queueWriting(tx, { noteReplyId: reply.id });
  });
}

export function resolveNote(db: Db, actor: Actor, noteId: string) {
  return changeNote(db, actor, noteId, async (tx, task, member, note) => {
    if (!canResolve(task, note, member)) throw forbidden('Only the assignee or the note’s author can resolve it.');
    await closeNote(tx, task, note, false);
    await record(tx, task.number, actor, 'note_resolved', note.sectionTitle);
  });
}

export function applySuggestion(db: Db, actor: Actor, noteId: string, { version }: AtVersion) {
  return changeNote(db, actor, noteId, async (tx, task, member, note) => {
    assertCan(task, member, 'editSolution', 'apply this suggestion');
    assertVersion(task, version);
    const { proposed } = note;
    if (proposed === null) throw invalid('Only suggestions can be applied.');
    if (!task.sections.some((s) => s.id === note.sectionId)) {
      throw conflict('section_gone', 'The section this suggestion was about has been removed.');
    }
    await closeNote(tx, task, note, true);
    await writeSections(
      tx,
      actor,
      task,
      task.sections.map((s) => (s.id === note.sectionId ? withSectionText(s, proposed) : s)),
    );
    await record(tx, task.number, actor, 'suggestion_applied', note.sectionTitle);
  });
}
