# Regression report

## Executed checks

- Phase 1, Phase 3 and Phase 4 Vitest integration suites: 37/37 pass.
- MongoDB Memory Server initialized successfully from the local cached Windows binary. Tests use isolated in-memory databases, never the configured user database.
- Multi-project API regression uses six independent users and three projects, verifies A/B, C/D and E/F collaboration, then verifies A's owner/member/member roles, independent tasks/chat/files/analytics/notifications, owner authorization and removal from one project.
- Socket tests verify authentication, project membership, saved messages, notification recipients, member removal and project-scoped task updates.
- Playwright desktop/mobile landing and registration smoke: 1/1 pass.
- Production frontend build: pass.
- Clean npm ci: pass.
- Backend starts against a disposable local MongoDB and /health returns connected.

## Failures encountered and resolved

- First email-change verification test returned 400 because the six-digit validator was over-escaped. Corrected the validator and reran the complete suite.
- First expanded multi-project test retained an assertion that User A remained in Project 2 after explicitly removing A. Corrected the stale assertion to verify only Project 1 and Project 3 retain A, then reran the complete suite.
- The removal-state field is intentionally excluded from normal project queries; the database test was updated to explicitly select this private field.
- Playwright initially could not locate bundled Chromium. The installed Chrome executable was used through the optional Playwright executable setting; final browser smoke passed.

## Remaining verification limits

- No full multi-user browser workflow exists in the Playwright suite.
- SMTP, Atlas, Crossref and real Tesseract language-data execution require external services/credentials and were not exercised.
- The prior Atlas TLS error was not reproduced because this run deliberately used only disposable local databases.
- The build reports a main JavaScript chunk larger than 500 kB.

