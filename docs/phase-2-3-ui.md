# Phase 2 and Phase 3 Angular UI

The Phase 2 and Phase 3 Angular handbooks supplied the workflow and screens. Their API handbooks supplied operation examples. The implementation uses the current server schema and existing services for authorization, state transitions, and available actions. The dashboard layout follows the supplied dashboard screenshots and reads the existing dashboard, envelope, and template queries.

## Creator workspace

- The shared sidebar and header support a compact desktop sidebar, a keyboard-accessible mobile drawer, profile actions, themes, and role-specific navigation.
- The dashboard has a selectable UTC reporting period, four linked metrics, a daily activity chart with a tabular alternative, status bars, recent envelopes, and recent templates.
- Document lists support server-side status views, search, pagination, creation, and draft deletion. Document details show source PDF metadata, working-version information, recipient field counts, review, issuance, and a paginated activity timeline.
- Signed and queued invitation states come from the issued revision. Progress refreshes while the issue is active and pauses when the browser is hidden or offline.
- The preparation screen links to separate issued and finalized views. Navigation uses the existing unsaved-change guard. Historical views use issued geometry and submitted evidence.

## Recipient workspace

- The signing link uses a dedicated layout without the creator sidebar. Consent is confirmed by the backend before the issued PDF and fields are loaded.
- Required-field navigation covers all assigned pages. Draft saving is serialized. An uncertain write retains its original payload and idempotency key, and edits made during a write remain pending until their own acknowledgment.
- Recipients explicitly confirm the reviewed response. Signed and audit downloads come from published artifact grants. The completed PDF can be viewed inline by requesting a fresh authorized URL.
- The signature dialog supports typed, drawn, and uploaded marks. Draft marks can be replaced or cleared through the signing-field API. Previously submitted marks remain protected by the backend.

## Design and verification

Angular Material provides form fields, buttons, dialogs, and menus. PrimeFlex provides layout utilities. Local tables use shared Angular markup and styles. PrimeNG can render the document directory when the existing runtime configuration supplies a PrimeUI license key. The dashboard's interactive charts use Angular templates, with browser-accessible data and UTC labels.

Local launch and test commands are in [README](../README.md). Playwright uses mocked API and object-storage responses. This verifies browser behavior and keeps email delivery, production documents, and live signatures outside the test run.


The production build, strict template check, lint, 14 unit tests, and seven mocked Chrome scenarios passed. Browser scenarios include desktop dashboard data, the mobile navigation drawer, auth layout and password controls, creator issuance, recipient autosave and signed PDF viewing and downloading, and administrator audit authorization.
