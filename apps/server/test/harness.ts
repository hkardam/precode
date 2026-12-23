import { createClient, type Role } from '@precode/contracts';
import postgres from 'postgres';
import { createApp } from '../src/app.ts';
import { connect } from '../src/db/client.ts';
import { applyMigrations } from '../src/db/migrations.ts';
import { projects, users } from '../src/db/schema.ts';

const serverUrl = process.env.TEST_DATABASE_SERVER ?? 'postgres://precode:precode@127.0.0.1:5440';
export const webOrigin = 'http://localhost:5173';
export const password = 'correct horse battery';

/** Each test file gets its own database, so files never see each other's data. */
export async function startTestApp(name: string) {
  const database = `precode_test_${name}`;
  const admin = postgres(`${serverUrl}/postgres`, { max: 1, onnotice: () => {} });
  await admin.unsafe(`drop database if exists ${database} with (force)`);
  await admin.unsafe(`create database ${database}`);

  const url = `${serverUrl}/${database}`;
  await applyMigrations(url);
  const { db, close } = connect(url);
  const errors: unknown[] = [];
  const app = createApp({ db, webOrigin, logError: (error) => errors.push(error) });
  const passwordHash = await Bun.password.hash(password, { algorithm: 'argon2id', memoryCost: 1024, timeCost: 1 });

  async function addUser(name: string, role: Role) {
    const email = `${name.toLowerCase()}@precode.test`;
    const [user] = await db.insert(users).values({ name, email, role, passwordHash }).returning();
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

  async function addProject(name = 'Delivery Tracker', repos = ['delivery-web', 'delivery-api']) {
    const [project] = await db.insert(projects).values({ name, repos }).returning();
    if (!project) throw new Error('Project was not created');
    return project;
  }

  return {
    app,
    db,
    errors,
    addUser,
    addProject,
    async stop() {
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
