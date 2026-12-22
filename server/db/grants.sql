-- הרשאות מינימליות למשתמש האפליקציה (security S28). רץ אחרי כל מיגרציה, בהרשאות בעלים.
-- :app_role מוחלף בשם המשתמש (ברירת מחדל crm_app)
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM :app_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM :app_role;
REVOKE CREATE ON SCHEMA public FROM :app_role;
GRANT USAGE ON SCHEMA public TO :app_role;

-- טבלאות עבודה רגילות: קריאה, הוספה ועדכון. מחיקה רק היכן שהיא חלק מהעסק
GRANT SELECT, INSERT, UPDATE ON
  roles, users, customers, leads, projects, project_assignments, quotes, quote_items,
  contracts, work_orders, progress_reports, payments, documents, email_log, app_settings
TO :app_role;
GRANT DELETE ON project_assignments, quotes, quote_items, contracts, work_orders, progress_reports,
  app_settings, projects, customers, leads TO :app_role;
-- payments, documents, users: אין DELETE. מסמכים כספיים נשמרים 7 שנים (B9-B10), ולכן ביטול בסימון (voided_at / is_active).
-- מחיקת לקוח חסומה ברמת המסד אם יש לו פרויקטים (FK), ובקוד: מחיקה רק כשאין פרויקטים

-- יומן ביקורת: הוספה וקריאה בלבד, כך שאי אפשר לשנות או למחוק רשומות
GRANT SELECT, INSERT ON audit_log TO :app_role;
GRANT EXECUTE ON FUNCTION purge_old_audit_log() TO :app_role;

-- סשנים שבוטלו ביציאה: הוספה וקריאה. הניקוי דרך פונקציה בהרשאות בעלים
GRANT SELECT, INSERT ON revoked_sessions TO :app_role;
GRANT EXECUTE ON FUNCTION purge_expired_sessions() TO :app_role;

-- קבצים במסד (בענן): קריאה, הוספה, ומחיקה רק בהתממה או במחיקת פרויקט בלי מסמכים כספיים
GRANT SELECT, INSERT, DELETE ON stored_files TO :app_role;
-- הגבלת קצב משותפת
GRANT SELECT, INSERT, UPDATE ON rate_limit_hits TO :app_role;
GRANT EXECUTE ON FUNCTION purge_rate_limits() TO :app_role;

-- מחירון: ניהול מלא. שורות בהצעות הן העתק, ולכן מחיקה כאן לא פוגעת במסמכים קיימים
GRANT SELECT, INSERT, UPDATE, DELETE ON products TO :app_role;

-- כספים: ספקים והוצאות. בלי DELETE: הוצאה מבוטלת בסימון, ספק מושבת (is_active)
GRANT SELECT, INSERT, UPDATE ON suppliers, expenses TO :app_role;

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :app_role;
GRANT SELECT ON schema_migrations TO :app_role;
