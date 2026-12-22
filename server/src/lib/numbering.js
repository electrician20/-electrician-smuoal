// מספור שנתי: PREFIX-YYYY-NNN. נגזר מהמספר המקסימלי הקיים (לא מ-COUNT), מתאפס בכל שנה.
const LOCK_KEYS = { Q: 7001, R: 7002 };

async function nextNumber(client, prefix, table, column) {
  const year = new Date().getFullYear();
  // נעילה ברמת טרנזקציה — מונעת כפילות מספרים בבקשות מקבילות
  await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEYS[prefix]]);
  const { rows } = await client.query(
    `SELECT COALESCE(MAX(CAST(split_part(${column}, '-', 3) AS INT)), 0) AS max
       FROM ${table} WHERE ${column} LIKE $1`,
    [`${prefix}-${year}-%`]
  );
  const next = Number(rows[0].max) + 1;
  return `${prefix}-${year}-${String(next).padStart(3, '0')}`;
}

module.exports = {
  nextQuoteNumber: (c) => nextNumber(c, 'Q', 'quotes', 'quote_number'),
  nextReceiptNumber: (c) => nextNumber(c, 'R', 'payments', 'receipt_number'),
};
