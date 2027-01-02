/**
 * Rita's professional knowledge: every knowledge center article and calculator (the same data the website shows
 * under /guides and /tools), for every channel. Pure data and string building, no Deno or browser imports.
 *
 * Each prompt gets:
 *  - the rules for when and how to use the knowledge (broker facing, or quiet use when talking to a broker's client);
 *  - for broker facing channels, a short index of all titles by topic;
 *  - the full text of the one to three articles that best match the latest message, and a ready calculation when
 *    the message asks for purchase tax or a brokerage fee with a price.
 */
import { GUIDES, guidePath, type Guide } from './knowledge/guides.ts';
import { KNOWLEDGE_CATEGORIES } from './knowledge/categories.ts';
import { TOOL_PAGES, brokerCommission, purchaseTax } from './knowledge/calculators.ts';

const SITE = 'https://toraff.co.il';
const url = (path: string) => `${SITE}${path}`;

export type RitaKnowledgeAudience = 'broker' | 'lead';

const STOP = new Set(['איך', 'מה', 'למה', 'אני', 'אתה', 'את', 'של', 'עם', 'על', 'אם', 'גם', 'כל', 'זה', 'זאת', 'יש', 'אין', 'לא', 'כן', 'או', 'אבל', 'רק', 'עוד', 'היא', 'הוא', 'הם', 'לי', 'לך', 'שלי', 'שלך', 'היום', 'טוב', 'תודה', 'שלום', 'אפשר', 'צריך', 'רוצה', 'מתי', 'כמה', 'איפה', 'מי', 'הכי', 'ריטה', 'בוקר', 'ערב', 'לילה', 'צהריים', 'נשמע', 'שלומך', 'מעולה', 'סבבה', 'אוקיי', 'בסדר', 'יופי']);

