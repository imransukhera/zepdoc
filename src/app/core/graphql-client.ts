import axios, { type AxiosError, type AxiosInstance } from 'axios';
import { ApiError, retrySeconds } from './api-error';
import { clientEnv, isConfiguredApiUrl } from './config';
import type { AuthPayload, AuthUser } from '@/types/api';

interface RequestOptions {
  variables?: Record<string, unknown>;
  accessToken?: string | null;
  retryAuthentication?: boolean;
  signal?: AbortSignal;
  idempotencyKey?: string;
  operationName?: string;
  timeout?: number;
}
interface ErrorBody {
  message?: string;
  error?: { code?: string; details?: unknown };
  errors?: { message: string; extensions?: { code?: string; statusCode?: number; details?: unknown } }[];
}

// The production API Gateway integration can respond through its 29-second deadline.
const apiTimeoutMs = 30_000;
export const accountClient = axios.create({ baseURL: clientEnv.apiUrl, timeout: apiTimeoutMs, withCredentials: true });
export const publicClient = axios.create({
  baseURL: clientEnv.apiUrl,
  timeout: apiTimeoutMs,
  withCredentials: false,
  adapter: "fetch",
  fetchOptions: { credentials: "omit", cache: "no-store" },
  headers: { "User-Agent": false },
});
export const storageClient = axios.create({ timeout: 120000, withCredentials: false, adapter: 'fetch',
  fetchOptions: { credentials: 'omit', cache: 'no-store' } });

export function assertMutationAllowed() {
  if (!navigator.onLine) throw new ApiError('You are offline. Reconnect and try again.');
}

