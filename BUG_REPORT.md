# CollabHub bug report

The findings below were reviewed against the integrated project and retested in the recorded local test environment.

| Issue | Correction | Verification |
|---|---|---|
| Password reset link and token handling | Time-limited hashed reset token, frontend reset route, one-time use, password confirmation and old-password rejection | Phase 1 API tests; reset email itself mocked |
| Join request owner/applicant notifications | Database-backed in-app notifications and isolated email delivery errors | Request and notification API tests; SMTP delivery not live |
| Profile email change | New address is normalized, duplicate checked, OTP verified before update; updating it revokes existing sessions | Two new Phase 1 integration cases |
| Empty skills/interests and profile links | Optional arrays and HTTPS profile links persist through profile update | Phase 1 profile tests |
| Own projects shown as join recommendations | Exclude owners and active members from recommendation query | M19 and recommendation tests |
| Chat notifications | Persist a notification for each other project member and emit updated unread count; sender excluded | Socket/API integration test checks recipient isolation |
| Kanban changes require refresh | Persist task update and broadcast one project-scoped task:changed event | Socket integration test checks persisted status and live event |
| Project analytics limited to owner | Permit members and owners; keep nonmembers denied | Project analytics integration tests |
| Project member removal unavailable | Owner-only removal, membership tombstone, socket room eviction and targeted notification; other memberships remain | Member-removal and six-user project regression tests |
| Block/unblock access | Increment auth version on block and restore eligibility on unblock | M55/M56 API tests |
| Multi-project membership consistency | Dashboard aggregates owner/member roles; memberships and project data remain scoped | Six-user, three-project API/database regression |
| OCR extraction and text search | Authorized image OCR persists extracted content; search is project-scoped | OCR adapter is mocked in automated tests; real Tesseract run not performed |

## Remaining findings and limits

- Live Atlas connectivity was not tested. A previous user run reported a TLS selection error; test work here used a disposable MongoDB Memory Server database.
- SMTP delivery, Crossref network responses and real Tesseract language-data execution were not verified with live external services.
- The single Playwright test covers landing and registration-screen layout/navigation. Collaboration workflows were exercised through API/integration tests, not a complete browser-driven multi-user journey.
- The production frontend build succeeds with a bundle-size advisory for the main JavaScript chunk.
- This review is not a security certification or a guarantee of production readiness.
