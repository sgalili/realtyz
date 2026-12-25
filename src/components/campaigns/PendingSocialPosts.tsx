import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Pencil, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { listPendingSocialPosts, removePendingSocialPost } from '@/lib/pendingSocialPosts.functions';
import type { PendingSocialPost } from '@/lib/pendingSocialPosts';
import { toast } from '@/i18n/personalToast';
import { CampaignServiceIcon } from './CampaignServiceIcon';

export function PendingSocialPosts({ workspace, onRelease }: { workspace: string; onRelease: (post: PendingSocialPost) => void }) {
  const [page, setPage] = useState(0);
  const list = useServerFn(listPendingSocialPosts);
  const remove = useServerFn(removePendingSocialPost);
  const client = useQueryClient();
  const posts = useQuery({ queryKey: ['pending-social-posts', workspace, page], queryFn: () => list({ data: { workspace, page } }), staleTime: 30000 });
  const deletion = useMutation({ mutationFn: (id: string) => remove({ data: { workspace, id } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['pending-social-posts', workspace] }),
    onError: () => toast.error('מחיקת הפוסט הממתין נכשלה'),
  });
  // Nothing waiting (or nothing readable, as in the demo) leaves no empty gap above the list.
  if (page === 0 && !posts.isPending && !posts.data?.length) return null;
  return <section dir="rtl" aria-label="פוסטים ממתינים" className="space-y-3 pb-4">
    {posts.isPending && <p role="status" className="text-sm text-muted-foreground">טוען פוסטים ממתינים…</p>}

    {posts.data?.map(post => <article key={post.id} className="flex min-w-0 items-center gap-3 rounded-lg border border-border bg-card p-3">
      <CampaignServiceIcon channel={post.channel} className="h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1"><p className="line-clamp-2 break-words font-medium text-foreground">{post.payload.body}</p><p className="text-xs text-muted-foreground">ממתין לפרסום · {new Date(post.updated_at).toLocaleString('he-IL')}</p></div>
      <Button variant="ghost" size="icon" title="עריכה ושחרור לפרסום או לתזמון" aria-label="עריכה ושחרור לפרסום או לתזמון" onClick={() => onRelease(post)}><Pencil className="h-4 w-4" /></Button>
      <Button variant="ghost" size="icon" title="מחיקת פוסט ממתין" aria-label="מחיקת פוסט ממתין" disabled={deletion.isPending} onClick={() => { if (window.confirm('למחוק את הפוסט הממתין?')) deletion.mutate(post.id); }}><Trash2 className="h-4 w-4" /></Button>
    </article>)}
    {(page > 0 || posts.data?.length === 20) && <div className="flex justify-between"><Button variant="ghost" size="icon" aria-label="העמוד הקודם" disabled={page === 0} onClick={() => setPage(p => p - 1)}><ChevronRight /></Button><Button variant="ghost" size="icon" aria-label="העמוד הבא" disabled={posts.data?.length !== 20} onClick={() => setPage(p => p + 1)}><ChevronLeft /></Button></div>}
  </section>;
}