import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tasks")({
  head: () => ({ meta: [{title:'TORAFF | המשימות שלי'}, {name:'description',content:'מעבר למטלות המשרד ולמשימות הקרובות.'}, {property:'og:title',content:'TORAFF | המשימות שלי'}, {property:'og:description',content:'כל המשימות הקרובות במשרד.'}, {property:'og:type',content:'website'}, {name:'twitter:card',content:'summary'}] }),
  beforeLoad: ({ location }) => {
    const legacy = (location.search ?? {}) as Record<string, unknown>;
    const tab = legacy["tab"] ?? legacy["section"];
    const focus = legacy["focus"];
    const search: Record<string, string> = {};
    if (typeof tab === "string" && tab) search.tab = tab;
    if (typeof focus === "string" && focus) search.focus = focus;
    throw redirect({ to: "/command-center" as never, search: search as never, replace: true });
  },
});
