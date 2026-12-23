import { useEffect, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useLocation, useNavigate } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { WhatsAppIcon } from '@/components/properties/WhatsAppIcon';
import { usePersonalWhatsAppSetup } from '@/components/profile/PersonalWhatsAppSubscriptionCard';
import { usePublicWorkspace } from '@/components/demo/PublicWorkspaceProvider';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { useAppMode } from '@/hooks/useAppMode';
import { useExplainerGender } from '@/hooks/useExplainerGender';
import { usePersonalWaTrialDays } from '@/hooks/usePersonalWaTrialDays';
import { genderText } from '@/lib/explainerText';
import { openTutorial } from '@/lib/tutorials';
import { personalWaExplainer } from '@/lib/personalWaExplainer';
import {
  EMPTY_NUDGE_MEMORY, PERSONAL_WA_CONNECT_URL, nudgeCopies, nudgeFocusBlocked, nudgeOffer, nudgePlacementForPath, parseNudgeMemory,
  personalWaNudgeDecision, pickNudgeVariant, recordNudgeDismissal, type PersonalWaNudgeMemory, type PersonalWaNudgePlacement,
} from '@/lib/personalWaNudgePolicy';

const EVENT = 'toraff:personal-wa-nudge';
const memoryKey = (uid: string) => `toraff-wa-nudge:v1:${uid}`;
const sessionKey = (uid: string) => `toraff-wa-nudge:session:${uid}`;
const TEST_KEY = 'toraff-wa-nudge:test';

/** A strong contextual moment (for example right after importing properties): the promo may show on this screen. */
export const requestPersonalWaNudge = (placement: PersonalWaNudgePlacement) => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: placement }));
};

const readLocal = (key: string) => { try { return window.localStorage.getItem(key); } catch { return null; } };
const readSession = (key: string) => { try { return window.sessionStorage.getItem(key); } catch { return null; } };
const writeLocal = (key: string, value: string) => { try { window.localStorage.setItem(key, value); } catch { /* storage blocked */ } };
const writeSession = (key: string, value: string) => { try { window.sessionStorage.setItem(key, value); } catch { /* storage blocked */ } };

/**
 * Inline, dismissible promo for the personal WhatsApp (never a popup). One per session at most, quiet days that grow
 * after each dismissal, and nothing for connected users, active trials or subscriptions (personalWaNudgePolicy).
 * When it does not show, `fallback` (another light nudge) may take its place.
 */
export function PersonalWaNudge({ fallback = null }: { fallback?: ReactNode }) {
  const { user } = useAuth();
  const role = useUserRole();
  const { isPartnerMode } = useAppMode();
  const demo = !!usePublicWorkspace();
  const setup = usePersonalWhatsAppSetup();
  const trialDays = usePersonalWaTrialDays().data ?? 7;
  const gender = useExplainerGender(user?.id);
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const uid = user?.id ?? 'anon';
  const [memory, setMemory] = useState<PersonalWaNudgeMemory>(EMPTY_NUDGE_MEMORY);
  const [sessionPlacement, setSessionPlacement] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [pending, setPending] = useState<{ placement: PersonalWaNudgePlacement; path: string } | null>(null);
  const [variant, setVariant] = useState<{ placement: PersonalWaNudgePlacement; index: number } | null>(null);
  const [closed, setClosed] = useState(false);

  useEffect(() => {
    setMemory(parseNudgeMemory(readLocal(memoryKey(uid))));
    setSessionPlacement(readSession(sessionKey(uid)));
    setVariant(null); setClosed(false);
  }, [uid]);
  useEffect(() => {
    if (new URLSearchParams(search).get('wa-nudge') === 'test') writeSession(TEST_KEY, '1');
    setTesting(readSession(TEST_KEY) === '1');
  }, [search]);
  useEffect(() => {
    const onRequest = (event: Event) => {
      const placement = (event as CustomEvent<PersonalWaNudgePlacement>).detail;
      if (placement) { setPending({ placement, path: window.location.pathname }); setClosed(false); }
    };
    window.addEventListener(EVENT, onRequest);
    return () => window.removeEventListener(EVENT, onRequest);
  }, []);

  const triggered = !!pending && pending.path === pathname;
  const placement = triggered ? pending.placement : nudgePlacementForPath(pathname, search);
  const eligibleRole = !!user && !role.loading && !role.error && !isPartnerMode && !role.isPropertySeekerOnly && !role.isPropertyOwnerOnly && !role.isAffiliateOnly && (role.isTeamMember || role.isDeveloper || role.isSuperAdmin);
  const decision = personalWaNudgeDecision({
    stage: setup.data?.stage, placement, memory, now: Date.now(), sessionPlacement,
    focusBlocked: nudgeFocusBlocked(pathname, search), eligibleRole, demo, superAdmin: role.isSuperAdmin, testing, triggered,
  });
  const show = decision.show && !closed && !!placement;

  // A fresh wording each time it appears, remembered so the next show uses a different one.
  useEffect(() => {
    if (!show || !placement || variant?.placement === placement) return;
    const index = pickNudgeVariant(nudgeCopies(placement).length, memory.lastVariant, Math.random());
    setVariant({ placement, index });
    const next = { ...memory, lastVariant: index };
    setMemory(next);
    writeLocal(memoryKey(uid), JSON.stringify(next));
    if (!testing) { writeSession(sessionKey(uid), placement); setSessionPlacement(placement); }
  }, [show, placement]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the connection state loads, nothing: no flash of the other nudge before this one.
  if (eligibleRole && placement && setup.isPending) return null;
  if (!show || !placement || variant?.placement !== placement) return <>{fallback}</>;
  const copy = nudgeCopies(placement)[variant.index] ?? nudgeCopies(placement)[0];
  const offer = nudgeOffer(setup.data?.stage, trialDays);
  const dismiss = () => {
    const next = recordNudgeDismissal(memory, Date.now());
    setMemory(next); writeLocal(memoryKey(uid), JSON.stringify(next)); setClosed(true); setPending(null);
  };
  const start = () => { setClosed(true); setPending(null); navigate(PERSONAL_WA_CONNECT_URL); };
  return <div className="pt-2">
    <div dir="rtl" role="note" aria-label="הוואטסאפ שלי" data-testid="personal-wa-nudge" className="mx-1 mb-2 flex items-start gap-3 rounded-xl border border-success/25 bg-success/5 p-3 text-right">
      <WhatsAppIcon className="mt-0.5 h-5 w-5 shrink-0 text-success" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{genderText(copy.title, gender)}</p>
        <p className="text-xs text-muted-foreground">{genderText(copy.body, gender)}</p>
        <p className="mt-1 text-xs font-medium text-success">{offer.note}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="success" data-mode="solid" className="h-8" onClick={start}>{offer.cta}</Button>
          <Button type="button" size="sm" variant="ghost" className="h-8" onClick={() => openTutorial(personalWaExplainer(setup.data?.stage, trialDays))}>מה זה נותן?</Button>
        </div>
      </div>
      <Button type="button" variant="ghost" size="icon" className="-m-1 h-7 w-7 shrink-0 text-muted-foreground" aria-label="סגירה" onClick={dismiss}><X className="h-4 w-4" /></Button>
    </div>
  </div>;
}
