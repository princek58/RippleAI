import express from 'express';

const router = express.Router();
router.get('/list', (req: any, res: any) => {
  res.json([{ id: 1, item: 'order-1' }]);
});

export default router;

