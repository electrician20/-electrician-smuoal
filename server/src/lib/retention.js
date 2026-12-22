// מדיניות שמירת מידע (privacy P18-P19). רץ אוטומטית פעם ביום מתוך השרת.
const { query } = require('../db');

const LEAD_RETENTION_MONTHS = 24;

/** לידים שלא הפכו לפרויקט ולא היה בהם שינוי 24 חודשים: אנונימיזציה. יומני ביקורת ישנים מ-24 חודשים: ניקוי */
async function runRetention() {
  const { rowCount } = await query(
    `UPDATE leads SET name='ליד שנמחק', phone=NULL, address=NULL, notes=NULL, anonymized_at=now(), updated_at=now()
      WHERE project_id IS NULL AND anonymized_at IS NULL
        AND updated_at < now() - ($1 || ' months')::interval`,
    [String(LEAD_RETENTION_MONTHS)]
  );
  const purged = await query('SELECT purge_old_audit_log() AS n');
  await query('SELECT purge_expired_sessions()');
  await query('SELECT purge_rate_limits()');
  return { leads_anonymized: rowCount, audit_purged: purged.rows[0].n };
}

function scheduleRetention() {
  const run = () =>
    runRetention()
      .then((r) => (r.leads_anonymized || r.audit_purged) && console.log('[retention]', r))
      .catch((e) => console.error('[retention] failed:', e.message));
  setTimeout(run, 60_000).unref();
  setInterval(run, 24 * 3600_000).unref();
}

module.exports = { runRetention, scheduleRetention, LEAD_RETENTION_MONTHS };
