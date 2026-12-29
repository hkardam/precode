import { z } from 'zod';
import { peopleFilterSchema, projectRoleSchema, rhythmSchema } from './enums.ts';
import { timeZoneSchema } from './integrations.ts';
import { dateSchema, noteKindSchema } from './models.ts';
import { sectionsSchema } from './sections.ts';
import { tagNameSchema } from './tags.ts';

const message = z.string().trim().min(1).max(10_000);
const tags = z.array(tagNameSchema).max(20).transform((all) => [...new Set(all)]);
const version = z.number().int().nonnegative();

const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const minPasswordLength = 10;

export const signUpSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email,
  password: z.string().min(minPasswordLength).max(200),
});
export type SignUpInput = z.input<typeof signUpSchema>;

export const loginSchema = z.object({
  email,
  password: z.string().min(1).max(200),
});
export type LoginInput = z.input<typeof loginSchema>;

const tokenName = z.string().trim().min(1).max(80);

/** Signing in from the command line. The name tells people's computers apart. */
export const tokenLoginSchema = loginSchema.extend({ tokenName });
export type TokenLoginInput = z.input<typeof tokenLoginSchema>;

export const createTokenSchema = z.object({ name: tokenName });
export type CreateTokenInput = z.input<typeof createTokenSchema>;

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  client: z.string().trim().max(120).default(''),
  description: z.string().trim().max(2000).default(''),
  repos: z.array(z.string().trim().min(1).max(120)).max(50).default([]),
  /** Decides when reminders go out. */
  timeZone: timeZoneSchema.default('UTC'),
});
export type CreateProjectInput = z.input<typeof createProjectSchema>;

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    client: z.string().trim().max(120),
    description: z.string().trim().max(2000),
    repos: z.array(z.string().trim().min(1).max(120)).max(50),
    isCadenceOn: z.boolean(),
    checksPlanChanges: z.boolean(),
  })
  .partial();
export type UpdateProjectInput = z.input<typeof updateProjectSchema>;

/** For what can't be undone. The name shows that the right project is meant. */
export const confirmProjectSchema = z.object({ confirmName: z.string().max(200) });
export type ConfirmProjectInput = z.input<typeof confirmProjectSchema>;

export const activityQuerySchema = z.object({
  /** The last entry already shown. */
  before: z.uuid().optional(),
  actorId: z.uuid().optional(),
});
export type ActivityQuery = z.input<typeof activityQuerySchema>;

export const addPersonSchema = z.object({ email, role: projectRoleSchema });
export type AddPersonInput = z.input<typeof addPersonSchema>;

export const updateMemberSchema = z.object({ role: projectRoleSchema });
export type UpdateMemberInput = z.input<typeof updateMemberSchema>;

export const taskFilterSchema = z.object({
  projectId: z.uuid().optional(),
  people: peopleFilterSchema.default('everyone'),
  search: z.string().trim().max(200).optional(),
});
export type TaskFilter = z.input<typeof taskFilterSchema>;

export const createTaskSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(20_000).default(''),
  projectId: z.uuid(),
  assigneeId: z.uuid(),
  reviewerId: z.uuid(),
  dueOn: dateSchema.nullable().default(null),
  tags: tags.default([]),
  /** Only for projects with Cadence on, where it starts as "review". */
  rhythm: rhythmSchema.optional(),
  repos: z.array(z.string()).max(50).default([]),
});
export type CreateTaskInput = z.input<typeof createTaskSchema>;

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(200),
    description: z.string().trim().max(20_000),
    assigneeId: z.uuid(),
    reviewerId: z.uuid(),
    dueOn: dateSchema.nullable(),
    tags,
    rhythm: rhythmSchema,
  })
  .partial();
export type UpdateTaskInput = z.input<typeof updateTaskSchema>;

export const saveSolutionSchema = z.object({ version, sections: sectionsSchema });
export type SaveSolutionInput = z.input<typeof saveSolutionSchema>;

/** Submitting and approving name the version on screen, so nobody signs off on text they never saw. */
export const atVersionSchema = z.object({ version });
export type AtVersionInput = z.input<typeof atVersionSchema>;

export const requestChangesSchema = z.object({ version, text: message });
export type RequestChangesInput = z.input<typeof requestChangesSchema>;

export const messageSchema = z.object({ text: message });
export type MessageInput = z.input<typeof messageSchema>;

export const createNoteSchema = z
  .object({
    sectionId: z.string().min(1),
    kind: noteKindSchema,
    text: message,
    proposed: z.string().max(50_000).nullable().default(null),
  })
  .refine((note) => (note.kind === 'suggestion') === (note.proposed !== null), {
    message: 'A suggestion needs replacement text, and a question cannot have any',
    path: ['proposed'],
  });
export type CreateNoteInput = z.input<typeof createNoteSchema>;

export const checkSchema = z.object({
  /** Null when no task key was found in the branch or the title. */
  taskKey: z.string().max(40).nullable(),
  repo: z.string().max(200).nullable(),
});
export type CheckInput = z.input<typeof checkSchema>;
