import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { saveGroupFetchCallback } from "./cloudCallbacks.ts";

function createAdminFixture() {
  const job = {
    id: "job-1",
    workspace_owner_id: "workspace-1",
    query: "__members__",
    status: "processing",
    groups: [] as unknown[],
    error: null as string | null,
  };
  const rows = [{
    id: "row-1",
    workspace_owner_id: "workspace-1",
    group_id: "fb:1",
    group_name: "ישן",
    group_icon: "https://scontent.existing/old.jpg",
    is_blocked: false,
  }] as Record<string, unknown>[];

  const admin = {
    from(table: string) {
      const filters: Record<string, unknown> = {};
      let pendingUpdate: Record<string, unknown> | null = null;
      const builder: Record<string, unknown> = {
        select: () => builder,
        eq: (field: string, value: unknown) => {
          filters[field] = value;
          return builder;
        },
        maybeSingle: async () => ({ data: table === "fb_group_fetch_jobs" ? job : null, error: null }),
        limit: async () => ({
          data: table === "fb_user_groups"
            ? rows.filter((row) => row.workspace_owner_id === filters.workspace_owner_id && row.group_id === filters.group_id).slice(0, 1)
            : [],
          error: null,
        }),
        insert: async (values: Record<string, unknown>) => {
          if (values.group_id === "fb:2") return { error: { message: "group_already_saved" } };
          rows.push({ id: `row-${rows.length + 1}`, ...values });
          return { error: null };
        },
        update: (values: Record<string, unknown>) => {
          pendingUpdate = values;
          return builder;
        },
        then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => {
          if (table === "messenger_page_bindings") return Promise.resolve({ data: [], error: null }).then(resolve, reject);
          if (table === "fb_group_fetch_jobs" && pendingUpdate) {
            Object.assign(job, pendingUpdate);
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          if (table === "fb_user_groups" && pendingUpdate) {
            const row = rows.find((candidate) => candidate.id === filters.id && candidate.workspace_owner_id === filters.workspace_owner_id);
            if (row) Object.assign(row, pendingUpdate);
            return Promise.resolve({ error: null }).then(resolve, reject);
          }
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return { admin, job, rows };
}

Deno.test("duplicate races and unusual fields do not stop later groups or avatars from saving", async () => {
  const { admin, job, rows } = createAdminFixture();
  const response = await saveGroupFetchCallback(admin, {
    status: "processing",
    job_id: "job-1",
    groups: [
      { group_id: "1", group_name: "Last active yesterday\nקבוצה ראשונה", is_member: true },
      { group_id: "2", group_name: "כפילות", is_member: true, group_icon: "https://scontent.example/two.jpg" },
      { group_id: "3", group_name: `קבוצה\u0000 ${"א".repeat(240)}🏠`, is_member: true, group_icon: "https://scontent.example/three.jpg" },
      { group_id: "4", group_name: "לא חבר", is_member: false },
    ],
  }, (body: unknown, status = 200) => new Response(JSON.stringify(body), { status }));

  assertEquals(response.status, 200);
  assertEquals(await response.json(), { success: true, saved_count: 3 });
  assertEquals((job.groups as { group_id: string }[]).map((group) => group.group_id), ["1", "2", "3"]);
  assertEquals(rows[0]?.group_name, "קבוצה ראשונה");
  assertEquals(rows[0]?.group_icon, "https://scontent.existing/old.jpg");
  assertEquals(rows[1]?.group_id, "fb:3");
  assertEquals(rows[1]?.group_icon, "https://scontent.example/three.jpg");
  assertEquals(String(rows[1]?.group_name).includes("\u0000"), false);
  assertEquals(Array.from(String(rows[1]?.group_name)).length <= 200, true);
});
