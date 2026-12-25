import { z } from 'zod';
import { errorStatus, type Candidate, type ServiceResult } from './services';

export type ErrorStatus = 400 | 401 | 403 | 404 | 409 | 502 | 503;

/** An error the API answers with `{ error: { code, message, candidates? } }`. */
export class ApiError extends Error {
  constructor(
    readonly status: ErrorStatus,
    readonly code: string,
    message: string,
    readonly candidates?: Candidate[],
  ) {
    super(message);
  }
}

export function parseQuery<T extends z.ZodType>(schema: T, query: unknown): z.infer<T> {
  const r = schema.safeParse(query);
  if (!r.success) {
    throw new ApiError(400, 'INVALID_QUERY', r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  }
  return r.data;
}

/** A numeric query param. Empty or whitespace is rejected (z.coerce.number would read it as 0). */
export const numberParam = (n: z.ZodNumber) => z.string().trim().min(1, 'must not be empty').transform(Number).pipe(n);

/** Unwraps a service result, mapping errors to ApiError. */
export function unwrap<T>(r: ServiceResult<T>): T {
  if (r.ok) return r.value;
  throw new ApiError(errorStatus(r.code), r.code, r.message, r.candidates);
}
