// OpenAPI 3.0 规范 — 自动生成用于 Swagger UI

import { CONFIG } from '../config';

export const OPENAPI_SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'P2P 支付路由管道 API',
    version: '1.0.0',
    description: `企业级 P2P 转账路由管道 — 平台不托管资金，纯信息流中台。
    
**核心约束**: 货币 CNY；企业级；平台不收款（不做托管）；支持随机二维码；实时到账通知与对账。

**认证**: Bearer Token (API Key)，通过商户入驻获取。

**金额**: 所有金额以「分」为单位（整数）。时间统一 UTC ISO8601。

**高额规则**: 单笔 ≥ ${(CONFIG.HIGH_VALUE_THRESHOLD / 100).toLocaleString()} CNY 自动触发审批流程。`,
    contact: { name: '星宸互娱', email: 'dev@xingchen.com' },
    license: { name: 'Proprietary' },
  },
  servers: [{ url: `http://localhost:${CONFIG.PORT}${CONFIG.BASE_PATH}`, description: '本地开发' }],
  components: {
    securitySchemes: {
      BearerAuth: { type: 'http', scheme: 'bearer', description: 'API Key' },
    },
    schemas: {
      Merchant: {
        type: 'object',
        properties: {
          merchant_id: { type: 'string', format: 'uuid' },
          name: { type: 'string', example: '星宸互娱有限公司' },
          license_no: { type: 'string', example: '91110000MA00000001' },
          legal_person: { type: 'string' },
          bank_account: { type: 'string' },
          bank_name: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'active', 'suspended', 'revoked'] },
          api_key: { type: 'string' },
        },
      },
      QROrder: {
        type: 'object',
        properties: {
          qr_id: { type: 'string', format: 'uuid' },
          payment_uri: { type: 'string', example: 'p2p://pay?qr=xxx&payee=xxx&amount=1000000' },
          qr_image: { type: 'string', description: 'Base64 PNG 二维码图片' },
          amount: { type: 'integer', description: '金额(分)', example: 1000000 },
          fee_amount: { type: 'integer', description: '手续费(分)', example: 3000 },
          fee_rate_bps: { type: 'integer', example: 30 },
          expire_at: { type: 'string', format: 'date-time' },
          status: { type: 'string', enum: ['pending', 'paid', 'confirmed', 'failed', 'expired'] },
        },
      },
      Transaction: {
        type: 'object',
        properties: {
          tx_id: { type: 'string', format: 'uuid' },
          qr_id: { type: 'string', format: 'uuid' },
          amount: { type: 'integer', description: '金额(分)' },
          fee_amount: { type: 'integer', description: '手续费(分)' },
          status: { type: 'string', enum: ['pending', 'confirmed', 'failed', 'reversed'] },
          approval_status: { type: 'string', enum: ['none', 'pending_review', 'approved', 'rejected'] },
          needs_approval: { type: 'boolean' },
          payer_name: { type: 'string' },
          channel_tx_id: { type: 'string' },
          trace_id: { type: 'string', format: 'uuid' },
        },
      },
      FeeCalc: {
        type: 'object',
        properties: {
          amount: { type: 'integer' },
          fee_rate_bps: { type: 'integer' },
          fee_rate_pct: { type: 'string', example: '0.30%' },
          fee_amount: { type: 'integer' },
          fee_model: { type: 'string' },
          net_to_payee: { type: 'integer' },
        },
      },
      Error: {
        type: 'object',
        properties: {
          error: { type: 'string' },
        },
      },
    },
  },
  paths: {
    '/merchant/onboard': {
      post: {
        tags: ['商户'],
        summary: '商户入驻',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'license_no', 'legal_person', 'bank_account', 'bank_name'],
                properties: {
                  name: { type: 'string', description: '企业名称' },
                  license_no: { type: 'string', description: '营业执照号' },
                  legal_person: { type: 'string', description: '法人' },
                  bank_account: { type: 'string', description: '收款银行账户' },
                  bank_name: { type: 'string', description: '开户行' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: '入驻成功', content: { 'application/json': { schema: { $ref: '#/components/schemas/Merchant' } } } },
          '400': { description: '参数错误', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
        },
      },
    },
    '/merchant/{id}/status': {
      patch: {
        tags: ['商户'],
        summary: '更新商户状态',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['status'],
                properties: { status: { type: 'string', enum: ['active', 'suspended', 'revoked'] } },
              },
            },
          },
        },
        responses: { '200': { description: '成功' } },
      },
    },
    '/qr/create': {
      post: {
        tags: ['QR码'],
        summary: '创建支付二维码',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['payee_id', 'amount'],
                properties: {
                  payee_id: { type: 'string', format: 'uuid' },
                  amount: { type: 'integer', description: '金额(分)' },
                  expire_in: { type: 'integer', description: '过期时间(秒)', default: 600 },
                  fee_model: { type: 'string', enum: ['deduct_from_payee', 'payer_pays', 'split'] },
                  fee_rate_bps: { type: 'integer', default: 30 },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: 'QR码创建成功', content: { 'application/json': { schema: { $ref: '#/components/schemas/QROrder' } } } },
        },
      },
    },
    '/qr/{qr_id}': {
      get: {
        tags: ['QR码'],
        summary: '查询QR订单',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'qr_id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: '成功' } },
      },
    },
    '/transaction/notify': {
      post: {
        tags: ['交易'],
        summary: '支付凭证上报（支持幂等）',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'Idempotency-Key', in: 'header', schema: { type: 'string' }, description: '幂等键' },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['qr_id', 'amount', 'payer_name', 'channel_tx_id'],
                properties: {
                  qr_id: { type: 'string' },
                  amount: { type: 'integer', description: '实际到账金额(分)' },
                  payer_name: { type: 'string' },
                  payer_account: { type: 'string' },
                  channel_tx_id: { type: 'string', description: '渠道交易ID' },
                  channel_name: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          '201': { description: '交易创建', content: { 'application/json': { schema: { $ref: '#/components/schemas/Transaction' } } } },
        },
      },
    },
    '/transaction/{tx_id}': {
      get: {
        tags: ['交易'],
        summary: '查询交易详情',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'tx_id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: { '200': { description: '成功' } },
      },
    },
    '/transaction/approval/{tx_id}/action': {
      post: {
        tags: ['审批'],
        summary: '人工审批大额交易',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'tx_id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['action', 'reviewer'],
                properties: {
                  action: { type: 'string', enum: ['approve', 'reject', 'request_more'] },
                  reviewer: { type: 'string' },
                  comment: { type: 'string' },
                  evidence: { type: 'array', items: { type: 'string' }, description: '附件URL数组' },
                },
              },
            },
          },
        },
        responses: { '200': { description: '审批完成' } },
      },
    },
    '/fees/calc': {
      post: {
        tags: ['手续费'],
        summary: '计算手续费',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['amount'],
                properties: {
                  amount: { type: 'integer', description: '金额(分)' },
                  fee_rate_bps: { type: 'integer' },
                  fee_model: { type: 'string' },
                },
              },
            },
          },
        },
        responses: { '200': { description: '成功', content: { 'application/json': { schema: { $ref: '#/components/schemas/FeeCalc' } } } } },
      },
    },
    '/reconciliation/{date}': {
      get: {
        tags: ['对账'],
        summary: '导出对账文件 (CSV)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'date', in: 'path', required: true, schema: { type: 'string', example: '2026-05-17' } }],
        responses: { '200': { description: 'CSV 对账文件' } },
      },
    },
  },
};
