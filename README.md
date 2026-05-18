# P2P 支付路由管道

企业级支付路由编排平台（Payment Orchestration Platform）—— 平台不托管资金，纯信息流中台。类似 PayPal Braintree / Stripe 的路由层，适配中国支付生态。

## 核心理念

```
付款方 → 银行/支付渠道 → 直接打款到收款方账户
                ↓
         平台（本系统）
    只管理信息流：路由、记账、对账、回调
    不触碰资金、不做托管
```

**我们做的是管道的那个层面。** 商户接我们一家 API，自动路由到微信支付、支付宝、各银行通道。打破各支付通道的技术壁垒，但监管全程在。

## 快速开始

```bash
npm install
npm run dev          # 开发模式（热重载）
open http://localhost:3000   # 管理面板
```

Docker 部署：

```bash
docker-compose up -d
```

## 技术栈

| 层 | 技术 |
|----|------|
| 运行时 | Node.js 22 + TypeScript 5.7 (strict) |
| Web 框架 | Express 5 |
| 数据库 | SQLite (better-sqlite3) + WAL 模式 |
| QR 码 | qrcode (Base64 PNG) |
| 加密 | HMAC-SHA256 (Node crypto) |
| 容器化 | Docker 多阶段构建 + docker-compose |

## 功能

| 模块 | 说明 |
|------|------|
| 商户入驻 | KYC 认证，自动生成 api_key/secret |
| QR 码支付 | 生成支付二维码，过期自动取消 |
| 交易通知 | 支付凭证上报，幂等支持 |
| 大额审批 | ≥400 万 CNY 自动进入人工审批 |
| 手续费 | 基点制计算，多模式（扣收款/付款方付/分摊） |
| Webhook | HMAC 签名 + 退避重试（最多 5 次） |
| 对账 | CSV 导出，平台 vs 渠道差异比对 |
| 安全 | API Key 认证、幂等、滑动窗口限流、CORS |
| 文档 | OpenAPI 3.0 (Swagger) |
| 管理面板 | 深色 SPA 界面 |

## API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/v1/merchant/onboard` | 商户入驻 |
| GET | `/api/v1/merchant` | 商户列表 |
| PATCH | `/api/v1/merchant/:id/status` | 激活/停用/撤销 |
| POST | `/api/v1/qr/create` | 创建支付二维码 |
| GET | `/api/v1/qr` | QR 订单列表 |
| GET | `/api/v1/qr/:id` | QR 订单详情 |
| POST | `/api/v1/transaction/notify` | 支付凭证上报（幂等） |
| GET | `/api/v1/transaction` | 交易列表 |
| GET | `/api/v1/transaction/:id` | 交易详情 |
| POST | `/api/v1/transaction/approval/:id/action` | 审批操作 |
| GET | `/api/v1/transaction/approval/pending` | 待审批队列 |
| POST | `/api/v1/fees/calc` | 手续费计算 |
| GET | `/api/v1/fees/summary/:merchant_id` | 手续费汇总 |
| GET | `/api/v1/reconciliation/:date` | 对账 CSV 导出 |
| POST | `/api/v1/reconciliation/run` | 执行对账 |
| GET | `/health` | 健康检查 |
| GET | `/api/v1/openapi.json` | Swagger 文档 |

## 数据库

SQLite，7 张表 + 完整索引：

| 表 | 说明 |
|----|------|
| `merchants` | 商户（KYC + API 凭证） |
| `qr_orders` | QR 支付订单 |
| `transactions` | 交易记录 |
| `fee_records` | 手续费 |
| `approval_records` | 审批日志 |
| `reconciliation_gaps` | 对账差异 |
| `webhook_logs` | 回调记录 |

金额统一用「分」存储（整数），时间统一 UTC ISO8601。

## 验收测试

```bash
bash test/acceptance.sh   # 18 项全流程测试
```

## 项目结构

```
src/
├── index.ts              # 入口 + 路由注册
├── config.ts             # 配置常量
├── db/                   # 数据库（schema + 连接 + 种子）
├── middleware/            # 认证、幂等、限流
├── services/             # 业务逻辑（merchant/qr/transaction/fees/approval/webhook/reconciliation）
├── routes/               # API 路由
├── utils/                # 加密、QR 生成、日志
├── docs/                 # OpenAPI 规范
└── public/               # 管理面板
```

## 环境变量

参见 `.env.example`

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `PORT` | 3000 | 服务端口 |
| `DB_PATH` | data/pipeline.db | 数据库路径 |
| `HIGH_VALUE_THRESHOLD` | 400000000 | 大额阈值（分） |
| `DEFAULT_FEE_RATE_BPS` | 30 | 默认费率（基点） |

## 合规声明

本系统为**纯信息流管道**，不持有、不托管、不触碰用户资金。所有资金流转在持牌支付机构（银行/微信支付/支付宝等）之间直接完成。使用本系统前请确保已完成收单外包备案（聚合支付技术服务）。

## License

MIT
