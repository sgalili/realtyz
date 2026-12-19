/**
 * What has to run in Lovable after a GitHub merge. Kept by hand with every change:
 * a new migration is appended to MIGRATIONS (and records itself in deploy_migrations_applied),
 * a changed edge function gets the new revision in FUNCTIONS. The Super Admin "deploy" page shows only what is missing.
 * Migrations from before the tracker are assumed to have run.
 */
export const DEPLOY_TRACKER_MIGRATION = '20261217195000_deploy_tracker';

export const MIGRATIONS: { name: string; what: string }[] = [
  { name: '20261217120000_super_admin_user_activity', what: 'מעקב פעילות משתמשים' },
  { name: '20261217150000_super_admin_users_last_activity', what: 'פעולה אחרונה של כל משתמש' },
  { name: '20261217160000_imported_listings_not_exclusive', what: 'נכסים מיובאים בלי בלעדיות' },
  { name: '20261217170000_bonus_credits', what: 'קרדיטי בונוס: מתנת הצטרפות ובונוס יומי' },
  { name: '20261217180000_users_last_activity_real', what: 'סטטוס נרשמים אמיתי' },
  { name: '20261217190000_toraff_brand_first_name', what: 'TORAFF ושם פרטי בהודעות' },
  { name: DEPLOY_TRACKER_MIGRATION, what: 'דף ההרצות הזה' },
  { name: '20261217200000_welcome_credits_backfill', what: '20 קרדיטי פתיחה למשתמשים קיימים' },
  { name: '20261217220000_signup_source', what: 'שמירת המקור של כל נרשם' },
  { name: '20261217230000_super_admin_set_user_type', what: 'שינוי סוג משתמש בסופר אדמין' },
  { name: '20261218000000_welcome_whatsapp', what: 'הודעת ברוכים הבאים של ריטה בוואטסאפ' },
  { name: '20261218010000_profiles_archive', what: 'ארכיון משתמשים בסופר אדמין' },
  { name: '20261218020000_super_admin_rita_transcript', what: 'בדיקה חוזרת של שיחות ריטה' },
  { name: '20261218030000_super_admin_imported_listings', what: 'הבחנה בין נכסים שייבאנו לנכסים של המשתמש' },
  { name: '20261218040000_super_admin_global_search', what: 'חיפוש כללי בכל המערכת בניהול משתמשים' },
  { name: '20261218060000_rita_window_nudge', what: 'פנייה של ריטה לפני סגירת חלון 24 השעות' },
  { name: '20261218070000_rita_chat_threads', what: 'כמה שיחות נפרדות עם ריטה' },
  { name: '20261218080000_rita_voice_billing', what: 'חיוב שיחות קול עם ריטה ופירוט מי ביצע כל תנועה בארנק' },
  { name: '20261218120000_rita_app_voice_price', what: 'מחיר נפרד לשיחה קולית עם ריטה באפליקציה: 2 קרדיטים לדקה' },
  { name: '20261218090000_rita_scheduled_invites', what: 'תזמון יום ושעה להזמנות של ריטה' },
  { name: '20261218100000_remove_old_free_credits', what: 'איפוס ל-20 קרדיטים מתנה: הסרת ה-20 הישנים חינם לחודש' },
  { name: '20261218110000_activity_ignore_adjustments', what: 'תיקון מצב המשתמשים: עדכון ארנק של המערכת לא נחשב פעילות' },
  { name: '20261218120000_rita_invite_channel', what: 'הזמנה מתוזמנת זוכרת וואטסאפ אישי או רשמי ותבנית' },
  { name: '20261218150000_wallet_auto_topup_invoices', what: 'טעינה אוטומטית מהכרטיס השמור (בהסכמה) וחשבוניות בארנק' },
  { name: '20261218130000_green_instance_health', what: 'התראה לסופר אדמין כשמופע Green מתנתק או שהמנוי שלו מסתיים' },
  { name: '20261218140000_rita_window_nudge_channel', what: 'פנייה לפני סגירת חלון: וואטסאפ אישי או רשמי, בשמי או בשם ריטה' },
  { name: '20261218150000_rita_default_semi_self', what: 'ריטה בחצי אוטומט כברירת מחדל לכולם, בשמי כשהוואטסאפ האישי מחובר' },
  { name: '20261218160000_welcome_whatsapp_channel', what: 'הודעת ברוכים הבאים מהוואטסאפ האישי כברירת מחדל' },
  { name: '20261218170000_super_admin_users_tools', what: 'הצעד הבא של כל משתמש לפי הכלים שכבר הפעיל (חתימות, קמפיינים, ניטור, וואטסאפ)' },
  { name: '20261218180000_homely_workspace_isolation', what: 'הומלי נפרד לכל מרחב עבודה: הסרת פרטי המשרד המשותף ממרחבים אחרים' },
  { name: '20261218200000_rita_team_answers', what: 'ריטה לומדת: תשובות הצוות לשאלות שהעבירה, נקראות בכל תשובה' },
  { name: '20261218210000_task_suggestions', what: 'מטלות מוצעות מהודעות לקוחות בוואטסאפ, ממתינות לאישור' },
  { name: '20261218220000_sync_user_gender', what: 'סנכרון מגדר בין פרופיל המשתמש לכרטיס הלקוח שלו אצל הסופר אדמין' },
  { name: '20261218230000_app_source_reports', what: 'זיהוי שינויים שעוד לא פורסמו באתר, לנקודה הכתומה במגן' },
  { name: '20261218235000_broker_wa_audit', what: 'ביקורת מספרי וואטסאפ של מתווכים ודגימה חוזרת ביד2 מקו הסריקה בלבד' },
  { name: '20261219001000_broker_wa_audit_fast', what: 'בדיקת התאמת מספרי וואטסאפ מהירה, בלי חריגת זמן' },
  { name: '20261219010000_user_activity_truth', what: 'כרטיסי משתמשים: רק פעילות אמיתית של המשתמש, וזיהוי הזמנה מכל ערוץ' },
  { name: '20261219020000_rita_push_prefs', what: 'ריטה שואלת אם מתאים לקבל ממנה פושים, ומאפשרת לבחור מה לקבל ומתי' },
  { name: '20261219030000_auto_reminder_due', what: 'ספירה לאחור על כפתור התזכורת עד שהתזכורת האוטומטית יוצאת' },
  { name: '20261219040000_welcome_official_default', what: 'הברכה האוטומטית לנרשמים חדשים יוצאת מהוואטסאפ הרשמי' },
  { name: '20261219050000_admin_bulk_lead_mode', what: 'שינוי מצב מענה אוטומטי לכמה משתמשים בבת אחת, בשרת' },
  { name: '20261219060000_invite_delivery_ticks', what: 'סימני וי (נשלחה, נמסרה, נקראה) על סטטוס ההזמנה בכרטיסי המשתמשים' },
  { name: '20261219070000_bulk_mode_identity', what: 'שינוי מצב מענה מרובה שומר בשמי או בשם ריטה עם כל מנה' },
  { name: '20261219080000_invite_delivery_error', what: 'סיבת השגיאה כשהזמנה לא נמסרה, בכרטיס המורחב' },
  { name: '20261219090000_bulk_mode_fast', what: 'מצב מענה מרובה מהיר, כולל כרטיסים כפולים לאותו טלפון' },
  { name: '20261219100000_all_users_rita_autopilot', what: 'הרצה חד פעמית: כל המשתמשים במצב מענה אוטומטי בשם ריטה' },
  { name: '20261219110000_broker_wa_audit_targeted', what: 'בדיקה חוזרת ביד 2 למתווכים שההודעה אליהם לא נמסרה' },
  { name: '20261219120000_broker_wa_audit_targeted_unblock', what: 'בדיקה חוזרת ביד 2 רצה גם כשדגימה קודמת עוד פתוחה' },
  { name: '20261219130000_super_admin_global_search_partial', what: 'חיפוש כללי מוצא גם חלק ממספר טלפון, עם סוג הלקוח ותמונה' },
  { name: '20261219140000_broker_invite_precheck', what: 'בדיקה מקדימה ביד2 לפני מחסנית הזמנות וואטסאפ' },
  { name: '20261219150000_remove_shay_from_broker_crms', what: 'הסרת הכרטיס של שי מאנשי הקשר של מירי אורן ושל רומנו מזרחי' },
  { name: '20261219160000_merge_shay_accounts', what: 'איחוד שני החשבונות של שי גלילי לחשבון אחד' },
  { name: '20261219170000_remove_shay_from_miri_crm', what: 'הסרת הכרטיס של שי מאנשי הקשר של מירי אורון' },
  { name: '20261219180000_activate_invited_broker', what: 'מתווך מוזמן נכנס ישר אחרי הקוד, בלי שלב פרטי משרד ורישיון' },
  { name: '20261219235000_users_last_rita_message', what: 'כרטיס משתמש מציג את ההודעה האחרונה בצ׳אט עם ריטה' },
  { name: '20261219220000_invite_join_credits', what: 'הזמן חברים: 50 קרדיטים למזמין, 25 לחבר מיד בהצטרפות, ומתנת הצטרפות 25' },
  { name: '20261219210000_tracked_short_links', what: 'קישורים קצרים במעקב: מי לחץ ומאיפה הגיע כל משתמש' },
];

