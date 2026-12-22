require('./config');
const fs = require('fs');
const path = require('path');
const { Pool, Client, types } = require('pg');

// NUMERIC -> number, DATE -> 'YYYY-MM-DD' string (ללא הזזת אזור זמן)
types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));
types.setTypeParser(1082, (v) => v);
types.setTypeParser(20, (v) => Number(v));

// חיבור האפליקציה: משתמש מסד מוגבל (PGUSER ב-.env), בלי הרשאות DDL ובלי DELETE על טבלאות רגישות
// בענן: DATABASE_URL (Neon) עם TLS ואימות תעודה. מקומית: משתני PG* מ-.env
const pool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL.replace(/[?&]sslmode=[^&]*/g, ''),
      ssl: { rejectUnauthorized: true },
      client_encoding: 'UTF8',
      max: 3, // פונקציות serverless: מעט חיבורים לכל עותק
      idleTimeoutMillis: 10_000,
    })
  : new Pool({ client_encoding: 'UTF8', max: 10 });

async function query(text, params) {
  return pool.query(text, params);
}

async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * פרטי חיבור בעלים (למיגרציות והרשאות בלבד), מתוך server/.env.admin.
 * השרת עצמו לעולם לא טוען את הקובץ הזה. רק סקריפטי ההתקנה והמיגרציה משתמשים בו.
 */
function adminConnection(database) {
  // מסד בענן: חיבור בעלים מועבר רק כמשתנה סביבה בזמן הרצת המיגרציה, ולא נשמר בקובץ
  if (process.env.ADMIN_DATABASE_URL) {
    return new Client({
      connectionString: process.env.ADMIN_DATABASE_URL.replace(/[?&]sslmode=[^&]*/g, ''),
      ssl: { rejectUnauthorized: true },
      client_encoding: 'UTF8',
    });
  }
  const file = path.join(__dirname, '..', '.env.admin');
  if (!fs.existsSync(file)) throw new Error('חסר הקובץ server/.env.admin (פרטי בעלים למיגרציות)');
  const vars = require('dotenv').parse(fs.readFileSync(file));
  return new Client({
    host: vars.PGADMIN_HOST || process.env.PGHOST || 'localhost',
    port: Number(vars.PGADMIN_PORT || process.env.PGPORT || 5432),
    user: vars.PGADMIN_USER || 'postgres',
    password: vars.PGADMIN_PASSWORD || undefined,
    database: database || process.env.PGDATABASE,
    client_encoding: 'UTF8',
  });
}

module.exports = { pool, query, tx, adminConnection };
