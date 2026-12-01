# Broker 24-hour reminder drafts

These are prepared drafts, not submitted or approved Meta templates. Automatic sends remain blocked: the saved `broker_nonresponse_template_name` is empty and must not contain a suggested or placeholder name.

## Male body

```text
היי {{1}}, כאן ריטה מ-TORAFF. שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך. מוכן שאשלח לך הודעה מוקלטת קצרה להדגמה ולהראות איך זה עובד עבורך?
```

## Female body

```text
היי {{1}}, כאן ריטה מ-TORAFF. שמתי לב שעוד לא הספקת להמשיך את ההצטרפות שלך. מוכנה שאשלח לך הודעה מוקלטת קצרה להדגמה ולהראות איך זה עובד עבורך?
```

## Manual preparation and configuration

- Submit each body separately in Meta WhatsApp Manager, language Hebrew (`he`), with one body parameter: the recipient's first name. No header, footer, media or buttons are required by this send contract.
- Use an appropriate Meta category for invitation/demo outreach; approval is decided by Meta, not the app.
- Suggested names are `toraff_broker_nonresponse_male_v1` and `toraff_broker_nonresponse_female_v1`. They are suggestions only, not configured names or evidence of approval.
- The current saved configuration accepts one template name. Only configure a real name after approval. The sender verifies its live Meta status, Hebrew language and exact body against the recipient's resolved gender. A template for the other gender stays blocked; do not substitute masculine text for a known female recipient. Supporting simultaneous configured names would require a separate configuration change.
- Unknown gender defaults to male. Saved/detected profile gender takes priority; the sender never infers gender from the template, sender or name.
- Sending requires an eligible broker outreach invitation, roughly 24 hours elapsed, no inbound reply, no engagement/login/link click and no opt-out. Eligibility is rechecked before sending. Rehearsal/non-outreach accounts are not enrolled.
- No external submission is performed by preparing these drafts. Existing invitation-specific submission tools must not be repurposed to send a reminder or silently register it as approved.
- `prepareBrokerReminderSubmission(gender)` prepares the exact POST body for the project's existing authorized Meta `message_templates` creation pattern, including the first-name example. It performs no network request, updates no configuration and returns no approval status. An explicit authorized submission step is still required; OTP/authentication template creation is unrelated and must remain unchanged.