import { Router } from 'express';
import { decideRequest, listMyRequests } from '../controllers/requestController.js';
const router=Router();
router.get('/me',listMyRequests);
router.put('/:id',decideRequest);
export default router;
