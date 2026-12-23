import { roleSchema, sectionsSchema, taskStatusSchema, activityKindSchema, noteKindSchema } from '@precode/contracts';
import { sql } from 'drizzle-orm';
import { config } from '../config.ts';
import { connect, type Db } from './client.ts';
import { activity, comments, noteReplies, notes, projects, tasks, users } from './schema.ts';
import data from './seed-data.json';

/** Every sample account signs in with this. The seed only runs against a local database. */
const samplePassword = 'precode';

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(new URL(config.databaseUrl).hostname);
if (config.isProduction || !isLocal) {
  console.error('Sample data is for local databases only. Nothing was changed.');
  process.exit(1);
}

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
const agoOrNull = (minutes: number | null) => (minutes === null ? null : ago(minutes));
const inDays = (days: number) => {
  const day = new Date();
  day.setDate(day.getDate() + days);
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
};

async function insertSampleData(db: Db) {
  const passwordHash = await Bun.password.hash(samplePassword);
  const userIds = new Map(data.users.map((u) => [u.id, crypto.randomUUID() as string]));
  const projectIds = new Map(data.projects.map((p) => [p.id, crypto.randomUUID() as string]));
  const user = (id: string) => userIds.get(id)!;

  await db.insert(users).values(
    data.users.map((u) => ({ ...u, id: user(u.id), role: roleSchema.parse(u.role), passwordHash })),
  );
  await db.insert(projects).values(data.projects.map((p) => ({ ...p, id: projectIds.get(p.id)! })));

  for (const t of data.tasks) {
    const taskNumber = t.number;
    await db.insert(tasks).values({
      number: taskNumber,
      title: t.title,
      description: t.description,
      status: taskStatusSchema.parse(t.status),
      projectId: projectIds.get(t.project)!,
      creatorId: user(t.creator),
      assigneeId: user(t.assignee),
      reviewerId: user(t.reviewer),
      dueOn: inDays(t.dueInDays),
      labels: t.labels,
      repos: t.repos,
      branch: t.branch,
      sections: sectionsSchema.parse(t.sections),
      version: t.sections.length ? 1 : 0,
      savedAt: agoOrNull(t.savedMinutesAgo),
      submittedAt: agoOrNull(t.submittedMinutesAgo),
      submittedById: t.submittedMinutesAgo === null ? null : user(t.assignee),
      approvedAt: agoOrNull(t.approvedMinutesAgo),
      approvedById: t.approvedBy ? user(t.approvedBy) : null,
      createdAt: ago(t.createdMinutesAgo),
    });

    for (const n of t.notes) {
      const id = crypto.randomUUID();
      await db.insert(notes).values({
        id,
        taskNumber,
        sectionId: n.sectionId,
        sectionTitle: n.sectionTitle,
        kind: noteKindSchema.parse(n.kind),
        authorId: user(n.author),
        text: n.text,
        proposed: n.proposed,
        resolvedAt: n.resolved ? ago(n.minutesAgo) : null,
        createdAt: ago(n.minutesAgo),
      });
      for (const r of n.replies) {
        await db.insert(noteReplies).values({
          noteId: id,
          authorId: user(r.author),
          text: r.text,
          createdAt: ago(r.minutesAgo),
        });
      }
    }
    for (const c of t.comments) {
      await db.insert(comments).values({
        taskNumber,
        authorId: user(c.author),
        text: c.text,
        createdAt: ago(c.minutesAgo),
      });
    }
    for (const a of t.activity) {
      await db.insert(activity).values({
        taskNumber,
        actorId: user(a.actor),
        kind: activityKindSchema.parse(a.kind),
        detail: a.detail,
        createdAt: ago(a.minutesAgo),
      });
    }
  }
  await db.execute(sql`select setval('tasks_number_seq', (select max(number) from tasks))`);
}

const { db, close } = connect(config.databaseUrl);
try {
  await db.transaction(async (tx) => {
    if (process.argv.includes('--reset')) {
      await tx.execute(sql`truncate users, projects, tasks restart identity cascade`);
    }
    const existing = await tx.select({ id: users.id }).from(users).limit(1);
    if (existing.length) {
      console.log('The database already has data, so nothing was added. Use "bun run db:reset" to start over.');
      return;
    }
    await insertSampleData(tx);
    console.log(`Added ${data.users.length} people, ${data.projects.length} projects and ${data.tasks.length} tasks.`);
    console.log(`Sign in as aarav@precode.test (developer) or neha@precode.test (reviewer). Password: ${samplePassword}`);
  });
} finally {
  await close();
}
