import { Request, Response, NextFunction } from 'express';
import { getDb } from '../db';

/**
 * 幂等键中间件
 * Header: Idempotency-Key: <unique_key>
 *
 * 同一 key 的请求只处理一次，后续返回首次结果
 */
export function idempotencyMiddleware(req: Request, res: Response, next: NextFunction) {
  const key = req.headers['idempotency-key'] as string;
  if (!key) return next(); // 非幂等请求，直接放行

  const db = getDb();

  // 检查是否已处理过
  const existing = db.prepare(
    'SELECT id, status FROM transactions WHERE idempotency_key = ?'
  ).get(key) as any;

  if (existing) {
    return res.status(200).json({
      tx_id: existing.id,
      status: existing.status,
      _idempotent: true,
    });
  }

  // 存到 req 上供后续使用
  (req as any).idempotencyKey = key;
  next();
}
