import { getDb } from '../db';
import { v4 as uuid } from 'uuid';

export interface ChannelRecord {
  channel_tx_id: string;
  amount: number;   // 分
  status: string;
  timestamp: string;
  metadata?: string;
}

export class ReconciliationService {
  /**
   * 日终对账
   * 比对平台交易记录 vs 渠道回执，找出差异
   */
  static async reconcile(date: string, channelRecords: ChannelRecord[]) {
    const db = getDb();
    const gaps: any[] = [];

    // 1. 平台该日所有交易
    const platformTxs = db.prepare(`
      SELECT * FROM transactions
      WHERE date(created_at) = ? AND status = 'confirmed'
      ORDER BY channel_tx_id
    `).all(date) as any[];

    const platformMap = new Map(platformTxs.map(t => [t.channel_tx_id, t]));
    const channelMap = new Map(channelRecords.map(r => [r.channel_tx_id, r]));

    // 2. 渠道有、平台没有 → missing_in_platform
    for (const [txId, record] of channelMap) {
      if (!platformMap.has(txId)) {
        const gapId = uuid();
        db.prepare(`
          INSERT INTO reconciliation_gaps (id, date, channel_tx_id, gap_type, channel_amount, status)
          VALUES (?, ?, ?, 'missing_in_platform', ?, 'open')
        `).run(gapId, date, txId, record.amount);
        gaps.push({ type: 'missing_in_platform', channel_tx_id: txId, amount: record.amount });
      }
    }

    // 3. 平台有、渠道没有 → missing_in_channel
    for (const [txId, tx] of platformMap) {
      if (!channelMap.has(txId)) {
        const gapId = uuid();
        db.prepare(`
          INSERT INTO reconciliation_gaps (id, date, qr_id, channel_tx_id, gap_type, platform_amount, status)
          VALUES (?, ?, ?, ?, 'missing_in_channel', ?, 'open')
        `).run(gapId, date, tx.qr_id, txId, tx.amount);
        gaps.push({ type: 'missing_in_channel', channel_tx_id: txId, amount: tx.amount });
      }
    }

    // 4. 两边有但金额不一致 → amount_mismatch
    for (const [txId, record] of channelMap) {
      const platTx = platformMap.get(txId);
      if (platTx && platTx.amount !== record.amount) {
        const gapId = uuid();
        db.prepare(`
          INSERT INTO reconciliation_gaps (id, date, qr_id, channel_tx_id, gap_type,
            platform_amount, channel_amount, status)
          VALUES (?, ?, ?, ?, 'amount_mismatch', ?, ?, 'open')
        `).run(gapId, date, platTx.qr_id, txId, platTx.amount, record.amount);
        gaps.push({
          type: 'amount_mismatch',
          channel_tx_id: txId,
          platform_amount: platTx.amount,
          channel_amount: record.amount,
        });
      }
    }

    return {
      date,
      platform_count: platformTxs.length,
      channel_count: channelRecords.length,
      matched: platformTxs.length + channelRecords.length - gaps.length,
      gaps_count: gaps.length,
      gaps,
    };
  }

  /** 导出对账文件（CSV格式） */
  static export(date: string): string {
    const db = getDb();
    const txs = db.prepare(`
      SELECT t.id, t.qr_id, t.channel_tx_id, t.amount, t.fee_amount,
             t.status, t.created_at, m.name as payee_name
      FROM transactions t
      JOIN merchants m ON t.payee_id = m.id
      WHERE date(t.created_at) = ?
      ORDER BY t.created_at
    `).all(date) as any[];

    const header = 'tx_id,qr_id,channel_tx_id,amount_cents,amount_cny,fee_cents,fee_cny,status,payee,created_at';
    const rows = txs.map(t =>
      `${t.id},${t.qr_id},${t.channel_tx_id},${t.amount},${(t.amount/100).toFixed(2)},${t.fee_amount},${(t.fee_amount/100).toFixed(2)},${t.status},${t.payee_name},${t.created_at}`
    );

    return [header, ...rows].join('\n');
  }

  /** 获取差异记录 */
  static getGaps(date: string) {
    const db = getDb();
    return db.prepare(
      'SELECT * FROM reconciliation_gaps WHERE date = ? ORDER BY created_at'
    ).all(date);
  }

  /** 解决差异 */
  static resolveGap(gapId: string, resolution: string) {
    const db = getDb();
    db.prepare(`
      UPDATE reconciliation_gaps
      SET status = 'resolved', resolution = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(resolution, gapId);
    return { gap_id: gapId, status: 'resolved' };
  }
}
