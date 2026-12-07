import { AppError } from './errors.js';
const safeMethods = new Set(['GET', 'HEAD', 'OPTIONS']);
export function csrfProtection(req, res, next) {
  if (safeMethods.has(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== (process.env.CLIENT_ORIGIN || 'http://localhost:5173')) return next(new AppError(403, 'Request origin is not allowed'));
  const cookieToken = req.cookies?.collabhub_csrf;
  const headerToken = req.get('x-csrf-token');
  if (!cookieToken || !headerToken || cookieToken !== headerToken || cookieToken !== req.authPayload?.csrf) return next(new AppError(403, 'CSRF token is missing or invalid'));
  next();
}
