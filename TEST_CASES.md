# Test cases and execution record

Executed against the clean output copy on Windows, using the locally cached MongoDB Memory Server binary and a separate in-memory database per test suite.

## Automated suite results

| Suite | Expected | Actual | Status |
|---|---|---|---|
| Phase 1 | Authentication, OTP, reset, profile, email validation/change, project and membership APIs | 20 passed | PASS |
| Phase 3 | Upload validation/access, OCR/search, notification/reminder and references | 9 passed | PASS |
| Phase 4 | Multi-project regression, socket chat/task events, membership revocation, admin and analytics | 8 passed | PASS |
| Playwright | Landing and registration navigation at desktop/mobile widths | 1 passed | PASS |
| Production frontend build | Compile frontend for production | Succeeded; main chunk advisory remains | PASS |
| Clean dependency installation | Lockfile matches manifest and packages install | npm ci added 322 packages; audit reported 0 vulnerabilities | PASS |
| Backend startup | Connect to isolated disposable MongoDB and answer health check | status ok; database connected | PASS |

Vitest total: 37 passed, 0 failed. Playwright total: 1 passed, 0 failed. Combined automated test cases: 38 passed, 0 failed.

## Previously failed acceptance IDs

| Test ID | Expected | Actual | Status |
|---|---|---|---|
| M04 | Invalid email rejected with validation error | Rejected by API validation | PASS |
| M10 | Resend produces a new OTP and invalidates the old code | Covered by OTP tests | PASS |
| M19 | Eligible recommendations appear; own/member projects excluded | Covered by recommendation and multi-project tests | PASS |
| M31 | Mark-read changes notification and unread count | Covered by notification tests | PASS |
| M38 | Image OCR content is saved and returned | Passed through OCR adapter mock; live Tesseract not run | PASS (mocked OCR worker) |
| M39 | Search returns the matching project file | Mongo-backed project-scoped search test | PASS |
| M55/M56 | Block/unblock revokes/restores sessions | Covered by Phase 4 suite | PASS |

## Collaboration and security regressions

| Scenario | Expected | Actual | Status |
|---|---|---|---|
| Six users, three owner/member pairs | Separate project membership and authorized access | API create/request/accept flows and database relationships verified | PASS |
| User A owns one project and joins two more | Dashboard has correct owner/member labels and all three workspaces | Dashboard API and role labels verified | PASS |
| Tasks, chats, files and analytics across projects | Project data is isolated and nonmembers receive 403 | Project-scoped API reads and database records verified | PASS |
| User A removed from one joined project | Only that membership removed; other projects and account remain | API removal, database state and dashboard verified | PASS |
| Live task update | Task persists and connected project member receives task:changed | Socket integration test verified | PASS |
| Chat message notification | Other project members notified; sender is excluded | Socket integration test and notification records verified | PASS |
| Full browser-driven collaboration journey | Complete 2+ user UI workflow | Not present in existing Playwright suite; APIs were tested separately | NOT TESTED |
| Live SMTP/Atlas/Crossref/Tesseract | External provider workflow | Credentials/network service not used in this isolated run | BLOCKED / NOT TESTED |

## Evidence

Final test output: 3 Vitest files passed; 37 tests passed; duration 22.50 seconds.
Playwright output: 1 Chromium test passed; duration 4.4 seconds.
Build output: Vite production build succeeded; JavaScript bundle advisory at 523.52 kB.
Backend health smoke: status ok; database connected using disposable local MongoDB.
Dependency output: npm ci completed with 322 packages and zero reported vulnerabilities.

