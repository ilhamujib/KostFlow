import { Router } from 'express';
import { getTenants } from '../controllers/auth.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';

const router = Router();

router.get('/tenants', authenticate, authorizeRole(['OWNER']), getTenants);

export default router;
