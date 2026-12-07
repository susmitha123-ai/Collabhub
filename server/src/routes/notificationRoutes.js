import { Router } from 'express';
import { listNotifications, markRead, unreadCount } from '../controllers/notificationController.js';
const router=Router();
router.get('/',listNotifications);
router.get('/unread-count',unreadCount);
router.put('/:id/read',markRead);
export default router;
