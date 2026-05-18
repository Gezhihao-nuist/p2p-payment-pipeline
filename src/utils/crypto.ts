import { createHmac, timingSafeEqual } from 'crypto';

/** HMAC-SHA256 签名 */
export function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** 验证 HMAC-SHA256 签名（防时序攻击） */
export function verifySignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  const expected = sign(payload, secret);
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

/** 构建 webhook 签名字符串: timestamp + "." + body */
export function buildWebhookPayload(timestamp: string, body: string): string {
  return `${timestamp}.${body}`;
}

/** 检查时间戳是否在容差范围内 */
export function isTimestampFresh(timestamp: string, toleranceSec: number): boolean {
  const now = Math.floor(Date.now() / 1000);
  const ts = parseInt(timestamp, 10);
  if (isNaN(ts)) return false;
  return Math.abs(now - ts) <= toleranceSec;
}

/** 简单 API Key 提取 (从 Authorization header) */
export function extractApiKey(authHeader: string): string | null {
  // Bearer sk_test_xxx
  const m = authHeader?.match(/^Bearer\s+(.+)$/i);
  return m ? m[1] : null;
}
