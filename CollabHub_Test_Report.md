# CollabHub test report

## Final execution

- Fresh dependency installation: PASS — npm ci added 322 packages; npm reported zero vulnerabilities.
- Vitest: PASS — 3 test files, 37 tests passed, 0 failed.
- Playwright: PASS — 1 Chromium smoke test passed at desktop and mobile sizes.
- Vite production build: PASS — 141 modules transformed.
- Backend startup: PASS — disposable MongoDB Memory Server connected and /health returned status ok, database connected.
- Combined automated tests: 38 passed, 0 failed.

## Acceptance cases

| ID | Expected result | Actual result | Status and evidence |
|---|---|---|---|
| M04 | Invalid registration email is rejected | API returned validation error; test in Phase 1 suite | PASS |
| M10 | Resend issues a fresh OTP and invalidates the prior code | OTP resend/verification tests pass | PASS |
| M19 | Relevant recommendations appear, excluding own/member projects | Ranking and eligibility assertions pass | PASS |
| M31 | Mark-read updates state and unread total | Notification integration assertions pass | PASS |
| M38 | OCR text is saved and returned for an image | Tested with mocked OCR adapter; real Tesseract worker was not run | PASS, mocked worker |
| M39 | Search returns the matching project file | Mongo-backed search test passes | PASS |
| M55 | Blocked user loses access | Auth-version and blocked-account test passes | PASS |
| M56 | Unblocked user can authenticate again | Unblock API test passes | PASS |
| MULTI-01 | A/B, C/D and E/F collaborate in three independent projects | Six users created; owner/member requests accepted through APIs; dashboard roles verified | PASS |
| MULTI-02 | User A owns P1 and joins P2/P3 as member | Three role-labeled projects returned; owner-only operations on P2 denied | PASS |
| MULTI-03 | Project tasks/chat/files/analytics stay isolated | Each project has separate stored records and member APIs return only selected project data | PASS |
| MULTI-04 | Removal affects only selected project membership | A removed from P2; A remains in P1/P3 and account remains | PASS |
| SOCKET-01 | Project members exchange private persisted chat | Authenticated member sockets join; outsider/admin denied; message persisted | PASS |
| SOCKET-02 | Chat notification goes to other members, not sender | Notification record assertions pass for recipient and sender | PASS |
| SOCKET-03 | Task update is persisted and broadcast in the project room | Connected member receives task:changed with doing status; MongoDB confirms status | PASS |
| EMAIL-01 | Activity/reset email reaches real mailbox | SMTP credentials/service not used during isolated test | BLOCKED / NOT TESTED |
| OCR-LIVE-01 | Real Tesseract extracts text from a real image | OCR adapter was mocked; worker/language data not executed | NOT TESTED |
| CROSSREF-LIVE-01 | Live Crossref lookup responds | External API was not called in final isolated run | NOT TESTED |
| ATLAS-01 | Application connects to user's Atlas deployment | Avoided using configured real database; prior reported TLS failure remains unverified | NOT TESTED |
| E2E-UI-01 | Landing/register navigation and responsive width | Chromium smoke test passed at desktop and 390px viewport | PASS |
| E2E-FLOW-01 | Full registration-to-chat/files/OCR/analytics user journey in browser | Not implemented in current Playwright suite; API/integration coverage is separate | NOT TESTED |

## Resolved failures during this run

- Email change OTP test initially returned 400 due to an over-escaped digit pattern. Fixed it and reran the final suite.
- Expanded multi-project test initially retained an obsolete expectation that A remained in P2 after removal. Corrected it to verify membership independence and reran the final suite.
- The first Playwright attempt could not find bundled Chromium. The installed Chrome executable was configured for the test, which then passed.

## Relevant final output

Vitest: 3 files passed; 37 tests passed; 0 failed.
Playwright: 1 passed; 0 failed.
Build: succeeded; main JS chunk 523.52 kB (advisory over 500 kB).
Backend: health status ok; database connected using disposable MongoDB.
Dependency install: 322 packages added; 0 vulnerabilities reported.

No test result above represents a live SMTP, Atlas, Crossref or actual OCR-worker verification.


## Enhancement verification addendum — 2026-11-18

The prior enhancement run documented OTP password recovery and the earlier Jitsi attempt. Current implementation and latest verification are summarized in the final three-item update below.

## Final three-item update — 2026-11-18

Supersedes the prior enhancement addendum: Vitest **44/44 passed** across three files; production build passed (143 modules; ~531 kB JS bundle advisory); Express health check connected to disposable MongoDB; lockfile dry-run passed. Playwright was attempted but blocked because its configured local Vite server did not become reachable. The profile URL is removed from app flow, dashboard skill-match percentage presentation is removed, and video meetings were fully removed after live Jitsi could not be verified. See `ENHANCEMENT_VERIFICATION.md`.
