/** Rita's two WhatsApp lines around the first login: a warm welcome once the broker is in, and one soft reminder when a code was not used. */
const firstName = (fullName: string | null | undefined) => {
  const first = String(fullName ?? '').trim().split(/\s+/)[0] ?? '';
  return /^[\u0590-\u05FF]{2,}$/.test(first) ? first : '';
};
const isFemale = (gender: unknown) => /^(female|f|woman|אישה|נקבה)$/i.test(String(gender ?? '').trim());

export function brokerLoginWelcome(fullName: string | null | undefined, gender: unknown): string {
  const f = isFemale(gender);
  const name = firstName(fullName);
  return [
    `${name ? `${name}, איזה` : 'איזה'} כיף לפגוש אותך בצד השני! 🎉`,
    `אני מחכה לך בתפריט הצדדי באפליקציה, ומתרגשת להתחיל איתך יחד דרך חדשה בעידן הAI.`,
    `כל שאלה או משימה, ${f ? 'פשוט כתבי' : 'פשוט כתוב'} לי שם או כאן בוואטסאפ, ואני על זה.`,
  ].join('\n\n');
}

export function brokerOtpReminder(fullName: string | null | undefined, gender: unknown): string {
  const f = isFemale(gender);
  const name = firstName(fullName);
  return [
    `היי${name ? ` ${name}` : ''} 🙂 ראיתי שעוד לא הספקת להיכנס, הכל בסדר?`,
    `החשבון שלך מוכן ומחכה לך, וזה לוקח פחות מדקה. אם הקוד לא הגיע או שפג תוקפו, אפשר לבקש קוד חדש במסך הכניסה:\nhttps://toraff.co.il/auth`,
    `ואם משהו לא ברור, ${f ? 'פשוט כתבי' : 'פשוט כתוב'} לי כאן ואעזור.`,
  ].join('\n\n');
}
