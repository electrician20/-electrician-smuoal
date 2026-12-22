type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'purple';
type LabelMap = Record<string, { label: string; tone: Tone }>;

export const LEAD_STATUS: LabelMap = {
  new: { label: 'חדש', tone: 'blue' },
  in_progress: { label: 'בטיפול', tone: 'amber' },
  quote_sent: { label: 'הצעה נשלחה', tone: 'purple' },
  approved: { label: 'אושר', tone: 'green' },
  rejected: { label: 'נדחה', tone: 'red' },
  irrelevant: { label: 'לא רלוונטי', tone: 'gray' },
};

export const LEAD_SOURCE: Record<string, string> = {
  phone: 'טלפון',
  referral: 'המלצה',
  website: 'אתר',
  whatsapp: 'וואטסאפ',
  returning: 'לקוח חוזר',
  other: 'אחר',
};

export const PROJECT_STATUS: LabelMap = {
  planning: { label: 'בתכנון', tone: 'blue' },
  active: { label: 'פעיל', tone: 'green' },
  on_hold: { label: 'מושהה', tone: 'amber' },
  completed: { label: 'הושלם', tone: 'gray' },
  cancelled: { label: 'בוטל', tone: 'red' },
};

export const QUOTE_STATUS: LabelMap = {
  draft: { label: 'טיוטה', tone: 'gray' },
  sent: { label: 'נשלחה', tone: 'blue' },
  approved: { label: 'אושרה', tone: 'green' },
  rejected: { label: 'נדחתה', tone: 'red' },
};

export const CONTRACT_STATUS: LabelMap = {
  draft: { label: 'טיוטה', tone: 'gray' },
  sent: { label: 'נשלח ללקוח', tone: 'blue' },
  signed: { label: 'חתום', tone: 'green' },
  cancelled: { label: 'בוטל', tone: 'red' },
};

export const WORK_ORDER_STATUS: LabelMap = {
  open: { label: 'פתוחה', tone: 'blue' },
  in_progress: { label: 'בביצוע', tone: 'amber' },
  done: { label: 'בוצעה', tone: 'green' },
  cancelled: { label: 'בוטלה', tone: 'gray' },
};

export const PAYMENT_TYPE: Record<string, string> = {
  advance: 'מקדמה',
  milestone: 'תשלום שלב',
  final: 'תשלום סופי',
  other: 'אחר',
};

export const PAYMENT_METHOD: Record<string, string> = {
  cash: 'מזומן',
  check: 'צ׳ק',
  transfer: 'העברה בנקאית',
  credit: 'כרטיס אשראי',
  bit: 'ביט',
};

export const DOC_CATEGORY: Record<string, string> = {
  plan: 'תוכנית',
  permit: 'היתר / אישור',
  photo: 'תמונה',
  invoice: 'חשבונית',
  inspection: 'בדיקת בודק',
  contract: 'חוזה',
  other: 'אחר',
};

export const ROLE_LABEL: Record<string, string> = {
  admin: 'מנהל',
  office: 'משרד',
  worker: 'פועל',
  contractor: 'קבלן',
};

export const WORK_TYPES = [
  'החלפת לוח חשמל',
  'חיווט דירה',
  'תוספת נקודות / שקעים',
  'תאורה',
  'הגדלת חיבור',
  'איתור תקלה',
  'בדיקת בודק',
  'מזגנים / הכנות',
  'אחר',
];
