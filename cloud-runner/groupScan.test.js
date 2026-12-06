import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanFacebookGroupIcon, cleanFacebookGroupTitle, collectGroupsInBatches, extractFacebookGroups, facebookPageGroupsUrl, isActingAsFacebookPage, JOINED_GROUPS_URL } from './groupScan.js';

test('uses Facebook joined-groups page and extracts only real group links', () => {
  assert.equal(JOINED_GROUPS_URL, 'https://www.facebook.com/groups/joins/');
  const groups = extractFacebookGroups([
    { href: 'https://www.facebook.com/groups/joins/', label: 'Your groups' },
    { href: 'https://www.facebook.com/groups/123/posts/456', label: 'נדלן בישראל\nקבוצה', cardText: '1.2K members' },
    { href: 'https://www.facebook.com/groups/123', label: 'כפילות' },
    { href: 'https://www.facebook.com/groups/not-a-group', label: '' },
  ], true);
  assert.deepEqual(groups.map((group) => group.group_id), ['123']);
  assert.equal(groups[0].group_name, 'נדלן בישראל');
  assert.equal(groups[0].member_count, 1200);
  assert.equal(groups[0].is_member, true);
});

test('uses real group headings and rejects English and Hebrew activity timestamps', () => {
  const groups = extractFacebookGroups([
    { href: 'https://www.facebook.com/groups/english', label: 'Last active 2 hours ago', text: 'Israel Real Estate\nLast active 2 hours ago', heading: 'Israel Real Estate' },
    { href: 'https://www.facebook.com/groups/hebrew', label: 'פעיל לאחרונה לפני שעה', text: 'נדלן בישראל\nפעילה לאחרונה לפני שעה' },
    { href: 'https://www.facebook.com/groups/timestamp-only', label: 'Last active yesterday', text: 'Last active yesterday' },
    { href: 'https://www.facebook.com/groups/hebrew', label: 'נדלן בישראל', text: 'נדלן בישראל' },
  ], true);
  assert.deepEqual(groups.map(group => [group.group_id, group.group_name]), [['english', 'Israel Real Estate'], ['hebrew', 'נדלן בישראל']]);
  assert.equal(cleanFacebookGroupTitle('Real Estate · Last active 2 hours ago'), 'Real Estate');
  assert.equal(cleanFacebookGroupTitle('נדלן · פעיל לאחרונה לפני שעה'), 'נדלן');
  assert.equal(cleanFacebookGroupTitle('Last active 2 hours ago'), '');
});

test('a timestamp-only duplicate link cannot hide a later real group heading', () => {
  const groups = extractFacebookGroups([
    { href: 'https://www.facebook.com/groups/123', label: 'Last active 2 hours ago' },
    { href: 'https://www.facebook.com/groups/123', label: 'Last active 2 hours ago', heading: 'Actual group name' },
  ], true);
  assert.deepEqual(groups.map(group => group.group_name), ['Actual group name']);
});

test('keeps the real title and HTTPS avatar, including when a later duplicate supplies the image', () => {
  const groups = extractFacebookGroups([
    { href: 'https://www.facebook.com/groups/123', heading: 'נדלן 🏠 בישראל', label: 'Last active yesterday' },
    { href: 'https://www.facebook.com/groups/123', heading: 'נדלן 🏠 בישראל', image: 'https://scontent.example/group.jpg?x=1' },
    { href: 'https://www.facebook.com/groups/456', heading: 'No safe image', image: 'javascript:alert(1)' },
  ], true);
  assert.equal(groups[0].group_icon, 'https://scontent.example/group.jpg?x=1');
  assert.equal(groups[1].group_icon, null);
  assert.equal(cleanFacebookGroupIcon('not a URL'), null);
  assert.equal(cleanFacebookGroupTitle(`קבוצה\u0000 ${'א'.repeat(199)}🏠`).length <= 200, true);
  assert.equal(cleanFacebookGroupTitle('Last active 2 hours ago'), '');
});

test('builds a bounded groups URL for every numeric Facebook Page', () => {
  assert.equal(facebookPageGroupsUrl('123456'), 'https://www.facebook.com/123456/groups/');
  assert.throws(() => facebookPageGroupsUrl('../other'), /invalid_facebook_page_id/);
});

test('detects Page context instead of scanning it as a personal profile', () => {
  assert.equal(isActingAsFacebookPage('Switch to your profile to see groups you have joined'), true);
  assert.equal(isActingAsFacebookPage('אתה משתמש בפייסבוק בתור עמוד'), true);
  assert.equal(isActingAsFacebookPage('הקבוצות שלך'), false);
  assert.equal(isActingAsFacebookPage(''), false);
});

test('persists every new batch before the next scroll and stops when stable', async () => {
  const batches = [];
  let reads = 0;
  let scrolls = 0;
  const all = await collectGroupsInBatches({
    readGroups: async () => {
      reads += 1;
      return reads === 1 ? [{ group_id: '1' }, { group_id: '2' }] : reads === 2 ? [{ group_id: '2' }, { group_id: '3' }] : [];
    },
    scroll: async () => { scrolls += 1; },
    pause: async () => {},
    onBatch: async (batch, total) => { batches.push({ ids: batch.map((group) => group.group_id), total }); },
  });
  assert.deepEqual(batches, [{ ids: ['1', '2'], total: 2 }, { ids: ['3'], total: 3 }]);
  assert.deepEqual(all.map((group) => group.group_id), ['1', '2', '3']);
  assert.equal(scrolls, 3);
});

test('returns partial batches at the time budget instead of running indefinitely', async () => {
  let clock = 0;
  const batches = [];
  const all = await collectGroupsInBatches({
    readGroups: async () => [{ group_id: String(clock) }],
    scroll: async () => {},
    pause: async () => { clock += 20_000; },
    now: () => clock,
    maxDurationMs: 35_000,
    maxRounds: 100,
    onBatch: async (batch) => { batches.push(batch.length); },
  });
  assert.equal(all.length, 2);
  assert.deepEqual(batches, [1, 1]);
});
