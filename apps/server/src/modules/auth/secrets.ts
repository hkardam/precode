import { createHash, randomBytes } from 'node:crypto';

export const newSecret = (prefix = '') => prefix + randomBytes(32).toString('base64url');

export const hashToken = (secret: string) => createHash('sha256').update(secret).digest('hex');
