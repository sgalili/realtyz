export type PersonalWaJobView = { id: string; batch: string | null; target: string; status: string; error: string | null };
export type PersonalWaOutcome = { id: string; outcome: 'sent' | 'failed'; target: string; reason: string };

// Only a completed job carries WhatsApp's real message ID; everything else is not a confirmed send.
export function personalWaOutcomes(jobs: PersonalWaJobView[], batches: readonly string[], seen: ReadonlySet<string>): PersonalWaOutcome[] {
  return jobs.filter(job => job.batch && batches.includes(job.batch) && !seen.has(job.id) && (job.status === 'completed' || job.status === 'failed'))
    .map(job => ({ id: job.id, outcome: job.status === 'completed' ? 'sent' as const : 'failed' as const, target: job.target, reason: job.status === 'completed' ? '' : job.error || 'השליחה לא אושרה על ידי וואטסאפ' }));
}
