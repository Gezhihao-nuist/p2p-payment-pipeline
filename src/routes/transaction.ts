import { Router, Request, Response } from 'express';
import { TransactionService } from '../services/transaction';
import { ApprovalService } from '../services/approval';
import { authMiddleware } from '../middleware/auth';
import { idempotencyMiddleware } from '../middleware/idempotency';

const router = Router();

/**
 * GET /transactions
 * 查询所有交易列表（管理面板用）
 */
router.get('/', authMiddleware, (req: Request, res: Response) => {
  try {
    const { getDb } = require('../db');
    const db = getDb();
    const limit = parseInt(req.query.limit as string) || 200;
    const txs = db.prepare(
      'SELECT * FROM transactions ORDER BY created_at DESC LIMIT ?'
    ).all(limit);
    res.json(txs);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * POST /transaction/notify
 * 支付凭证上报 — 带幂等支持
 */
router.post('/notify', authMiddleware, idempotencyMiddleware, async (req: Request, res: Response) => {
  try {
    const { qr_id, amount, payer_name, payer_account, channel_tx_id, channel_name, signature } = req.body;

    if (!qr_id || !amount || !payer_name || !channel_tx_id) {
      return res.status(400).json({
        error: 'Missing required fields: qr_id, amount, payer_name, channel_tx_id'
      });
    }

    const result = await TransactionService.notify({
      qr_id,
      amount,
      payer_name,
      payer_account,
      channel_tx_id,
      channel_name,
      signature,
      idempotencyKey: (req as any).idempotencyKey,
    });

    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /transaction/:tx_id
 * 查询交易详情
 */
router.get('/:tx_id', authMiddleware, (req: Request, res: Response) => {
  try {
    const tx = TransactionService.getById(req.params.tx_id as string);
    if (!tx) return res.status(404).json({ error: 'Transaction not found' });
    res.json(tx);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /transaction/payee/:payee_id/list
 * 查询商户交易列表
 */
router.get('/payee/:payee_id/list', authMiddleware, (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const offset = parseInt(req.query.offset as string) || 0;
    const txs = TransactionService.listByPayee(req.params.payee_id as string, limit, offset);
    res.json({ count: txs.length, transactions: txs });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * POST /approval/:tx_id/action
 * 人工审批
 */
router.post('/approval/:tx_id/action', authMiddleware, async (req: Request, res: Response) => {
  try {
    const { action, reviewer, comment, evidence } = req.body;

    if (!action || !reviewer) {
      return res.status(400).json({ error: 'Missing required fields: action, reviewer' });
    }

    if (!['approve', 'reject', 'request_more'].includes(action)) {
      return res.status(400).json({ error: 'Invalid action. Allowed: approve, reject, request_more' });
    }

    const result = await ApprovalService.review(
      req.params.tx_id as string, action, reviewer, comment, evidence
    );

    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /approval/pending
 * 查询待审批列表
 */
router.get('/approval/pending', authMiddleware, (req: Request, res: Response) => {
  try {
    const limit = parseInt(req.query.limit as string) || 50;
    const pending = ApprovalService.pendingReviews(limit);
    res.json({ count: pending.length, pending });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