/** rev changes whenever the function (or a shared file it uses) changes. */
export const FUNCTIONS: { name: string; rev: string }[] = [
  'crm-json-import',
  'meta-dm-webhook', 'sms-019-webhook', 'sms-inbound-webhook', 'cloud-social-inbox', 'community-broadcast', 'draft-property-share',
  'elevenlabs-agent-sync', 'finalize-text', 'generate-content', 'generate-outreach-message', 'simulate-lead-enquiry', 'suggest-comment-reply',
].map(name => ({ name, rev: '2026-12-17' })).concat(
  ['welcome-whatsapp'].map(name => ({ name, rev: '2026-12-19b' })),
  { name: 'meeting-reminder-cron', rev: '2026-12-18d' },
  { name: 'rita-window-nudge', rev: '2026-12-19a' },
  { name: 'ai-agent', rev: '2026-12-19a' },
  { name: 'rita-conversation', rev: '2026-12-18c' },
  { name: 'visitor-rita', rev: '2026-12-18a' },
  { name: 'meta-wa-webhook', rev: '2026-12-19e' },
  { name: 'public-listing-view', rev: '2026-12-19b' },
  { name: 'public-listings-board', rev: '2026-12-19a' },
  { name: 'rita-kickoff', rev: '2026-12-18a' },
  { name: 'whatsapp-webhook', rev: '2026-12-19a' },
  { name: 'admin-broker-import-queue', rev: '2026-12-19a' },
  { name: 'super-admin-delete-users', rev: '2026-12-18b' },
  { name: 'rita-engage', rev: '2026-12-19d' },
  { name: 'license-status-notify', rev: '2026-12-20a' },
  { name: 'grow-payments', rev: '2026-12-19a' },
  { name: 'sync-owner-wa-avatar', rev: '2026-12-18c' },
  { name: 'green-instances-watch', rev: '2026-12-18a' },
  { name: 'broker-whatsapp-scanner', rev: '2026-12-19b' },
  { name: 'broker-whatsapp-scanner-webhook', rev: '2026-12-19b' },
  { name: 'fetch-wa-avatars', rev: '2026-12-18a' },
  { name: 'rita-live', rev: '2026-12-19a' },
  { name: 'task-suggest', rev: '2026-12-19a' },
  { name: 'elevenlabs-call-webhook', rev: '2026-12-19a' },
  { name: 'broker-gender-guess', rev: '2026-12-18a' },
  { name: 'greenapi-webhook', rev: '2026-12-19a' },
  { name: 'send-whatsapp', rev: '2026-12-18a' },
  { name: 'notify-agent', rev: '2026-12-18b' },
  { name: 'book-property-tour', rev: '2026-12-18a' },
  { name: 'tour-confirm', rev: '2026-12-18a' },
  { name: 'test-sms-connection', rev: '2026-12-18a' },
  { name: 'homely-fetch-property', rev: '2026-12-18a' },
  { name: 'homely-leads', rev: '2026-12-18a' },
  { name: 'homely-search', rev: '2026-12-18a' },
  { name: 'webtiv-homely-sync', rev: '2026-12-18a' },
);

export function lovablePrompt(migrations: string[], functions: string[]) {
  // As short as possible to spend the fewest Lovable credits: just the action, and no reply unless something fails.
  const parts: string[] = [];
  if (migrations.length) parts.push(`Run migrations in order: ${migrations.map(m => `${m}.sql`).join(', ')}.`);
  if (functions.length) parts.push(`Deploy functions: ${functions.join(', ')}.`);
  parts.push('No code changes, no explanation. Reply only "done" or the error.');
  return parts.join(' ');
}
