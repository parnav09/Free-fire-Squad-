# Legacy standalone Evaluation tab retirement

## Scope

This cleanup retires only the old standalone **Evaluation** workspace entry and its five-dimension `daily_scores` submission form.

- Removed the standalone Evaluation route from desktop navigation, mobile navigation metadata, and the More Tools list.
- Removed the legacy form UI, its submit handler, date-refresh state, score-draft state, and form-only styles.
- Renamed the small privacy-note style still used by the existing Assignments screen so it no longer depends on the retired form stylesheet.

## Explicitly preserved

- The current **Evolution** workspace and its two sections: Daily Evolution and Rubric Studio.
- `PeerDailyEvaluationWorkspace`, `RubricRoleWeightEditor`, `PeerMyEvolutionDashboard`, and the peer IGL rubric / operations workflows.
- Existing `daily_scores` and `daily_score_feedback` records and the read-only history loader still used by Weekly Review / Player Trends.
- The existing session-linked advanced rubric inside Planning & Training. It is not the retired standalone tab.
- All Supabase schemas, migrations, policies, historical rows, reminders, and push delivery configuration.

## Safety boundary

This is a frontend/navigation retirement only. It does not drop database tables, delete evaluation history, apply migrations, reset data, merge to main, or deploy production.

## Verification

The Evolution regression tests now assert that the old standalone route is absent while the new peer Evolution workspace and Rubric Studio remain mounted. Historical Daily Scores remain wired only to the read-only legacy history view.
