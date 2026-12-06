import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { cleanFetchedGroupIcon, cleanFetchedGroupName, fetchedGroupKey, mergeFetchedGroups, validJoinedGroup } from "./groupFetchResults.ts";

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

Deno.test("activity metadata never becomes a group name and missing names get a stable ID fallback", () => {
  assertEquals(cleanFetchedGroupName("Last active 2 hours ago\nActual group"), "Actual group");
  assertEquals(cleanFetchedGroupName("פעיל לאחרונה לפני שעה\nנדלן בישראל"), "נדלן בישראל");
  assertEquals(cleanFetchedGroupName("Real Estate · Last active yesterday"), "Real Estate");
  assertEquals(cleanFetchedGroupName("Last active yesterday"), "");
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "Last active yesterday", is_member: true })?.name, "קבוצה 123");
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "", is_member: true })?.name, "קבוצה 123");
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "א".repeat(240), is_member: true })?.name.length, 200);
});

Deno.test("only confirmed memberships with valid group and Page identity are saved as joined", () => {
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true }), { id: "123", name: "קבוצה", groupId: "fb:123", pageId: null, groupIcon: null });
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true, page_id: "456", group_icon: "https://scontent.example/group.jpg" }), { id: "123", name: "קבוצה", groupId: "fb:123", pageId: "456", groupIcon: "https://scontent.example/group.jpg" });
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: true, page_id: "../other" }), null);
  assertEquals(validJoinedGroup({ group_id: "123", group_name: "קבוצה", is_member: false }), null);
  assertEquals(validJoinedGroup({ group_id: "../bad", group_name: "קבוצה", is_member: true }), null);
});

Deno.test("unsafe controls and avatar URLs are normalized without splitting Unicode characters", () => {
  assertEquals(cleanFetchedGroupName(`קבוצה\u0000 ${"א".repeat(199)}🏠`).length <= 200, true);
  assertEquals(cleanFetchedGroupIcon("javascript:alert(1)"), null);
  assertEquals(cleanFetchedGroupIcon("http://unsafe.example/a.jpg"), null);
  assertEquals(cleanFetchedGroupIcon("https://scontent.example/a.jpg"), "https://scontent.example/a.jpg");
});
