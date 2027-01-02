// The knowledge center: every guide, comparison, article and calculator sorted into a few clear groups.
export type KnowledgeCategoryKey = 'clients' | 'marketing' | 'legal' | 'finance' | 'office' | 'compare';

export const KNOWLEDGE_CATEGORIES: Array<{ key: KnowledgeCategoryKey; title: string; description: string; subcategories: string[] }> = [
  { key: 'clients', title: 'לקוחות ומכירה', description: 'קונים, מוכרים, שוכרים ומשכירים: מהפנייה הראשונה ועד החתימה.', subcategories: ['פניות ושיחות', 'קונים ושוכרים', 'מוכרים ומשכירים', 'משא ומתן וסגירה'] },
  { key: 'marketing', title: 'שיווק ופרסום נכסים', description: 'פרסום ביד 2, וואטסאפ ורשתות, צילום, תוכן ומיתוג אישי.', subcategories: ['פורטלים ויד 2', 'וואטסאפ ורשתות', 'צילום ותוכן', 'מיתוג אישי'] },
  { key: 'legal', title: 'משפט, חוזים ורגולציה', description: 'רישיון, הזמנת תיווך, בלעדיות, זכויות בנכס ומה עושים כשיש מחלוקת.', subcategories: ['רישוי ואתיקה', 'הסכמים וטפסים', 'זכויות ורישום', 'עמלות ומחלוקות'] },
  { key: 'finance', title: 'מיסוי, מימון ושמאות', description: 'מס רכישה ושבח, משכנתאות, הערכת שווי והשקעות נדל״ן.', subcategories: ['מיסים', 'משכנתאות ומימון', 'מחירים ושמאות', 'השקעות'] },
  { key: 'office', title: 'ניהול משרד וטכנולוגיה', description: 'זמן, משימות, מערכות, בינה מלאכותית וצמיחה של המשרד.', subcategories: ['טכנולוגיה ומערכות', 'ניהול זמן ומשימות', 'צמיחת המשרד', 'שיתופי פעולה'] },
  { key: 'compare', title: 'השוואות', description: 'מה עדיף ולמה: השוואות קצרות וברורות.', subcategories: ['השוואות'] },
];
