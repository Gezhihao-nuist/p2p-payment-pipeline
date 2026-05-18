import { getDb } from '../db';
import { v4 as uuid } from 'uuid';
import { sign, buildWebhookPayload } from '../utils/crypto';
import { CONFIG } from '../config';
import { logger } from '../utils/logger';

export class WebhookService {
  /** 向商户发送回调 */
  static async notifyMerchant(
    merchantId: string,
    txId: string,
    event: string,
    data: Record<string, unknown>
  ) {
    const db = getDb();
    const merchant = db.prepare('SELECT * FROM merchants WHERE id = ?').get(merchantId) as any;
    if (!merchant) {
      logger.error('Webhook: merchant not found', { merchantId });
      return;
    }

    const body = JSON.stringify(data);
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const payload = buildWebhookPayload(timestamp, body);
    const signature = sign(payload, merchant.api_secret);

    // 商户的 webhook URL（实际应从商户配置中获取）
    const webhookUrl = process.env['WEBHOOK_URL_' + merchantId]
      || `http://localhost:3000/api/v1/webhook/test/${merchantId}`;

    const webhookId = uuid();
    const attempt = 0;

    // 记录 webhook 日志
    db.prepare(`
      INSERT INTO webhook_logs (id, merchant_id, tx_id, event, url, request_body, retry_count)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(webhookId, merchantId, txId, event, webhookUrl, body, attempt);

    // 实际发送（带重试）
    await WebhookService.sendWithRetry(webhookId, webhookUrl, body, signature, timestamp, merchant.api_secret);

    // 更新交易通知时间
    db.prepare('UPDATE transactions SET notified_at = datetime(\'now\') WHERE id = ?').run(txId);
  }

  /** 带退避重试的发送 */
  private static async sendWithRetry(
    webhookId: string,
    url: string,
    body: string,
    signature: string,
    timestamp: string,
    secret: string
  ) {
    const db = getDb();
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= CONFIG.WEBHOOK_MAX_RETRIES; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Signature-HMAC-SHA256': signature,
            'X-Timestamp': timestamp,
          },
          body,
          signal: AbortSignal.timeout(10000),
        });

        db.prepare(`
          UPDATE webhook_logs SET response_code = ?, response_body = ?, success = 1, retry_count = ?
          WHERE id = ?
        `).run(response.status, await response.text().catch(() => ''), attempt, webhookId);

        if (response.ok) {
          logger.info('Webhook delivered', { webhookId, url, attempt });
          return;
        }

        lastError = new Error(`HTTP ${response.status}`);
      } catch (err: any) {
        lastError = err;
        logger.warn('Webhook attempt failed', { webhookId, attempt, error: err.message });
      }

      if (attempt < CONFIG.WEBHOOK_MAX_RETRIES) {
        const delay = CONFIG.WEBHOOK_RETRY_BASE_MS * Math.pow(2, attempt);
        await new Promise(r => setTimeout(r, delay));
        db.prepare('UPDATE webhook_logs SET retry_count = ? WHERE id = ?').run(attempt + 1, webhookId);
      }
    }

    db.prepare('UPDATE webhook_logs SET success = 0 WHERE id = ?').run(webhookId);
    logger.error('Webhook exhausted retries', { webhookId, lastError: lastError?.message });
  }

  /** 构建 webhook 签名用于商户验证 */
  static signForMerchant(merchantId: string, body: string, timestamp: string): string | null {
    const db = getDb();
    const merchant = db.prepare('SELECT api_secret FROM merchants WHERE id = ?').get(merchantId) as any;
    if (!merchant) return null;
    const payload = buildWebhookPayload(timestamp, body);
    return sign(payload, merchant.api_secret);
  }
}
