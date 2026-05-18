import { Request, Response, NextFunction } from 'express';
import { getDb } from '../db';
import { extractApiKey } from '../utils/crypto';

// 扩展 Express Request 类型
declare global {
  namespace Express {
    interface Request {
      merchantId?: string;
      merchant?: any;
    }
  }
}

/**
 * API Key 认证中间件
 * Header: Authorization: Bearer <api_key>
 */
export function authMiddleware(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ error: 'Missing Authorization header' });
  }

  const apiKey = extractApiKey(authHeader);
  if (!apiKey) {
    return res.status(401).json({ error: 'Invalid Authorization format. Use: Bearer <api_key>' });
  }

  const db = getDb();
  const merchant = db.prepare('SELECT * FROM merchants WHERE api_key = ?').get(apiKey) as any;

  if (!merchant) {
    return res.status(401).json({ error: 'Invalid API key' });
  }

  if (merchant.status !== 'active') {
    return res.status(403).json({ error: 'Merchant account is not active' });
  }

  req.merchantId = merchant.id;
  req.merchant = merchant;
  next();
}
