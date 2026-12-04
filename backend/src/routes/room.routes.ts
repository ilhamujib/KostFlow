import { Router } from 'express';
import { createRoom, getRooms, updateRoomStatus } from '../controllers/room.controller';
import { authenticate, authorizeRole } from '../middlewares/auth';

const router = Router();

router.get('/', authenticate, getRooms);
router.post('/', authenticate, authorizeRole(['OWNER']), createRoom);
router.patch('/:id/status', authenticate, authorizeRole(['OWNER']), updateRoomStatus);

export default router;
