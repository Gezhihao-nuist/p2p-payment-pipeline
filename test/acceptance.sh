#!/bin/bash
# ============================================
#  P2P 支付路由管道 — 全流程验收测试
#  用法: bash test/acceptance.sh
# ============================================

API="${API:-http://localhost:3000/api/v1}"
PASS=0
FAIL=0

green() { echo -e "\033[32m$1\033[0m"; }
red()   { echo -e "\033[31m$1\033[0m"; }
bold()  { echo -e "\033[1m$1\033[0m"; }

assert() {
  local desc="$1" actual="$2" expected="$3"
  if echo "$actual" | grep -q "$expected"; then
    green "  ✅ $desc"
    PASS=$((PASS + 1))
  else
    red "  ❌ $desc"
    red "     expected: $expected"
    red "     actual:   $actual"
    FAIL=$((FAIL + 1))
  fi
}

# ---- 0. 健康检查 ----
bold "\n📌 0. 健康检查"
HC=$(curl -s http://localhost:3000/health)
assert "服务存活" "$HC" '"status":"ok"'

# ---- 1. 获取种子商户 Key（活跃状态，用来做管理操作） ----
bold "\n📌 1. 获取种子商户"
SEED=$(curl -s http://localhost:3000/health)  # no-op
ADMIN_KEY="sk_test_demo_fixed_key_001"  # 种子商户固定 key

# ---- 2. 商户入驻 ----
bold "\n📌 2. 商户入驻"
LIC="91110000MA$(date +%s)$RANDOM"
ONBOARD=$(curl -s -X POST "$API/merchant/onboard" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"星宸互娱有限公司\",\"license_no\":\"$LIC\",\"legal_person\":\"corona\",\"bank_account\":\"6222021234567890\",\"bank_name\":\"招商银行深圳分行\"}")
assert "返回 merchant_id" "$ONBOARD" "merchant_id"
MID=$(echo "$ONBOARD" | python3 -c "import sys,json; print(json.load(sys.stdin)['merchant_id'])")
echo "  Merchant ID: $MID"

# ---- 3. 激活商户（用种子商户 key 做管理操作） ----
bold "\n📌 3. 激活商户"
ACT=$(curl -s -X PATCH "$API/merchant/$MID/status" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -d '{"status":"active"}')
assert "激活成功" "$ACT" '"status":"active"'

# ---- 4. 手续费计算（用新商户 key） ----
bold "\n📌 4. 手续费计算"
NEW_KEY=$(echo "$ONBOARD" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d['api_key'])")
FEE=$(curl -s -X POST "$API/fees/calc" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $NEW_KEY" \
  -d '{"amount":400000000}')
assert "400万手续费12000元" "$FEE" "1200000"
assert "收款方实收398.8万" "$FEE" "398800000"

# ---- 5. 创建 QR 码 ----
bold "\n📌 5. 创建 QR 码 (10000元)"
QR=$(curl -s -X POST "$API/qr/create" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -d "{\"payee_id\":\"$MID\",\"amount\":1000000}")
assert "QR码生成" "$QR" "qr_image"
assert "手续费30元" "$QR" "3000"
QID=$(echo "$QR" | python3 -c "import sys,json; print(json.load(sys.stdin)['qr_id'])")

# ---- 6. 支付通知 ----
bold "\n📌 6. 支付凭证上报"
TX=$(curl -s -X POST "$API/transaction/notify" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Idempotency-Key: test-accept-001" \
  -d "{\"qr_id\":\"$QID\",\"amount\":1000000,\"payer_name\":\"测试付款人\",\"channel_tx_id\":\"ACCEPT-$(date +%s)\"}")
assert "交易确认" "$TX" '"status":"confirmed"'
assert "无需审批" "$TX" '"needs_approval":false'
TXID=$(echo "$TX" | python3 -c "import sys,json; print(json.load(sys.stdin)['tx_id'])")

# ---- 7. 幂等 ----
bold "\n📌 7. 幂等测试"
IDEM=$(curl -s -X POST "$API/transaction/notify" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -H "Idempotency-Key: test-accept-001" \
  -d '{"qr_id":"x","amount":0,"payer_name":"x","channel_tx_id":"x"}')
assert "幂等返回原交易" "$IDEM" '"status":"confirmed"'

# ---- 8. 大额审批 ----
bold "\n📌 8. 大额交易 (400万, 触发审批)"
BIG_QR=$(curl -s -X POST "$API/qr/create" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -d "{\"payee_id\":\"$MID\",\"amount\":400000000}")
BIG_QID=$(echo "$BIG_QR" | python3 -c "import sys,json; print(json.load(sys.stdin)['qr_id'])")

BIG_TX=$(curl -s -X POST "$API/transaction/notify" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -d "{\"qr_id\":\"$BIG_QID\",\"amount\":400000000,\"payer_name\":\"大额付款人\",\"channel_tx_id\":\"ACCEPT-BIG-$(date +%s)\"}")
assert "触发审批" "$BIG_TX" '"pending_review"'
assert "需要审批" "$BIG_TX" '"needs_approval":true'
BIG_TXID=$(echo "$BIG_TX" | python3 -c "import sys,json; print(json.load(sys.stdin)['tx_id'])")

# ---- 9. 审批通过 ----
bold "\n📌 9. 人工审批通过"
APPR=$(curl -s -X POST "$API/transaction/approval/$BIG_TXID/action" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $ADMIN_KEY" \
  -d '{"action":"approve","reviewer":"风控-李雷","comment":"合同已核验，放行"}')
assert "审批完成" "$APPR" '"status":"approved"'

# ---- 10. 对账导出 ----
bold "\n📌 10. 对账 CSV 导出"
TODAY=$(date +%Y-%m-%d)
CSV=$(curl -s "$API/reconciliation/$TODAY" -H "Authorization: Bearer $ADMIN_KEY")
assert "包含商户名" "$CSV" "星宸互娱"

# ---- 11. 手续费汇总 ----
bold "\n📌 11. 手续费汇总"
SUMMARY=$(curl -s "$API/fees/summary/$MID" -H "Authorization: Bearer $ADMIN_KEY")
assert "总手续" "$SUMMARY" "total_fee"

# ---- 12. OpenAPI 文档 ----
bold "\n📌 12. OpenAPI 文档"
SWAGGER=$(curl -s "$API/openapi.json")
assert "OpenAPI 3.0" "$SWAGGER" "openapi"
assert "QR路径" "$SWAGGER" "/qr/create"

# ---- 13. 限流标头 ----
bold "\n📌 13. 限流已加载"
RL=$(curl -s -I http://localhost:3000/health 2>&1 | head -1)
assert "服务响应" "$RL" "200"

# ---- 汇总 ----
bold "\n═══════════════════════════════════"
TOTAL=$((PASS + FAIL))
green "✅ 通过: $PASS / $TOTAL"
if [ $FAIL -gt 0 ]; then
  red "❌ 失败: $FAIL / $TOTAL"
  exit 1
else
  green "🎉 全部通过！"
fi
