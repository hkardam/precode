import { z } from 'zod';

/** The board's columns, each named after the status a task gets there. "Changes requested" shares the draft's column. */
export const boardColumnSchema = z.enum(['open', 'draft', 'submitted', 'approved', 'in_progress', 'done']);
export type BoardColumn = z.infer<typeof boardColumnSchema>;

export const boardColumnLabels: Record<BoardColumn, string> = {
  open: 'Open',
  draft: 'Solution draft',
  submitted: 'In review',
  approved: 'Ready for agents',
  in_progress: 'In progress',
  done: 'Done',
};

/** Why someone can't move a task to a column. */
export const moveBlockSchema = z.enum(['people', 'approval', 'submission', 'solution', 'assignee']);
export type MoveBlock = z.infer<typeof moveBlockSchema>;

export const moveBlockLabels: Record<MoveBlock, string> = {
  people: 'Only the assignee, the creator, the reviewer or a maintainer can move this task.',
  approval: 'The solution must be approved first.',
  submission: 'A solution must be submitted first.',
  solution: 'Write a solution first.',
  assignee: 'Only the assignee can submit the solution.',
};

export const moveTaskSchema = z.object({ to: boardColumnSchema });
export type MoveTaskInput = z.input<typeof moveTaskSchema>;
