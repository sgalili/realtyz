import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { getPersonalWaAccounts, preparePersonalWaAdditionalAccount } from '@/lib/personalWhatsAppAccounts.functions';
import { PersonalWaAccountSelector } from '@/components/campaigns/PersonalWaAccountSelector';
import { PersonalWhatsAppSubscriptionCard } from './PersonalWhatsAppSubscriptionCard';

export function PersonalWhatsAppAccountsManager() {
  const readAccounts = useServerFn(getPersonalWaAccounts);
  const prepare = useServerFn(preparePersonalWaAdditionalAccount);
  const accountsQuery = useQuery({ queryKey: ['personal-wa-accounts', 'connections'], queryFn: () => readAccounts(), refetchInterval: 30000 });
  const [accountId, setAccountId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const accounts = accountsQuery.data ?? [];
  const primary = accounts.find(account => !account.secondary);
  const resolved = accountId ?? primary?.id ?? null;
  const selected = accounts.find(account => account.id === resolved);
  const add = async () => {
    setAdding(true);
    try {
      const result = await prepare();
      await accountsQuery.refetch();
      setAccountId(result.accountId);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'הוספת החשבון נכשלה'); }
    finally { setAdding(false); }
  };
  return <div className="space-y-3">
    {accountsQuery.isPending && <p role="status" className="text-sm text-muted-foreground">טוען חשבונות וואטסאפ…</p>}
    {accountsQuery.isError && <p role="alert" className="text-sm text-destructive">{accountsQuery.error instanceof Error ? accountsQuery.error.message : 'טעינת החשבונות נכשלה'}</p>}
    <PersonalWaAccountSelector accounts={accounts} selectedIds={resolved ? [resolved] : []} activeId={resolved} onActive={setAccountId} onChange={ids => { if (ids[0]) setAccountId(ids[0]); }} onAdd={() => void add()} adding={adding} />
    <PersonalWhatsAppSubscriptionCard key={resolved ?? 'primary'} accountId={selected?.secondary ? selected.id : undefined} />
  </div>;
}
