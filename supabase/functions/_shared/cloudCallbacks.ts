import { fetchedGroupKey, mergeFetchedGroups, validJoinedGroup } from "./groupFetchResults.ts";
import { acceptsFacebookConnectionRequest } from "./facebookConnectionPrivacy.ts";

// Shared HTTP boundary used by fb-session-vault and runner integration tests.
export async function handleGroupFetchRequest(admin: any, req: Request, body: any, json: (body: unknown, status?: number) => Response, authorized: (req: Request) => boolean) {
  if (!authorized(req)) return json({ error: "unauthorized" }, 401);
  if (!acceptsFacebookConnectionRequest(body)) return json({ error: "credentials_not_accepted" }, 400);
  if (body.action !== "fetch_result") return json({ error: "unknown_action", expected_action: "fetch_result" }, 400);
  return saveGroupFetchCallback(admin, body, json);
}

// Invoked only after authenticating the worker; durable results are acknowledged after saves.
export async function saveGroupFetchCallback(admin: any, body: any, json: (body: unknown, status?: number) => Response) {
    if (!["processing", "completed", "failed"].includes(body.status)) return json({ error: "invalid_status", expected_statuses: ["processing", "completed", "failed"] }, 400);
    const jobId = String(body?.job_id ?? "");
    if (!jobId) return json({ error: "missing_job_id" }, 400);
    if ((body.status !== "failed" || body.groups !== undefined) && !Array.isArray(body.groups)) return json({ error: "invalid_groups", expected: "array" }, 400);
    const ok = body?.status === "completed";
    const progress = body?.status === "processing";
    const { data: fetchJob, error: readError } = await admin.from("fb_group_fetch_jobs").select("workspace_owner_id,query,status,groups").eq("id", jobId).maybeSingle();
    if (readError) return json({ error: "fetch_job_read_failed" }, 500);
    if (!fetchJob || fetchJob.status !== "processing") return json({ success: true, ignored: true });
    let savedGroups = mergeFetchedGroups(fetchJob.groups, []);
    const incomingGroups = Array.isArray(body?.groups) ? body.groups : [];

    // Membership scans report small batches while the browser continues. Only
    // successfully persisted rows join the job's partial result, so a later
    // browser/navigation failure never discards groups already available in UI.
    if (fetchJob.query === "__members__" && incomingGroups.length) {
      const { data: pageRows, error: pagesError } = await admin.from("messenger_page_bindings").select("page_id").eq("owner_id", fetchJob.workspace_owner_id);
      if (pagesError) return json({ error: "page_inventory_failed" }, 500);
      const allowedPageIds = new Set((pageRows ?? []).map((page: { page_id: string }) => String(page.page_id)));
      const failSave = async (message: string) => {
        const partial = mergeFetchedGroups(savedGroups, []);
        // A rejected callback may retry its exact payload; don't close the job first.
        await admin.from("fb_group_fetch_jobs").update({ groups: partial, error: `${message}${partial.length ? `; נשמרו ${partial.length} קבוצות` : ""}` }).eq("id", jobId).eq("status", "processing");
        return json({ error: "sync_failed" }, 500);
      };
      const alreadySaved = new Set(savedGroups.map(fetchedGroupKey));
      const saveFailures: string[] = [];
      for (const group of incomingGroups.slice(0, 1200)) {
        const valid = validJoinedGroup(group);
        if (!valid || alreadySaved.has(fetchedGroupKey(group)) || (valid.pageId && !allowedPageIds.has(valid.pageId))) continue;
        const { id, name, groupId, pageId, groupIcon } = valid;
        const normalizedGroup = { ...group, group_name: name, group_icon: groupIcon };
        // A workspace has one physical copy of each Facebook group. The same
        // group may be discovered personally and through a Page; dedupe it
        // instead of letting the database's group_already_saved guard abort.
        const { data: existingRows, error: existingError } = await admin.from("fb_user_groups").select("id,is_blocked,group_icon").eq("workspace_owner_id", fetchJob.workspace_owner_id).eq("group_id", groupId).limit(1);
        if (existingError) {
          console.error("[group-fetch] existing group read failed", { job_id: jobId, group_id: groupId, message: existingError.message });
          saveFailures.push("בדיקת הקבוצות השמורות נכשלה");
          continue;
        }
        const existing = existingRows?.[0];
        if (existing?.is_blocked) continue;
        const values = { group_name: name, group_icon: groupIcon ?? existing?.group_icon ?? null, group_url: `https://www.facebook.com/groups/${id}`, join_status: "joined", cloud_join_state: "joined", cloud_checked_at: new Date().toISOString() };
        const { error } = existing
          ? await admin.from("fb_user_groups").update(values).eq("id", existing.id).eq("workspace_owner_id", fetchJob.workspace_owner_id)
          : await admin.from("fb_user_groups").insert({ ...values, workspace_owner_id: fetchJob.workspace_owner_id, group_id: groupId, page_id: pageId, source: "cloud", is_selected: true });
        if (error && !/group_already_saved|duplicate key value/.test(error.message)) {
          console.error("[group-fetch] group save failed", { job_id: jobId, group_id: groupId, message: error.message });
          saveFailures.push(/group_limit_reached/.test(error.message) ? "הסריקה נעצרה במגבלת הקבוצות" : "שמירת הקבוצות נכשלה");
          continue;
        }
        // A concurrent duplicate insert is also an idempotent success.
        savedGroups = mergeFetchedGroups(savedGroups, [normalizedGroup]);
        alreadySaved.add(fetchedGroupKey(normalizedGroup));
      }
      if (saveFailures.length) return failSave(`${saveFailures[0]}; ${saveFailures.length} קבוצות לא נשמרו`);
    }

    if (progress) {
      const { error: progressError } = await admin.from("fb_group_fetch_jobs").update({
        groups: savedGroups,
        error: null,
        claim_expires_at: new Date(Date.now() + 3 * 60_000).toISOString(),
      }).eq("id", jobId).eq("status", "processing");
      if (progressError) return json({ error: progressError.message }, 500);
      return json({ success: true, saved_count: savedGroups.length });
    }

    const resultGroups = ok
      ? fetchJob.query === "__members__" ? savedGroups : mergeFetchedGroups([], incomingGroups)
      : savedGroups;
    const baseError = String(body?.error ?? "סריקת הקבוצות בפייסבוק נכשלה").slice(0, 900);
    const { error: updateError } = await admin.from("fb_group_fetch_jobs").update({
      status: ok ? "completed" : "failed",
      groups: resultGroups,
      error: ok ? null : `${baseError}${!ok && resultGroups.length ? ` נשמרו ${resultGroups.length} קבוצות וניתן כבר לבחור בהן.` : ""}`.slice(0, 1000),
      claim_expires_at: null,
    }).eq("id", jobId).eq("status", "processing");
    if (updateError) return json({ error: updateError.message }, 500);
    return json({ success: true, saved_count: resultGroups.length });
}

