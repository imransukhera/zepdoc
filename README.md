# Zep docx Angular client

Independent browser application for the existing Zep docx API. The Angular client uses the existing account, envelope, signing, finalization, and administration contracts.

## Local development

Install Node 24.19.0 using the version manager for your platform. The app requires Node 24.15 or newer within the Node 24 release line. Run these commands from the repository root.

```sh
cd client-angular
npm ci
npm start
```

On Windows PowerShell, use `npm.cmd ci` and `npm.cmd start` if script execution is restricted. Open `http://localhost:4200`. The checked-in browser configuration points to the repository's local API at `http://localhost:7000`. Use a separate port for the Next.js sample when running both browsers against the same environment. OAuth and emailed links use the origin selected by the backend configuration.

## Checks

```sh
npm run typecheck
npm run lint
npm test
npm run test:e2e
npm run build
```

Playwright uses installed Chrome by default. Set `ZEP_BROWSER_CHANNEL=msedge` to use installed Edge. Browser scenarios mock GraphQL and object storage. The production browser build is under `dist/zep-docx/browser`.

- [Architecture and local integration](docs/architecture.md)
- [Feature parity matrix](docs/feature-parity.md)
- [Phase 2 and Phase 3 UI](docs/phase-2-3-ui.md)
- [Implementation and verification report](docs/implementation-report.md)

