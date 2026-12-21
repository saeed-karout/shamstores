#!/usr/bin/env node
// backend/scripts/copy-database.js
//
// ينسخ القاعدة الحالية إلى TiDB ثم يقارن كل صفٍّ في الطرفين.
//
//   node scripts/copy-database.js            نسخ ومقارنة (الهدف فارغ)
//   node scripts/copy-database.js --replace  يفرّغ جداول **الهدف** أولاً
//   node scripts/copy-database.js --verify   مقارنة بلا كتابة
//
// المصدر يُقرأ ولا يُكتب فيه أبداً. وبيانات الاتصال لا تُطبع.

const path = require('path');
const { spawnSync } = require('child_process');
const { createHash } = require('crypto');
const mysql = require('mysql2/promise');
const { sourceDatabaseUrl, tidbDatabaseUrl } = require('./db-env');

const BATCH = 200;
const id = (name) => `\`${String(name).replace(/`/g, '``')}\``;

const connect = async (url, secure, withDatabase = true) => {
  const u = new URL(url);
  return mysql.createConnection({
    host: u.hostname,
    port: Number(u.port) || 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    ...(withDatabase ? { database: decodeURIComponent(u.pathname.slice(1)) } : {}),
    charset: 'utf8mb4',
    // نصوصٌ كما هي: تحويل التاريخ أو العشريّ في الطريق يغيّر القيمة بصمت
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    typeCast: (field, next) => (field.type === 'JSON' ? field.string('utf8') : next()),
    ...(secure ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {})
  });
};

const tablesOf = async (db) =>
  (await db.query(
    "SELECT table_name AS t FROM information_schema.tables WHERE table_schema = DATABASE() AND table_type = 'BASE TABLE' ORDER BY table_name"
  ))[0]
    .map((row) => row.t)
    // سجلّ Prisma الداخليّ لا بيانات — والمخطط يُنشأ بـ `db push` بلا هجرات
    .filter((t) => t !== '_prisma_migrations');

const columnsOf = async (db, table) =>
  (await db.query(
    'SELECT column_name AS c, data_type AS d FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? ORDER BY ordinal_position',
    [table]
  ))[0];

/** JSON يُخزَّن بترتيب مفاتيح يختلف بين المحرّكين، والمعنى واحد */
const sortKeys = (value) => {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortKeys(value[key])]));
  }
  return value;
};

const fingerprint = (rows, columns, jsonColumns) => {
  const lines = rows.map((row) =>
    JSON.stringify(columns.map((c) => (jsonColumns.has(c) && row[c] !== null ? sortKeys(JSON.parse(row[c])) : row[c])))
  );
  return createHash('sha256').update(lines.sort().join('\n')).digest('hex');
};

const main = async () => {
  const replace = process.argv.includes('--replace');
  const verifyOnly = process.argv.includes('--verify');
  const from = sourceDatabaseUrl();
  const to = tidbDatabaseUrl();
  if (!from) throw new Error('لا رابط للقاعدة الحالية.');
  if (!to) throw new Error('TIDB_DATABASE_URL غير مضبوط.');
  const place = (url) => { const u = new URL(url); return `${u.hostname}:${u.port}${u.pathname}`; };
  if (place(from) === place(to)) throw new Error('المصدر والهدف قاعدةٌ واحدة.');

  const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(to).hostname);

  if (!verifyOnly) {
    const server = await connect(to, !local, false);
    await server.query(
      `CREATE DATABASE IF NOT EXISTS ${id(decodeURIComponent(new URL(to).pathname.slice(1)))} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
    );
    await server.end();
    console.log('المخطط…');
    const push = spawnSync('npx', ['prisma', 'db', 'push', '--skip-generate'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: to },
      encoding: 'utf8',
      shell: process.platform === 'win32'
    });
    if (push.status !== 0) throw new Error(`فشل إنشاء الجداول:\n${push.stderr || push.stdout}`);
  }

  const source = await connect(from, false);
  const target = await connect(to, !local);
  let different = 0;
  let total = 0;

  try {
    const tables = await tablesOf(source);
    const existing = new Map((await tablesOf(target)).map((t) => [t.toLowerCase(), t]));
    const missing = tables.filter((t) => !existing.has(t.toLowerCase()));
    if (missing.length) throw new Error(`جداول ناقصة في الهدف: ${missing.join(', ')}`);

    // لقطةٌ واحدة لكل الجداول: طلبٌ يصل أثناء النسخ لا يُنسخ نصفه
    await source.query('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await source.query('START TRANSACTION WITH CONSISTENT SNAPSHOT');

    if (!verifyOnly) {
      await target.query('SET FOREIGN_KEY_CHECKS = 0');
      for (const table of tables) {
        const [[{ n }]] = await target.query(`SELECT COUNT(*) AS n FROM ${id(existing.get(table.toLowerCase()))}`);
        if (Number(n) === 0) continue;
        if (!replace) throw new Error(`الهدف ليس فارغاً (${table}). أعد التشغيل مع --replace لتفريغه.`);
        await target.query(`DELETE FROM ${id(existing.get(table.toLowerCase()))}`);
      }
    }

    for (const table of tables) {
      const columns = await columnsOf(source, table);
      const names = columns.map((c) => c.c);
      const to_ = existing.get(table.toLowerCase());
      const targetColumns = await columnsOf(target, to_);
      const absent = names.filter((c) => !targetColumns.some((t) => t.c === c));
      if (absent.length) throw new Error(`${table}: أعمدة ناقصة في الهدف: ${absent.join(', ')}`);
      const json = new Set([...columns, ...targetColumns].filter((c) => c.d === 'json').map((c) => c.c));
      const list = names.map(id).join(', ');
      const [rows] = await source.query(`SELECT ${list} FROM ${id(table)}`);

      if (!verifyOnly) {
        for (let i = 0; i < rows.length; i += BATCH) {
          await target.query(`INSERT INTO ${id(to_)} (${list}) VALUES ?`, [
            rows.slice(i, i + BATCH).map((row) => names.map((c) => row[c]))
          ]);
        }
      }

      const [copied] = await target.query(`SELECT ${list} FROM ${id(to_)}`);
      const same = copied.length === rows.length && fingerprint(rows, names, json) === fingerprint(copied, names, json);
      if (!same) different += 1;
      total += rows.length;
      if (rows.length || !same) console.log(`${same ? '✓' : '✗'} ${table}: ${rows.length} → ${copied.length}`);
    }
    console.log(`${tables.length} جدولاً، ${total} صفاً، المختلف: ${different}`);
  } finally {
    await source.end();
    await target.end();
  }
  if (different) process.exitCode = 1;
};

main().catch((error) => {
  console.error('❌', error.message);
  process.exit(1);
});