export async function savePostCallback(admin: any, body: any, json: (body: unknown, status?: number) => Response) {
  if (!["completed", "failed"].includes(body.status)) return json({ error: "invalid_status" }, 400);
  const jobId = String(body.job_id ?? "");
  if (!jobId) return json({ error: "missing_job_id" }, 400);
  const { data: existing, error: readError } = await admin.from("campaign_activity_queue").select("id").eq("id", jobId).eq("runner", "cloud").eq("activity_type", "fb_group_post").eq("status", "processing").maybeSingle();
  if (readError) return json({ error: "post_completion_read_failed" }, 500);
  if (!existing) return json({ success: true, ignored: true });
  const ok = body.status === "completed";
  // Runner failures arrive as "stage · code: reason"; keep them readable in logs and the queue.
  const failure = ok ? null : String(body.error ?? "פרסום נכשל").slice(0, 1000);
  if (!ok) console.error("[cloud-post] runner failure", { job_id: jobId, stage: typeof body.stage === "string" ? body.stage : null, code: typeof body.failure_code === "string" ? body.failure_code : null, browser_mode: typeof body.browser_mode === "string" ? body.browser_mode : null, error: failure });
  const postUrl = typeof body.post_url === "string" ? body.post_url : null;
  const note = ok && body.pending_approval === true ? `ממתין לאישור מנהלי הקבוצה${postUrl ? ` · ${postUrl}` : ""}` : postUrl;
  // Record the idempotent attempt first: a later queue save failure can safely retry.
  const { error: outcomeError } = await admin.rpc("fb_record_post_attempt_outcome", { _job: jobId, _ok: ok, _error: failure });
  if (outcomeError) return json({ error: "post_attempt_save_failed" }, 500);
  const { data, error } = await admin.from("campaign_activity_queue").update({ status: ok ? "completed" : "failed", publication_status: ok ? "published" : "failed", completed_at: ok ? new Date().toISOString() : null, processed_at: new Date().toISOString(), last_error: failure, runner_note: note, claimed_by: null, claim_expires_at: null }).eq("id", jobId).eq("runner", "cloud").eq("activity_type", "fb_group_post").eq("status", "processing").select("id");
  if (error) return json({ error: "post_completion_save_failed" }, 500);
  if (!data?.length) return json({ success: true, ignored: true });
  return json({ success: true });
}
