import { Check, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { isPersonalWaAccountUsable, type PersonalWaAccount } from '@/lib/personalWhatsAppAccounts';

const phone = (value: string | null) => value?.startsWith('972') ? `0${value.slice(3, 5)}-${value.slice(5)}` : 'חשבון ממתין לחיבור';

export function PersonalWaAccountSelector({ accounts, selectedIds, activeId, onActive, onChange, onAdd, adding }: {
  accounts: PersonalWaAccount[];
  selectedIds: string[];
  activeId: string | null;
  onActive: (accountId: string) => void;
  onChange: (accountIds: string[]) => void;
  onAdd?: () => void;
  adding: boolean;
}) {
  const usable = accounts.filter(account => isPersonalWaAccountUsable(account));
  if (!usable.length) return null;
  const toggle = (accountId: string, checked: boolean) => {
    if (checked) onChange([...new Set([...selectedIds, accountId])]);
    else if (selectedIds.length > 1) {
      const next = selectedIds.filter(id => id !== accountId);
      onChange(next);
      if (activeId === accountId) onActive(next[0]!);
    }
  };
  return <section aria-label="חשבונות וואטסאפ אישיים" className="space-y-2 rounded-xl border border-border bg-background p-2">
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-semibold">חשבונות לשליחה</span>
      {onAdd && <Button type="button" variant="ghost" size="icon" aria-label="הוספת חשבון וואטסאפ אישי" title="הוספת חשבון וואטסאפ אישי" className="h-9 w-9" disabled={adding} onClick={onAdd}>{adding ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}</Button>}
    </div>
    {accounts.length > 1 && <div className="space-y-1">
      {accounts.map(account => {
        const available = isPersonalWaAccountUsable(account);
        const selected = selectedIds.includes(account.id);
        const active = activeId === account.id;
        return <div key={account.id} className={`flex min-w-0 items-center gap-2 rounded-lg px-2 py-1 ${active ? 'bg-social-whatsapp/10' : ''}`}>
          <Checkbox aria-label={`בחירת ${phone(account.phone)}`} disabled={!available || (selected && selectedIds.length === 1)} checked={selected} onCheckedChange={value => toggle(account.id, value === true)} />
          <Button type="button" variant="ghost" className="h-9 min-w-0 flex-1 justify-start px-1 text-sm" disabled={!available} onClick={() => { onActive(account.id); if (!selected) onChange([...selectedIds, account.id]); }}>
            <span dir="ltr" className="truncate">{phone(account.phone)}</span>
            {account.secondary && <span className="shrink-0 text-xs text-muted-foreground">נוסף</span>}
            {active && <Check className="mr-auto h-4 w-4 shrink-0 text-social-whatsapp" />}
          </Button>
        </div>;
      })}
      {selectedIds.length > 1 && <p className="px-2 text-xs text-muted-foreground">בוחרים נמענים בנפרד לכל חשבון. אותו נמען לא יישלח משני חשבונות.</p>}
    </div>}
  </section>;
}
