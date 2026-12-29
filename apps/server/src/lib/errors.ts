export class AppError extends Error {
  readonly status: 400 | 401 | 403 | 404 | 409 | 429 | 502;
  readonly code: string;

  constructor(status: AppError['status'], code: string, message: string) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
  }
}

export const invalid = (message: string) => new AppError(400, 'invalid', message);
export const unauthenticated = () => new AppError(401, 'unauthenticated', 'Sign in to continue.');
export const forbidden = (message: string) => new AppError(403, 'forbidden', message);
export const notFound = (what: string) => new AppError(404, 'not_found', `${what} not found.`);
export const conflict = (code: string, message: string) => new AppError(409, code, message);

/** The database keeps names unique, also when two requests arrive together. */
export async function orNameTaken<T>(name: string, write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    const { code } = ((error as Error).cause ?? error) as { code?: string };
    if (code === '23505') throw conflict('name_taken', `There is already something called “${name}” here.`);
    throw error;
  }
}
