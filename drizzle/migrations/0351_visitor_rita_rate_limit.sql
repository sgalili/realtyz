create table if not exists public.visitor_rita_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);
revoke all on public.visitor_rita_rate_limits from anon, authenticated;
grant all on public.visitor_rita_rate_limits to service_role;
alter table public.visitor_rita_rate_limits enable row level security;

create or replace function public.consume_visitor_rita_quota(p_client text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_min int; v_day int; v_glob int;
begin
  delete from visitor_rita_rate_limits where window_start < now() - interval '2 days';
  insert into visitor_rita_rate_limits values ('c:'||p_client, date_trunc('minute', now()), 1)
    on conflict (bucket, window_start) do update set hits = visitor_rita_rate_limits.hits + 1 returning hits into v_min;
  insert into visitor_rita_rate_limits values ('d:'||p_client, date_trunc('day', now()), 1)
    on conflict (bucket, window_start) do update set hits = visitor_rita_rate_limits.hits + 1 returning hits into v_day;
  insert into visitor_rita_rate_limits values ('global', date_trunc('day', now()), 1)
    on conflict (bucket, window_start) do update set hits = visitor_rita_rate_limits.hits + 1 returning hits into v_glob;
  return v_min <= 6 and v_day <= 40 and v_glob <= 2000;
end $$;
revoke all on function public.consume_visitor_rita_quota(text) from public, anon, authenticated;
grant execute on function public.consume_visitor_rita_quota(text) to service_role;