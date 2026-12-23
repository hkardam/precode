import { z } from 'zod';

const isProduction = process.env.NODE_ENV === 'production';
const forDevelopment = <T extends z.ZodType>(schema: T, value: string) =>
  isProduction ? schema : z.preprocess((given) => given ?? value, schema);

const env = z
  .object({
    DATABASE_URL: forDevelopment(z.string().min(1), 'postgres://precode:precode@127.0.0.1:5440/precode'),
    WEB_ORIGIN: forDevelopment(z.url(), 'http://localhost:5173'),
    PORT: z.coerce.number().int().default(4100),
    HOST: z.string().default('127.0.0.1'),
  })
  .parse(process.env);

export const config = {
  isProduction,
  databaseUrl: env.DATABASE_URL as string,
  webOrigin: new URL(env.WEB_ORIGIN as string).origin,
  port: env.PORT,
  host: env.HOST,
};
