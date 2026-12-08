import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';

export type NavigationIntent = { title: string; description: string; confirmLabel?: string; go: () => void };

/** Explains what an action icon does and moves to its destination only after approval. */
export function ConfirmNavigationDialog({ intent, onClose }: { intent: NavigationIntent | null; onClose: () => void }) {
  return (
    <AlertDialog open={!!intent} onOpenChange={(open) => { if (!open) onClose(); }}>
      <AlertDialogContent dir="rtl" onClick={(event) => event.stopPropagation()}>
        <AlertDialogHeader>
          <AlertDialogTitle className="text-right">{intent?.title}</AlertDialogTitle>
          <AlertDialogDescription className="text-right leading-relaxed">{intent?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          <AlertDialogCancel className="mt-0">ביטול</AlertDialogCancel>
          <AlertDialogAction onClick={() => { const go = intent?.go; onClose(); go?.(); }}>{intent?.confirmLabel ?? 'אישור ומעבר'}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export const CAMPAIGN_INTENT_COPY = { title: 'יצירת קמפיין לנכס', description: 'נעבור למסך הקמפיינים עם הנכס כבר מסומן. שום דבר לא יישלח או יפורסם בלי אישור נוסף שלך.' };
export const EDIT_INTENT_COPY = { title: 'עריכת הנכס', description: 'נעבור לעמוד עריכת הנכס, שם אפשר לעדכן פרטים, מחיר ותמונות ולשמור.' };
export const OPEN_PAGE_INTENT_COPY = { title: 'פתיחה בעמוד חדש', description: 'עמוד הנכס ייפתח בנפרד. אפשר לחזור לכאן בכל רגע.' };
