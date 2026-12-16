# Architecture and integration

## Versions

The follow-up request for the latest stable Angular release superseded the original Angular 18 pin. The app pins Angular framework, Material and CDK 22.3.3, Angular CLI and builder 22.3.1, TypeScript 6.0.3, PrimeNG 22.1.6, PrimeUIX Themes 3.1.1, PrimeFlex 3.3.1, RxJS 7.8.2, Axios 1.22.0 and PDF.js 6.5.438. `.nvmrc` pins Node 24.19.0. [Angular compatibility](https://angular.dev/reference/versions) · [PrimeNG setup](https://primeng.dev/installation)

PrimeNG 22 uses PrimeUI's Community or Commercial terms. Production use depends on the organization's applicable license. Set the client-side license key in browser config to enable the PrimeNG table. The default local configuration uses a native table with the same server-side paging and filters. [PrimeUI license terms](https://primeui.dev/licenses/community) · [PrimeNG configuration](https://primeng.dev/configuration)

## Code boundaries

- `src/main.ts` registers routing, the UI theme and Angular change detection. Standalone route components are loaded on demand.
- `core/` owns the application session, credential policies, runtime origins, errors, connectivity, and theme selection.
- `layouts/` provides public, authentication, and role-specific workspace shells. Preparation and signing have dedicated screen layouts.
- `features/` contains workflow views and typed GraphQL operations. The copied contracts and pure utilities are local Angular-side code. No React runtime is required.
- `shared/` provides abortable request state, action state, cursor history, confirmation dialogs, loading and status widgets, and idempotency key retention.
- Angular Material provides buttons, dialogs and snackbars. PrimeNG renders the envelope table. PrimeFlex handles layout utilities. SCSS supplies common surface, spacing, contrast, and responsive styles. The theme selector applies one root class to all three layers and remembers a display preference only.

## Browser and API configuration

`src/assets/runtime-config.js` defines the public API, GraphQL, frontend and OAuth origins and can be replaced in deployed static output. An empty `apiOrigin` uses the frontend origin. The frontend guard rejects a GraphQL endpoint on an origin different from the API origin. An optional `proxy.conf.json` forwards `/graphql` and `/api/v1` for local same-origin hosting. For that setup, set the browser API origin to empty and run `npm start -- --proxy-config proxy.conf.json`. Keep `oauthOrigin` pointed at the backend callback origin.

The repository's development backend config uses port 7000. Its example config uses port 5000. Set the corresponding public URLs if your local backend runs on a different port. The provided local configuration trusts `http://localhost:4200` for cross-origin account requests and OAuth returns. That origin is also used by the configured signing frontend. A different browser origin needs independently configured backend authorization and link behavior. The current cookie settings use HttpOnly `zep_dot_refresh` with Secure and SameSite=None. Browser cookie policy and the deployed domain topology govern restoration.

For production, serve the generated browser directory over HTTPS, return `index.html` for application routes, serve PDF workers as JavaScript, and give runtime config a short cache lifetime. Restrict browser connections to your API and storage origins in the hosting security policy. Review provider OAuth callback registrations, storage CORS, and backend-generated email links against the intended origins before rollout.

## Credential scopes

Authenticated GraphQL uses an account Axios client with the backend cookie and a bearer access token held in memory. Protected routes wait for refresh and verify the backend's current workspace role. Refresh requests share one promise and use browser Web Locks where available to coordinate rotation between tabs. Only reads and explicitly idempotent account mutations can replay after authentication rejection. Logout clears the memory state and notifies other Angular tabs.

Restricted signing and completion operations use a credential-omitting Axios client and send their own scopes through the existing GraphQL variables. The browser replaces signing and completion token URLs after reading them. Signing drafts and private data remain feature-local. Storage transfers use a dedicated Axios instance with no app authorization interceptor. Validation of an uploaded PDF and assignment of signature evidence occur on the backend.

The REST paths in active use are Google and GitHub OAuth entry points and newsletter subscriptions. The signing submission validation adapter also supports the existing same-origin-to-the-API REST fallback for deployments where the corresponding GraphQL field is unavailable. The feature parity matrix lists the active GraphQL operations by workflow.

## Editor and signing

PDF.js only loads on PDF routes. It reads a short-lived link and renders the active page on a HiDPI canvas. A separate overlay uses normalized, page-relative coordinates. Pointer movement is frame-throttled. Properties support keyboard placement, movement and resizing. Nearby pages render thumbnails on demand. Rotated pages render without field overlays, consistent with the editor's coordinate restrictions.

The sync queue coalesces changes over 800 ms with a maximum wait of 3 seconds and a batch cap of 100. Batches are serialized and carry the expected structural version and idempotency key. An uncertain batch retains the original version, operations and key. The backend persists the client UUID directly as the server field ID. Edits queued during an in-flight batch are overlaid on the eventual canonical response. A version conflict leaves local edits visible and blocks replay until the user explicitly reloads. Review and in-app navigation attempt to flush pending batches. Browser navigation with pending changes raises an unsaved-work prompt.

Creator previews get geometry from the issued revision preview contract and display submitted values. Creator preparation uses working fields. Recipient pages render the issued document with backend permissions and consent state. The signature dialog generates or converts PNG evidence, uploads to storage, confirms the verified asset, and creates a field-scoped artifact. Finalization reads backend progress and requests download URLs only for published artifacts. Polling uses backoff only during processing and defers calls while hidden or offline.

## Tests

`npm test` covers pure business and transport helpers. `npm run test:e2e` runs Playwright against localhost with mocked operations and storage. The fixture PDF is synthetic. Live authentication, invitations, object storage writes and artifact production should be tested in an authorized isolated backend environment.

