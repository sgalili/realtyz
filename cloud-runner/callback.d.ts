type Job = { job_type: string; job_id: string; report_url: string; dispatch_token?: string; workspace_owner_id?: string };
type Result = Record<string, unknown>;
type Options = { secret: string; origin: string; monitorOrigin?: string; request?: typeof fetch; logger?: (code: string, details: { status: number; statusText: string; responseBody: string }) => void };
export function callbackPayload(job: Job, result: Result): Result;
export function reportJob(job: Job, result: Result, options: Options): Promise<boolean>;
export function reportJobWithRetry(job: Job, result: Result, options: Options, pause?: (ms: number) => Promise<void>): Promise<boolean>;