// 配置常量

export const CONFIG = {
  // 高额交易阈值 (分) — 400万
  HIGH_VALUE_THRESHOLD: 400000000,

  // 默认费率 (基点) — 0.30%
  DEFAULT_FEE_RATE_BPS: 30,

  // QR码默认过期时间 (秒)
  DEFAULT_QR_EXPIRE_SEC: 600,

  // Webhook HMAC 时间容差 (秒)
  WEBHOOK_TIMESTAMP_TOLERANCE: 300,

  // 回调最大重试次数
  WEBHOOK_MAX_RETRIES: 5,

  // 回调重试间隔 (ms)
  WEBHOOK_RETRY_BASE_MS: 2000,

  // 服务器端口
  PORT: parseInt(process.env.PORT || '3000', 10),

  // API 基础路径
  BASE_PATH: '/api/v1',
} as const;
