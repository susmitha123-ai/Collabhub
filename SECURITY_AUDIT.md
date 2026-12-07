# Security audit

## Checks performed

- Password hashes use bcrypt; reset and OTP values are stored as keyed hashes with expiry and attempt controls.
- Session cookies are HttpOnly, CSRF-protected for state-changing browser routes, and verified against authVersion.
- Email changes require a one-time code delivered to the proposed address; duplicate addresses are rejected and the update invalidates previous sessions.
- Project-level API routes load the selected project and enforce owner/member roles server-side.
- Member removal removes the member from the database, evicts project-room sockets, denies private project access and leaves unrelated memberships intact.
- Socket connections verify JWT/session state; project room joins and messages recheck membership.
- File and OCR routes enforce project membership and private storage access.
- Admin APIs enforce admin role; block/unblock revokes old auth versions.
- Errors and email delivery logs avoid printing credentials, tokens and recipient data.
- Automated tests cover nonmember denial, blocked accounts, member removal and isolated project access.

## Remaining risks

- This was a code and automated-test review, not a professional penetration test or security certification.
- Live MongoDB Atlas and SMTP security settings were not verified.
- In-memory rate limiting and local file storage need production-appropriate distributed rate limits and durable private storage when deployed across multiple instances.
- Real Tesseract worker execution, Crossref calls, and SMTP delivery were not live-tested.
- Production deployment must use HTTPS, strong unique secrets, restricted database network access, protected backups and a maintained Node.js runtime.