function normalize(body: ErrorBody | undefined, status: number | undefined, requestId: unknown,
  retryAfter: unknown, timedOut = false) {
  const error = body?.errors?.[0];
  const code = error?.extensions?.code ?? body?.error?.code;
  const details = error?.extensions?.details ?? body?.error?.details;
  const seconds = typeof details === 'object' && details && 'retryAfterSeconds' in details ? details.retryAfterSeconds : undefined;
  const fields = Array.isArray(details) ? details.filter(item => item && typeof item.field === 'string' && typeof item.message === 'string') : [];
  const actualStatus = error?.extensions?.statusCode ?? status;
  const safeId = typeof requestId === 'string' && /^[a-zA-Z0-9-]{1,128}$/.test(requestId) ? requestId : undefined;
  const publicMessage = timedOut ? 'The request timed out.' :
    actualStatus === undefined ? 'Unable to reach the API.' :
    actualStatus >= 500 || code === 'INTERNAL_SERVER_ERROR' ? 'The server could not complete the request.' :
    error?.message ?? body?.message ?? `The request failed (${actualStatus}).`;
  return new ApiError(publicMessage, actualStatus, code, safeId,
    Math.max(retrySeconds(retryAfter) ?? 0, retrySeconds(seconds) ?? 0) || undefined, fields);
}
for (const client of [accountClient, publicClient]) {
  client.interceptors.request.use((request) => {
    if (!isConfiguredApiUrl(new URL(client.getUri(request), clientEnv.apiUrl))) {
      throw new ApiError('The request must use the configured API base.');
    }
    return request;
  });
  client.interceptors.response.use(undefined, (error: AxiosError<ErrorBody>) => {
    if (!axios.isAxiosError(error) || axios.isCancel(error)) throw error;
    throw normalize(error.response?.data, error.response?.status, error.response?.headers['x-request-id'],
      error.response?.headers['retry-after'], error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
  });
}

let session: AuthPayload | null = null;
export function accountAccessToken() { return session?.accessToken; }
let generation = 0;
let refresh: Promise<AuthPayload> | undefined;
const listeners = new Set<(value: AuthPayload | null) => void>();

export function observeSession(listener: (value: AuthPayload | null) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function setSession(value: AuthPayload | null) {
  generation++;
  publishSession(value);
}
export function logoutAccount() {
  const run = () => accountClient.post('api/auth/logout', {}, {
    headers: session?.accessToken ? { Authorization: `Bearer ${session.accessToken}` } : {},
  });
  return navigator.locks ? navigator.locks.request('zep-angular-auth-refresh', run) : run();
}
export function updateSessionProfile(user: AuthUser) {
  if (!session || session.user.id !== user.id) return;
  const { firstName, lastName, avatarUrl } = user;
  publishSession({ ...session, user: { ...session.user, firstName, lastName, avatarUrl } });
}
function publishSession(value: AuthPayload | null) {
  session = value;
  for (const listener of listeners) listener(session);
}
export function refreshAccessToken() {
  if (refresh) return refresh;
  const started = generation;
  const accountId = session?.user.id;
  const run = async () => {
    if (started !== generation) throw new ApiError('The account session changed.');
    const payload = (await accountClient.post<AuthPayload>('api/auth/refresh', {})).data;
    if (started !== generation) throw new ApiError('The account session changed.');
    if (accountId && accountId !== payload.user.id) {
      setSession(null);
      throw new ApiError('The account session changed.');
    }
    publishSession(payload);
    return payload;
  };
  refresh = (navigator.locks ? navigator.locks.request('zep-angular-auth-refresh', run) : run())
    .catch((error: unknown) => {
      if (started === generation && error instanceof ApiError && error.authenticationFailure) setSession(null);
      throw error;
    }).finally(() => { refresh = undefined; });
  return refresh;
}

export async function accountRequest<T>(path: string, body?: Record<string, unknown>) {
  if (body !== undefined) assertMutationAllowed();
  const started = generation;
  const send = async (token: string | undefined) => {
    const options = { headers: token ? { Authorization: `Bearer ${token}` } : {} };
    const response = body === undefined
      ? await accountClient.get<T>(path, options)
      : await accountClient.post<T>(path, body, options);
    if (started !== generation) throw new ApiError('The account session changed.');
    return response.data;
  };
  const token = session?.accessToken;
  try { return await send(token); }
  catch (error) {
    if (started !== generation || !(error instanceof ApiError) || !error.authenticationFailure) throw error;
    const refreshed = session?.accessToken && session.accessToken !== token ? session : await refreshAccessToken();
    if (started !== generation) throw new ApiError('The account session changed.');
    return send(refreshed.accessToken);
  }
}
async function raw<T>(client: AxiosInstance, query: string, options: RequestOptions, token?: string | null) {
  const operationName = options.operationName ?? /^\s*(?:mutation|query)\s+(\w+)/.exec(query)?.[1];
  const response = await client.post<ErrorBody & { data?: T }>(clientEnv.graphqlUrl,
    { query, variables: options.variables, operationName }, {
      signal: options.signal,
      timeout: options.timeout ?? client.defaults.timeout,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(options.idempotencyKey && { 'Idempotency-Key': options.idempotencyKey }),
      },
    });
  if (response.data.errors?.length) {
    throw normalize(response.data, response.status, response.headers['x-request-id'], response.headers['retry-after']);
  }
  if (response.data.data == null) throw new ApiError('The API returned no GraphQL data.');
  return response.data.data;
}

export async function graphqlRequest<T>(query: string, options: RequestOptions = {}): Promise<T> {
  const mutation = /^\s*mutation\b/.test(query);
  if (mutation) assertMutationAllowed();
  const credentialFree = options.accessToken === null && options.retryAuthentication === false;
  const client = credentialFree ? publicClient : accountClient;
  const token = options.accessToken === undefined ? session?.accessToken : options.accessToken;
  const started = generation;
  try {
    const result = await raw<T>(client, query, options, token);
    if (!credentialFree && generation !== started) throw new ApiError('The account session changed.');
    return result;
  } catch (error) {
    if (credentialFree || options.retryAuthentication === false || options.signal?.aborted ||
        generation !== started || !(error instanceof ApiError) || !error.authenticationFailure) throw error;
    const refreshed = session?.accessToken && session.accessToken !== token ? session : await refreshAccessToken();
    if (generation !== started || options.signal?.aborted || (mutation && !options.idempotencyKey)) throw error;
    const result = await raw<T>(client, query, options, refreshed.accessToken);
    if (generation !== started) throw new ApiError('The account session changed.');
    return result;
  }
}
export { ApiError as GraphQLRequestError };
