export function manualOfficeError(error: { code?: string; message: string }, stage = 'שמירת המשרד') {
  if (error.message.includes('license_conflict')) return 'מספר רישיון התיווך כבר קיים';
  const reason = error.message.replace(/https?:\/\/\S+/g, '[כתובת מוסתרת]').replace(/[\w.+-]+@[\w.-]+/g, '[אימייל מוסתר]').replace(/\d{7,}/g, '[מספר מוסתר]').slice(0, 300);
  return `${stage} נכשלה (${error.code ?? 'unknown'}): ${reason}`;
}