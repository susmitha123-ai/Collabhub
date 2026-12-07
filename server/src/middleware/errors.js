export class AppError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function notFound(req, res) { res.status(404).json({ message: 'Route not found' }); }
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ message: 'Files must be 10 MB or smaller.' });
  if (err?.code?.startsWith?.('LIMIT_') || err?.message?.startsWith?.('Allowed files:')) return res.status(400).json({ message: err.message });
  if (err?.code === 11000) {
    if (err.keyPattern?.email) return res.status(409).json({ message: 'An account with this email already exists. Please log in instead.' });
    return res.status(409).json({ message: 'A matching record already exists.' });
  }
  if (err?.name === 'ValidationError' || err?.name === 'CastError') return res.status(400).json({ message: err.message });
  if (['MongoServerSelectionError', 'MongoNetworkError', 'MongooseServerSelectionError'].includes(err?.name) || /buffering timed out/i.test(err?.message || '')) {
    return res.status(503).json({ message: 'Database temporarily unavailable. Check MongoDB Atlas network access and try again.' });
  }
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ message: err.message || 'Internal server error' });
}
