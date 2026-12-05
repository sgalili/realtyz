import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { fetchedGroupKey, mergeFetchedGroups, validJoinedGroup } from "./groupFetchResults.ts";

Deno.test("incremental group callbacks retain earlier saved batches without duplicates", () => {
  const first = [{ group_id: "1", group_name: "א", is_member: true }];
  const second = [{ group_id: "1", group_name: "א", is_member: true }, { group_id: "2", group_name: "ב", is_member: true }];
  assertEquals(mergeFetchedGroups(first, second).map((group) => group.group_id), ["1", "2"]);
});

Deno.test("the same group remains distinct for personal and each Facebook Page", () => {
  const personal = { group_id: "1", group_name: "משותפת", is_member: true, page_id: null };
  const pageA = { ...personal, page_id: "100" };
  const pageB = { ...personal, page_id: "200" };
  const merged = mergeFetchedGroups([personal, pageA], [pageA, pageB]);
  assertEquals(merged.length, 3);
  assertEquals(merged.map(fetchedGroupKey), ["personal:1", "100:1", "200:1"]);
});

Deno.test("only confirmed memberships with valid group and Page identity are saved as joined", () => {
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true }), { id: "123", name: "קבוצה", groupId: "fb:123", pageId: null });
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true, page_id: "456" }), { id: "123", name: "קבוצה", groupId: "fb:123", pageId: "456" });
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true, page_id: "../other" }), null);
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: false }), null);
  assertEquals(validJoinedGroup({ group_id: "../bad", group_name: "קבוצה", is_member: true }), null);
});
