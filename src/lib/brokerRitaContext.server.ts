import { buildRitaOutreachPrompt, RITA_OFFICIAL_WA } from '../../supabase/functions/_shared/masterAgentPromptText';
import { RITA_BROKER_RESPONSE_RULES } from '../../supabase/functions/_shared/ritaBrokerMessaging';
import { brokerContactName } from './brokerContactName.server';
import type { Database } from '@/integrations/supabase/types';
import type { SupabaseClient } from '@supabase/supabase-js';
import { brokerVoiceIntro } from './brokerOutreachPolicy';
import { normalizeRitaGender } from './ritaVoice';
import { createOpenAI } from '@ai-sdk/openai';
import { Output, streamText } from 'ai';
import { z } from 'zod';
import { createLovableAiGatewayRunIdFetch } from './ritaGatewayRunId.server';

type Admin = SupabaseClient<Database>;
export async function loadBrokerRitaContext(admin: Admin, brokerId: string) {
  // No active-workspace resolution, private KB or another broker's persona: this is platform Rita.
  const [profile, property, inventory, brain, onboarding] = await Promise.all([
    admin.from('profiles').select('full_name,gender').eq('id',brokerId).single(),
    admin.from('listings').select('address,city,property_title').eq('workspace_owner_id',brokerId).eq('is_published',false).order('created_at',{ascending:false}).limit(1).maybeSingle(),
    // Every property already waiting in the account (imported ones may be published), without duplicates.
    admin.from('listings').select('id',{count:'exact',head:true}).eq('workspace_owner_id',brokerId).is('canonical_duplicate_of',null),
    admin.from('global_ai_documents').select('raw_text').order('created_at',{ascending:true}).limit(40),
    admin.from('admin_broker_onboarding').select('first_login_at').eq('user_id',brokerId).maybeSingle(),
  ]);
  // Where he stands in the app, so Rita's next step fits it: personal WhatsApp, clients of his own.
  const [{data:wa},{count:clients}]=await Promise.all([
    admin.from('profiles').select('whatsapp_provider').eq('id',brokerId).maybeSingle(),
    admin.from('leads').select('id',{count:'exact',head:true}).eq('workspace_owner_id',brokerId),
  ]);
  for(const result of [profile,property,inventory,brain,onboarding])if(result.error)throw result.error;
  if(!profile.data)throw new Error('פרופיל המתווך אינו זמין');
  // Whoever answers on this number may not be the licence holder: a name from his automatic greeting wins.
  const contactName=await brokerContactName(admin,brokerId);
  const firstName=(contactName??profile.data.full_name??'').trim().split(/\s+/)[0]??'';
  const gender=normalizeRitaGender(profile.data.gender);
  const hasLoggedIn=!!onboarding.data?.first_login_at;
  const street=property.data?.address?.replace(/\d+/g,'').replace(/\s+/g,' ').trim()??'';
  const city=property.data?.city?.trim()??'';
  const propertyContext=[street,city].filter(Boolean).join(', ');
  const globalBrain=(brain.data??[]).map(row=>row.raw_text.slice(0,4000)).join('\n\n').slice(0,20000);
  const system=buildRitaOutreachPrompt(globalBrain);
  const facts=JSON.stringify({firstName,gender:gender==='female'?'נקבה':'זכר',hasLoggedIn,personalWhatsAppConnected:!!(wa as {whatsapp_provider?:string|null}|null)?.whatsapp_provider,clientsInCrm:clients??0,propertyContext,draftCount:inventory.count??0,summary:'TORAFF מרכזת נכסים, פניות, משימות, חתימות וקמפיינים',support:`תמיכה ישירה של ריטה בוואטסאפ של ריטה ${RITA_OFFICIAL_WA}`,publication:'נכסים אינם מתפרסמים ללא אישור'});
  return {firstName,gender,hasLoggedIn,propertyContext,draftCount:inventory.count??0,system,facts};
}

