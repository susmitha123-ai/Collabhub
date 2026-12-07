<<<<<<< HEAD
# CollabHub — Integrated Phases 1–4

CollabHub is a MERN collaboration app for finding teammates, managing projects, and working together. This integrated build includes authentication and profiles, project discovery and recommendations, join requests, team tasks and notifications, secure file sharing and OCR, email reminders, Crossref research references, private real-time chat, admin management, database-backed analytics.

## Requirements

- Node.js 20+ and npm
- MongoDB (local or Atlas)
- SMTP account credentials for OTP, reset, and activity emails
- Internet access for Crossref API lookups and first-use OCR language data

## Install and run (Windows PowerShell)

1. Extract the ZIP to a folder with a short path, for example `C:\\CollabHub`.
2. Open that folder in VS Code and open its terminal.
3. Copy `.env.example` to `.env` and fill in the values described below.
4. Run `npm ci` to install the exact locked dependencies.
5. Run `npm run dev`.
6. Open `http://localhost:5173`.

The frontend uses `http://localhost:5000` for the API by default. To build the frontend, use `npm run build`; to start only the API after configuring `.env`, use `npm start`.

## Environment settings

- `MONGODB_URI`: MongoDB connection string, including a database name. For Atlas, paste the URI from Atlas and replace its username/password placeholders. In Atlas, allow your development IP and create a database user.
- `JWT_SECRET`: long, random secret used to sign sessions (32+ characters).
- `OTP_HASH_SECRET`: a different long, random secret for OTP hashing.
- `CLIENT_ORIGIN`: exact browser origin, usually `http://localhost:5173` locally.
- `COOKIE_SECURE`: `false` for local HTTP; set `true` when using HTTPS.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`: SMTP provider settings. `SMTP_USER` is the sending mailbox; use a provider app password/SMTP credential for `SMTP_PASS`, not your normal email password.
- `MAIL_FROM`: sender name/address approved by the SMTP provider.
- `MAIL_CRON_TIMEZONE`: timezone for the daily 8 AM due-task reminder (default `Asia/Kolkata`).
- `CROSSREF_MAILTO`: optional contact email for polite Crossref requests.

Never put real credentials in `.env.example` or share `.env`. The ZIP excludes `.env`, uploaded files, installed packages, build output, and local OCR language data. A blank SMTP setup prevents email-dependent registration/login and password recovery OTP delivery. Password reset uses a five-minute, single-use six-digit OTP and a short-lived, single-use reset grant after verification.

## Tests

```powershell
npm test
npm run build
npx playwright install chromium
# In a second terminal, start the client with: npm run dev:client
npm run test:e2e
```

The Vitest suite uses MongoDB Memory Server for isolated database tests. It covers Phase 1–4 regression behavior, multi-project membership, project APIs, files/OCR, notifications/reminders, live Socket.IO chat and task updates, admin access, and analytics. External SMTP/OCR/Crossref/cron behavior is mocked where the test suite exercises those integrations. The in-memory database binary may download on the first test run.

## Main screens

Landing and auth; dashboard; project discovery, details, profile and My Projects portfolio; join requests; project workspace and Kanban; project chat; files/OCR; research reading list and APA export; notifications; admin dashboard; owner/member project analytics.

## API reference

All routes except `/health` and `/auth/*` require an authenticated, verified, unblocked session. State-changing browser requests require the existing CSRF cookie/header pair. Chat Socket.IO handshakes use the HttpOnly session cookie (or a signed token supplied by non-browser clients); project membership is checked before room join and again on every message.

### Authentication and users

- `POST /auth/register`, `/auth/login`, `/auth/verify-otp`, `/auth/resend-otp`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/logout`
- `POST /auth/forgot-password/verify`, `/auth/forgot-password/resend` (password recovery OTP verification and resend)
- `GET|PUT /users/me`, `POST /users/me/email-change`, `POST /users/me/email-change/verify`, `DELETE /users/me`, `GET /users/:id`

### Projects and collaboration

- `GET|POST /projects`, `GET /projects/mine`, `GET /projects/recommended`, `GET /projects/:id`, `PUT /projects/:id`, `POST /projects/:id/close`, `DELETE /projects/:id` (owner or admin; cleans related project data)
- `DELETE /projects/:id/members/:memberId` (project owner only)
- `POST /projects/:id/requests`, `GET /projects/:id/requests`, `GET /requests/me`, `PUT /requests/:requestId`
- `GET|POST /projects/:id/tasks`, `PUT /projects/:id/tasks/:taskId`
- `GET /projects/:id/messages` (member only)
- Socket events: `project:join` with project ID; server emits `chat:history`; client sends `chat:send` with `{projectId,text}`; server broadcasts `chat:message`, `notification:new`, `task:changed` and membership removal.
- `GET /projects/:id/analytics` (owner and accepted team members)

### Files and research

- `GET|POST /projects/:id/files`, `GET /projects/:id/files/:fileId/download`, `DELETE /projects/:id/files/:fileId`
- `POST /projects/:id/files/:fileId/ocr`, `GET /projects/:id/files/search?q=...`
- `GET /projects/:id/references`, `POST /projects/:id/references/lookup`, `POST /projects/:id/references`, `PUT|DELETE /projects/:id/references/:referenceId`, `GET /projects/:id/references/export`

### Notifications and admin

- `GET /notifications`, `GET /notifications/unread-count`, `PUT /notifications/:id/read`
- `GET /admin/users`, `GET /admin/projects`, `GET /admin/stats`, `GET /admin/analytics`
- `PATCH /admin/users/:id/block`, `PATCH /admin/users/:id/unblock`, `DELETE /admin/users/:id`, `DELETE /admin/projects/:id` (admin only)

## Data models

`User`, `Project`, `JoinRequest`, `Task`, `Notification`, `ProjectFile`, `ResearchReference`, and `ChatMessage`. Project chat does not grant admins automatic access to private project rooms.

## Demo preparation

1. Configure a working MongoDB and SMTP sender.
2. Register two accounts and complete each email OTP flow.
3. Add skills to both profiles. Create a project as Account A; submit a join request as Account B; accept it as A.
4. Use the workspace to create and update tasks, exchange messages, share files, and collaborate on research references.
5. Upload a supported document/image and try OCR for a JPG/PNG. Add a DOI in research tools.
6. To preview the admin dashboard, set a trusted user’s `role` to `admin` directly in your development database; registration never grants admin role. Sign in as that user and confirm non-admin accounts receive 403 from `/admin/*`.
7. Use a test database, not production data, when demonstrating destructive admin actions.

## Project boundary

Phase 4 is the final specified phase. The application remains dependent on your MongoDB, SMTP provider, network access to Crossref, and Tesseract language data at runtime. Video meetings are intentionally not included in this build because the existing Jitsi integration did not connect reliably. The included automated suite does not replace a manual live-service check against your own Atlas/SMTP accounts and target browsers. See CollabHub_Test_Report.md for actual results and untested external services. Email changes require OTP delivery to the proposed address.

=======
# Collabhub
CollabHub is a MERN-stack collaboration platform that connects students and researchers to find project partners, share ideas, form teams, and work together. It features secure authentication with email OTP, skill-based matching, project management, join requests, real-time chat, task tracking, and mentor feedback.
>>>>>>> 7bfff98d96411c5284ef1e1b4360bcd10209e237
