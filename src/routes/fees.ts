import { Router, Request, Response } from 'express';
import { FeeService } from '../services/fees';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * POST /fees/calc
 * 计算手续费
 */
router.post('/calc', authMiddleware, (req: Request, res: Response) => {
  try {
    const { amount, fee_rate_bps, fee_model } = req.body;

    if (!amount || typeof amount !== 'number' || amount <= 0) {
      return res.status(400).json({ error: 'Amount must be a positive integer (in cents)' });
    }

    const result = FeeService.calculate({ amount, fee_rate_bps, fee_model });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /fees/summary/:payee_id
 * 商户手续费汇总
 */
router.get('/summary/:payee_id', authMiddleware, (req: Request, res: Response) => {
  try {
    const dateFrom = req.query.from as string | undefined;
    const dateTo = req.query.to as string | undefined;
    const summary = FeeService.summaryByPayee(req.params.payee_id as string, dateFrom, dateTo);
    res.json(summary || { tx_count: 0, total_amount: 0, total_fee: 0 });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
