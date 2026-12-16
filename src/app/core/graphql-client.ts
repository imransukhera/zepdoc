import axios, { type AxiosError, type AxiosInstance } from 'axios';
import { ApiError, retrySeconds } from './api-error';
import { clientEnv } from './config';
import type { AuthPayload, AuthUser } from '@/types/api';

interface RequestOptions {
  variables?: Record<string, unknown>;
  accessToken?: string | null;
  retryAuthentication?: boolean;
  signal?: AbortSignal;
  idempotencyKey?: string;
  operationName?: string;
}
interface ErrorBody {
  message?: string;
  errors?: { message: string; extensions?: { code?: string; statusCode?: number; details?: { retryAfterSeconds?: number } } }[];
}

export const accountClient = axios.create({ baseURL: clientEnv.apiUrl, timeout: 15000, withCredentials: true });
export const publicClient = axios.create({ baseURL: clientEnv.apiUrl, timeout: 15000, withCredentials: false, adapter: "fetch", fetchOptions: { credentials: "omit", cache: "no-store" } });
export const storageClient = axios.create({ timeout: 120000, withCredentials: false, adapter: 'fetch',
  fetchOptions: { credentials: 'omit', cache: 'no-store' } });

export function assertMutationAllowed() {
  if (!navigator.onLine) throw new ApiError('You are offline. Reconnect and try again.');
}

function normalize(body: ErrorBody | undefined, status: number | undefined, requestId: unknown,
  retryAfter: unknown, timedOut = false) {
  const error = body?.errors?.[0];
  const code = error?.extensions?.code;
  const actualStatus = error?.extensions?.statusCode ?? status;
  const safeId = typeof requestId === 'string' && /^[a-zA-Z0-9-]{1,128}$/.test(requestId) ? requestId : undefined;
  const publicMessage = timedOut ? 'The request timed out.' :
    actualStatus === undefined ? 'Unable to reach the API.' :
    actualStatus >= 500 || code === 'INTERNAL_SERVER_ERROR' ? 'The server could not complete the request.' :
    error?.message ?? body?.message ?? `The request failed (${actualStatus}).`;
  return new ApiError(publicMessage, actualStatus, code, safeId,
    Math.max(retrySeconds(retryAfter) ?? 0, retrySeconds(error?.extensions?.details?.retryAfterSeconds) ?? 0) || undefined);
}
for (const client of [accountClient, publicClient]) {
  client.interceptors.request.use((request) => {
    if (new URL(request.url ?? '', clientEnv.apiUrl).origin !== clientEnv.apiUrl) {
      throw new ApiError('The request must use the configured API origin.');
    }
    return request;
  });
  client.interceptors.response.use(undefined, (error: AxiosError<ErrorBody>) => {
    if (!axios.isAxiosError(error) || axios.isCancel(error)) throw error;
    throw normalize(error.response?.data, error.response?.status, error.response?.headers['x-request-id'],
      error.response?.headers['retry-after'], error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
  });
}

const refreshMutation = `mutation RefreshToken { refreshToken {
  accessToken emailDeliveryStatus user { id email firstName lastName avatarUrl role status }
} }`;
let session: AuthPayload | null = null;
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
    const result = await raw<{ refreshToken: AuthPayload }>(accountClient, refreshMutation, {});
    if (started !== generation) throw new ApiError('The account session changed.');
    if (accountId && accountId !== result.refreshToken.user.id) {
      setSession(null);
      throw new ApiError('The account session changed.');
    }
    publishSession(result.refreshToken);
    return result.refreshToken;
  };
  refresh = (navigator.locks ? navigator.locks.request('zep-angular-auth-refresh', run) : run())
    .catch((error: unknown) => {
      if (started === generation && error instanceof ApiError && error.authenticationFailure) setSession(null);
      throw error;
    }).finally(() => { refresh = undefined; });
  return refresh;
}
async function raw<T>(client: AxiosInstance, query: string, options: RequestOptions, token?: string | null) {
  const operationName = options.operationName ?? /^\s*(?:mutation|query)\s+(\w+)/.exec(query)?.[1];
  const response = await client.post<ErrorBody & { data?: T }>(clientEnv.graphqlUrl,
    { query, variables: options.variables, operationName }, {
      signal: options.signal,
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
  // Password sign-in, registration and OTP verification may set the account refresh cookie.
  const accountEntry = /^\s*mutation\s+(SignIn|Register|VerifyAuthOtp)\b/.test(query);
  const client = credentialFree && !accountEntry ? publicClient : accountClient;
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
