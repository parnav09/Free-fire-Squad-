# Strat Meet Phase 1 — User QA Fix Tracker

This is a tracking-only draft PR. It records issues reported during real user acceptance testing. No application code, migrations, or production deployment are included in this PR.

## Reported fixes — pending implementation

### Full Map entry and Choose Map gallery
- [ ] Remove the small arrow shown in the Full Map UI.
- [ ] Improve map thumbnail/image loading performance so images appear faster.
- [ ] Set Choose Map order exactly:
  1. Bermuda
  2. Purgatory
  3. Kalahari
  4. Nexterra
  5. Solara
  6. Alpine
  7. Bermuda Remastered
- [ ] Remove technical image metadata such as image dimensions from user-facing cards. Show only the map image and map name.
- [ ] Center-align each map name within its card and keep card spacing/alignment correct after the UI change.

### Desktop mouse navigation
- [ ] Make mouse-wheel scrolling/navigation through the Choose Map gallery smoother and more controlled on desktop. Avoid abrupt/jumpy movement when browsing from one map card to another. Preserve existing map selection behavior and do not regress canvas zoom/pan interactions.

## User verification notes
- [x] User reports that opening a selected map displays the map correctly: no reported crop, stretch, orientation, or blank/black-area issue.
- [ ] Remaining Phase 1 and Phase 2 acceptance checks are still in progress; add new findings here as the user reports them.

## Scope and release guardrails
- This PR is documentation/tracking only.
- Implement fixes in a separate implementation PR after QA notes are complete or the user explicitly asks to start implementation.
- Do not merge or deploy this tracker PR without explicit user approval.
