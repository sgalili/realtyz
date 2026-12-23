import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, ExternalLink, FileText, Loader2, X } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { DeliveryStatus } from '@/lib/chatReceipts';

export type RitaChatMedia = { kind: 'image' | 'video' | 'audio' | 'document'; path: string; mime?: string; name?: string } | { kind: 'button'; label: string; path?: undefined; mime?: undefined; name?: undefined };

/** Outgoing WhatsApp ticks; a message saved before ticks were tracked shows one grey tick. */
export function tickStatus(value?: string | null): DeliveryStatus {
  return value === 'delivered' || value === 'read' || value === 'failed' ? value : 'sent';
}

/** Text the server stored only to stand for an attachment, hidden once the attachment itself is shown. */
export function isMediaPlaceholder(content: string, media?: RitaChatMedia | null) {
  if (!media) return false;
  const text = content.trim();
  return !text || text === `📎 ${media.name ?? ''}` || text === '🎤 הודעה קולית' || /^\[(image|video|audio|document|sticker|voice)\]$/.test(text);
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('קריאת הקובץ נכשלה'));
    reader.readAsDataURL(file);
  });
}

const extension = (name?: string) => (name?.match(/\.([A-Za-z0-9]{1,5})$/)?.[1] ?? 'קובץ').toUpperCase();

/** An attachment drawn like WhatsApp: photo, playable video, voice player or a document row. */
/** The link button sent under a WhatsApp message. Only its label is kept: a personal login link is never shown or clickable here. */
function SentButton({ label }: { label: string }) {
  return <div className="mt-1.5 flex items-center justify-center gap-1.5 rounded-lg border border-sky-600/30 bg-white/70 px-3 py-2 text-sm font-semibold text-sky-700" title="כפתור קישור שנשלח בהודעה">
    <ExternalLink className="h-4 w-4" />{label}
  </div>;
}

export function RitaChatAttachment(props: { messageId: string; media: RitaChatMedia }) {
  if (props.media.kind === 'button') return <SentButton label={props.media.label} />;
  return <FileAttachment messageId={props.messageId} media={props.media} />;
}

function FileAttachment({ messageId, media }: { messageId: string; media: Exclude<RitaChatMedia, { kind: 'button' }> }) {
  const [full, setFull] = useState(false);
  const link = useQuery({
    queryKey: ['rita-chat-media', messageId],
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('rita-live', { body: { action: 'media_url', message_id: messageId } });
      if (error || !data?.url) throw new Error('הקובץ אינו זמין');
      return String(data.url);
    },
  });
  if (link.isLoading) return <div className="grid h-24 w-48 place-items-center rounded-md bg-black/5"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (!link.data) return <p className="text-xs text-muted-foreground">הקובץ אינו זמין</p>;
  const url = link.data;
  if (media.kind === 'image') return <>
    <button type="button" className="-mx-1.5 -mt-0.5 mb-1 block overflow-hidden rounded-md" aria-label="הצגת התמונה במסך מלא" onClick={() => setFull(true)}>
      <img src={url} alt={media.name ?? 'תמונה'} className="max-h-80 w-full max-w-[300px] object-cover" />
    </button>
    <Dialog open={full} onOpenChange={setFull}>
      <DialogContent className="max-w-none border-0 bg-black p-0 sm:max-w-none [&>button]:hidden" dir="rtl">
        <DialogTitle className="sr-only">{media.name ?? 'תמונה'}</DialogTitle>
        <button type="button" aria-label="סגירה" className="absolute left-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white" onClick={() => setFull(false)}><X className="h-6 w-6" /></button>
        <img src={url} alt={media.name ?? 'תמונה'} className="max-h-[100dvh] w-full object-contain" />
      </DialogContent>
    </Dialog>
  </>;
  if (media.kind === 'video') return <video src={url} controls playsInline preload="metadata" className="-mx-1.5 -mt-0.5 mb-1 max-h-80 w-full max-w-[300px] rounded-md bg-black" />;
  if (media.kind === 'audio') return <audio src={url} controls preload="metadata" className="mb-1 w-64 max-w-full" />;
  return <a href={url} target="_blank" rel="noopener noreferrer" download={media.name} className="mb-1 flex w-64 max-w-full items-center gap-3 rounded-md bg-black/5 p-2 no-underline">
    <span className="grid h-10 w-9 shrink-0 place-items-center rounded bg-[#ff5b5b] text-white"><FileText className="h-5 w-5" /></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-foreground">{media.name ?? 'קובץ'}</span><span className="block text-[11px] text-muted-foreground">{extension(media.name)}</span></span>
    <Download className="h-5 w-5 shrink-0 text-muted-foreground" />
  </a>;
}
