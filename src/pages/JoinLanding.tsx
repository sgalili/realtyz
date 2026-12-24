import { useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/hooks/useAuth';
import { Navigate, useNavigate } from '@/lib/router-compat';
import { formatAuthMobile, israeliMobile } from '@/lib/smsSignup';
import { isInvitedVisitor } from '@/lib/demoLinkTracking';
import realtyzLogo from '@/assets/realtyz-logo.webp';

const GREEN = '#29a845';
const BULLETS = ['עונה לכל פנייה בוואטסאפ תוך שניות', 'מפרסמת את הנכסים שלך בעשרות קבוצות', 'מוצאת לך קונים ומוכרים מהקבוצות', 'מייבאת את כל הנכסים שלך מיד2'];
const Tick = () => <svg viewBox="0 0 18 18" className="h-6 w-6 shrink-0" aria-hidden><path d="M1.5 9.8l3.6 3.6 7.4-8.4M7.6 12.4l1 1 7.4-8.4" fill="none" stroke="#53bdeb" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" /></svg>;

type JoinStatus = { status: 'ready'; broker: string } | { status: 'account' | 'new' | 'invalid' };

/**
 * Landing page for group posts (banner C). One field: the broker's mobile. A broker we already created an account
 * for goes to his invitation sign in (WhatsApp code, bound to that account); a member to plain sign in; anyone else
 * to sign up. A signed in visitor, or one who came from his own invitation, skips the page.
 */
export default function JoinLanding() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mobile = israeliMobile.safeParse(phone);
  if (loading) return null;
  if (user) return <Navigate to="/properties" replace />;
  if (typeof window !== 'undefined' && isInvitedVisitor()) return <Navigate to="/auth" replace />;
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mobile.success || busy) return;
    setBusy(true); setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('join_phone_status' as never, { _phone: phone } as never);
      if (rpcError) throw rpcError;
      const res = data as unknown as JoinStatus;
      const p = encodeURIComponent(formatAuthMobile(phone));
      if (res.status === 'ready') navigate(`/auth?broker=${res.broker}&phone=${p}`);
      else if (res.status === 'account') navigate(`/auth?mode=login&phone=${p}`);
      else if (res.status === 'new') navigate(`/auth?mode=signup&phone=${p}`);
      else setError('יש להזין מספר נייד תקין');
    } catch { setError('לא הצלחנו לבדוק כרגע. נסו שוב בעוד רגע.'); }
    finally { setBusy(false); }
  };
  return <div dir="rtl" className="min-h-[100dvh] bg-white px-5 pb-10 pt-6 text-[#0d2440]">
    <div className="mx-auto flex max-w-md flex-col">
      <div className="flex items-center justify-start gap-3">
        <img src={realtyzLogo} alt="TORAFF" className="h-9 w-auto" />
        <span className="h-7 w-px bg-[#d5dae1]" aria-hidden />
        <span className="text-lg font-extrabold">נדל״ן. פשוט. <b style={{ color: '#e60201' }}>מטורף!</b></span>
      </div>
      <h1 className="mt-8 text-4xl font-black leading-tight">העוזרת שכל מתווך חלם עליה. <span style={{ color: GREEN }}>בחינם.</span></h1>
      <p className="mt-3 text-xl font-bold text-[#334155]">אני ריטה ואשמח לעבוד בשבילך 24/7.</p>
      <p className="mt-1 text-lg font-bold text-[#334155]">ההרשמה דקה <span style={{ color: GREEN }}>(אין צורך בכרטיס אשראי)</span></p>
      <ul className="mt-6 space-y-3 rounded-2xl border border-[#eef1f5] bg-white p-5 shadow-[0_12px_32px_rgba(13,36,64,.10)]" style={{ borderTop: '5px solid #25d366' }}>
        {BULLETS.map(b => <li key={b} className="flex items-center gap-3 text-[17px] font-bold"><Tick />{b}</li>)}
      </ul>
      <form onSubmit={go} className="mt-7 space-y-3">
        <label htmlFor="join-phone" className="block text-lg font-bold">מה מספר הנייד שלך?</label>
        <Input id="join-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="05X-XXXXXXX" dir="ltr" className="h-14 text-center text-xl" value={phone} onChange={e => setPhone(formatAuthMobile(e.target.value))} />
        <button type="submit" disabled={!mobile.success || busy} className="h-14 w-full rounded-xl text-xl font-bold text-white disabled:opacity-60" style={{ backgroundColor: GREEN }}>{busy ? 'בודקת...' : 'בואו נתחיל'}</button>
        {error && <p role="alert" className="text-center text-sm text-[#d22b2b]">{error}</p>}
        <p className="text-center text-sm text-[#64748b]">אם כבר יש לך חשבון אצלנו, נזהה אותו ונכניס אותך ישר לנכסים שלך.</p>
      </form>
      <p className="mt-8 text-center text-lg font-extrabold">המתחרים שלך כבר עונים מהר יותר. <span style={{ color: '#d22b2b' }}>ואתה?</span></p>
    </div>
  </div>;
}
