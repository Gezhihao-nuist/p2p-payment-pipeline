// 数据库初始化脚本（独立运行）
// 用法: npx tsx src/db/init.ts

import { getDb, seedDemoData } from './index';

console.log('Initializing database...');
const db = getDb();
console.log('Database schema created.');

const merchantId = seedDemoData();
if (merchantId) {
  console.log(`Demo merchant created: ${merchantId}`);
}

// 显示所有表
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
console.log('\nTables:');
tables.forEach((t: any) => console.log(`  - ${t.name}`));

console.log('\nDone!');
