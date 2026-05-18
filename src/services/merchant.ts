import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { CONFIG } from '../config';

export interface MerchantInput {
  name: string;
  license_no: string;
  legal_person: string;
  bank_account: string;
  bank_name: string;
}

export class MerchantService {
  /** 商户入驻 */
  static onboard(input: MerchantInput) {
    const db = getDb();
    const id = uuid();

    const apiKey = 'sk_live_' + uuid().slice(0, 16).replace(/-/g, '');
    const apiSecret = 'secret_' + uuid().replace(/-/g, '');

    db.prepare(`
      INSERT INTO merchants (id, name, license_no, legal_person, bank_account, bank_name,
        kyc_level, daily_limit, single_limit, status, api_key, api_secret)
      VALUES (?, ?, ?, ?, ?, ?, 'standard', ?, ?, 'pending', ?, ?)
    `).run(
      id, input.name, input.license_no, input.legal_person,
      input.bank_account, input.bank_name,
      CONFIG.HIGH_VALUE_THRESHOLD * 2, // 日累计默认1000万
      CONFIG.HIGH_VALUE_THRESHOLD,     // 单笔默认400万
      apiKey, apiSecret
    );

    return {
      merchant_id: id,
      name: input.name,
      status: 'pending',
      api_key: apiKey,
      api_secret: apiSecret,
    };
  }

  /** 查询商户 */
  static getById(id: string) {
    const db = getDb();
    const m = db.prepare('SELECT * FROM merchants WHERE id = ?').get(id) as any;
    if (!m) return null;
    // 不返回 api_secret
    const { api_secret, ...safe } = m;
    return safe;
  }

  /** 更新商户状态 */
  static updateStatus(id: string, status: string) {
    const db = getDb();
    db.prepare('UPDATE merchants SET status = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .run(status, id);
    return { merchant_id: id, status };
  }

  /** 验证商户是否存在且活跃 */
  static validateActive(id: string): { valid: boolean; merchant?: any; error?: string } {
    const db = getDb();
    const m = db.prepare('SELECT * FROM merchants WHERE id = ?').get(id) as any;
    if (!m) return { valid: false, error: 'Merchant not found' };
    if (m.status !== 'active') return { valid: false, error: 'Merchant is not active' };
    return { valid: true, merchant: m };
  }
}
