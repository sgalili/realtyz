/**
 * The demo's group monitoring: two WhatsApp monitors and two Facebook monitors, each with fresh findings,
 * shaped like the real server answers so every screen shows them as it would for a registered broker.
 * Read only: nothing here is saved anywhere.
 */
import { demoPersonas } from './demoIdentities';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const DEMO_INSTANCE = 'demo-instance';

export const DEMO_WA_GROUPS = [
  { id: 'demo-g1@g.us', name: 'נדל״ן השרון, קונים ומוכרים' },
  { id: 'demo-g2@g.us', name: 'דירות להשכרה כפר סבא רעננה' },
  { id: 'demo-g3@g.us', name: 'מתווכים מרכז, שיתופי פעולה' },
  { id: 'demo-g4@g.us', name: 'דירות למכירה נתניה' },
];

export function demoPersonalWaAccounts() {
  return [{ id: 'demo-account', instanceId: DEMO_INSTANCE, phone: demoPersonas.broker.phone, status: 'connected', secondary: false, paidUntil: null, renewalCancelled: false }] as never[];
}

export function demoWaMonitorData(workspace: string) {
  const rule = (id: string, name: string, keywords: string[], groups: string[], found: number, minutes: number) => ({
    id, name, keywords, group_ids: groups, ai_terms: [], enabled: true, instance_id: DEMO_INSTANCE, scan_days: 7, treatment: 'semi', last_found_count: found,
    last_run_at: ago(minutes), last_run_error: null, event_activation_at: ago(60 * 24 * 6), created_at: ago(60 * 24 * 6), created_by: null, updated_at: ago(minutes), workspace_owner_id: workspace,
  });
  const finding = (id: string, ruleId: string, group: typeof DEMO_WA_GROUPS[number], sender: string, content: string, keywords: string[], minutes: number, draft: string) => ({
    id, rule_ids: [ruleId], group_id: group.id, group_name: group.name, sender_name: sender, sender_chat_id: null, content, matched_keywords: keywords, message_at: ago(minutes), message_id: `demo-msg-${id}`,
    draft_message: draft, draft_version: 1, mode: 'manual', status: 'new', instance_id: DEMO_INSTANCE, last_error: null, sent_at: null, sent_by: null, sent_message_id: null,
    autopilot_consent_at: null, autopilot_consent_by: null, created_at: ago(minutes), updated_at: ago(minutes), workspace_owner_id: workspace, lead_id: null,
  });
  const [g1, g2, g3, g4] = DEMO_WA_GROUPS as [typeof DEMO_WA_GROUPS[number], typeof DEMO_WA_GROUPS[number], typeof DEMO_WA_GROUPS[number], typeof DEMO_WA_GROUPS[number]];
  return {
    connection: { status: 'connected', stage: 'connected', phone: demoPersonas.broker.phone, instanceId: DEMO_INSTANCE },
    paused: false,
    rules: [
      rule('demo-wa-r1', 'מחפשים דירה בשרון', ['מחפש דירה', 'מחפשת דירה', 'קנייה'], [g1.id, g4.id], 6, 12),
      rule('demo-wa-r2', 'שוכרים בכפר סבא ורעננה', ['להשכרה', 'מחפשים לשכור'], [g2.id, g3.id], 4, 35),
    ],
    findings: [
      finding('demo-wa-f1', 'demo-wa-r1', g1, 'אורית לוי', 'מחפשת דירת 4 חדרים בכפר סבא, עד 2.8 מיליון. מישהו מכיר?', ['מחפשת דירה'], 18, 'היי אורית, יש לי בדיוק דירת 4 חדרים בירוקה בכפר סבא בתקציב שלך. אשמח לשלוח פרטים ותמונות.'),
      finding('demo-wa-f2', 'demo-wa-r1', g4, 'רון אביטל', 'מחפש דירה בנתניה קרוב לים, 3 חדרים, להשקעה.', ['מחפש דירה'], 52, 'היי רון, יש לי דירת 3 חדרים בעיר ימים, 5 דקות מהים, תשואה טובה. רוצה פרטים?'),
      finding('demo-wa-f3', 'demo-wa-r2', g2, 'שני כהן', 'זוג צעיר מחפשים לשכור 3 חדרים ברעננה מהחודש הבא.', ['מחפשים לשכור'], 95, 'היי שני, יש לי דירת 3 חדרים ברעננה פנויה מהחודש הבא. נשמח לתאם סיור.'),
    ],
  } as never;
}

