import { Copy, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';

/** The card and open conversation share actions bound to the original account thread. */
export function PersonalWaChatActions({ body, onOpen, onOrigin }: { body: string; onOpen?: () => void; onOrigin: () => void }) {
  return <>
    {onOpen && <Button variant="ghost" onClick={onOpen}><MessageCircle className="h-5 w-5" />פתיחת שיחה</Button>}
    <Button variant="ghost" onClick={onOrigin}><Send className="h-5 w-5 text-social-whatsapp" />פרטי שליחה יזומה</Button>
    <Button variant="ghost" disabled={!body} onClick={() => void navigator.clipboard.writeText(body).then(() => toast.success('ההודעה הועתקה')).catch(() => toast.error('לא ניתן להעתיק את ההודעה'))}><Copy className="h-5 w-5" />העתקת הודעה</Button>
  </>;
}