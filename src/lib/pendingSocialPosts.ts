import { z } from 'zod';

export const pendingSocialPayload = z.object({
  body: z.string().trim().min(1).max(20000),
  original_ai_body: z.string().max(20000).default(''),
  listing_id: z.string().uuid().nullable().default(null),
  media_urls: z.array(z.string().url().refine(url => url.startsWith('https:'))).max(30).default([]),
  scheduled_at: z.string().datetime().nullable().default(null),
  group_ids: z.array(z.string().max(200)).max(200).default([]),
  publish_to_page: z.boolean().default(true),
  selected_profile_ids: z.array(z.string().max(200)).max(100).default([]),
  attach_wa_link: z.boolean().default(false),
  first_comment: z.string().max(10000).default(''),
  first_comment_enabled: z.boolean().default(false),
  attach_msngr_link: z.boolean().default(false),
  group_text_variation: z.boolean().default(false),
});
export type PendingSocialPayload = z.infer<typeof pendingSocialPayload>;
export type PendingSocialPost = { id: string; channel: 'facebook' | 'instagram'; payload: PendingSocialPayload; updated_at: string };

export function socialPublishReady(input: { channel: string; cloudActive: boolean; workerReady: boolean; pageReady: boolean; instagramReady: boolean; publishToPage: boolean; groupIds: string[]; readyGroupIds: string[] }) {
  if (input.channel === 'instagram') return input.pageReady && input.instagramReady;
  if (input.channel !== 'facebook') return true;
  if (!input.cloudActive || !input.workerReady) return false;
  if (input.publishToPage && !input.pageReady) return false;
  if (!input.publishToPage && input.groupIds.length === 0) return false;
  const ready = new Set(input.readyGroupIds);
  return input.groupIds.every(id => ready.has(id.replace(/^(ext:|manual:)/, '')));
}

export function pendingPostDraft(post: PendingSocialPost) {
  const date = post.payload.scheduled_at ? new Date(post.payload.scheduled_at) : null;
  const scheduled = !!date && date.getTime() > Date.now();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    body: post.payload.body, firstComment: post.payload.first_comment,
    firstCommentEnabled: post.payload.first_comment_enabled, attachWaLink: post.payload.attach_wa_link,
    attachMsngrLink: post.payload.attach_msngr_link, publishToPage: post.payload.publish_to_page,
    groupTextVariation: post.payload.group_text_variation, selectedListingId: post.payload.listing_id,
    selectedProfileIds: post.payload.selected_profile_ids,
    attachments: post.payload.media_urls.map((url, index) => ({ name: `תמונה ${index + 1}`, kind: 'image' as const, url })),
    groupIds: post.payload.group_ids, mode: scheduled ? 'scheduled' as const : 'now' as const,
    scheduledLocal: scheduled && date ? `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}` : '',
  };
}