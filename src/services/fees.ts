import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { CONFIG } from '../config';

export interface FeeCalcInput {
  amount: number;        // 分
  fee_rate_bps?: number; // 基点
  fee_model?: string;
}

export class FeeService {
  /** 计算手续费 */
  static calculate(input: FeeCalcInput) {
    const rateBps = input.fee_rate_bps ?? CONFIG.DEFAULT_FEE_RATE_BPS;
    const feeAmount = Math.floor(input.amount * rateBps / 10000);

    return {
      amount: input.amount,
      fee_rate_bps: rateBps,
      fee_rate_pct: (rateBps / 100).toFixed(2) + '%',
      fee_amount: feeAmount,
      fee_model: input.fee_model ?? 'deduct_from_payee',
      // 收款方实收
      net_to_payee: input.fee_model === 'payer_pays'
        ? input.amount
        : input.amount - feeAmount,
    };
  }

  /** 记录手续费 */
  static record(
    txId: string, payeeId: string,
    amount: number, feeAmount: number,
    feeRateBps: number, feeModel: string
  ) {
    const db = getDb();
    const id = uuid();
    db.prepare(`
      INSERT INTO fee_records (id, tx_id, payee_id, amount, fee_amount, fee_rate_bps, fee_model)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, txId, payeeId, amount, feeAmount, feeRateBps, feeModel);
    return id;
  }

  /** 查询商户手续费汇总 */
  static summaryByPayee(payeeId: string, dateFrom?: string, dateTo?: string) {
    const db = getDb();
    let sql = `
      SELECT
        COUNT(*) as tx_count,
        SUM(amount) as total_amount,
        SUM(fee_amount) as total_fee,
        SUM(CASE WHEN settled = 1 THEN fee_amount ELSE 0 END) as settled_fee,
        SUM(CASE WHEN settled = 0 THEN fee_amount ELSE 0 END) as unsettled_fee
      FROM fee_records WHERE payee_id = ?
    `;
    const params: any[] = [payeeId];

    if (dateFrom) { sql += ' AND created_at >= ?'; params.push(dateFrom); }
    if (dateTo) { sql += ' AND created_at <= ?'; params.push(dateTo); }

    return db.prepare(sql).get(...params);
  }
}
