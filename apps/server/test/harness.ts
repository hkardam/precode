import { createClient, defaultTagColor, type ProjectRole } from '@cadence/contracts';
import type { Send } from '../src/lib/outbound.ts';
import { createSealer } from '../src/lib/seal.ts';
import { createAgentRunner } from '../src/modules/agents/runner.ts';
import type { Llm } from '../src/modules/assistant/llm.ts';
import { createLiveBoards } from '../src/modules/boards/live.ts';
import { createGoogle } from '../src/modules/integrations/google.ts';
import { googleCallbackPath } from '../src/modules/integrations/routes.ts';
import postgres from 'postgres';
import { createApp } from '../src/app.ts';
import { connect } from '../src/db/client.ts';
import { applyMigrations } from '../src/db/migrations.ts';
import { projectMembers, projects, users } from '../src/db/schema.ts';

const serverUrl = process.env.TEST_DATABASE_SERVER ?? 'postgres://cadence:cadence@127.0.0.1:5440';
export const webOrigin = 'http://localhost:5173';
export const password = 'correct horse battery';

/** Tests must never call a real service. */
const refuse: Send = async (url) => {
  throw new Error(`Unexpected call to ${url}`);
};

/** Each test file gets its own database, so files never see each other's data. */
export async function startTestApp(name: string, send: Send = refuse, { hasSlackApp = false, llm = null }: { hasSlackApp?: boolean; llm?: Llm | null } = {}) {
  const database = `cadence_test_${name}`;
  const admin = postgres(`${serverUrl}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${database} with (force)`);
  await admin.unsafe(`create database ${database}`);

  const url = `${serverUrl}/${database}`;
  await applyMigrations(url);
  const { db, close } = connect(url);
  const errors: unknown[] = [];
  const sealer = createSealer('a secret key that is only used in tests');
  const redirectUri = `${webOrigin}${googleCallbackPath}`;
  const google = createGoogle({ clientId: 'client', clientSecret: 'secret', redirectUri, send });
  const logError = (error: unknown) => void errors.push(error);
  const live = createLiveBoards({ db, logError });
  const agents = createAgentRunner({ db, llm, logError });
  const app = createApp({
    db,
    live,
    webOrigin,
    integrations: { sealer, send, google, gitlabUrl: 'https://gitlab.com', hasSlackApp },
    llm,
    agents,
    logError,
  });
  const passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id', memoryCost: 1024, timeCost: 1 });

  async function addUser(name: string) {
    const email = `${name.toLowerCase()}@cadence.test`;
    const [user] = await db.insert(users).values({ name, email, passwordHash }).returning();
    if (!user) throw new Error('User was not created');

    let cookie = '';
    const api = createClient({
      baseUrl: webOrigin,
      fetch: async (requestUrl, init) => {
        const headers = new Headers(init.headers);
        headers.set('origin', webOrigin);
        if (cookie) headers.set('cookie', cookie);
        const response = await app.request(requestUrl, { ...init, headers });
        const setCookie = response.headers.get('set-cookie');
        if (setCookie) cookie = setCookie.split(';')[0]!;
        return response;
      },
    });
    await api.login({ email, password });
    return { id: user.id, name, email, api, cookie: () => cookie };
  }

  /** People are given as their role and whoever has it. */
  async function addProject(
    people: Partial<Record<ProjectRole, { id: string } | { id: string }[]>>,
    { name = 'Delivery Tracker', repos = ['delivery-web', 'delivery-api'], tags = [] as string[] } = {},
  ) {
    const [project] = await db.insert(projects).values({ name, repos, tags: tags.map((tag) => ({ name: tag, color: defaultTagColor })) }).returning();
    if (!project) throw new Error('Project was not created');
    const members = (Object.entries(people) as [ProjectRole, { id: string } | { id: string }[]][]).flatMap(
      ([role, who]) => [who].flat().map(({ id }) => ({ projectId: project.id, userId: id, role })),
    );
    await db.insert(projectMembers).values(members);
    return project;
  }

  return {
    app,
    live,
    agents,
    sealer,
    google,
    db,
    errors,
    addUser,
    addProject,
    async stop() {
      await agents.stop();
      await close();
      await admin.unsafe(`drop database if exists ${database} with (force)`);
      await admin.end();
    },
  };
}

/** Resolves to the error a call fails with, so tests can check its status and code. */
export async function failure(call: Promise<unknown>): Promise<{ status: number; code: string; message: string }> {
  try {
    await call;
  } catch (error) {
    return error as { status: number; code: string; message: string };
  }
  throw new Error('Expected the call to fail, but it succeeded');
}