/** ElevenLabs narrates text; Rita's brain/persona must shape that text before TTS. */
export async function generateBrokerRitaScript(context: Awaited<ReturnType<typeof loadBrokerRitaContext>>, key: string) {
  const run=createLovableAiGatewayRunIdFetch();
  const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:run.fetch});
  const result=streamText({model:provider.responses('openai/gpt-6-astra'),
    instructions:context.system+'\nכתבי הקלטת היכרות חד כיוונית בלבד, עד 100 מילים בעברית. בלי שאלות, כותרות, סימני עיצוב, קישורים, מספרי טלפון, מספר בית או מקפים. התחילי בשם הפרטי ובזיהוי ריטה. צייני שחסכת למתווך המוזמן את העבודה החוזרת והמייגעת, שיצרת חשבון ושכבר ייבאת נכסים שמחכים בתוכו. לעולם אל תבקשי להוסיף או לייבא נכס ראשון ואין לומר נתחיל בהוספת נכס ראשון. הזכירי רק את הקשר הנכס שסופק ואת סיכום TORAFF, ואת האפשרות לכתוב לריטה ישירות בוואטסאפ לתמיכה. אין אזכור שיחת טלפון עתידית. אין הבטחות חינם, מחירים או ביצוע פעולות.',
    messages:[{role:'user',content:`עובדות מאומתות בלבד:\n${context.facts}\nבסיס להקלטה:\n${brokerVoiceIntro(context.firstName,context.gender,context.draftCount,context.propertyContext)}`}],
    output:Output.object({schema:z.object({text:z.string()}).strict()}),maxRetries:0,
    providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},
  });
  const parsed=await result.output;
  if(typeof parsed.text!=='string'||!parsed.text.trim()||parsed.text.length>1600||parsed.text.trim().split(/\s+/).length>110||/https?:|\d|[—–]|--|```|נכס\s+ראשון|הוספת\s+נכס|ייבוא\s+נכס|לייבא\s+נכס/.test(parsed.text))throw new Error('נוסח ההקלטה אינו מתאים לקריינות; נדרשת בדיקה');
  return parsed.text.trim();
}
/** Rita's next WhatsApp message in an invitation chat, from the whole conversation so far: moves it forward on her own initiative. */
export async function generateBrokerFollowupText(context: Awaited<ReturnType<typeof loadBrokerRitaContext>>, transcript: { role: string; content: string }[], key: string, answerOnly = false) {
  return (await generateBrokerFollowup(context,transcript,key,answerOnly)).text;
}
/** The same next message with its one-tap reply buttons. */
export async function generateBrokerFollowup(context: Awaited<ReturnType<typeof loadBrokerRitaContext>>, transcript: { role: string; content: string }[], key: string, answerOnly = false): Promise<{text:string;buttons:string[]}> {
  const run=createLovableAiGatewayRunIdFetch();
  const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:run.fetch});
  const history=transcript.slice(-20).map(m=>`${m.role==='user'?'המתווך':'ריטה'}: ${m.content.slice(0,1200)}`).join('\n\n');
  const result=streamText({model:provider.responses('openai/gpt-6-astra'),
    instructions:answerOnly?`${context.system}\n\n${RITA_BROKER_RESPONSE_RULES}\n\nכתבי עכשיו הודעת וואטסאפ אחת שעונה בבהירות ובקצרה על כל שאלה של המתווך שעוד לא נענתה, לפי העובדות המאומתות בלבד, עם שורות רווח. אל תוסיפי קישור, שאלה על קישור או מספר טלפון; שאלת הקישור תתווסף אחריה.`:`${context.system}\n\n${RITA_BROKER_RESPONSE_RULES}\n\nכתבי עכשיו הודעת וואטסאפ אחת בלבד, ביוזמתך, שממשיכה בטבעיות את השיחה מהנקודה שבה היא נמצאת. אל תחזרי על מה שכבר נכתב ואל תפתחי שוב בברכת היכרות. התאימי את הצעד הבא לשלב שלו לפי העובדות: אם hasLoggedIn שקר, עזרי לו להיכנס: שאלי בעדינות מה עצר אותו, הזכירי שהחשבון והנכסים כבר מחכים לו ושהכניסה היא רק קוד חד פעמי לנייד, ואם עוד לא הוצע לו בשיחה, הציעי להציץ קודם במרחב ההדגמה. אם הוא כבר נכנס ו personalWhatsAppConnected שקר, עודדי אותו לחבר עכשיו את הוואטסאפ האישי (3 לחיצות), עם יתרון אחד או שניים שחשובים לו: ריטה עונה ללקוחות שלו בשמו בזמן אמת, כל השיחות נשמרות בכרטיס הלקוח, פרסום בקבוצות וקמפיינים מהמספר שלו. אם גם זה מחובר, הציעי עזרה בצעד הבא: הוספת לקוחות (clientsInCrm), התאמת נכסים ללקוח או שליחת מסמך לחתימה דיגיטלית. תמיד המשיכי ממה שהוא אמר לאחרונה, ואל תחזרי על הצעה שכבר נכתבה. סיימי בשאלה אחת שמניעה לפעולה. עד 70 מילים, עברית טבעית בלשון נקבה ובהתאמה למגדר שלו, בלי מספרי טלפון ובלי מקפים; בלי קישורים, חוץ מקישור מרחב ההדגמה ${RITA_DEMO_URL} בשורה נפרדת.${answerOnly?'':`

כפתורים (כלל ברזל בוואטסאפ הרשמי): במקום שאלה שמחכה לתשובה כתובה, הציעי בשדה buttons עד 3 כפתורי תגובה שמובילים בלחיצה אחת לשלב הבא, כל אחד עד 20 תווים, מסקרנים ומניעים לפעולה, בגוף ראשון של המתווך (למשל "תראי לי את הנכסים", "חברי לי וואטסאפ", "תתקשרי אליי 📞", "הציצי בדמו"). הטקסט עצמו לא מבקש לענות כן או לא ולא אומר "עונים כן", כי הכפתורים עושים את זה. לעולם אל תשימי כפתור הסרה או סירוב; אם צריך, אפשר לכתוב בתוך הטקסט "להסרה כתבו הסר". כשההודעה כוללת קישור או כשההודעה היא רק אישור קצר, השאירי buttons ריק.`}`,
    messages:[{role:'user',content:`עובדות מאומתות בלבד:\n${context.facts}\n\nהשיחה עד עכשיו:\n${history}`}],
    output:Output.object({schema:z.object({text:z.string(),buttons:z.array(z.string())}).strict()}),maxRetries:0,
    providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},
  });
  const parsed=await result.output;
  const text=typeof parsed.text==='string'?parsed.text.replace(/\s*[—–]\s*|\s--\s/g,', ').trim():'';
  if(!text||text.length>900||/https?:|www\./i.test(text.replace(RITA_DEMO_URL_RE,'')))throw new Error('ההודעה הבאה של ריטה לא נוצרה כראוי; לא נשלח דבר');
  return {text,buttons:answerOnly?[]:cleanRitaButtons(parsed.buttons,text)};
}

export const RITA_DEMO_URL='https://toraff.co.il/d';
/** The demo link as Rita writes it (short), or its long form. */
export const RITA_DEMO_URL_RE=/https:\/\/toraff\.co\.il\/(?:d(?![\w\/])|demo\/broker\/properties)/g;

/** Israel wall clock now, for the model to place a callback time ("in an hour", "Sunday at 10"). */
function israelNow(){
  const d=new Date();
  const parts=new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem',weekday:'long',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);
  return `${parts} (שעון ישראל, ${d.toISOString()} UTC)`;
}

export type BrokerAnswer={text:string;defer:boolean;callbackAt:string|null;callbackText:string|null;buttons:string[]};

/** Up to 3 one-tap reply buttons (Meta: 20 characters each), never a removal or refusal button, none next to a link. */
export function cleanRitaButtons(raw: unknown, text: string): string[] {
  if(!Array.isArray(raw)||/https?:/i.test(text))return [];
  const out=raw.filter((b):b is string=>typeof b==='string').map(b=>b.replace(/\s*[—–]\s*|\s--\s/g,' ').trim()).filter(b=>b&&b.length<=20&&!/הסר|הסירו|לא מעוניין|לא תודה|ביטול/.test(b));
  return [...new Set(out)].slice(0,3);
}

/** An answer to the broker's latest messages, and, when he asked Rita to come back later, the agreed time and the message for it. */
export async function generateBrokerAnswer(context: Awaited<ReturnType<typeof loadBrokerRitaContext>>, transcript: { role: string; content: string }[], key: string): Promise<BrokerAnswer> {
  const run=createLovableAiGatewayRunIdFetch();
  const provider=createOpenAI({baseURL:'https://ai.gateway.lovable.dev/v1',apiKey:key,headers:{'Lovable-API-Key':key,'X-Lovable-AIG-SDK':'vercel-ai-sdk'},fetch:run.fetch});
  const history=transcript.slice(-20).map(m=>`${m.role==='user'?'המתווך':'ריטה'}: ${m.content.slice(0,1200)}`).join('\n\n');
  const result=streamText({model:provider.responses('openai/gpt-6-astra'),
    instructions:`${context.system}\n\n${RITA_BROKER_RESPONSE_RULES}

כתבי עכשיו הודעת וואטסאפ אחת שעונה בבהירות ובקצרה על כל מה שהמתווך כתב מאז ההודעה האחרונה שלך. אם הוא שלח כמה הודעות ברצף, ענייני על כולן יחד בהודעה אחת. התייחסי תמיד למה שהוא אמר עכשיו, לפי העובדות המאומתות בלבד, עם שורות רווח. אל תוסיפי קישור התחברות, שאלה על קישור או מספר טלפון; שאלת הקישור תתווסף אחריה כשצריך. הקישור היחיד שמותר לכתוב הוא קישור מרחב ההדגמה ${RITA_DEMO_URL}, בשורה נפרדת ולפי כללי ההדגמה.

כשהוא כותב שהוא לא יכול עכשיו אבל לא מסרב (בנהיגה, בפגישה, עסוק, "אתפנה אחר כך", "דברי איתי ביום ראשון", "שניה"): זה לא סירוב ולא סוף שיחה. כתבי הודעה קצרה מאוד וחמה, בלי הסברים ובלי שאלות על המערכת, שמציעה לחזור אליו בזמן מסוים, למשל "בנהיגה לא עונים 🙂 לחזור אליך בעוד שעה, או שתגיד לי מתי נוח?". אם הוא כבר ציין זמן, אל תשאלי שוב: אשרי במשפט אחד מתי תחזרי אליו. סמני defer=true בשני המקרים.
כשהוא מאשר זמן שהצעת או נותן זמן משלו (גם "בסדר", "כן", "בעוד שעה", "ראשון ב10"), החזירי callback_at בזמן המוסכם בפורמט ISO 8601 עם אזור זמן, ו callback_text: ההודעה שתישלח אליו אז, שממשיכה בדיוק מהנקודה שבה השיחה עצרה (למשל עונה על השאלה שהוא שאל לפני שנאלץ להפסיק), בלי לפתוח מחדש בהיכרות ובלי לחזור על מה שכבר נאמר, עד 60 מילים. בלי זמן מוסכם, callback_at ו callback_text הם null. אם לא נקבע זמן מדויק ("אחר כך"), הציעי זמן קונקרטי ואל תקבעי עדיין.
הזמן עכשיו: ${israelNow()}. אל תקבעי חזרה בלילה (22:00 עד 08:00) או בשבת; הציעי את הבוקר הבא במקום.

כפתורים (כלל ברזל בוואטסאפ הרשמי): במקום שאלה שמחכה לתשובה כתובה, הציעי בשדה buttons עד 3 כפתורי תגובה שמובילים בלחיצה אחת לשלב הבא, כל אחד עד 20 תווים, מסקרנים ומניעים לפעולה, בגוף ראשון של המתווך (למשל "תראי לי את הנכסים", "חברי לי וואטסאפ", "תתקשרי אליי 📞", "הציצי בדמו"). הטקסט עצמו לא מבקש לענות כן או לא ולא אומר "עונים כן", כי הכפתורים עושים את זה. לעולם אל תשימי כפתור הסרה או סירוב; אם צריך, אפשר לכתוב בתוך הטקסט "להסרה כתבו הסר". כשההודעה כוללת קישור או כשההודעה היא רק אישור קצר, השאירי buttons ריק.`,
    messages:[{role:'user',content:`עובדות מאומתות בלבד:\n${context.facts}\n\nהשיחה עד עכשיו:\n${history}`}],
    output:Output.object({schema:z.object({text:z.string(),defer:z.boolean(),callback_at:z.string().nullable(),callback_text:z.string().nullable(),buttons:z.array(z.string())}).strict()}),maxRetries:0,
    providerOptions:{openai:{forceReasoning:true,reasoningEffort:'low',reasoningSummary:'auto',store:false,include:['reasoning.encrypted_content']}},
  });
  const parsed=await result.output;
  const clean=(s:unknown)=>typeof s==='string'?s.replace(/\s*[—–]\s*|\s--\s/g,', ').trim():'';
  const text=clean(parsed.text);
  const linkFree=(s:string)=>!/https?:|www\./i.test(s.replace(RITA_DEMO_URL_RE,''));
  if(!text||text.length>900||!linkFree(text))throw new Error('ההודעה הבאה של ריטה לא נוצרה כראוי; לא נשלח דבר');
  const at=parsed.callback_at?Date.parse(parsed.callback_at):NaN;
  const callbackText=clean(parsed.callback_text);
  // A callback needs a real future time (up to two weeks) and a message that is safe to send then.
  const okAt=Number.isFinite(at)&&at>Date.now()+5*60_000&&at<Date.now()+14*86_400_000;
  const okText=!!callbackText&&callbackText.length<=700&&linkFree(callbackText);
  return {text,defer:!!parsed.defer,callbackAt:okAt&&okText?new Date(at).toISOString():null,callbackText:okAt&&okText?callbackText:null,buttons:cleanRitaButtons(parsed.buttons,text)};
}
