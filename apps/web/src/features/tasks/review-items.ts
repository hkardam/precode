import type { Comment, Note, TaskDetail } from '@cadence/contracts';

export type ReviewItem = { at: string; isOpen: boolean } & ({ note: Note } | { request: Comment });

type Reviewed = Pick<TaskDetail, 'comments' | 'notes' | 'sections'>;

/** Everything a reviewer raised. Open items follow the order of the solution, and closed ones the calendar. */
export function reviewItems(task: Reviewed): { open: ReviewItem[]; closed: ReviewItem[] } {
  const items: ReviewItem[] = [
    ...task.comments
      .filter((comment) => comment.kind === 'change_request')
      .map((request) => ({ at: request.createdAt, isOpen: request.resolvedAt === null, request })),
    ...task.notes.map((note) => ({ at: note.createdAt, isOpen: note.resolved === null, note })),
  ];
  const place = (item: ReviewItem) => {
    if ('request' in item) return -1;
    const index = task.sections.findIndex((section) => section.id === item.note.sectionId);
    return index < 0 ? Infinity : index;
  };
  return {
    open: items
      .filter((item) => item.isOpen)
      .toSorted((a, b) => (place(a) === place(b) ? a.at.localeCompare(b.at) : place(a) - place(b))),
    closed: items.filter((item) => !item.isOpen).toSorted((a, b) => b.at.localeCompare(a.at)),
  };
}
