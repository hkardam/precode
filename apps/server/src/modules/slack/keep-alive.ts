import { channel } from 'node:diagnostics_channel';
import { createRequire } from 'node:module';

type Socket = WebSocket & { ping: (data: Buffer) => void };
interface Undici {
  ping?: (socket: Socket, data: Buffer) => void;
}

/**
 * Slack's library checks its connection with undici's ping, and hears the answers through undici's own channel.
 * Bun replaces undici with a version that has neither, so the library would drop a healthy connection every few
 * seconds. Bun's WebSocket can do both itself. Does nothing once Bun supplies ping.
 */
export function keepSlackAlive() {
  const undici = createRequire(import.meta.url)('undici') as Undici;
  if (undici.ping) return;
  const answers = channel('undici:websocket:pong');
  const known = new WeakSet<Socket>();
  undici.ping = (socket, data) => {
    if (!known.has(socket)) {
      known.add(socket);
      socket.addEventListener('pong', (event) => {
        answers.publish({ websocket: socket, payload: (event as MessageEvent).data });
      });
    }
    socket.ping(data);
  };
}
