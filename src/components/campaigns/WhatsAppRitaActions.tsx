import { PhoneCall, MessageCircle, AudioLines } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { WhatsAppActions } from '@/lib/whatsappCampaignOptions';

export function WhatsAppRitaActions({ value, onChange }: { value: WhatsAppActions; onChange: (value: WhatsAppActions) => void }) {
  return <div className="space-y-3">
    <div className="flex justify-center gap-3">
      {([{ key: 'call', label: 'שיחה עם ריטה · בהסכמת הנמען', icon: PhoneCall }, { key: 'chat', label: 'שיחת וואטסאפ עם ריטה', icon: MessageCircle }, { key: 'ivr', label: 'הודעה מוקלטת של ריטה', icon: AudioLines }] as const).map(action => <Button key={action.key} type="button" variant="outline" size="icon" aria-label={action.label} title={action.label} aria-pressed={value[action.key]} data-active={value[action.key]} className="personal-wa-source-button h-12 w-12 text-foreground" onClick={() => onChange({ ...value, [action.key]: !value[action.key] })}><action.icon className="h-5 w-5" /></Button>)}
    </div>
    {(value.call || value.chat || value.ivr) && <Input value={value.topic} onChange={event => onChange({ ...value, topic: event.target.value })} placeholder="נושא השיחה עם ריטה" maxLength={1000} />}
    {(value.call || value.chat || value.ivr) && <p role="alert" className="text-sm text-destructive">פעולות ריטה בקמפיין עדיין אינן מחוברות לשליחה. ניתן לשלוח הודעה חד־כיוונית לאחר כיבוי הפעולות.</p>}
  </div>;
}