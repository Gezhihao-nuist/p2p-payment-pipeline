import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { QRService } from './qr';
import { FeeService } from './fees';
import { ApprovalService } from './approval';
import { WebhookService } from './webhook';
import { CONFIG } from '../config';
import { logger } from '../utils/logger';

export interface TransactionNotifyInput {
  qr_id: string;
  amount: number;         // 实际到账金额(分)
  payer_name: string;
  payer_account?: string;
  channel_tx_id: string;
  channel_name?: string;
  signature?: string;
  idempotencyKey?: string;
  trace_id?: string;
}

export class TransactionService {
  /** 支付凭证上报 */
  static async notify(input: TransactionNotifyInput) {
    const db = getDb();

    // 1. 验证 QR 订单
    const qr = QRService.getById(input.qr_id) as any;
    if (!qr) throw new Error('QR order not found');
    if (qr.status !== 'pending') throw new Error(`QR order is ${qr.status}, cannot pay`);
    if (new Date(qr.expire_at) < new Date()) throw new Error('QR order has expired');

    // 2. 金额校验（允许小额差异？严格模式要求一致）
    if (input.amount !== qr.amount) {
      throw new Error(`Amount mismatch: expected ${qr.amount}, got ${input.amount}`);
    }

    // 3. 检查 channel_tx_id 唯一性
    const existing = db.prepare(
      'SELECT id FROM transactions WHERE channel_tx_id = ?'
    ).get(input.channel_tx_id) as any;
    if (existing) throw new Error(`Duplicate channel_tx_id: ${input.channel_tx_id}`);

    // 4. 创建交易记录
    const txId = uuid();
    const traceId = input.trace_id || uuid();
    const feeAmount = qr.fee_amount;

    // 判断是否需要大额审批
    const needsApproval = input.amount >= CONFIG.HIGH_VALUE_THRESHOLD;
    const approvalStatus = needsApproval ? 'pending_review' : 'none';

    db.prepare(`
      INSERT INTO transactions (id, qr_id, payee_id, amount, fee_amount, payer_name,
        payer_account, channel_tx_id, channel_name, status, approval_status,
        trace_id, idempotency_key, signature)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)
    `).run(
      txId, input.qr_id, qr.payee_id, input.amount, feeAmount,
      input.payer_name, input.payer_account ?? null,
      input.channel_tx_id, input.channel_name ?? null,
      approvalStatus, traceId,
      input.idempotencyKey ?? null,
      input.signature ?? null
    );

    // 5. 创建手续费记录
    FeeService.record(txId, qr.payee_id, input.amount, feeAmount, qr.fee_rate_bps, qr.fee_model);

    // 6. 更新 QR 状态
    QRService.updateStatus(input.qr_id, needsApproval ? 'pending' : 'paid');

    // 7. 大额交易：创建审批记录
    if (needsApproval) {
      ApprovalService.createReview(txId, input.amount);
      logger.info('High-value transaction flagged for review', {
        tx_id: txId, amount: input.amount, qr_id: input.qr_id
      });
    }

    // 8. 发送 webhook 通知（非大额直接通知，大额等审批后通知）
    if (!needsApproval) {
      WebhookService.notifyMerchant(qr.payee_id, txId, 'payment.confirmed', {
        tx_id: txId,
        qr_id: input.qr_id,
        amount: input.amount,
        fee_amount: feeAmount,
        status: 'confirmed',
        channel_tx_id: input.channel_tx_id,
      }).catch(err => logger.error('Webhook failed', { tx_id: txId, error: err.message }));
    }

    return {
      tx_id: txId,
      qr_id: input.qr_id,
      amount: input.amount,
      fee_amount: feeAmount,
      status: 'confirmed',
      approval_status: approvalStatus,
      needs_approval: needsApproval,
      trace_id: traceId,
    };
  }

  /** 查询交易 */
  static getById(txId: string) {
    const db = getDb();
    return db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId);
  }

  /** 查询交易列表（按商户） */
  static listByPayee(payeeId: string, limit = 50, offset = 0) {
    const db = getDb();
    return db.prepare(
      'SELECT * FROM transactions WHERE payee_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?'
    ).all(payeeId, limit, offset);
  }
}
