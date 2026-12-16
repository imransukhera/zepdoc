# Angular implementation report

## Local application

Open http://localhost:4200. The existing local API responds at http://localhost:7000. Its health endpoint returned HTTP 200, and a GraphQL CORS preflight accepted origin http://localhost:4200 with credentials enabled. These checks did not invoke business mutations.

Run `npm ci` and `npm start` from `client-angular` with Node 24.19.0. The follow-up request for the latest stable Angular superseded the original version pin. Angular framework, Material and CDK are pinned to 22.3.3. The CLI and builder are 22.3.1 and TypeScript is 6.0.3. The npm dependency tree resolved without peer-dependency overrides.

## Implementation

- Standalone routing and lazy features for public pages, authentication, user workspace, envelope configuration, preparation, recipient signing, finalization, templates, contacts, settings and administration.
- Reusable request and action state, credential-aware transports, loading and error feedback, confirmation dialogs, cursor navigation, PDF upload and PDF viewing.
- Memory-only access and signing tokens, the existing HttpOnly refresh cookie, backend workspace-role checks, and separate presigned storage transfers.
- PDF authoring and signing assets support issued revision geometry, with optimistic versioned field changes limited to the working configuration.
- Backend state supplies envelope and artifact statuses. Downloads use published artifacts. Mocked tests use synthetic records and a generated PDF.
- [Feature parity and operations](feature-parity.md)
- [Architecture and runtime configuration](architecture.md)

## Verification

| Check | Result |
| --- | --- |
| TypeScript and Angular templates | Passed |
| ESLint | Passed |
| Unit tests | 14 passed |
| GraphQL source contract inspection | 106 operation documents validated against the merged server schema, zero schema validation errors |
| Production build | Passed |
| Initial production payload | 471.66 kB raw, 124.11 kB estimated transfer |
| Large lazy bundles | Envelope list with PrimeNG about 620 kB raw, PDF.js about 515 kB raw, signing page about 466 kB raw |
| Browser tests | 5 mocked Chrome workflows passed, covering creator send, recipient signing and PDF download, audit access and denial, and mobile navigation and theme persistence |
| Existing files | 563 files checked by SHA-256 across application source, public assets, Prisma, GitHub configuration and root/application configuration. No changes or additions were found in the checked existing paths |

PrimeFlex's published Sass modules still use legacy Sass imports. The app compiles the display, flexbox and gap utilities it uses to keep the initial bundle within the build budget. Runtime deployment still needs an applicable PrimeUI license to enable the PrimeNG table. The local configuration uses a native table with equivalent list queries.

## Release scope

The app is available for local testing. Full visual and functional parity has not been established. Remaining verification includes live login and OAuth, session restoration, invitations, storage permissions, signing asset verification, reissue and revocation, audit certificates and finalization workers. The parity matrix records UI differences and workflows which need additional coverage. Production rollout requires those live checks and review of the deployment origins.

The repository snapshot did not include Git metadata, so a Git diff and status comparison were unavailable. Files created for the migration are under `client-angular`, including the CLI and TypeScript config, package lock, application source, copied brand and signature font assets, tests, and documentation. The backend, Prisma migrations, and Next.js client were left in place.

