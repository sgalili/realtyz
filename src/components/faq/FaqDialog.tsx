import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate, useSearchParams } from '@/lib/router-compat';
import { CircleHelp } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';
import { FAQ_TOPICS, MEMBER_FAQ_TOPICS, faqPresentation, faqRoleFor, memberFaqsFor, type FaqItem, type MemberFaqItem } from '@/components/faq/faqData';
import { useBrokersOnly } from '@/hooks/usePlatformMode';
import { useWorkspace } from '@/hooks/useWorkspace';

/** Global event any entry point (intro slides, help menu, footer) dispatches to open the FAQ. */
export const FAQ_OPEN_EVENT = 'toraf-open-faq';

export function openFaq() {
  window.dispatchEvent(new Event(FAQ_OPEN_EVENT));
}

export function FaqAccordion({ items, prefix }: { items: { q: string; a: string }[]; prefix: string }) {
  return (
    <Accordion type="single" collapsible className="w-full">
      {items.map((item, i) => (
        <AccordionItem key={`${prefix}-${i}`} value={`${prefix}-${i}`}>
          <AccordionTrigger className="text-right text-[17px] font-semibold leading-snug focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0">
            {item.q}
          </AccordionTrigger>
          <AccordionContent className="text-[16px] leading-relaxed text-foreground/80">
            {item.a}
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}

/**
 * Questions split into topic tabs (general, payments, WhatsApp, social networks, clients and properties, account).
 * "מה זה TORAFF" opens the general tab, unless the page already has its own card for it (`hideAbout`).
 * A list without topics stays one accordion.
 */
export function FaqTopicList({ items, prefix, hideAbout = false }: { items: FaqItem[]; prefix: string; hideAbout?: boolean }) {
  const [topic, setTopic] = useState<string>(FAQ_TOPICS[0].id);
  if (!items.some((i) => i.topic)) return <FaqAccordion items={items} prefix={prefix} />;
  const of = (id: string) => items.filter((i) => i.topic === id || (id === 'start' && !hideAbout && i.topic === 'about'))
    .sort((a, b) => Number(b.topic === 'about') - Number(a.topic === 'about'));
  return (
    <Tabs value={topic} onValueChange={setTopic} dir="rtl">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 border-0 bg-transparent p-0 shadow-none">
        {FAQ_TOPICS.map((t) => (
          <TabsTrigger key={t.id} value={t.id} className="h-9 rounded-full border border-border px-3.5 text-[15px] font-semibold text-foreground data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-none">
            {t.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {FAQ_TOPICS.map((t) => (
        <TabsContent key={t.id} value={t.id} className="mt-2"><FaqAccordion items={of(t.id)} prefix={`${prefix}-${t.id}`} /></TabsContent>
      ))}
    </Tabs>
  );
}

export function useRoleFaqs() {
  const { user } = useAuth();
  const { roles, loading } = useUserRole();
  const brokersOnly = useBrokersOnly();
  const roleKey = !brokersOnly && user && !loading ? faqRoleFor(roles) : null;
  return faqPresentation(brokersOnly, roleKey);
}

/** Registered brokers: help, support and troubleshooting by topic, without visitor questions. */
export function MemberFaqList({ items, prefix }: { items: MemberFaqItem[]; prefix: string }) {
  const [topic, setTopic] = useState<string>(MEMBER_FAQ_TOPICS[0].id);
  const topics = MEMBER_FAQ_TOPICS.filter(t => items.some(i => i.topic === t.id));
  return (
    <Tabs value={topic} onValueChange={setTopic} dir="rtl">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 border-0 bg-transparent p-0 shadow-none">
        {topics.map(t => <TabsTrigger key={t.id} value={t.id} className="h-9 rounded-full border border-border px-3.5 text-[15px] font-semibold text-foreground data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{t.label}</TabsTrigger>)}
      </TabsList>
      {topics.map(t => <TabsContent key={t.id} value={t.id} className="mt-2"><FaqAccordion items={items.filter(i => i.topic === t.id)} prefix={`${prefix}-${t.id}`} /></TabsContent>)}
    </Tabs>
  );
}

/** The registered user's FAQ, or null for a visitor (and for the full marketplace mode, which keeps its role tabs). */
export function useMemberFaqs(): MemberFaqItem[] | null {
  const { user } = useAuth();
  const { activeWorkspaceId } = useWorkspace();
  const brokersOnly = useBrokersOnly();
  // Working in another broker's workspace (a team member): owner only questions (wallet, connecting, team) are hidden.
  return brokersOnly && user ? memberFaqsFor(!!activeWorkspaceId && activeWorkspaceId !== user.id) : null;
}

/** Standalone FAQ content for the /faq page. */
export function FaqContent() {
  const memberFaqs = useMemberFaqs();
  const { roleLabel, roleFaqs, generalFaqs } = useRoleFaqs();
  const [params, setParams] = useSearchParams();
  const [heroTabsHost, setHeroTabsHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHeroTabsHost(document.getElementById('faq-hero-tabs'));
  }, []);
  const tab = roleFaqs && params.get('tab') === 'role' ? 'role' : 'general';
  const setTab = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('tab', value);
    setParams(next, { replace: true });
  };

  if (memberFaqs) return <div dir="rtl"><MemberFaqList items={memberFaqs} prefix="m" /></div>;
  return <div dir="rtl">
    {roleFaqs ? <Tabs value={tab} onValueChange={setTab} dir="rtl">
      {heroTabsHost && createPortal(
        <TabsList className="grid h-12 w-full grid-cols-2 rounded-lg bg-primary-foreground/15 text-primary-foreground">
          <TabsTrigger value="general" className="text-base text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-0 data-[state=active]:bg-muted-foreground data-[state=active]:text-primary">שאלות כלליות</TabsTrigger>
          <TabsTrigger value="role" className="text-base text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-0 data-[state=active]:bg-muted-foreground data-[state=active]:text-primary">{roleLabel}</TabsTrigger>
        </TabsList>,
        heroTabsHost,
      )}
      <TabsContent value="general"><FaqTopicList items={generalFaqs} prefix="g" /></TabsContent>
      <TabsContent value="role"><FaqAccordion items={roleFaqs} prefix="r" /></TabsContent>
    </Tabs> : <FaqTopicList items={generalFaqs} prefix="g" />}
  </div>;
}

export function FaqDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { roleLabel, roleFaqs, generalFaqs } = useRoleFaqs();
  const memberFaqs = useMemberFaqs();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        dir="rtl"
        className="flex max-h-[90dvh] max-w-2xl flex-col gap-3 p-5 sm:p-7 [&>button]:focus-visible:ring-0"
        aria-label="שאלות ותשובות"
      >
        <div className="flex items-center gap-2">
          <CircleHelp className="h-6 w-6 shrink-0 text-primary" aria-hidden />
          <DialogTitle className="text-2xl font-extrabold">שאלות ותשובות</DialogTitle>
        </div>
        <DialogDescription className="text-[16px] leading-relaxed">
          כל מה שרציתם לדעת על TORAFF{roleFaqs ? ', כולל שאלות שמותאמות במיוחד אליכם' : ''}.
        </DialogDescription>

        {memberFaqs ? <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1"><MemberFaqList items={memberFaqs} prefix="dm" /></div> : roleFaqs ? (
          <Tabs defaultValue="general" dir="rtl" className="flex min-h-0 flex-1 flex-col">
            <TabsList className="grid w-full shrink-0 grid-cols-2">
              <TabsTrigger value="general" className="text-[15px] focus-visible:ring-0">שאלות כלליות</TabsTrigger>
              <TabsTrigger value="role" className="text-[15px] focus-visible:ring-0">{roleLabel}</TabsTrigger>
            </TabsList>
            <TabsContent value="general" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
              <FaqTopicList items={generalFaqs} prefix="g" />
            </TabsContent>
            <TabsContent value="role" className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
              <FaqAccordion items={roleFaqs} prefix="r" />
            </TabsContent>
          </Tabs>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
            <FaqTopicList items={generalFaqs} prefix="g" />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Mounted once in the app layout; openFaq() anywhere navigates to the standalone /faq page. */
export function FaqHost() {
  const navigate = useNavigate();
  useEffect(() => {
    const handler = () => navigate('/faq');
    window.addEventListener(FAQ_OPEN_EVENT, handler);
    return () => window.removeEventListener(FAQ_OPEN_EVENT, handler);
  }, [navigate]);
  return null;
}
