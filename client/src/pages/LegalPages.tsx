// עמודים משפטיים ציבוריים: מדיניות פרטיות (כולל עוגיות) והצהרת נגישות.
// נגישים גם בלי התחברות. פרטי העסק ואנשי הקשר נמשכים מההגדרות.
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from '../lib/useApi';
import { Spinner } from '../components/ui';
import { Icon } from '../components/icons';

interface PublicInfo {
  business: { name: string; id_number: string; phone: string; email: string; address: string };
  privacy_contact: string;
  accessibility_contact: string;
}

const UPDATED = '15.12.2026';
const missing = (label: string) => <mark className="rounded bg-amber-100 px-1 text-amber-900">[להשלמה: {label}]</mark>;
const val = (v: string | undefined, label: string) => (v && v.trim() ? v : missing(label));

function LegalShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-gold-400 focus:px-4 focus:py-2 focus:font-semibold">דלג לתוכן הראשי</a>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-6 py-4">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-600 text-brand-950"><Icon name="bolt" className="h-5 w-5" /></span>
          <span className="font-semibold text-brand-900">שמואל נייהוז · חשמלאי מוסמך</span>
          <Link to="/" className="link mr-auto text-sm">חזרה למערכת</Link>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-3xl px-6 py-10">
        <article className="card legal space-y-6 p-6 leading-relaxed text-slate-800 sm:p-10">
          <h1 className="text-3xl font-bold">{title}</h1>
          <p className="text-sm text-slate-600">עודכן לאחרונה: {UPDATED}</p>
          {children}
        </article>
        <nav aria-label="מידע משפטי" className="mt-6 flex justify-center gap-4 text-sm">
          <Link to="/privacy" className="link">מדיניות פרטיות</Link>
          <Link to="/accessibility" className="link">הצהרת נגישות</Link>
        </nav>
      </main>
    </div>
  );
}

function H2({ id, children }: { id?: string; children: ReactNode }) {
  return <h2 id={id} className="scroll-mt-6 pt-2 text-xl font-semibold text-brand-900">{children}</h2>;
}

export function PrivacyPage() {
  const { data, loading } = useApi<PublicInfo>('/public/info');
  if (loading && !data) return <Spinner />;
  const b = data?.business;
  return (
    <LegalShell title="מדיניות פרטיות">
      <p>
        מסמך זה מתאר איזה מידע אישי נאסף במערכת ניהול הלקוחות של {val(b?.name, 'שם העסק')} (ח.פ./עוסק {val(b?.id_number, 'מספר עוסק')}), לאיזו מטרה,
        כיצד הוא נשמר ומהן זכויותיכם, בהתאם לחוק הגנת הפרטיות, התשמ"א-1981, ולתקנות הגנת הפרטיות (אבטחת מידע), התשע"ז-2017.
      </p>

      <H2>1. מי אחראי על המידע</H2>
      <p>בעל השליטה במאגר: {val(b?.name, 'שם העסק')}, {val(b?.address, 'כתובת')}. טלפון: <span dir="ltr">{val(b?.phone, 'טלפון')}</span>, אימייל: <span dir="ltr">{val(b?.email, 'אימייל')}</span>.</p>
      <p>פניות בענייני פרטיות: {val(data?.privacy_contact, 'איש קשר לפרטיות')}</p>

      <H2>2. איזה מידע נאסף ולמה</H2>
      <ul className="list-disc space-y-1 pr-6">
        <li><b>פונים ולקוחות:</b> שם, טלפון, כתובת, אימייל ותיאור העבודה. המטרה: מתן הצעת מחיר, ביצוע העבודה, תיאום ומעקב.</li>
        <li><b>פרויקטים ותשלומים:</b> הצעות מחיר, חוזים, דיווחי התקדמות, סכומים ואמצעי תשלום. המטרה: ניהול העבודה וחובות הנהלת חשבונות.</li>
        <li><b>משתמשי המערכת (עובדים):</b> שם, אימייל, טלפון, תפקיד ויומן פעילות. המטרה: הרשאות ואבטחת מידע.</li>
      </ul>
      <p>אין חובה חוקית למסור את המידע, אולם בלעדיו לא נוכל לתת את השירות. לא נאסף מידע שאינו נחוץ למטרות אלה.</p>

      <H2>3. למי המידע מועבר</H2>
      <ul className="list-disc space-y-1 pr-6">
        <li>עובדי העסק וקבלני משנה, רק במידה הנחוצה לתפקידם (הרשאות לפי תפקיד).</li>
        <li>אם הופעלה הכתבה קולית: הקלטת הקול של המשתמש נשלחת לשירות תמלול בענן ואינה נשמרת במערכת.</li>
        <li>רואה חשבון ורשויות, ככל שהדין מחייב.</li>
        <li>
          ספקי אחסון: המערכת מאוחסנת בשירות Vercel ומסד הנתונים בשירות Neon, בשרתים באיחוד האירופי (פרנקפורט, גרמניה). המידע מוצפן בהעברה ובאחסון,
          והגישה אליו מוגבלת.
        </li>
      </ul>
      <p>המידע אינו נמכר ואינו משמש לפרסום.</p>

      <H2>4. כמה זמן נשמר המידע</H2>
      <ul className="list-disc space-y-1 pr-6">
        <li>פנייה שלא הבשילה לעבודה: עד 24 חודשים מהטיפול האחרון, ואז הפרטים המזהים נמחקים אוטומטית.</li>
        <li>מסמכים כספיים: 7 שנים לפחות, כנדרש בדיני המס.</li>
        <li>יומן פעילות: 24 חודשים.</li>
      </ul>

      <H2>5. אבטחת מידע</H2>
      <p>
        המידע נשמר במאגר מוגן. הגישה מחייבת סיסמה חזקה ולמנהלים גם אימות דו-שלבי. ההרשאות מוגבלות לפי תפקיד, כל פעולה נרשמת ביומן,
        סודות (כגון סיסמאות לשירותים) נשמרים מוצפנים, ומתבצעים גיבויים. במקרה של אירוע אבטחה חמור נפעל לפי הדין, כולל דיווח לרשות להגנת הפרטיות.
      </p>

      <H2>6. הזכויות שלכם</H2>
      <p>
        אתם רשאים לעיין במידע עליכם (סעיף 13 לחוק), לבקש לתקן או למחוק מידע שאינו נכון, שלם, ברור או מעודכן (סעיף 14),
        ולבקש שלא לקבל דברי פרסומת. פנו אל איש הקשר שלמעלה. נשיב תוך 30 יום. מידע שחובה לשמור לפי דין (למשל מסמכים כספיים) יישמר עד תום התקופה,
        ושאר הפרטים יימחקו או יעברו התממה.
      </p>

      <H2 id="cookies">7. עוגיות (Cookies)</H2>
      <p>המערכת משתמשת בעוגייה אחת בלבד, הכרחית לפעולתה. אין עוגיות פרסום, סטטיסטיקה או מעקב, ואין שימוש בשירותי צד שלישי בדפדפן.</p>
      <div className="overflow-x-auto">
        <table className="table rounded-xl border border-slate-200">
          <caption className="sr-only">רשימת העוגיות במערכת</caption>
          <thead><tr><th scope="col">שם</th><th scope="col">מטרה</th><th scope="col">תוקף</th><th scope="col">סוג</th></tr></thead>
          <tbody>
            <tr><td dir="ltr" className="text-right font-mono text-xs">crm_session</td><td>שמירת ההתחברות למערכת</td><td>12 שעות, או 365 יום אם סומן "השאר אותי מחובר"</td><td>הכרחית</td></tr>
          </tbody>
        </table>
      </div>
      <p>מכיוון שהעוגייה הכרחית לפעולת השירות, לא נדרשת הסכמה נפרדת. היציאה מהמערכת מוחקת אותה.</p>

      <H2>8. שינויים במדיניות</H2>
      <p>עדכונים יפורסמו בעמוד זה עם תאריך העדכון.</p>
    </LegalShell>
  );
}

