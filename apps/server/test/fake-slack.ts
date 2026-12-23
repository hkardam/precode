import type { ServerWebSocket } from 'bun';

type Json = Record<string, any>;
export interface SlackUser {
  email: string;
  team?: string;
  confirmed?: boolean;
}

/** Stands in for Slack: its web API, its socket and the addresses that replies are sent to. */
export function startFakeSlack() {
  const users = new Map<string, SlackUser>();
  const calls: { method: string; body: Json }[] = [];
  const acks = new Map<string, (payload: Json | undefined) => void>();
  const sockets = new Set<ServerWebSocket<unknown>>();
  /** Lets a test make one kind of call fail. */
  const failures = new Map<string, (body: Json) => string | undefined>();
  let sequence = 0;

  const profile = (id: string, user: SlackUser) => ({
    id,
    team_id: user.team ?? 'T1',
    deleted: false,
    is_bot: false,
    is_email_confirmed: user.confirmed ?? true,
    profile: { email: user.email },
  });

  function reply(method: string, body: Json): Json {
    const error = failures.get(method)?.(body);
    if (error) return { ok: false, error };
    switch (method) {
      case 'auth.test':
        return { ok: true, team_id: 'T1', user_id: 'UBOT', bot_id: 'BBOT' };
      case 'apps.connections.open':
        return { ok: true, url: `ws://127.0.0.1:${server.port}/socket` };
      case 'users.info': {
        const user = users.get(body.user);
        return user ? { ok: true, user: profile(body.user, user) } : { ok: false, error: 'user_not_found' };
      }
      case 'users.lookupByEmail': {
        const found = [...users].find(([, user]) => user.email === body.email && !user.team);
        return found ? { ok: true, user: profile(...found) } : { ok: false, error: 'users_not_found' };
      }
      default:
        return { ok: true, channel: body.channel, ts: `${++sequence}.0` };
    }
  }

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request, self) {
      const { pathname } = new URL(request.url);
      if (pathname === '/socket') return self.upgrade(request) ? undefined : new Response(null, { status: 400 });
      const method = pathname.split('/').pop()!;
      const text = await request.text();
      const isJson = request.headers.get('content-type')?.includes('json');
      const body: Json = isJson ? JSON.parse(text) : Object.fromEntries(new URLSearchParams(text));
      for (const key of ['blocks', 'view']) if (typeof body[key] === 'string') body[key] = JSON.parse(body[key]);
      const result = pathname.startsWith('/api/') ? reply(method, body) : { ok: true };
      calls.push({ method: pathname.startsWith('/reply/') ? 'reply' : method, body });
      return Response.json(result);
    },
    websocket: {
      open(socket) {
        sockets.add(socket);
        socket.send(JSON.stringify({ type: 'hello', num_connections: 1, connection_info: { app_id: 'A1' } }));
      },
      message(_socket, data) {
        const { envelope_id: id, payload } = JSON.parse(String(data)) as Json;
        acks.get(id)?.(payload);
      },
      close: (socket) => void sockets.delete(socket),
    },
  });

  /** Delivers something a person did, and resolves with the app's receipt. */
  function send(type: string, payload: Json): Promise<Json | undefined> {
    const id = `E${++sequence}`;
    const [socket] = sockets;
    if (!socket) throw new Error('The app is not connected');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No receipt for ${type}`)), 3000);
      acks.set(id, (answer) => {
        clearTimeout(timer);
        resolve(answer);
      });
      socket.send(JSON.stringify({ type, envelope_id: id, accepts_response_payload: true, payload }));
    });
  }
  const replyUrl = () => `http://127.0.0.1:${server.port}/reply/${++sequence}`;
  const team = { id: 'T1', domain: 'test' };

  return {
    apiUrl: `http://127.0.0.1:${server.port}/api/`,
    users,
    calls,
    failures,
    command: (user: string, text: string, channel = 'C1') =>
      send('slash_commands', {
        command: '/cadence',
        text,
        user_id: user,
        team_id: 'T1',
        channel_id: channel,
        trigger_id: 'TR1',
        response_url: replyUrl(),
      }),
    press: (user: string, actionId: string, value: string) =>
      send('interactive', {
        type: 'block_actions',
        user: { id: user, team_id: 'T1' },
        team,
        channel: { id: 'D1' },
        trigger_id: 'TR1',
        response_url: replyUrl(),
        actions: [{ type: 'button', block_id: 'b', action_id: actionId, value, action_ts: '1' }],
      }),
    choose: (user: string, view: Json, blockId: string, value: string) =>
      send('interactive', {
        type: 'block_actions',
        user: { id: user, team_id: 'T1' },
        team,
        trigger_id: 'TR1',
        container: { type: 'view', view_id: 'V1' },
        view: { ...view, id: 'V1', hash: 'H1', state: { values: {} } },
        actions: [
          { type: 'static_select', block_id: blockId, action_id: 'value', selected_option: { value }, action_ts: '1' },
        ],
      }),
    submit: (user: string, view: Json, answers: Record<string, string | null>) =>
      send('interactive', {
        type: 'view_submission',
        user: { id: user, team_id: 'T1' },
        team,
        view: {
          ...view,
          id: 'V1',
          state: { values: Object.fromEntries(Object.entries(answers).map(([k, value]) => [k, { value: { value } }])) },
        },
      }),
    /** Waits for the next call to a method that a test has not seen yet. */
    async next(method: string, matches: (body: Json) => boolean = () => true): Promise<Json> {
      const until = Date.now() + 3000;
      while (Date.now() < until) {
        const index = calls.findIndex((call) => call.method === method && matches(call.body));
        if (index >= 0) return calls.splice(index, 1)[0]!.body;
        await Bun.sleep(5);
      }
      throw new Error(`No ${method} call. Seen: ${JSON.stringify(calls).slice(0, 1500)}`);
    },
    /** Cuts the connection, as Slack does every few hours. */
    drop: () => sockets.forEach((socket) => socket.close()),
    stop: () => server.stop(true),
  };
}
