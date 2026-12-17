/**
 * Dry run for Rita (Super Admin replay page): reads go to the real database, every write is recorded and skipped.
 * insert/upsert answer with the rows they were given (with a placeholder id), so the reply reads as it would for real.
 */
export type DryRunLog = { op: string; table: string; payload?: unknown }[];

const READ_RPCS = new Set([
  "is_ai_paused", "personal_wa_subscription_active", "personal_wa_access", "partner_can_view_closing", "get_public_platform_settings",
  "current_workspace_owner", "match_system_rules", "execute_readonly_query", "template_approval_service_window",
]);

function fakeBuilder(result: { data: unknown; error: null }) {
  const single = { data: Array.isArray(result.data) ? (result.data[0] ?? null) : result.data, error: null };
  const handler: ProxyHandler<object> = {
    get(_t, prop) {
      if (prop === "then") return (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(result).then(ok, bad);
      if (prop === "single" || prop === "maybeSingle") return () => Promise.resolve(single);
      return () => proxy; // eq, select, order, limit, abortSignal… keep chaining
    },
  };
  const proxy: object = new Proxy({}, handler);
  return proxy;
}

const withIds = (payload: unknown) => (Array.isArray(payload) ? payload : [payload]).map((row) => ({ id: crypto.randomUUID(), ...(row as Record<string, unknown>) }));

// deno-lint-ignore no-explicit-any
export function dryRunClient<T extends Record<string, any>>(client: T, log: DryRunLog): T {
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "from") {
        return (table: string) => {
          const real = target.from(table);
          return new Proxy(real, {
            get(b, method) {
              if (method === "insert" || method === "upsert") return (payload: unknown) => { log.push({ op: String(method), table, payload }); return fakeBuilder({ data: withIds(payload), error: null }); };
              if (method === "update") return (payload: unknown) => { log.push({ op: "update", table, payload }); return fakeBuilder({ data: null, error: null }); };
              if (method === "delete") return () => { log.push({ op: "delete", table }); return fakeBuilder({ data: null, error: null }); };
              const v = Reflect.get(b, method);
              return typeof v === "function" ? v.bind(b) : v;
            },
          });
        };
      }
      if (prop === "rpc") {
        return (name: string, args?: unknown, opts?: unknown) => {
          if (READ_RPCS.has(name)) return target.rpc(name, args, opts);
          log.push({ op: "rpc", table: name, payload: args });
          return fakeBuilder({ data: null, error: null });
        };
      }
      if (prop === "storage") {
        return { from: (bucket: string) => ({
          upload: (key: string) => { log.push({ op: "upload", table: bucket, payload: key }); return Promise.resolve({ data: { path: key }, error: null }); },
          getPublicUrl: (key: string) => target.storage.from(bucket).getPublicUrl(key),
        }) };
      }
      const v = Reflect.get(target, prop, receiver);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

/** What Rita would have executed, without executing it. */
export function plannedResults(actions: { kind?: unknown }[]) {
  return actions.map((a) => ({ kind: String(a?.kind ?? "action"), ok: true, planned: true, id: undefined as string | undefined, report: a as unknown }));
}
