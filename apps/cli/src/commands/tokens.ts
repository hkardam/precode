import { connect } from '../connect.ts';
import { CliError, table, type Io } from '../io.ts';

export async function tokens(io: Io, [action = 'list', value]: string[]): Promise<number> {
  if (action !== 'list' && action !== 'create' && action !== 'revoke') {
    throw new CliError(`Unknown command: tokens ${action}. Use list, create or revoke.`);
  }
  if (action !== 'list' && !value) {
    throw new CliError(`Usage: cadence tokens ${action === 'create' ? 'create <name>' : 'revoke <id>'}`);
  }
  const { api, server } = await connect(io);

  if (action === 'create') {
    const token = await api.createCheckToken({ name: value! });
    io.print('Add these in GitLab under Settings > CI/CD > Variables. Mask the token, and leave “Protect variable” off.');
    io.print(`  CADENCE_URL    ${server}`);
    io.print(`  CADENCE_TOKEN  ${token.secret}`);
    io.print(`The token is shown only once. It can only run checks, and expires on ${token.expiresAt.slice(0, 10)}.`);
  } else if (action === 'revoke') {
    await api.revokeToken(value!);
    io.print('Revoked. Anything still using this token has stopped working.');
  } else {
    const all = await api.tokens();
    const rows = all.map((token) => [
      token.id,
      token.scope === 'check' ? 'CI checks' : 'Full access',
      token.lastUsedAt ? `used ${token.lastUsedAt.slice(0, 10)}` : 'never used',
      `expires ${token.expiresAt.slice(0, 10)}`,
      `${token.name} (${token.owner.name})`,
    ]);
    if (!rows.length) io.print('There are no tokens.');
    for (const line of table(rows)) io.print(line);
  }
  return 0;
}
