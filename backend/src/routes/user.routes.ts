import { Router } from 'express';
import { createTenant, getTenants } from '../controllers/auth.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';

const router = Router();

router.get('/tenants', authenticate, authorizeRole(['OWNER']), getTenants);
router.post('/tenants', authenticate, authorizeRole(['OWNER']), createTenant);

export default router;
