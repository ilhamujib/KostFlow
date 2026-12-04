import { Router } from 'express';
import { createLease, getLeases, terminateLease } from '../controllers/lease.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';

const router = Router();

router.get('/', authenticate, getLeases);
router.post('/', authenticate, authorizeRole(['OWNER']), createLease);
router.patch('/:id/terminate', authenticate, authorizeRole(['OWNER']), terminateLease);

export default router;
