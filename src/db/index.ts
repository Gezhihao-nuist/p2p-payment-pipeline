import Database from 'better-sqlite3';
import path from 'path';
import { SCHEMA } from './schema';

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../../data/pipeline.db');

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    // 确保 data 目录存在
    const fs = require('fs');
    const dir = path.dirname(DB_PATH);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');

    // 初始化表结构
    db.exec(SCHEMA);
    console.log(`[DB] Connected: ${DB_PATH}`);
  }
  return db;
}

// 初始化种子数据（测试商户）
export function seedDemoData() {
  const db = getDb();
  const existing = db.prepare('SELECT COUNT(*) as c FROM merchants').get() as any;
  if (existing.c > 0) return;

  const { v4: uuid } = require('uuid');

  const merchantId = uuid();
  db.prepare(`
    INSERT INTO merchants (id, name, license_no, legal_person, bank_account, bank_name,
      kyc_level, daily_limit, single_limit, status, api_key, api_secret)
    VALUES (?, ?, ?, ?, ?, ?, 'enhanced', 500000000, 400000000, 'active', ?, ?)
  `).run(
    merchantId,
    '测试商户有限公司',
    '91110000MA00000001',
    '张三',
    '6222021234567890123',
    '中国工商银行北京分行',
    'sk_test_demo_fixed_key_001',
    'secret_demo_' + uuid().slice(0, 16)
  );

  console.log('[DB] Demo merchant seeded');
  return merchantId;
}
