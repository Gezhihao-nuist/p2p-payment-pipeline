// 数据库 Schema — 企业级P2P转账路由管道
// 金额统一用「分」存储（整数），时间统一 UTC ISO8601

export const SCHEMA = `
-- ========== 商户表 ==========
CREATE TABLE IF NOT EXISTS merchants (
  id            TEXT PRIMARY KEY,          -- UUID
  name          TEXT NOT NULL,             -- 企业名称
  license_no    TEXT NOT NULL UNIQUE,      -- 营业执照号
  legal_person  TEXT NOT NULL,             -- 法人
  bank_account  TEXT NOT NULL,             -- 收款银行账户
  bank_name     TEXT NOT NULL,             -- 开户行
  kyc_level     TEXT NOT NULL DEFAULT 'standard',  -- standard | enhanced
  daily_limit   INTEGER NOT NULL DEFAULT 500000000, -- 日累计限额(分), 默认500万
  single_limit  INTEGER NOT NULL DEFAULT 400000000, -- 单笔限额(分)
  status        TEXT NOT NULL DEFAULT 'pending',    -- pending | active | suspended | revoked
  api_key       TEXT NOT NULL UNIQUE,      -- API Key (用于认证)
  api_secret    TEXT NOT NULL,             -- API Secret (用于HMAC签名)
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== QR 订单表 ==========
CREATE TABLE IF NOT EXISTS qr_orders (
  id            TEXT PRIMARY KEY,          -- qr_id (UUID)
  payee_id      TEXT NOT NULL REFERENCES merchants(id),
  amount        INTEGER NOT NULL,          -- 金额(分)
  currency      TEXT NOT NULL DEFAULT 'CNY',
  fee_model     TEXT NOT NULL DEFAULT 'deduct_from_payee', -- deduct_from_payee | payer_pays | split
  fee_rate_bps  INTEGER NOT NULL DEFAULT 30, -- 费率(基点), 默认0.30%
  fee_amount    INTEGER,                   -- 手续费(分), 下单时计算
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending | paid | confirmed | failed | expired | cancelled
  metadata      TEXT,                      -- JSON 扩展字段
  payment_uri   TEXT NOT NULL,             -- 支付链接
  expire_at     TEXT NOT NULL,             -- 过期时间 UTC ISO8601
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== 交易表 ==========
CREATE TABLE IF NOT EXISTS transactions (
  id                TEXT PRIMARY KEY,          -- tx_id (UUID)
  qr_id             TEXT NOT NULL REFERENCES qr_orders(id),
  payee_id          TEXT NOT NULL REFERENCES merchants(id),
  amount            INTEGER NOT NULL,          -- 实际到账金额(分)
  fee_amount        INTEGER NOT NULL,          -- 手续费(分)
  payer_name        TEXT NOT NULL,             -- 付款方名称
  payer_account     TEXT,                      -- 付款方账号(脱敏)
  channel_tx_id     TEXT NOT NULL UNIQUE,      -- 渠道交易ID
  channel_name      TEXT,                      -- 渠道名称
  status            TEXT NOT NULL DEFAULT 'pending', -- pending | confirmed | failed | reversed
  approval_status   TEXT DEFAULT 'none',       -- none | pending_review | approved | rejected
  approval_by       TEXT,                      -- 审批人
  approval_at       TEXT,                      -- 审批时间
  evidence_files    TEXT,                      -- JSON数组, 审批附件
  trace_id          TEXT NOT NULL,             -- 全链路追踪ID
  idempotency_key   TEXT UNIQUE,               -- 幂等键
  signature         TEXT,                      -- 上报签名
  notified_at       TEXT,                      -- 回调通知时间
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== 手续费记录表 ==========
CREATE TABLE IF NOT EXISTS fee_records (
  id            TEXT PRIMARY KEY,
  tx_id         TEXT NOT NULL REFERENCES transactions(id),
  payee_id      TEXT NOT NULL REFERENCES merchants(id),
  amount        INTEGER NOT NULL,          -- 交易金额(分)
  fee_amount    INTEGER NOT NULL,          -- 手续费(分)
  fee_rate_bps  INTEGER NOT NULL,          -- 费率(基点)
  fee_model     TEXT NOT NULL,             -- 扣收方式
  settled       INTEGER NOT NULL DEFAULT 0, -- 是否已结算 0/1
  settled_at    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== 审批记录表 ==========
CREATE TABLE IF NOT EXISTS approval_records (
  id            TEXT PRIMARY KEY,
  tx_id         TEXT NOT NULL REFERENCES transactions(id),
  action        TEXT NOT NULL,             -- approve | reject | request_more
  reviewer      TEXT NOT NULL,
  comment       TEXT,
  evidence      TEXT,                      -- JSON数组, 审批附件
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== 对账差异表 ==========
CREATE TABLE IF NOT EXISTS reconciliation_gaps (
  id            TEXT PRIMARY KEY,
  date          TEXT NOT NULL,             -- 对账日期 YYYY-MM-DD
  qr_id         TEXT,
  channel_tx_id TEXT,
  gap_type      TEXT NOT NULL,             -- missing_in_channel | missing_in_platform | amount_mismatch
  platform_amount INTEGER,
  channel_amount  INTEGER,
  status        TEXT NOT NULL DEFAULT 'open', -- open | investigating | resolved
  resolution    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== Webhook 日志表 ==========
CREATE TABLE IF NOT EXISTS webhook_logs (
  id            TEXT PRIMARY KEY,
  merchant_id   TEXT NOT NULL REFERENCES merchants(id),
  tx_id         TEXT,
  event         TEXT NOT NULL,             -- payment.confirmed | payment.failed | etc
  url           TEXT NOT NULL,
  request_body TEXT,
  response_code INTEGER,
  response_body TEXT,
  retry_count   INTEGER NOT NULL DEFAULT 0,
  success       INTEGER NOT NULL DEFAULT 0, -- 0/1
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ========== 索引 ==========
CREATE INDEX IF NOT EXISTS idx_qr_payee ON qr_orders(payee_id);
CREATE INDEX IF NOT EXISTS idx_qr_status ON qr_orders(status);
CREATE INDEX IF NOT EXISTS idx_qr_expire ON qr_orders(expire_at);
CREATE INDEX IF NOT EXISTS idx_tx_qr ON transactions(qr_id);
CREATE INDEX IF NOT EXISTS idx_tx_payee ON transactions(payee_id);
CREATE INDEX IF NOT EXISTS idx_tx_channel ON transactions(channel_tx_id);
CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
CREATE INDEX IF NOT EXISTS idx_tx_approval ON transactions(approval_status);
CREATE INDEX IF NOT EXISTS idx_tx_trace ON transactions(trace_id);
CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_fee_tx ON fee_records(tx_id);
CREATE INDEX IF NOT EXISTS idx_fee_payee ON fee_records(payee_id);
CREATE INDEX IF NOT EXISTS idx_gap_date ON reconciliation_gaps(date);
CREATE INDEX IF NOT EXISTS idx_webhook_merchant ON webhook_logs(merchant_id);
`;
