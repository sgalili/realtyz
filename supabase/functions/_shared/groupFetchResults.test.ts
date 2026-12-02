import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { mergeFetchedGroups, validJoinedGroup } from "./groupFetchResults.ts";

Deno.test("incremental group callbacks retain earlier saved batches without duplicates", () => {
  const first = [{ group_id: "1", group_name: "א", is_member: true }];
  const second = [{ group_id: "1", group_name: "א", is_member: true }, { group_id: "2", group_name: "ב", is_member: true }];
  assertEquals(mergeFetchedGroups(first, second).map((group) => group.group_id), ["1", "2"]);
});

Deno.test("only confirmed memberships with valid identity are saved as joined", () => {
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true }), { id: "123", name: "קבוצה", groupId: "fb:123" });
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: false }), null);
  assertEquals(validJoinedGroup({ group_id: "../bad", group_name: "קבוצה", is_member: true }), null);
});
