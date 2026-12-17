import { FileSpreadsheet, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** Under the clients list, the same green add button the properties list has. */
export function ClientsAddButton({ label = 'הוסף לקוחות' }: { label?: string }) {
  const dispatch = (action: 'manual' | 'import') => window.dispatchEvent(new CustomEvent('leads:add', { detail: { action } }));
  return <div className="flex justify-center pt-4 pb-[calc(var(--app-footer-space,3rem)+1rem)]">
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button className="h-12 gap-2 rounded-md bg-success px-6 text-base font-semibold text-success-foreground shadow-none hover:bg-success/90"><Plus className="h-5 w-5" strokeWidth={2.5} />{label}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center">
        <DropdownMenuItem className="gap-2" onClick={() => dispatch('manual')}><Plus className="h-4 w-4" />הזנה ידנית</DropdownMenuItem>
        <DropdownMenuItem className="gap-2" onClick={() => dispatch('import')}><FileSpreadsheet className="h-4 w-4" />יבוא לקוחות מאקסל</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
