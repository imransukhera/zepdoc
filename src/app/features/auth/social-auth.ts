import { ApiError } from '@/core/api-error';
import { accountAccessToken, accountClient, assertMutationAllowed } from '@/core/graphql-client';

export type SocialProvider = 'Google' | 'Facebook';
export const socialReturnKey = 'zep-social-return';

export async function socialProviders(signal?: AbortSignal) {
  const { data } = await accountClient.get<{ providers: SocialProvider[] }>('api/auth/social/providers', { signal });
  return data.providers.filter(provider => provider === 'Google' || provider === 'Facebook');
}

export async function startSocial(provider: SocialProvider, link: boolean, next?: string | null) {
  assertMutationAllowed();
  const token = link ? accountAccessToken() : undefined;
  if (link && !token) throw new ApiError('Sign in again before linking a new sign-in method.');
  const { data } = await accountClient.post<{ authorizationUrl: string }>('api/auth/social/start',
    { provider, link }, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const target = new URL(data.authorizationUrl);
  if (target.protocol !== 'https:' || target.pathname !== '/oauth2/authorize' || target.username || target.password) {
    throw new ApiError('The sign-in provider URL is invalid.');
  }
  try { sessionStorage.setItem(socialReturnKey, link ? '/settings/identities' : next ?? ''); }
  catch { /* Navigation can use the default destination when storage is unavailable. */ }
  location.assign(target.href);
}
