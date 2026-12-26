interface RuntimeConfig {
  apiBaseUrl?: string;
  profilePhotosEnabled?: boolean;
  apiOrigin?: string;
  graphqlEndpoint?: string;
  primeUiLicense?: string;
  supportEmail?: string;
}
const config = (window as Window & { ZEP_CONFIG?: RuntimeConfig }).ZEP_CONFIG ?? {};
const apiBase = new URL(config.apiBaseUrl || config.apiOrigin || location.origin, location.origin);
if (!['https:', 'http:'].includes(apiBase.protocol) || apiBase.username || apiBase.password || apiBase.search || apiBase.hash) {
  throw new Error('Invalid API base URL.');
}
apiBase.pathname = apiBase.pathname.replace(/\/+$/, '') + '/';

export function isConfiguredApiUrl(url: URL) {
  return url.origin === apiBase.origin
    && !url.username && !url.password
    && url.pathname.startsWith(apiBase.pathname);
}

const graphql = new URL((config.graphqlEndpoint || 'graphql').replace(/^\/+/, ''), apiBase);
if (!isConfiguredApiUrl(graphql)) throw new Error('GraphQL must use the configured API base.');
export const clientEnv = {
  supportEmail: config.supportEmail?.trim() || undefined,
  primeUiLicense: config.primeUiLicense || undefined,
  apiUrl: apiBase.href,
  profilePhotosEnabled: config.profilePhotosEnabled === true,
  graphqlUrl: graphql.href,
};
