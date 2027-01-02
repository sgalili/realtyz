// Free calculators for brokers and their clients (public pages under /tools).
// Pure math only, so the same numbers render on the server (for search engines) and in the browser.

export const VAT_RATE = 0.18;

/** Purchase tax brackets, frozen by the budget law until January 2028 (Israel Tax Authority). */
export const SINGLE_HOME_BRACKETS: Array<[upTo: number, rate: number]> = [
  [1_978_745, 0],
  [2_347_040, 0.035],
  [6_055_070, 0.05],
  [20_183_565, 0.08],
  [Infinity, 0.1],
];
export const ADDITIONAL_HOME_BRACKETS: Array<[upTo: number, rate: number]> = [
  [6_055_070, 0.08],
  [Infinity, 0.1],
];

export function purchaseTax(price: number, singleHome: boolean) {
  const brackets = singleHome ? SINGLE_HOME_BRACKETS : ADDITIONAL_HOME_BRACKETS;
  let from = 0;
  let total = 0;
  const rows: Array<{ from: number; to: number; rate: number; tax: number }> = [];
  for (const [upTo, rate] of brackets) {
    if (price <= from) break;
    const part = Math.min(price, upTo) - from;
    const tax = part * rate;
    rows.push({ from, to: Math.min(price, upTo), rate, tax });
    total += tax;
    from = upTo;
  }
  return { total: Math.round(total), rows };
}

export function brokerCommission(base: number, percent: number, bothSides: boolean) {
  const perSide = base * (percent / 100);
  const beforeVat = perSide * (bothSides ? 2 : 1);
  const vat = beforeVat * VAT_RATE;
  return { perSide: Math.round(perSide), beforeVat: Math.round(beforeVat), vat: Math.round(vat), total: Math.round(beforeVat + vat) };
}

/** Spitzer (equal monthly payments). */
export function mortgagePayment(amount: number, annualRatePercent: number, years: number) {
  const n = Math.max(1, Math.round(years * 12));
  const r = annualRatePercent / 100 / 12;
  const monthly = r === 0 ? amount / n : (amount * r) / (1 - Math.pow(1 + r, -n));
  const totalPaid = monthly * n;
  return { monthly: Math.round(monthly), totalPaid: Math.round(totalPaid), interest: Math.round(totalPaid - amount) };
}

export const shekel = (n: number) => `₪${Math.round(n).toLocaleString('en-US')}`;

export type ToolSlug = 'commission' | 'purchase-tax' | 'mortgage';
export type ToolPage = { slug: ToolSlug; name: string; title: string; description: string; intro: string; faqs: Array<{ q: string; a: string }> };

export const TOOL_PAGES: ToolPage[] = [
  {
    slug: 'commission',
    name: 'מחשבון עמלת תיווך',
    title: 'מחשבון עמלת תיווך 2027: כמה עמלה משלמים למתווך כולל מע״מ | טוראף',
    description: 'מחשבון עמלת תיווך חינם: מכירה או השכרה, אחוז העמלה, צד אחד או שני הצדדים, כולל מע״מ 18%. מחשבון של טוראף TORAFF למתווכי נדל״ן.',
    intro: 'כמה עמלה מקבל המתווך בעסקה? מזינים את מחיר הנכס ואת אחוז העמלה, ומקבלים את הסכום לפני מע״מ ואחריו.',
    faqs: [
      { q: 'כמה עמלת תיווך מקובלת במכירת דירה?', a: 'בדרך כלל 1% עד 2% מהמחיר, מכל צד, בתוספת מע״מ. הסכום נקבע בהסכם בין המתווך ללקוח.' },
      { q: 'כמה עמלת תיווך משלמים בהשכרה?', a: 'המקובל הוא שכר דירה של חודש אחד, בתוספת מע״מ. כאן מזינים את שכר הדירה החודשי, ואחוז עמלה של 100%.' },
      { q: 'האם עמלת תיווך כוללת מע״מ?', a: 'לא. מתווך שהוא עוסק מורשה מוסיף מע״מ של 18% לעמלה. המחשבון מציג את שני הסכומים.' },
      { q: 'מתי המתווך זכאי לעמלה?', a: 'לפי חוק המתווכים, כשיש הזמנה בכתב חתומה על ידי הלקוח, והמתווך היה הגורם היעיל שהביא לעסקה.' },
    ],
  },
  {
    slug: 'purchase-tax',
    name: 'מחשבון מס רכישה',
    title: 'מחשבון מס רכישה 2027: דירה יחידה ודירה נוספת, לפי המדרגות המעודכנות | טוראף',
    description: 'מחשבון מס רכישה חינם לפי מדרגות רשות המסים: דירה יחידה פטורה עד ₪1,978,745. חישוב לפי מדרגות, דירה יחידה או נוספת.',
    intro: 'כמה מס רכישה ישלם הקונה? מזינים את מחיר הדירה ובוחרים דירה יחידה או נוספת. החישוב לפי המדרגות, כל מדרגה על החלק שבתוכה.',
    faqs: [
      { q: 'עד איזה סכום דירה יחידה פטורה ממס רכישה?', a: 'עד ₪1,978,745. המדרגות הוקפאו בחוק התקציב, ולא יעודכנו עד ינואר 2028.' },
      { q: 'כמה מס רכישה משלמים על דירה נוספת?', a: '8% מהשקל הראשון עד ₪6,055,070, ועל החלק שמעל משלמים 10%. השיעורים נקבעו בהוראת שעה, ולכן כדאי לוודא שהם בתוקף ביום העסקה.' },
      { q: 'מתי משלמים את מס הרכישה?', a: 'תוך 60 יום מיום העסקה, לאחר הגשת הצהרה לרשות המסים. בדרך כלל עורך הדין מטפל בזה.' },
      { q: 'האם החישוב מחייב?', a: 'לא. זה חישוב להערכה בלבד. הסכום הסופי נקבע על ידי רשות המסים, ויש הקלות לעולים, לנכים ועוד. כדאי לבדוק גם בסימולטור של רשות המסים.' },
    ],
  },
  {
    slug: 'mortgage',
    name: 'מחשבון משכנתא',
    title: 'מחשבון משכנתא: החזר חודשי וסך הריבית | טוראף',
    description: 'מחשבון משכנתא חינם: סכום ההלוואה, ריבית ותקופה, ומקבלים החזר חודשי וסך ריבית בשיטת שפיצר. מחשבון של טוראף TORAFF.',
    intro: 'כמה יהיה ההחזר החודשי? מזינים את סכום המשכנתא, הריבית השנתית ומספר השנים. החישוב בשיטת שפיצר, עם החזר קבוע בכל חודש.',
    faqs: [
      { q: 'מה זה לוח שפיצר?', a: 'שיטת החזר שבה התשלום החודשי קבוע לאורך כל התקופה. בהתחלה רוב התשלום הוא ריבית, ובהמשך רובו קרן.' },
      { q: 'כמה אפשר לקחת משכנתא?', a: 'לדירה יחידה עד 75% ממחיר הדירה, לדירה נוספת עד 50%. ההחזר החודשי לא יעלה על שליש מההכנסה הפנויה, לפי הנחיות בנק ישראל.' },
      { q: 'האם המחשבון כולל הצמדה למדד?', a: 'לא. זה חישוב בריבית קבועה לא צמודה. משכנתא אמיתית מורכבת מכמה מסלולים, וכדאי להתייעץ עם יועץ משכנתאות.' },
    ],
  },
];

export const toolBySlug = (slug: string) => TOOL_PAGES.find(t => t.slug === slug) ?? null;
export const toolPath = (t: ToolPage) => `/tools/${t.slug}`;
