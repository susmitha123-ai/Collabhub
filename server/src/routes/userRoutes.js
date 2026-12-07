import { Router } from 'express';
import { deleteMe, getMe, getPublicProfile, requestEmailChange, updateMe, verifyEmailChange } from '../controllers/userController.js';
const router=Router(); router.get('/me',getMe); router.put('/me',updateMe); router.post('/me/email-change',requestEmailChange); router.post('/me/email-change/verify',verifyEmailChange); router.delete('/me',deleteMe); router.get('/:id',getPublicProfile); export default router;
