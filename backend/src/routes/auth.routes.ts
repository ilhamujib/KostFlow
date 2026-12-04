import { Router } from 'express';
import { getMe, login } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';

const router = Router();

router.post('/login', login);
router.get('/me', authenticate, getMe);

export default router;
