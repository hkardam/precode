import { loginSchema, roleSchema } from '@cadence/contracts';
import { z } from 'zod';
import { config } from '../config.ts';
import { newSecret } from '../modules/auth/secrets.ts';
import { connect } from './client.ts';
import { users } from './schema.ts';

const input = z
  .tuple([loginSchema.shape.email, z.string().trim().min(1).max(120), roleSchema])
  .safeParse(process.argv.slice(2));
if (!input.success) {
  console.error(`Usage: bun run user:add <email> "<name>" <${roleSchema.options.join('|')}>`);
  process.exit(1);
}

const [email, name, role] = input.data;
const password = newSecret().slice(0, 16);
const { db, close } = connect(config.databaseUrl);
const [added] = await db
  .insert(users)
  .values({ email, name, role, passwordHash: await Bun.password.hash(password) })
  .onConflictDoNothing()
  .returning({ id: users.id });
await close();

if (!added) {
  console.error(`${email} already has an account. Nothing was changed.`);
  process.exit(1);
}
console.log(`Added ${name} (${role}). They sign in as ${email} with the password ${password}`);
console.log('It is shown only once.');