export function AccessibilityPage() {
  const { data, loading } = useApi<PublicInfo>('/public/info');
  if (loading && !data) return <Spinner />;
  const b = data?.business;
  return (
    <LegalShell title="הצהרת נגישות">
      <p>
        {val(b?.name, 'שם העסק')} רואה חשיבות במתן שירות שוויוני ונגיש לכל אדם, ופועל להנגיש את המערכת בהתאם לחוק שוויון זכויות לאנשים עם מוגבלות, התשנ"ח-1998,
        לתקנות הנגישות לשירות (תיקון 2013), ולתקן הישראלי ת"י 5568 (המבוסס על WCAG 2.0) ברמה AA.
      </p>

      <H2>מה הונגש</H2>
      <ul className="list-disc space-y-1 pr-6">
        <li>תמיכה מלאה בניווט מקלדת, כולל קישור "דלג לתוכן הראשי" וסימון מיקוד בולט.</li>
        <li>מבנה כותרות וסימון אזורים (ניווט, תוכן ראשי) לקוראי מסך.</li>
        <li>לכל שדה בטופס יש תווית, ושדות חובה מסומנים גם בטקסט.</li>
        <li>הודעות מערכת ושגיאות מוכרזות לקוראי מסך.</li>
        <li>ניגודיות צבעים לפי AA, והמידע אינו מועבר באמצעות צבע בלבד.</li>
        <li>חלונות קופצים נגישים: המיקוד נשמר בחלון ו-Esc סוגר.</li>
        <li>הגדלת טקסט עד 200% ותצוגה מותאמת לנייד.</li>
        <li>כיבוד הגדרת "הפחתת תנועה" של מערכת ההפעלה.</li>
        <li>הכתבה קולית בשדות טקסט (כשהיא מופעלת).</li>
      </ul>

      <H2>מגבלות ידועות</H2>
      <ul className="list-disc space-y-1 pr-6">
        <li>קבצים שמעלים משתמשים (סריקות, תמונות, PDF) אינם נגישים בהכרח.</li>
        <li>דיאגרמת שלבי הפרויקט מוצגת גם כטקסט, אך ייתכן שתצוגתה הגרפית אינה מלאה לקורא מסך.</li>
      </ul>

      <H2>פניות בנושא נגישות</H2>
      <p>נתקלתם בקושי? נשמח לעזור ולתקן. רכז/ת הנגישות: {val(data?.accessibility_contact, 'שם, טלפון ומייל של רכז/ת הנגישות')}.</p>
      <p>ניתן לפנות גם בטלפון <span dir="ltr">{val(b?.phone, 'טלפון')}</span> או באימייל <span dir="ltr">{val(b?.email, 'אימייל')}</span>. נשתדל להשיב תוך 14 ימי עסקים.</p>
    </LegalShell>
  );
}
