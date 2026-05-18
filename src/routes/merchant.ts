import { Router, Request, Response } from 'express';
import { MerchantService } from '../services/merchant';
import { authMiddleware } from '../middleware/auth';

const router = Router();

/**
 * POST /merchant/onboard
 * 商户入驻 - 不需要认证（首次注册）
 */
router.post('/onboard', (req: Request, res: Response) => {
  try {
    const { name, license_no, legal_person, bank_account, bank_name } = req.body;

    if (!name || !license_no || !legal_person || !bank_account || !bank_name) {
      return res.status(400).json({
        error: 'Missing required fields: name, license_no, legal_person, bank_account, bank_name'
      });
    }

    const result = MerchantService.onboard({ name, license_no, legal_person, bank_account, bank_name });

    res.status(201).json({
      ...result,
      _note: '请妥善保管 api_key 和 api_secret，api_secret 仅显示一次',
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /merchants
 * 查询所有商户列表（需认证）
 */
router.get('/', authMiddleware, (_req: Request, res: Response) => {
  try {
    const { getDb } = require('../db');
    const db = getDb();
    const merchants = db.prepare(
      "SELECT id, name, license_no, legal_person, bank_account, bank_name, kyc_level, daily_limit, single_limit, status, api_key, created_at FROM merchants ORDER BY created_at DESC"
    ).all();
    res.json(merchants);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * GET /merchant/:id
 * 查询商户信息（需认证）
 */
router.get('/:id', authMiddleware, (req: Request, res: Response) => {
  try {
    const merchant = MerchantService.getById(req.params.id as string);
    if (!merchant) return res.status(404).json({ error: 'Merchant not found' });
    res.json(merchant);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

/**
 * PATCH /merchant/:id/status
 * 更新商户状态（需认证，管理员操作）
 */
router.patch('/:id/status', authMiddleware, (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    if (!['active', 'suspended', 'revoked'].includes(status as string)) {
      return res.status(400).json({ error: 'Invalid status. Allowed: active, suspended, revoked' });
    }
    const result = MerchantService.updateStatus(req.params.id as string, status as string);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

export default router;