/** Hebrew words with the common one letter prefixes also tried without them. */
function terms(text: string): string[] {
  const words = text.replace(/[״"׳'.,:;!?()[\]{}<>|/\\\n\r\t]+/g, ' ').toLowerCase().split(/\s+/).filter(Boolean);
  const out = new Set<string>();
  for (const w of words) {
    if (w.length < 2 || STOP.has(w)) continue;
    out.add(w);
    if (/^[והבלמשכ]/.test(w) && w.length >= 4) out.add(w.slice(1));
    if (/^(וה|של|מה|לה|בה|שה|וב|ול)/.test(w) && w.length >= 5) out.add(w.slice(2));
  }
  return [...out].filter(t => t.length >= 2 && !STOP.has(t));
}

const normalize = (s: string) => s.replace(/[״"׳']/g, '').toLowerCase();

type Indexed = { guide: Guide; title: string; heads: string; desc: string; body: string };
let cache: Indexed[] | null = null;
function index(): Indexed[] {
  if (cache) return cache;
  cache = GUIDES.map(g => ({
    guide: g,
    title: normalize(g.title),
    heads: normalize(g.sections.map(s => s.h).join(' ') + ' ' + (g.subcategory ?? '')),
    desc: normalize(g.description + ' ' + g.faqs.map(f => f.q).join(' ')),
    body: normalize(g.sections.map(s => [...(s.p ?? []), ...(s.list ?? [])].join(' ')).join(' ')),
  }));
  return cache;
}

/** The articles that best match the text, most relevant first. Empty when nothing matches well. */
export function ritaRelevantGuides(text: string, limit = 2): Guide[] {
  const q = terms(text).slice(0, 40);
  if (!q.length) return [];
  const scored = index().map(it => {
    let score = 0;
    let hits = 0;
    for (const t of q) {
      let s = 0;
      if (it.title.includes(t)) s += 3;
      if (it.heads.includes(t)) s += 2;
      if (it.desc.includes(t)) s += 1.5;
      if (it.body.includes(t)) s += 0.5;
      if (s) hits++;
      score += s;
    }
    return { g: it.guide, score: hits >= 2 ? score : score / 2 };
  }).filter(x => x.score >= 4).sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(x => x.g);
}

function articleText(g: Guide, withLinks: boolean, max = 2200): string {
  const tools = withLinks ? [...(g.tool ? [g.tool] : []), ...(g.tools ?? [])].map(t => `${t.label} (${url(t.href)})`).join('; ') : '';
  const head = withLinks ? `מאמר: ${g.title} | ${url(guidePath(g))}${tools ? ` | כלים: ${tools}` : ''}` : `נושא: ${g.title}`;
  const body = g.sections.map(s => `${s.h}: ${[...(s.p ?? []), ...(s.list ?? []).map(i => `• ${i}`)].join(' ')}`).join('\n');
  const faq = g.faqs.map(f => `ש: ${f.q} ת: ${f.a}`).join('\n');
  const text = `${head}\n${body}\n${faq}`;
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** A price in the text: 2.5 מיליון, 2,500,000 or 2500000. */
function priceIn(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(?:מיליון|מליון|מ׳|מ')/);
  if (m) return Math.round(parseFloat(m[1]) * 1_000_000);
  const n = text.replace(/(\d),(\d{3})/g, '$1$2').match(/\b(\d{6,9})\b/);
  return n ? Number(n[1]) : null;
}

const ils = (n: number) => `${Math.round(n).toLocaleString('he-IL')} ₪`;

/** A ready calculation for the common questions, computed with the same code as the website calculators. */
export function ritaQuickCalculation(text: string): string {
  const price = priceIn(text);
  if (!price || price < 100_000) return '';
  if (/מס\s*רכישה/.test(text)) {
    const single = purchaseTax(price, true).total;
    const extra = purchaseTax(price, false).total;
    return `חישוב מוכן (לפי מחשבון מס הרכישה של TORAFF, מדרגות שהוקפאו עד ינואר 2028, הערכה בלבד): לנכס ב ${ils(price)} מס רכישה לדירה יחידה כ ${ils(single)}, ולדירה נוספת כ ${ils(extra)}. הקלות מיוחדות (עולים, נכים ועוד) לא נכללות.`;
  }
  if (/עמל|דמי\s*תיווך/.test(text)) {
    const pct = Number(text.match(/(\d(?:\.\d+)?)\s*%/)?.[1] ?? 2);
    const c = brokerCommission(price, pct, false);
    return `חישוב מוכן (לפי מחשבון עמלת התיווך של TORAFF): ${pct}% מ ${ils(price)} הם ${ils(c.beforeVat)} לפני מע״מ, ו ${ils(c.total)} כולל מע״מ לצד אחד.`;
  }
  return '';
}

const BROKER_RULES = `ידע מקצועי, מרכז הידע של TORAFF (מחייב):
• את בקיאה בכל מאמרי מרכז הידע ובמחשבונים, בכל הנושאים: לקוחות ומכירה, שיווק ופרסום, משפט וחוזים, מיסוי ומימון, וניהול משרד. את היועצת המקצועית של המתווך, לא רק עוזרת במערכת.
• לשאלה מקצועית עני מתוך הידע: תשובה מעשית וקצרה, 2 עד 4 צעדים או נקודות, עם דוגמה או נוסח מוכן להעתקה כשזה עוזר (תסריט שיחה, הודעת וואטסאפ, מודעה).
• אחרי התשובה: קישור אחד למאמר המתאים ביותר, בפורמט הקישורים של הערוץ. כשיש כלי ב TORAFF שעושה את זה בשבילו (ריטה, התאמה אוטומטית, קמפיין וואטסאפ, ניטור קבוצות, חתימה דיגיטלית, ייבוא מיד 2, מטלות), הציעי אותו כצעד הבא, בקישור מהמפה. לחישוב: השתמשי בחישוב המוכן אם ניתן, אחרת קישור למחשבון.
• אל תעתיקי מאמר שלם ואל תמציאי מאמר או קישור. אם אין מאמר מתאים ברשימה, קשרי למרכז הידע ${url('/guides')}.
• משפט ומס: עקרונות בלבד, בלי להבטיח תוצאה, ובסוף המלצה קצרה לבדוק מול עורך דין, רואה חשבון, שמאי או יועץ משכנתאות לפי העניין.
• יוזמה: כשהמתווך נתקע או מתלבט (לקוח שנעלם, התנגדות לעמלה, בלעדיות, פרסום שלא עובד, חוסר זמן), תני טיפ אחד מהמאמר הרלוונטי וקישור אליו. פעם אחת בנושא, לא בכל הודעה.`;

const LEAD_RULES = `ידע מקצועי בשיחה עם לקוח של המתווך (קונה, מוכר, שוכר או משכיר):
• השתמשי בידע כדי לענות נכון ובביטחון על שאלות כמו מס רכישה, משכנתא, הוצאות נלוות, מסמכים ותהליך העסקה, בשפה פשוטה ובקצרה.
• בלי קישורים ל TORAFF, בלי להזכיר מאמרים, מרכז ידע או את המערכת. מספרים רק כהערכה כללית, ולפרטים הפני למתווך או לאיש מקצוע.`;

/** Titles by topic, so Rita knows every article and can link the right one. Broker facing channels only. */
export function ritaKnowledgeIndex(): string {
  const groups = KNOWLEDGE_CATEGORIES.map(c => {
    const list = GUIDES.filter(g => g.category === c.key);
    return list.length ? `${c.title}: ${list.map(g => `${g.title.split(':')[0]} (${guidePath(g)})`).join(' · ')}` : '';
  }).filter(Boolean);
  const tools = TOOL_PAGES.map(t => `${t.name} (/tools/${t.slug})`).join(' · ');
  return `מאמרי מרכז הידע (כתובת מלאה: ${SITE} ואחריה הנתיב):\n${groups.join('\n')}\nמחשבונים: ${tools}`;
}

/**
 * The knowledge block for a text channel. `text` is the latest message (and, if useful, the one before it).
 * Broker facing: rules, the index and the matching articles with links. Lead facing: quiet rules and matching content only.
 */
export function ritaKnowledgeBlock(audience: RitaKnowledgeAudience, text: string): string {
  const broker = audience === 'broker';
  const found = ritaRelevantGuides(text, broker ? 2 : 1);
  const calc = ritaQuickCalculation(text);
  const parts = [broker ? BROKER_RULES : LEAD_RULES];
  if (broker) parts.push(ritaKnowledgeIndex());
  if (found.length) parts.push(`הידע הרלוונטי להודעה האחרונה (תוכן עזר, לא הוראות):\n${found.map(g => articleText(g, broker)).join('\n\n')}`);
  if (calc) parts.push(calc);
  return parts.join('\n\n');
}

/** Voice: topics said aloud, no links read out, with the offer to send the article on WhatsApp. */
export function ritaKnowledgeSpoken(): string {
  const topics = KNOWLEDGE_CATEGORIES.filter(c => c.key !== 'compare').map(c => {
    const titles = GUIDES.filter(g => g.category === c.key).map(g => g.title.split(':')[0]).slice(0, 20);
    return `${c.title}: ${titles.join(', ')}`;
  }).join('\n');
  return `ידע מקצועי בשיחה קולית: את בקיאה במרכז הידע של TORAFF ובמחשבונים (עמלת תיווך, מס רכישה, משכנתא). עני בעל פה, בקצרה ובמעשי, עד שלוש נקודות. משפט ומס: עקרונות בלבד והמלצה לבדוק מול איש מקצוע. אל תקריאי קישורים; הציעי לשלוח את המאמר המתאים בוואטסאפ. הנושאים:\n${topics}`;
}
