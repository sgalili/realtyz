/** Card writes must reach native tools before property-search shortcuts. */
export function isClientCardWriteTurn(text: string): boolean {
  return /(פתח|תפתח|פתיחת|פתיחה|צור|יצירה|תיצור|תיצרי|הוסף|הוסיפ|תוסיף|תוסיפ|עדכן|עדכני|עדכון|תעדכן|שמור|שמרי|add|create|update|save)/i.test(text)
    && /(כרטיס|לקוח|לקוחה|קונה|רוכש|שוכר|ליד|מתעניין|buyer|client|contact|lead)/i.test(text);
}