import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly fields: Record<string, string> = {}) { super(message); }
}
export const apiOrigin = () => document.documentElement.dataset.api ?? 'http://localhost:4000';

let csrfToken = '';
export const setCsrfToken = (token: string) => { csrfToken = token; };

interface Options { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown; headers?: Record<string, string>; signal?: AbortSignal }

export async function api<T>(path: string, { method = 'GET', body, headers, signal }: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiOrigin()}/api${path}`, {
      method, credentials: 'include', signal, cache: 'no-store',
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(method === 'GET' ? {} : { 'x-csrf-token': csrfToken }), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    throw new ApiError(0, 'OFFLINE', 'No connection right now. Check it and try again.');
  }
  const data = (await response.json().catch(() => null)) as (T & { code?: string; message?: string; fields?: Record<string, string> }) | null;
  if (!response.ok) throw new ApiError(response.status, data?.code ?? 'ERROR', data?.message ?? 'Something went wrong. Try again.', data?.fields);
  return data as T;
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong. Try again.');
export const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : undefined);

/** Puts server messages next to their fields; returns the text for everything else. */
export function applyFieldErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>, known: readonly string[]): string | null {
  if (!(error instanceof ApiError)) return messageOf(error);
  const matched = Object.entries(error.fields).filter(([name]) => known.includes(name));
  matched.forEach(([name, message], index) => setError(name as Path<T>, { message }, { shouldFocus: index === 0 }));
  return matched.length ? null : error.message;
}
export const query = (values: Record<string, string | number | null | undefined>) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
};
