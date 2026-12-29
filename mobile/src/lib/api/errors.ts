import { isAxiosError } from 'axios';

import { phoneIsOffline } from '@/lib/net/connection';
import type { ApiErrorBody, ErrorCode } from '@/types/api';

export class ApiError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status?: number,
    public details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The server never answered: no response at all, or the gateway in front of it saying that it is not there. */
export function gotNoAnswer(err: unknown): boolean {
  if (err instanceof ApiError) return err.code === 'NETWORK_ERROR';
  if (!isAxiosError<ApiErrorBody>(err) || err.code === 'ERR_CANCELED') return false;
  if (!err.response) return true;
  return [502, 503, 504].includes(err.response.status) && !err.response.data?.error;
}

/** What is really wrong, in words the employee can act on. */
function noAnswerText(err: { code?: string; response?: unknown }) {
  if (phoneIsOffline()) return 'Your phone has no internet. Turn on Wi-Fi or mobile data and try again.';
  if (err.response) return 'The server is not available right now. This is not your internet. Try again in a minute.';
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') return 'The connection is too slow and the server did not answer in time. Try again.';
  return 'Could not reach the server. The signal may be weak. Try again in a moment.';
}

/** Normalises any thrown value into an ApiError using the BRD error shape. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isAxiosError<ApiErrorBody>(err)) {
    const body = err.response?.data?.error;
    if (body) return new ApiError(body.code, body.message, err.response?.status, body.details);
    if (gotNoAnswer(err)) return new ApiError('NETWORK_ERROR', noAnswerText(err));
  }
  return new ApiError('INTERNAL_ERROR', 'Something went wrong');
}

/** A sentence to show the employee. Server messages are already written for them. */
export function errorMessage(err: unknown): string {
  const e = toApiError(err);
  if (e.code === 'RATE_LIMITED') return 'Too many tries. Wait a minute and try again.';
  if (e.code === 'INTERNAL_ERROR') return 'Something went wrong on the server. Try again in a moment.';
  return e.message;
}
