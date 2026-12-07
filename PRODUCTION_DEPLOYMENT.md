# Production deployment and local setup

## Software

- Node.js 20 or newer and npm.
- MongoDB local service or MongoDB Atlas.
- SMTP account/provider to deliver OTP, password reset and activity emails.
- HTTPS reverse proxy for production.

## Local setup

1. Extract the ZIP and open a terminal in the extracted project directory.
2. Copy .env.example to .env.
3. Set MONGODB_URI to a local MongoDB URI or your Atlas URI.
4. Set JWT_SECRET and OTP_HASH_SECRET to different random secrets, each at least 32 characters.
5. Configure SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and MAIL_FROM. Registration/login OTP and password recovery require working email delivery.
6. Run npm ci.
7. Run npm run dev.
8. Open http://localhost:5173.

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| NODE_ENV | No | development or production mode |
| PORT | No | API port; defaults to 5000 |
| CLIENT_ORIGIN | Yes for deployment | Exact frontend origin allowed by CORS and Socket.IO |
| MONGODB_URI | Yes | Database connection string |
| JWT_SECRET | Yes | Signs session JWTs; use a strong unique value |
| JWT_EXPIRES_IN | No | Session duration; defaults to 1d |
| OTP_HASH_SECRET | Yes | Separate HMAC key for OTP/reset token hashes |
| COOKIE_SECURE | Yes in production | true behind HTTPS; false for local HTTP |
| SMTP_HOST | For email features | SMTP host |
| SMTP_PORT | For email features | SMTP port, commonly 587 or 465 |
| SMTP_SECURE | For email features | true for implicit TLS, otherwise false |
| SMTP_USER | For email features | SMTP mailbox/user |
| SMTP_PASS | For email features | Provider-issued SMTP credential or app password |
| MAIL_FROM | For email features | Sender display name and address |
| MAIL_CRON_TIMEZONE | No | Time zone for daily 8 AM task reminders |
| CROSSREF_MAILTO | No | Contact address for Crossref polite-pool requests |
| VITE_API_URL | Optional build-time | Frontend API base URL; defaults to http://localhost:5000 |

Never include .env in source control or a ZIP. Email providers may impose quotas; Nodemailer itself is open source and does not require a paid subscription.

## Password recovery

Password recovery uses POST /auth/forgot-password, POST /auth/forgot-password/verify, POST /auth/forgot-password/resend, then POST /auth/reset-password. Configure SMTP as for login OTP. Codes are HMAC-hashed, expire in five minutes, allow five failed attempts, and resend is limited to once per 60 seconds. Unknown-account responses remain generic. After code verification, the API returns a short-lived single-use reset grant; the OTP is consumed atomically.


## Verification and deployment notes

- npm ci, npm test, npm run test:e2e, npm run build.
- Tests use MongoDB Memory Server and do not use MONGODB_URI or production data.
- Atlas deployments must allow the backend's outbound IP, use valid credentials and TLS.
- Configure persistent private upload storage before deploying more than one API instance.
- Validate SMTP, Crossref and Tesseract in staging with dedicated test accounts.
- Configure HTTPS, secure cookies, monitoring for /health, logging without secrets, backups and restore testing.
- The included Playwright check is a browser smoke test, not a complete UI collaboration journey.

