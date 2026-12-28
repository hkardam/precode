import { llmProviderSchema } from '@cadence/contracts';
import { z } from 'zod';

const isProduction = process.env.NODE_ENV === 'production';
const forDevelopment = <T extends z.ZodType>(schema: T, value: string) =>
  isProduction ? schema : z.preprocess((given) => given || value, schema);

/** An empty value in .env counts as not set. */
const optional = (schema: z.ZodType<string>) => z.preprocess((given) => given || undefined, schema.optional());

const env = z
  .object({
    DATABASE_URL: forDevelopment(z.string().min(1), 'postgres://cadence:cadence@127.0.0.1:5440/cadence'),
    WEB_ORIGIN: forDevelopment(z.url(), 'http://localhost:5173'),
    PORT: z.coerce.number().int().default(4100),
    HOST: z.string().default('127.0.0.1'),
    SECRET_KEY: forDevelopment(z.string().min(32), 'only-for-local-development-never-in-production'),
    GOOGLE_CLIENT_ID: optional(z.string()),
    GOOGLE_CLIENT_SECRET: optional(z.string()),
    GITLAB_URL: z.preprocess((given) => given || undefined, z.url({ protocol: /^https?$/ }).default('https://gitlab.com')),
    LLM_PROVIDER: z.preprocess((given) => given || undefined, llmProviderSchema.default('gemini')),
    LLM_URL: optional(z.url({ protocol: /^https?$/ })),
    LLM_MODEL: optional(z.string()),
    LLM_API_KEY: optional(z.string()),
    SLACK_BOT_TOKEN: optional(z.string().startsWith('xoxb-', 'should be the bot token, which starts with xoxb-')),
    SLACK_APP_TOKEN: optional(z.string().startsWith('xapp-', 'should be the app-level token, which starts with xapp-')),
  })
  .refine((given) => !given.SLACK_BOT_TOKEN === !given.SLACK_APP_TOKEN, {
    message: 'Slack needs both SLACK_BOT_TOKEN and SLACK_APP_TOKEN',
  })
  .refine((given) => !given.GOOGLE_CLIENT_ID === !given.GOOGLE_CLIENT_SECRET, {
    message: 'Google Calendar needs both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET',
  })
  .refine((given) => given.LLM_PROVIDER === 'gemini' || given.LLM_MODEL, {
    message: 'LLM_PROVIDER needs LLM_MODEL as well, unless it is gemini',
  })
  .parse(process.env);

export const config = {
  isProduction,
  databaseUrl: env.DATABASE_URL as string,
  webOrigin: new URL(env.WEB_ORIGIN as string).origin,
  port: env.PORT,
  host: env.HOST,
  secretKey: env.SECRET_KEY as string,
  gitlabUrl: env.GITLAB_URL.replace(/\/+$/, ''),
  google:
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET }
      : null,
  /** A server of your own may not need a key, so an address is enough. */
  llm:
    env.LLM_API_KEY || env.LLM_URL
      ? { provider: env.LLM_PROVIDER, url: env.LLM_URL, model: env.LLM_MODEL, apiKey: env.LLM_API_KEY }
      : null,
  slack:
    env.SLACK_BOT_TOKEN && env.SLACK_APP_TOKEN
      ? { botToken: env.SLACK_BOT_TOKEN, appToken: env.SLACK_APP_TOKEN }
      : null,
};
