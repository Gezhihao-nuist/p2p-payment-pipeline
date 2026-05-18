import { Router, Request, Response } from 'express';
import { WebhookService } from '../services/webhook';
import { verifySignature, isTimestampFresh, buildWebhookPayload } from '../utils/crypto';
import { CONFIG } from '../config';

const router = Router();

/**
 * POST /webhook/merchant/:id/payment
 * 接收商户 webhook 回调 URL 注册
 * （实际场景中，商户提供自己的 webhook URL，平台向其推送）
 *
 * 这里提供的是：商户验证平台推送的签名
 */
router.post('/merchant/:id/payment', (req: Request, res: Response) => {
  // 这是平台向商户发回调时的接收端点（测试用）
  console.log('[Webhook Received]', {
    merchantId: req.params.id,
    body: req.body,
    signature: req.headers['x-signature-hmac-sha256'],
    timestamp: req.headers['x-timestamp'],
  });
  res.json({ received: true });
});

/**
 * POST /webhook/verify
 * 验证 webhook 签名（商户端使用）
 */
router.post('/verify', (req: Request, res: Response) => {
  try {
    const signature = req.headers['x-signature-hmac-sha256'] as string;
    const timestamp = req.headers['x-timestamp'] as string;
    const { merchant_id } = req.body;

    if (!signature || !timestamp || !merchant_id) {
      return res.status(400).json({ error: 'Missing signature, timestamp, or merchant_id' });
    }

    // 检查时间戳
    if (!isTimestampFresh(timestamp, CONFIG.WEBHOOK_TIMESTAMP_TOLERANCE)) {
      return res.status(400).json({ error: 'Timestamp out of tolerance' });
    }

    // 验证签名
    const body = JSON.stringify(req.body);
    const expectedSig = WebhookService.signForMerchant(merchant_id, body, timestamp);

    if (!expectedSig) {
      return res.status(400).json({ error: 'Merchant not found' });
    }

    const valid = signature === expectedSig;

    res.json({
      valid,
      ...(valid ? {} : { expected: expectedSig, received: signature }),
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /webhook/logs/:merchant_id
 * 查看 webhook 发送日志
 */
router.get('/logs/:merchant_id', (req: Request, res: Response) => {
  try {
    const { getDb } = require('../db');
    const db = getDb();
    const logs = db.prepare(
      'SELECT * FROM webhook_logs WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 100'
    ).all(req.params.merchant_id);
    res.json({ count: logs.length, logs });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
