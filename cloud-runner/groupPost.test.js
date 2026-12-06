import test from 'node:test';
import assert from 'node:assert/strict';
import { publishGroupPost, postFailure, classifyGroupPage, PostStageError } from './groupPost.js';
import { callbackPayload } from './callback.js';

const job = { job_id: 'post-1', group_url: 'https://www.facebook.com/groups/3194918640747866', text: 'שורה ראשונה 👍\nשורה שנייה' };
function fakePage({ url = job.group_url, text = '', composer = true, dialogOpens = true, button = 'ready', closes = true, loginForm = false } = {}) {
  const typed = [];
  let current = url;
  const page = {
    typed, clicks: [],
    goto: async () => {}, url: () => current,
    $: async (sel) => (sel.includes('input[name="pass"]') ? (loginForm ? {} : null) : { click: async () => {} }),
    click: async (sel) => { page.clicks.push(sel); },
    waitForSelector: async () => (dialogOpens ? {} : null),
    waitForFunction: async () => { if (!closes) throw new Error('timeout'); },
    keyboard: { sendCharacter: async (t) => typed.push(t), down: async () => {}, up: async () => {}, press: async () => {} },
    evaluate: async (fn) => {
      const src = String(fn);
      if (src.includes('innerText')) return text;
      if (src.includes('data-toraff-composer')) return composer;
      if (src.includes('data-toraff-post')) return button;
      if (src.includes('.length')) return typed.join('').length;
      return '';
    },
  };
  return page;
}
const sleep = async () => {};

test('posts Hebrew/emoji text and clicks the dialog post button', async () => {
  const page = fakePage();
  const result = await publishGroupPost(page, job, { sleep });
  assert.deepEqual(page.typed, ['שורה ראשונה 👍', 'שורה שנייה']);
  assert.ok(page.clicks.includes('[data-toraff-post="1"]'));
  assert.equal(result.status, 'completed');
  assert.equal(result.pending_approval, false);
});
test('flags group posts held for admin approval', async () => {
  const result = await publishGroupPost(fakePage({ text: 'הפוסט שלך ממתין לאישור' }), job, { sleep });
  assert.equal(result.pending_approval, true);
});
for (const [name, options, stage, code] of [
  ['login wall', { loginForm: true }, 'session', 'facebook_sign_in_required'],
  ['checkpoint', { url: 'https://www.facebook.com/checkpoint/1' }, 'session', 'facebook_checkpoint'],
  ['not a member', { composer: false, text: 'הצטרפות לקבוצה' }, 'composer', 'not_group_member'],
  ['missing composer', { composer: false }, 'composer', 'composer_not_found'],
  ['disabled post button', { button: 'disabled' }, 'submit', 'post_button_disabled'],
  ['dialog never closes', { closes: false }, 'confirm', 'post_not_confirmed'],
]) {
  test(`reports ${name} with its stage and code`, async () => {
    await assert.rejects(publishGroupPost(fakePage(options), job, { sleep }), (error) => error instanceof PostStageError && error.stage === stage && error.code === code);
  });
}
test('rejects non-group URLs before opening Facebook', async () => {
  await assert.rejects(publishGroupPost(fakePage(), { ...job, group_url: 'https://evil.example/groups/1' }, { sleep }), (e) => e.code === 'invalid_group_url');
});
test('failure payload names stage and reason, never generic cloud_task_failed, and redacts secrets', () => {
  const failure = postFailure(new PostStageError('composer', 'not_group_member', 'החשבון אינו חבר'));
  assert.equal(failure.error, 'פתיחת תיבת הכתיבה · not_group_member: החשבון אינו חבר');
  assert.equal(postFailure(new Error('boom token=abc123')).error, 'שגיאה לא צפויה · runner_exception: boom token=[redacted]');
  const body = callbackPayload({ job_id: 'post-1' }, failure);
  assert.equal(body.action, 'report');
  assert.equal(body.stage, 'composer');
  assert.equal(body.failure_code, 'not_group_member');
  assert.ok(!/cloud_task_failed/.test(body.error));
});
test('classifies unavailable groups', () => {
  assert.equal(classifyGroupPage({ url: job.group_url, text: "This content isn't available right now", hasLoginForm: false })?.code, 'group_unavailable');
});
import { COMPOSER_PATTERN, composerLabel } from './groupPost.js';
test('composer labels match English and Hebrew variants', () => {
  for (const raw of ['Write something...', 'write something', '  Write   something…', 'WRITE SOMETHING', 'כתבו משהו...', 'יצירת פוסט', "What's on your mind?"]) assert.ok(COMPOSER_PATTERN.test(composerLabel(raw)), raw);
  for (const raw of ['Write somethings', 'Rewrite something', 'Post']) assert.ok(!COMPOSER_PATTERN.test(composerLabel(raw)), raw);
});
