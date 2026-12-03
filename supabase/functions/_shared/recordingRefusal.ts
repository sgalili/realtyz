/** Removes AI capability refusals about recordings; the system sends audio itself. */
export function stripRecordingRefusal(text: string): string {
  const re = /[^.!?\n]*(?:אין\s+(?:לי|ביכולתי)|אינני\s+יכולה|אני\s+לא\s+יכולה|לא\s+אוכל)[^.!?\n]{0,40}(?:לצרף|לשלוח|להקליט|לתת)[^.!?\n]{0,30}(?:הקלט|הודעה\s+קולית|קובץ\s+שמע|אודיו)[^.!?\n]*[.!?]?\s*/g;
  return text.replace(re, " ").replace(/[ \t]{2,}/g, " ").replace(/ +([.!?])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}
