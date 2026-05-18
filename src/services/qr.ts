import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { generateQR } from '../utils/qrcode';
import { MerchantService } from './merchant';
import { CONFIG } from '../config';

export interface QRCreateInput {
  payee_id: string;
  amount: number;         // 分
  expire_in?: number;     // 秒, 默认600
  fee_model?: string;     // deduct_from_payee | payer_pays | split
  fee_rate_bps?: number;  // 基点, 默认30
  metadata?: string;      // JSON
}

export class QRService {
  /** 创建 QR 订单 */
  static async create(input: QRCreateInput) {
    // 验证收款方
    const payee = MerchantService.validateActive(input.payee_id);
    if (!payee.valid) throw new Error(payee.error);

    // 单笔限额检查
    if (input.amount > payee.merchant.single_limit) {
      throw new Error(`Amount exceeds single transaction limit of ${payee.merchant.single_limit}`);
    }

    const db = getDb();
    const qrId = uuid();
    const feeRateBps = input.fee_rate_bps ?? CONFIG.DEFAULT_FEE_RATE_BPS;
    const feeAmount = Math.floor(input.amount * feeRateBps / 10000); // 基点 → 分
    const expireIn = input.expire_in ?? CONFIG.DEFAULT_QR_EXPIRE_SEC;
    const expireAt = new Date(Date.now() + expireIn * 1000).toISOString();

    // 构建支付 URI（收款方银行信息 + 金额）
    const paymentUri = `p2p://pay?qr=${qrId}&payee=${input.payee_id}&amount=${input.amount}&bank=${encodeURIComponent(payee.merchant.bank_account)}`;

    // 生成 QR 图片
    const qrImage = await generateQR(paymentUri);

    db.prepare(`
      INSERT INTO qr_orders (id, payee_id, amount, currency, fee_model, fee_rate_bps,
        fee_amount, status, metadata, payment_uri, expire_at)
      VALUES (?, ?, ?, 'CNY', ?, ?, ?, 'pending', ?, ?, ?)
    `).run(
      qrId, input.payee_id, input.amount,
      input.fee_model ?? 'deduct_from_payee',
      feeRateBps, feeAmount,
      input.metadata ?? null,
      paymentUri, expireAt
    );

    return {
      qr_id: qrId,
      payment_uri: paymentUri,
      qr_image: qrImage,
      amount: input.amount,
      fee_amount: feeAmount,
      fee_rate_bps: feeRateBps,
      expire_at: expireAt,
      status: 'pending',
    };
  }

  /** 查询 QR 订单 */
  static getById(qrId: string) {
    const db = getDb();
    return db.prepare('SELECT * FROM qr_orders WHERE id = ?').get(qrId);
  }

  /** 更新 QR 状态 */
  static updateStatus(qrId: string, status: string) {
    const db = getDb();
    db.prepare('UPDATE qr_orders SET status = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(status, qrId);
  }

  /** 过期 QR 自动取消 */
  static cancelExpired() {
    const db = getDb();
    const result = db.prepare(`
      UPDATE qr_orders SET status = 'expired', updated_at = datetime('now')
      WHERE status = 'pending' AND expire_at < datetime('now')
    `).run();
    return result.changes;
  }
}
