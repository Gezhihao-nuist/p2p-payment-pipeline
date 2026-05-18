import express, { Request, Response, NextFunction } from 'express';
import path from 'path';
import { getDb, seedDemoData } from './db';
import { CONFIG } from './config';
import { logger } from './utils/logger';
import { QRService } from './services/qr';
import { rateLimiter } from './middleware/ratelimit';
import { OPENAPI_SPEC } from './docs/openapi';

import merchantRoutes from './routes/merchant';
import qrRoutes from './routes/qr';
import transactionRoutes from './routes/transaction';
import feeRoutes from './routes/fees';
import reconciliationRoutes from './routes/reconciliation';
import webhookRoutes from './routes/webhook';

const app = express();

// ---- 中间件 ----
app.use(express.json());

// CORS — 允许外部系统跨域调用
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization,Idempotency-Key,X-Signature-HMAC-SHA256,X-Timestamp');
  if (_req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(rateLimiter(
  parseInt(process.env.RATE_LIMIT_MAX || '100'),
  parseInt(process.env.RATE_LIMIT_WINDOW_MS || '60000')
));

// 请求日志
app.use((req: Request, _res: Response, next: NextFunction) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    contentType: req.headers['content-type'],
  });
  next();
});

// ---- 路由 ----
const API = CONFIG.BASE_PATH; // /api/v1

// 静态文件 — 管理面板
app.use(express.static(path.join(__dirname, 'public')));
app.get('/', (_req: Request, res: Response) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(`${API}/merchant`, merchantRoutes);
app.use(`${API}/qr`, qrRoutes);
app.use(`${API}/transaction`, transactionRoutes);
app.use(`${API}/fees`, feeRoutes);
app.use(`${API}/reconciliation`, reconciliationRoutes);
app.use(`${API}/webhook`, webhookRoutes);

// ---- 健康检查 ----
app.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'p2p-payment-pipeline',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
});

// ---- OpenAPI / Swagger ----
app.get('/api/v1/openapi.json', (_req: Request, res: Response) => {
  res.json(OPENAPI_SPEC);
});

// ---- 全局错误处理 ----
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  res.status(500).json({ error: 'Internal server error' });
});

// ---- 启动 ----
async function start() {
  try {
    // 初始化数据库
    const db = getDb();
    logger.info('Database initialized');

    // 种子数据
    seedDemoData();

    // 启动过期 QR 清理定时器（每60秒）
    setInterval(() => {
      const cancelled = QRService.cancelExpired();
      if (cancelled > 0) logger.info(`Cancelled ${cancelled} expired QR orders`);
    }, 60_000);

    app.listen(CONFIG.PORT, '0.0.0.0', () => {
      console.log('');
      console.log('╔══════════════════════════════════════════════╗');
      console.log('║  🏦  P2P 支付路由管道 v1.0.0                 ║');
      console.log('║  平台不托管资金 | 纯信息流中台               ║');
      console.log(`║  Port: ${CONFIG.PORT}                                   ║`);
      console.log(`║  Base: ${CONFIG.BASE_PATH}                         ║`);
      console.log('╠══════════════════════════════════════════════╣');
      console.log('║  API 端点:                                    ║');
      console.log('║  POST /api/v1/merchant/onboard   商户入驻     ║');
      console.log('║  POST /api/v1/qr/create          创建QR码     ║');
      console.log('║  GET  /api/v1/qr/:id             查询QR码     ║');
      console.log('║  POST /api/v1/transaction/notify 支付通知     ║');
      console.log('║  GET  /api/v1/transaction/:id    交易查询     ║');
      console.log('║  POST /api/v1/fees/calc          手续费计算   ║');
      console.log('║  POST /api/v1/transaction/approval/:id/action ║');
      console.log('║  GET  /api/v1/reconciliation/:date 对账导出   ║');
      console.log('╚══════════════════════════════════════════════╝');
      console.log('');

      // 打印测试商户的 API Key
      const merchant = db.prepare("SELECT api_key FROM merchants LIMIT 1").get() as any;
      if (merchant) {
        console.log(`  Demo API Key: ${merchant.api_key}`);
        console.log('');
        console.log('  快速测试:');
        console.log(`  curl -X POST http://localhost:${CONFIG.PORT}${API}/fees/calc \\`);
        console.log(`    -H "Content-Type: application/json" \\`);
        console.log(`    -H "Authorization: Bearer ${merchant.api_key}" \\`);
        console.log(`    -d '{"amount": 400000000}'`);
        console.log('');
      }
    });
  } catch (err) {
    logger.error('Failed to start', { error: (err as Error).message });
    process.exit(1);
  }
}

start();

export default app;
