import { useMemo, useState } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import VoterAvatar from '@/components/VoterAvatar';
import { CLIENT_TYPE_NAVIGATION, type ClientPageKind, clientTypePresentation, isClientPageKind } from '@/lib/clientTypePresentation';
import { filterSignatureClients, type SignatureClient } from '@/lib/signatureClientSelection';

export function SignatureClientPicker({ clients, loading, error, onRetry, onSelect, onAdd, search, onSearch }: {
  clients: SignatureClient[]; loading: boolean; error: boolean; onRetry: () => void; onSelect: (client: SignatureClient) => void; onAdd: () => void; search: string; onSearch: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ClientPageKind | 'all'>('all');
  const rows = useMemo(() => filterSignatureClients(clients, search, category), [clients, search, category]);
  return <div className="space-y-2" onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    <div className="relative">
      <Button variant="ghost" size="icon-sm" className="absolute right-1 top-1" aria-label="בחירת לקוח מהרשימה" aria-expanded={open} aria-controls="signature-client-list" onClick={() => setOpen(value => !value)}><ChevronDown className={open ? 'rotate-180' : ''} /></Button>
      <Input value={search} onFocus={() => setOpen(true)} onChange={event => { onSearch(event.target.value); setOpen(true); }} placeholder="חיפוש לקוח לפי שם או טלפון" className="pr-10 pl-10" aria-label="חיפוש לקוח" />
      <Button variant="ghost" size="icon-sm" className="absolute left-1 top-1 text-success" aria-label="הוספת לקוח חדש" onClick={onAdd}><Plus /></Button>
    </div>
    {open && <div className="overflow-hidden rounded-md border border-border bg-popover text-popover-foreground">
      <div className="flex flex-wrap gap-1 border-b border-border p-2" role="group" aria-label="סינון לפי סוג לקוח">
        <Button size="sm" variant={category === 'all' ? 'secondary' : 'ghost'} aria-pressed={category === 'all'} onClick={() => setCategory('all')}>הכל</Button>
        {CLIENT_TYPE_NAVIGATION.map(item => <Button key={item.kind} size="sm" variant={category === item.kind ? 'secondary' : 'ghost'} aria-pressed={category === item.kind} onClick={() => setCategory(item.kind)}>{item.label}</Button>)}
      </div>
      <div id="signature-client-list" className="max-h-64 overflow-y-auto overscroll-contain p-1" role="group" aria-label="רשימת לקוחות">
        {loading ? <p role="status" className="p-3 text-sm">טעינת לקוחות</p> : error ? <Button variant="outline" onClick={onRetry}>ניסיון נוסף</Button> : rows.length === 0 ? <p className="p-3 text-sm text-muted-foreground">לא נמצאו לקוחות</p> : rows.map(client => <Button key={client.id} variant="ghost" className="h-auto min-h-12 w-full justify-between gap-2 whitespace-normal text-right" onClick={() => { setOpen(false); onSelect(client); }}>
          <span className="flex w-full min-w-0 items-start gap-2"><VoterAvatar fullName={client.full_name} profilePictureUrl={client.profile_picture_url} className="h-7 w-7 shrink-0" /><span className="min-w-0 flex-1 break-words">{client.full_name || 'ללא שם'}<span className="block text-xs text-muted-foreground">{isClientPageKind(client.lead_category) ? clientTypePresentation(client.lead_category).singular : 'לקוח'}</span><span dir="ltr" className="block break-all text-xs text-muted-foreground">{client.phone_number}</span></span></span>
        </Button>)}
      </div>
    </div>}
  </div>;
}