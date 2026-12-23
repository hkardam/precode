import { z } from 'zod';

const isProduction = process.env.NODE_ENV === 'production';
const forDevelopment = <T extends z.ZodType>(schema: T, value: string) =>
  isProduction ? schema : z.preprocess((given) => given ?? value, schema);

/** An empty value in .env counts as not set. */
const optional = (schema: z.ZodType<string>) => z.preprocess((given) => given || undefined, schema.optional());

const env = z
  .object({
    DATABASE_URL: forDevelopment(z.string().min(1), 'postgres://cadence:cadence@127.0.0.1:5440/cadence'),
    WEB_ORIGIN: forDevelopment(z.url(), 'http://localhost:5173'),
    PORT: z.coerce.number().int().default(4100),
    HOST: z.string().default('127.0.0.1'),
    SLACK_BOT_TOKEN: optional(z.string().startsWith('xoxb-', 'should be the bot token, which starts with xoxb-')),
    SLACK_APP_TOKEN: optional(z.string().startsWith('xapp-', 'should be the app-level token, which starts with xapp-')),
  })
  .refine((given) => !given.SLACK_BOT_TOKEN === !given.SLACK_APP_TOKEN, {
    message: 'Slack needs both SLACK_BOT_TOKEN and SLACK_APP_TOKEN',
  })
  .parse(process.env);

export const config = {
  isProduction,
  databaseUrl: env.DATABASE_URL as string,
  webOrigin: new URL(env.WEB_ORIGIN as string).origin,
  port: env.PORT,
  host: env.HOST,
  slack:
    env.SLACK_BOT_TOKEN && env.SLACK_APP_TOKEN
      ? { botToken: env.SLACK_BOT_TOKEN, appToken: env.SLACK_APP_TOKEN }
      : null,
};
