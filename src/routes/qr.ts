import { Router, Request, Response } from 'express';
import { QRService } from '../services/qr';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * POST /qr/create
 * 创建支付二维码
 */
router.post('/create', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { payee_id, amount, expire_in, fee_model, fee_rate_bps, metadata } = req.body;

    if (!payee_id || !amount) {
      return res.status(400).json({ error: 'Missing required fields: payee_id, amount' });
    }

    if (typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive integer (in cents)' });
    }

    const result = await QRService.create({
      payee_id,
      amount,
      expire_in,
      fee_model,
      fee_rate_bps,
      metadata: metadata ? JSON.stringify(metadata) : undefined,
    });

    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /qr
 * 查询所有QR订单列表
 */
router.get('/', authMiddleware, (_req: Request, res: Response) => {
  try {
    const { getDb } = require('../db');
    const db = getDb();
    const qrs = db.prepare(`
      SELECT q.*, m.name as payee_name
      FROM qr_orders q LEFT JOIN merchants m ON q.payee_id = m.id
      ORDER BY q.created_at DESC LIMIT 100
    `).all();
    res.json(qrs);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /qr/:qr_id
 * 查询二维码/订单状态
 */
router.get('/:qr_id', authMiddleware, (req: Request, res: Response) => {
  try {
    const qr = QRService.getById(req.params.qr_id as string);
    if (!qr) return res.status(404).json({ error: 'QR order not found' });
    res.json(qr);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
