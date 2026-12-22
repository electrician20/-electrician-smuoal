import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import type { Role } from '../lib/types';
import { QuickLeadModal } from './QuickLeadModal';
import { Spinner } from './ui';
import { Icon, type IconName } from './icons';

const NAV: { to: string; label: string; icon: IconName; roles?: Role[] }[] = [
  { to: '/', label: 'דשבורד', icon: 'dashboard' },
  { to: '/leads', label: 'לידים', icon: 'leads', roles: ['admin', 'office'] },
  { to: '/customers', label: 'לקוחות', icon: 'customers', roles: ['admin', 'office'] },
  { to: '/projects', label: 'פרויקטים', icon: 'projects' },
  { to: '/products', label: 'מחירון', icon: 'tag', roles: ['admin', 'office'] },
  { to: '/finance', label: 'כספים', icon: 'money', roles: ['admin', 'office'] },
  { to: '/users', label: 'משתמשים', icon: 'users', roles: ['admin'] },
  { to: '/settings', label: 'הגדרות', icon: 'settings', roles: ['admin'] },
  { to: '/audit', label: 'יומן פעילות', icon: 'log', roles: ['admin'] },
];

/** שומר כניסה: מחייב התחברות, תפקיד מתאים, והחלפת סיסמה/הפעלת אימות דו-שלבי לפני כל עבודה */
export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />;
  if ((user.must_change_password || user.mfa_required) && location.pathname !== '/profile') return <Navigate to="/profile" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Outlet />;
}

export function LegalLinks({ className = '' }: { className?: string }) {
  return (
    <nav aria-label="מידע משפטי" className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${className}`}>
      <Link to="/privacy" className="hover:underline">מדיניות פרטיות</Link>
      <Link to="/accessibility" className="hover:underline">הצהרת נגישות</Link>
      <Link to="/privacy#cookies" className="hover:underline">עוגיות</Link>
    </nav>
  );
}

export function Layout() {
  const { user, logout, hasRole } = useAuth();
  const [quickOpen, setQuickOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  if (!user) return null;
  const gated = user.must_change_password || user.mfa_required;
  const items = gated ? [] : NAV.filter((n) => !n.roles || n.roles.includes(user.role));

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
      isActive ? 'bg-white/10 text-white ring-1 ring-inset ring-gold-400/40' : 'text-brand-100 hover:bg-white/5 hover:text-white'
    }`;

  const doLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = user.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('');

  return (
    <div className="min-h-screen bg-canvas lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:right-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-gold-400 focus:px-4 focus:py-2 focus:font-semibold focus:text-brand-950">
        דלג לתוכן הראשי
      </a>

      <aside
        id="sidebar"
        aria-label="ניווט ראשי"
        className={`no-print fixed inset-y-0 right-0 z-40 flex w-64 flex-col bg-gradient-to-b from-brand-900 to-brand-950 text-white transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${menuOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="flex items-center gap-3 px-5 pb-5 pt-6">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-600 text-brand-950 shadow-luxe"><Icon name="bolt" /></span>
          <div className="min-w-0">
            <p className="truncate font-semibold leading-tight">שמואל נייהוז</p>
            <p className="text-xs text-gold-200">חשמלאי מוסמך · CRM</p>
          </div>
          <button className="mr-auto grid h-9 w-9 place-items-center rounded-lg text-white hover:bg-white/10 lg:hidden" onClick={() => setMenuOpen(false)} aria-label="סגירת התפריט">
            <Icon name="close" />
          </button>
        </div>
        <div className="mx-5 h-px bg-gradient-to-l from-transparent via-gold-400/50 to-transparent" aria-hidden />
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {items.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={linkClass}>
              {({ isActive }) => (
                <>
                  <Icon name={n.icon} className={`h-5 w-5 ${isActive ? 'text-gold-300' : 'text-brand-300 group-hover:text-gold-200'}`} />
                  {n.label}
                </>
              )}
            </NavLink>
          ))}
          {gated && <p className="px-3 text-sm text-brand-100">השלימו את הגדרות האבטחה בעמוד הפרופיל כדי להמשיך.</p>}
        </nav>
        {/* תמונת מותג משתלבת. דקורטיבית (השם כבר מופיע למעלה), ולכן alt ריק. מוסתרת במסכים נמוכים */}
        <div className="hidden px-4 pb-3 [@media(min-height:720px)]:block" aria-hidden>
          <div className="relative overflow-hidden rounded-xl ring-1 ring-gold-400/40 shadow-luxe">
            <img src="/sidebar-panel.jpg" alt="" width={640} height={357} loading="lazy" decoding="async" className="block h-auto w-full" />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-brand-950/70 via-transparent to-brand-950/10" />
          </div>
        </div>
        <div className="border-t border-white/10 p-4">
          <LegalLinks className="text-brand-100" />
        </div>
      </aside>
      {menuOpen && <button type="button" tabIndex={-1} aria-label="סגירת התפריט" className="no-print fixed inset-0 z-30 bg-brand-950/40 lg:hidden" onClick={() => setMenuOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-20 flex items-center gap-3 border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
          <button className="btn-ghost h-10 w-10 !px-0 lg:hidden" onClick={() => setMenuOpen(true)} aria-label="פתיחת התפריט" aria-expanded={menuOpen} aria-controls="sidebar">
            <Icon name="menu" />
          </button>
          {hasRole('admin', 'office') && !gated && (
            <button className="btn-gold whitespace-nowrap" onClick={() => setQuickOpen(true)}>
              <Icon name="plus" className="h-4 w-4" /> פנייה חדשה
            </button>
          )}
          <div className="flex-1" />
          <Link to="/profile" className="flex items-center gap-2.5 rounded-xl px-2 py-1 hover:bg-slate-100">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800" aria-hidden>{initials}</span>
            <span className="hidden text-right leading-tight sm:block">
              <span className="block text-sm font-medium text-slate-800">{user.full_name}</span>
              <span className="block text-xs text-slate-600">{user.role_label}</span>
            </span>
            <span className="sr-only sm:hidden">הפרופיל שלי</span>
          </Link>
          <button className="btn-ghost btn-sm" onClick={doLogout}>
            <Icon name="logout" className="h-4 w-4" /> יציאה
          </button>
        </header>

        {gated && (
          <div className="no-print border-b border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 sm:px-6" role="status">
            {user.must_change_password ? 'יש להחליף את הסיסמה הראשונית לפני תחילת העבודה.' : 'למנהלים נדרש אימות דו-שלבי. הפעילו אותו כאן כדי להמשיך.'}
          </div>
        )}

        <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl flex-1 animate-fade-up p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
        <footer className="no-print border-t border-slate-200 bg-white px-6 py-3 text-slate-600 lg:hidden">
          <LegalLinks />
        </footer>
      </div>
      <QuickLeadModal open={quickOpen} onClose={() => setQuickOpen(false)} />
    </div>
  );
}
