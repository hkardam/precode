import { z } from 'zod';
import { peopleFilterSchema, taskStatusSchema } from './enums.ts';
import { userRefSchema } from './models.ts';
import { tagNameSchema } from './tags.ts';

export const dueBucketSchema = z.enum(['overdue', 'today', 'week', 'later', 'none']);
export type DueBucket = z.infer<typeof dueBucketSchema>;

export const dueBucketLabels: Record<DueBucket, string> = {
  overdue: 'Overdue',
  today: 'Today',
  week: 'Next 7 days',
  later: 'Later',
  none: 'No due date',
};

export const groupBySchema = z.enum(['status', 'assignee', 'reviewer', 'due', 'tag', 'rhythm', 'project']);
export type GroupBy = z.infer<typeof groupBySchema>;

export const groupByLabels: Record<GroupBy, string> = {
  status: 'status',
  assignee: 'assignee',
  reviewer: 'reviewer',
  due: 'due date',
  tag: 'tag',
  rhythm: 'rhythm',
  project: 'project',
};

/** What an issue screen shows. An empty list doesn't filter. A task has to match every list, by any of its values. */
export const viewConfigSchema = z.object({
  /** Relative to whoever looks, so a shared view can show everyone their own tasks. */
  people: peopleFilterSchema.default('everyone'),
  search: z.string().trim().max(200).default(''),
  statuses: z.array(taskStatusSchema).max(20).default([]),
  tags: z.array(tagNameSchema).max(50).default([]),
  assigneeIds: z.array(z.uuid()).max(50).default([]),
  due: z.array(dueBucketSchema).max(10).default([]),
  groupBy: groupBySchema.default('status'),
  layout: z.enum(['board', 'list']).default('board'),
});
export type ViewConfig = z.infer<typeof viewConfigSchema>;

export const savedViewSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  /** Everyone in the project sees a shared view. Any other is only visible to its owner. */
  isShared: z.boolean(),
  owner: userRefSchema,
  config: viewConfigSchema,
  can: z.object({ edit: z.boolean() }),
});
export type SavedView = z.infer<typeof savedViewSchema>;

export const createViewSchema = z.object({
  name: z.string().trim().min(1).max(60),
  isShared: z.boolean().default(false),
  config: viewConfigSchema,
});
export type CreateViewInput = z.input<typeof createViewSchema>;

export const updateViewSchema = z
  .object({ name: z.string().trim().min(1).max(60), isShared: z.boolean(), config: viewConfigSchema })
  .partial();
export type UpdateViewInput = z.input<typeof updateViewSchema>;
