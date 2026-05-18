import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { WebhookService } from './webhook';
import { QRService } from './qr';
import { logger } from '../utils/logger';

export class ApprovalService {
  /** 创建大额复核记录 */
  static createReview(txId: string, amount: number) {
    const db = getDb();
    const id = uuid();
    db.prepare(`
      INSERT INTO approval_records (id, tx_id, action, reviewer, comment)
      VALUES (?, ?, 'pending_review', 'system', ?)
    `).run(id, txId, `自动触发大额复核 - 金额: ${(amount / 100).toFixed(2)} CNY`);
    return id;
  }

  /** 人工审批 */
  static async review(
    txId: string,
    action: 'approve' | 'reject' | 'request_more',
    reviewer: string,
    comment?: string,
    evidence?: string[]  // 附件文件URL数组
  ) {
    const db = getDb();
    const tx = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txId) as any;
    if (!tx) throw new Error('Transaction not found');
    if (tx.approval_status !== 'pending_review') {
      throw new Error(`Cannot review: current status is ${tx.approval_status}`);
    }

    if (action === 'approve') {
      db.prepare(`
        UPDATE transactions SET approval_status = 'approved',
          approval_by = ?, approval_at = datetime('now'),
          evidence_files = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(reviewer, evidence ? JSON.stringify(evidence) : null, txId);

      // 更新 QR 状态
      QRService.updateStatus(tx.qr_id, 'paid');

      // 发送回调通知
      WebhookService.notifyMerchant(tx.payee_id, txId, 'payment.confirmed', {
        tx_id: txId,
        qr_id: tx.qr_id,
        amount: tx.amount,
        fee_amount: tx.fee_amount,
        status: 'confirmed',
        channel_tx_id: tx.channel_tx_id,
      }).catch(err => logger.error('Webhook failed after approval', { tx_id: txId, error: err.message }));

    } else if (action === 'reject') {
      db.prepare(`
        UPDATE transactions SET approval_status = 'rejected',
          approval_by = ?, approval_at = datetime('now'),
          evidence_files = ?, status = 'failed', updated_at = datetime('now')
        WHERE id = ?
      `).run(reviewer, evidence ? JSON.stringify(evidence) : null, txId);

      QRService.updateStatus(tx.qr_id, 'failed');

      // 通知失败
      WebhookService.notifyMerchant(tx.payee_id, txId, 'payment.failed', {
        tx_id: txId,
        qr_id: tx.qr_id,
        amount: tx.amount,
        status: 'failed',
        reason: comment || '审批拒绝',
      }).catch(err => logger.error('Webhook failed', { tx_id: txId, error: err.message }));
    }

    // 记录审批日志
    const recordId = uuid();
    db.prepare(`
      INSERT INTO approval_records (id, tx_id, action, reviewer, comment, evidence)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(recordId, txId, action, reviewer, comment ?? null, evidence ? JSON.stringify(evidence) : null);

    return {
      tx_id: txId,
      action,
      status: action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'pending',
    };
  }

  /** 查询待审批列表 */
  static pendingReviews(limit = 50) {
    const db = getDb();
    return db.prepare(`
      SELECT t.*, m.name as payee_name
      FROM transactions t
      JOIN merchants m ON t.payee_id = m.id
      WHERE t.approval_status = 'pending_review'
      ORDER BY t.created_at DESC
      LIMIT ?
    `).all(limit);
  }
}
