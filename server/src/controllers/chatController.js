import ChatMessage from '../models/ChatMessage.js';
import { AppError } from '../middleware/errors.js';
export async function listMessages(req, res, next) {
  try {
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
    const filter = { project: req.project._id };
    if (req.query.before) { const date = new Date(req.query.before); if (Number.isNaN(+date)) throw new AppError(400, 'Invalid message cursor'); filter.createdAt = { $lt: date }; }
    const messages = await ChatMessage.find(filter).sort({ createdAt: -1 }).limit(limit).populate('sender', 'name').lean();
    res.json({ messages: messages.reverse() });
  } catch (err) { next(err); }
}
