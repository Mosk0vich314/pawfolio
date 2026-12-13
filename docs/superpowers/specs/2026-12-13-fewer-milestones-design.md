# Fewer milestones and shared milestone photos

Date: 2026-12-13. Status: approved by the user.

## Intent

The user has to find a real cat photo for every placeholder in `public/cats/`. Nineteen photos are too many, and the
twelve milestone photos are most of them. The collection shrinks and milestones share photos, so only ten photos are
needed (4 moods, 3 milestone groups, 3 empty states).

## Approaches

1. Fewer milestones, one photo each: fewer photos, but every milestone still needs its own.
2. Same twelve milestones, photos shared by group: few photos, but a long list where many unlocks repeat a photo.
3. Fewer milestones and shared photos (chosen by the user): the shortest list of photos and a shorter collection.

## Design

- Milestones go from 12 to 7, in this order: `first_contribution`, `months_6`, `months_12`, `first_diversified`,
  `first_reason`, `held_6_months`, `year_no_panic`. Removed: `months_3`, `months_24`, `rebalanced_once`,
  `plan_increase`, `year_complete`. The remaining rules do not change.
- Three milestone photos (800 x 800), one per group, mapped in code:
  - `milestone-steady.jpg` ("costanza"): `first_contribution`, `months_6`, `months_12`.
  - `milestone-choices.jpg` ("scelte"): `first_diversified`, `first_reason`.
  - `milestone-patience.jpg` ("pazienza"): `held_6_months`, `year_no_panic`.
- The collection shows one slot per milestone (7). An unlocked slot shows its group photo; a locked slot still shows
  the announced rule [R23][R26].
- Milestones are computed from the data on every render and never stored, so no data migration is needed.
- Plan amount history and acted-on rebalances keep being recorded and stay in the backup format, although no
  milestone reads them now (call made by Claude, to keep existing backups compatible).
- The twelve old milestone placeholders are deleted and the three new ones generated with
  `scripts/make_placeholders.py` (the old files are still placeholders). Moods and empty states are unchanged.
- Tests, the placeholder script, README and the main spec are updated to match.

## Non-goals

- No change to moods, empty states, icons or milestone rules beyond removing five of them.
