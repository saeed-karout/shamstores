import { Router } from 'express';
import { authorizeOwner, authenticate } from '../middleware/auth';
import { createColor, deleteColor, getColors, updateColor } from '../controllers/colorController';

const router = Router();

router.use(authenticate, authorizeOwner);
router.get('/', getColors);
router.post('/', createColor);
router.patch('/:id', updateColor);
router.delete('/:id', deleteColor);

export default router;