export function demoFbMonitorStack(workspace: string) {
  const rule = (id: string, name: string, keywords: string[], cities: string[], minutes: number) => ({
    id, name, keywords, cities, enabled: true, allow_public_reply: false, auto_messenger: false, budget_max: null, budget_min: null, deal_type: 'any', exclude_keywords: [], extra_group_ids: [],
    group_scope: 'all', intent: 'buyers', page_ids: [], scan_days: 7, scan_scope: 'groups', treatment: 'semi', whatsapp_after_turns: 2, created_at: ago(60 * 24 * 5), updated_at: ago(minutes), workspace_owner_id: workspace,
  });
  const match = (id: string, ruleId: string, author: string, group: string, content: string, keywords: string[], minutes: number, draft: string) => ({
    id, rule_id: ruleId, author_id: null, author_name: author, group_name: group, content, matched_keywords: keywords, draft_message: draft, draft_version: 1, external_id: `demo-fb-${id}`,
    last_error: null, lead_id: null, mode: 'manual', next_step: null, permalink: null, post_title: null, post_url: null, reason: 'פוסט של מחפש נכס באזור שלך', recommended_action: 'reply',
    sequence_step: 0, source_kind: 'post', status: 'new', thread_id: null, created_at: ago(minutes), updated_at: ago(minutes), workspace_owner_id: workspace,
  });
  return {
    rules: [rule('demo-fb-r1', 'קונים במרכז', ['מחפש לקנות', 'דירה למכירה'], ['כפר סבא', 'רעננה'], 20), rule('demo-fb-r2', 'משכירים בשרון', ['להשכרה', 'משכיר'], ['הוד השרון', 'נתניה'], 70)],
    matches: [
      match('demo-fb-m1', 'demo-fb-r1', 'יעל ברק', 'דירות למכירה במרכז', 'מחפשים לקנות דירת 5 חדרים ברעננה, גמישים במחיר לנכס הנכון.', ['מחפש לקנות'], 25, 'היי יעל, יש לי פנטהאוז 5 חדרים ברעננה שעוד לא פורסם. אשמח לשלוח פרטים בפרטי.'),
      match('demo-fb-m2', 'demo-fb-r2', 'משה דקל', 'נדל״ן הוד השרון', 'משכיר דירת 4 חדרים בהוד השרון, מחפש מתווך רציני.', ['משכיר'], 80, 'היי משה, אני מתמחה בהשכרות בהוד השרון ויש לי שוכרים בדוקים. נדבר?'),
    ],
    runs: [{ id: 'demo-fb-run1', rule_id: 'demo-fb-r1', status: 'completed', error: null, found_count: 7, created_at: ago(20), completed_at: ago(19) }, { id: 'demo-fb-run2', rule_id: 'demo-fb-r2', status: 'completed', error: null, found_count: 3, created_at: ago(70), completed_at: ago(69) }],
    groups: [{ group_id: 'demo-fbg1', group_name: 'דירות למכירה במרכז', is_selected: true, group_icon: null }, { group_id: 'demo-fbg2', group_name: 'נדל״ן הוד השרון', is_selected: true, group_icon: null }],
    pages: [DEMO_FB_PAGE],
    attributions: [{ match_id: 'demo-fb-m1', rule_id: 'demo-fb-r1', matched_keywords: ['מחפש לקנות'] }, { match_id: 'demo-fb-m2', rule_id: 'demo-fb-r2', matched_keywords: ['משכיר'] }],
  } as never;
}

/** The demo broker's business page, shown as already connected. */
export const DEMO_FB_PAGE = { page_id: 'demo-page', page_name: 'יואב כהן תיווך נדל״ן', page_avatar_url: demoPersonas.broker.avatar as string };
