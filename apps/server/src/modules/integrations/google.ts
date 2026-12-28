import { z } from 'zod';
import type { Send } from '../../lib/outbound.ts';

/** Only covers calendars that Cadence made itself, so it can't read anyone's own events. */
const scope = 'https://www.googleapis.com/auth/calendar.app.created';
const calendarApi = 'https://www.googleapis.com/calendar/v3';
const tokenUrl = 'https://oauth2.googleapis.com/token';

export interface CalendarEvent {
  id: string;
  title: string;
  description: string;
  /** A calendar day. */
  day: string;
}

/** Google ended our access or lost the calendar. Only connecting again helps. */
export class CalendarGone extends Error {}

export interface GoogleOptions {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  send: Send;
}

export function createGoogle({ clientId, clientSecret, redirectUri, send }: GoogleOptions) {
  async function token(fields: Record<string, string>) {
    const response = await send(tokenUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...fields }).toString(),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      if (z.object({ error: z.literal('invalid_grant') }).safeParse(body).success) {
        throw new CalendarGone('Google no longer gives access to this calendar. Connect it again.');
      }
      throw new Error(`Google refused a token request (${response.status})`);
    }
    return z
      .object({ access_token: z.string(), refresh_token: z.string().optional(), scope: z.string().optional() })
      .parse(body);
  }

  const call = (accessToken: string, method: string, path: string, body?: object) =>
    send(`${calendarApi}/calendars${path}`, {
      method,
      headers: {
        authorization: `Bearer ${accessToken}`,
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
  const failed = (what: string, response: Response) => new Error(`Google could not ${what} (${response.status})`);

  return {
    approvalUrl(state: string): string {
      const query = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope,
        state,
        // Both are needed for a token that keeps working after the person closes the page.
        access_type: 'offline',
        prompt: 'consent',
      });
      return `https://accounts.google.com/o/oauth2/v2/auth?${query}`;
    },

    /** Null when the calendar permission was left unticked. */
    async exchange(code: string): Promise<{ accessToken: string; refreshToken: string } | null> {
      const given = await token({ grant_type: 'authorization_code', code, redirect_uri: redirectUri });
      if (!given.refresh_token || !given.scope?.split(' ').includes(scope)) return null;
      return { accessToken: given.access_token, refreshToken: given.refresh_token };
    },

    async accessToken(refreshToken: string): Promise<string> {
      return (await token({ grant_type: 'refresh_token', refresh_token: refreshToken })).access_token;
    },

    async calendarExists(accessToken: string, calendarId: string): Promise<boolean> {
      const response = await call(accessToken, 'GET', `/${encodeURIComponent(calendarId)}`);
      if (response.ok) return true;
      if (response.status === 403 || response.status === 404) return false;
      throw failed('look up the calendar', response);
    },

    async createCalendar(accessToken: string, name: string, timeZone: string): Promise<string> {
      const response = await call(accessToken, 'POST', '', { summary: name, timeZone });
      if (!response.ok) throw failed('create a calendar', response);
      return z.object({ id: z.string() }).parse(await response.json()).id;
    },

    async putEvent(accessToken: string, calendarId: string, event: CalendarEvent): Promise<void> {
      const path = `/${encodeURIComponent(calendarId)}/events`;
      const body = {
        summary: event.title,
        description: event.description,
        start: { date: event.day },
        // The end day is not part of the event.
        end: { date: new Date(Date.parse(event.day) + 86_400_000).toISOString().slice(0, 10) },
        transparency: 'transparent',
        status: 'confirmed',
      };
      const created = await call(accessToken, 'POST', path, { id: event.id, ...body });
      if (created.ok) return;
      if (created.status === 404) throw new CalendarGone('The calendar was deleted in Google. Connect it again.');
      if (created.status !== 409) throw failed('add an event', created);
      // It exists already, possibly as a deleted event, which this brings back.
      const updated = await call(accessToken, 'PUT', `${path}/${event.id}`, body);
      if (!updated.ok) throw failed('update an event', updated);
    },

    async deleteEvent(accessToken: string, calendarId: string, eventId: string): Promise<void> {
      const response = await call(accessToken, 'DELETE', `/${encodeURIComponent(calendarId)}/events/${eventId}`);
      if (!response.ok && response.status !== 404 && response.status !== 410) throw failed('remove an event', response);
    },
  };
}
export type Google = ReturnType<typeof createGoogle>;
