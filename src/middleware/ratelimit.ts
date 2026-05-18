import { Request, Response, NextFunction } from 'express';

interface RateLimitStore {
  [key: string]: { count: number; resetAt: number };
}

const store: RateLimitStore = {};

// 定期清理过期记录
setInterval(() => {
  const now = Date.now();
  for (const key of Object.keys(store)) {
    if (store[key].resetAt < now) delete store[key];
  }
}, 60_000);

const SKIP_PATHS = ['/health', '/api/v1/openapi.json'];
const SKIP_IPS = ['::1', '127.0.0.1', '::ffff:127.0.0.1', 'localhost'];

/**
 * 简单滑动窗口限流中间件
 * 默认: 每窗口100次请求
 */
export function rateLimiter(
  maxRequests = 100,
  windowMs = 60_000
) {
  return (req: Request, res: Response, next: NextFunction) => {
    // 跳过白名单路径
    if (SKIP_PATHS.includes(req.path)) return next();
    // 跳过本地IP
    if (SKIP_IPS.includes(req.ip || '')) return next();

    const key = req.ip || 'unknown';
    const now = Date.now();

    if (!store[key] || store[key].resetAt < now) {
      store[key] = { count: 1, resetAt: now + windowMs };
      return next();
    }

    store[key].count++;

    const remaining = maxRequests - store[key].count;
    res.setHeader('X-RateLimit-Limit', maxRequests);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, remaining));
    res.setHeader('X-RateLimit-Reset', Math.ceil(store[key].resetAt / 1000));

    if (store[key].count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests',
        retry_after_ms: store[key].resetAt - now,
      });
    }

    next();
  };
}
