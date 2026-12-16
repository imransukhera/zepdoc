interface RuntimeConfig {
  apiOrigin?: string;
  graphqlEndpoint?: string;
  frontendOrigin?: string;
  oauthOrigin?: string;
  primeUiLicense?: string;
  supportEmail?: string;
}
const config = (window as Window & { ZEP_CONFIG?: RuntimeConfig }).ZEP_CONFIG ?? {};
const apiOrigin = new URL(config.apiOrigin || location.origin).origin;
const graphql = new URL(config.graphqlEndpoint || '/graphql', apiOrigin);
if (graphql.origin !== apiOrigin) throw new Error('GraphQL must use the configured API origin.');
export const clientEnv = {
  supportEmail: config.supportEmail?.trim() || undefined,
  primeUiLicense: config.primeUiLicense || undefined,
  apiUrl: apiOrigin,
  graphqlUrl: graphql.href,
  frontendOrigin: new URL(config.frontendOrigin || location.origin).origin,
  oauthOrigin: new URL(config.oauthOrigin || apiOrigin).origin,
};
