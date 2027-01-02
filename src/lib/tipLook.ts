import { Bell, Gift, HelpCircle, Home, Lightbulb, Megaphone, MessageCircle, MessagesSquare, Sparkles, UserRound, Wallet, type LucideIcon, GraduationCap } from 'lucide-react';
import { HandSignature } from '@/components/icons/HandSignature';

type Look = { icon: LucideIcon; color: string; words: string[] };

/** Each tip's small icon and colour follow the page it opens; its keyword is the first of that page's words found in the sentence. */
const LOOKS: { match: (path: string) => boolean; look: Look }[] = [
  { match: p => p.includes('wa=personal') || p.includes('channel=whatsapp'), look: { icon: MessageCircle, color: '#16a34a', words: ['הוואטסאפ האישי', 'ניטור קבוצות וואטסאפ', 'ניטור קבוצות', 'וואטסאפ'] } },
  { match: p => p.startsWith('/campaigns'), look: { icon: Megaphone, color: '#ea580c', words: ['קבוצות הפייסבוק', 'קמפיינים', 'קמפיין', 'מפרסמים'] } },
  { match: p => p.startsWith('/properties') || p.startsWith('/my-ads'), look: { icon: Home, color: '#16a34a', words: ['הנכסים', 'נכסים', 'נכס'] } },
  { match: p => p.startsWith('/inbox'), look: { icon: MessagesSquare, color: '#2563eb', words: ['ללקוחות', 'לקוחות', 'שיחות'] } },
  { match: p => p.startsWith('/signatures'), look: { icon: HandSignature as unknown as LucideIcon, color: '#f97316', words: ['חתימות דיגיטליות', 'הסכמי תיווך', 'חתימה דיגיטלית', 'חתימה'] } },
  { match: p => p.startsWith('/referral') || p.startsWith('/invite'), look: { icon: Gift, color: '#ff5fa8', words: ['הזמינו', 'מתווכים חברים', 'חברים'] } },
  { match: p => p.startsWith('/wallet'), look: { icon: Wallet, color: '#16a34a', words: ['קרדיטים', 'ארנק'] } },
  { match: p => p.startsWith('/profile'), look: { icon: UserRound, color: '#06b6c4', words: ['פרופיל'] } },
  { match: p => p.startsWith('/learn') || p.startsWith('/guides'), look: { icon: GraduationCap, color: '#7c3aed', words: ['מרכז הידע', 'מדריכים'] } },
  { match: p => p.startsWith('/faq') || p.startsWith('/what-is'), look: { icon: HelpCircle, color: '#2563eb', words: ['שאלות'] } },
  { match: p => p.startsWith('/auth'), look: { icon: Sparkles, color: '#16a34a', words: ['נרשמים חינם', 'נרשמים', 'הרשמה'] } },
];

export function tipLook(text: string, path?: string | null): { icon: LucideIcon; color: string; keyword: string | null } {
  // A sentence about signing always carries the signature pen, whatever page it opens.
  const signing = /חתימ|הסכמי תיווך/.test(text) ? LOOKS.find(l => l.match('/signatures'))?.look : undefined;
  // Tours, tasks and call summaries carry the purple tasks bell.
  const tasks = !signing && /משימ|סיור|מטל|תזכור/.test(text) ? { icon: Bell, color: 'hsl(268 78% 56%)', words: ['משימות', 'סיורים', 'מטלות'] } : undefined;
  if (tasks) return { icon: tasks.icon, color: tasks.color, keyword: null };
  const found = signing ?? (path ? LOOKS.find(l => l.match(path))?.look : undefined);
  const look = found ?? { icon: Lightbulb, color: '#d97706', words: [] };
  return { icon: look.icon, color: look.color, keyword: path || signing ? look.words.find(w => text.includes(w)) ?? null : null };
}
