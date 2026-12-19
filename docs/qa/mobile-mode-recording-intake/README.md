# Squad OS Mobile-Mode QA Recording Intake

Temporary, evidence-only PR for the full Squad OS mobile-mode walkthrough.

## Upload the recording

1. Open this pull request's **Conversation** tab.
2. Add a new comment.
3. Drag the MP4 recording into the comment box (or use the attachment control), wait for the upload to finish, and post the comment.
4. If the upload is rejected because of file size, split the recording into sequential parts (for example, `mobile-audit-part-01.mp4`, `mobile-audit-part-02.mp4`) and attach each part in separate comments. Keep the original order and do not reduce the resolution unless necessary.

## Audit scope

The recording will be reviewed as a user journey across the full Squad OS application. Findings will be compared with the earlier Desktop-Site-mode recording and classified as:

- Common issues across both recordings
- Desktop-Site-mode-only presentation effects (not bugs unless independently reproduced)
- Mobile-mode-only issues
- Regressions or state changes after a user action
- Unverified observations requiring source/log inspection

Each finding should include the section, timestamp, preceding user action, observed result, expected result, severity, dependencies, and proposed fix.

## Scope guardrails

- Evidence intake only: no app code, database schema, Supabase policy, migration, or production change.
- Do not merge this PR.
- Do not commit the raw video as a repository binary. Keep it as a PR conversation attachment.
- This PR is temporary and may be closed after the recording has been reviewed and the audit findings have been transferred to the appropriate existing workstream.
