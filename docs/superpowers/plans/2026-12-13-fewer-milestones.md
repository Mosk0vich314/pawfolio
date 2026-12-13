# Fewer Milestones and Shared Photos Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the milestone collection from 12 to 7 milestones that share 3 group photos.

**Architecture:** `MILESTONE_IDS` and the rules in `src/domain/cat.ts` lose five milestones; a new group map gives each milestone its photo; `src/ui/models/collection.ts` uses it. The placeholder script, README and main spec follow.

**Tech Stack:** TypeScript, React, Vitest; Python 3.13 with Pillow for placeholders.

**Spec:** `docs/superpowers/specs/2026-12-13-fewer-milestones-design.md`

## Global Constraints

- Interface text in Italian; code, comments and commits in English.
- Milestones stay announced and deterministic, never random [R23][R26]; the cat never reacts to market moves [R25].
- Plan history and rebalances keep being recorded in storage and backup (`src/ui/actions.ts`, `src/data/db.ts` unchanged).
- Home streak goals (`STREAK_GOALS` in `src/ui/model.ts`) are not milestones and stay as they are.
- Commit after each task, message ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

- A user who had unlocked a removed milestone (e.g. `year_complete`): nothing is stored, the slot simply disappears; no crash. Covered by milestones being computed (no test needed beyond the id list).
- Two unlocked milestones of the same group show the same photo: asserted in Task 1.

---

### Task 1: Seven milestones with group photos

**Files:**
- Modify: `src/domain/cat.ts`, `src/domain/cat.test.ts`, `src/ui/models/collection.ts`, `src/ui/Collection.tsx` (doc comment), `src/ui/Collection.test.tsx`

**Interfaces:**
- Produces: `MILESTONE_IDS = ['first_contribution', 'months_6', 'months_12', 'first_diversified', 'first_reason', 'held_6_months', 'year_no_panic']`; `type PhotoGroup = 'steady' | 'choices' | 'patience'`; `MILESTONE_GROUP: Record<MilestoneId, PhotoGroup>` (steady: first_contribution, months_6, months_12; choices: first_diversified, first_reason; patience: held_6_months, year_no_panic). `HabitState` drops `planHistory` and `rebalances`.

- [ ] **Step 1: Update tests**
  - `cat.test.ts`: months test checks only months_6 (5 no, 6 yes) and months_12 (11 no, 12 yes); distinct-months test: contributions in 5 distinct months with one duplicate do not unlock `months_6`; delete the `rebalanced_once`, `plan_increase`, `year_complete` tests; fixed-order test expects `['first_contribution', 'months_6', 'months_12', 'year_no_panic']` for 12 contributions from 2025-01 at now 2026-12-13; new test `MILESTONE_GROUP` puts every id in a group and the groups are exactly steady/choices/patience; drop the two fields from the `state()` helper.
  - `Collection.test.tsx`: 7 slots; delete "reads the plan history and the rebalances"; first slot image matches `/cats\/milestone-steady\.jpg$/`; second slot is locked with text `Versa in 6 mesi diversi del piano.`; new test: a state with `first_diversified` and a `first_reason` trade gives both slots image `milestone-choices.jpg`.
- [ ] **Step 2: Run `npm test -- cat Collection`**, expect failures on ids, counts and images.
- [ ] **Step 3: Implement** the id list, remove the five rules and the two `HabitState` fields, add `PhotoGroup` and `MILESTONE_GROUP` in `cat.ts`; in `collection.ts` remove the five texts, stop passing the two fields, image `cats/milestone-${MILESTONE_GROUP[id]}.jpg`; update the "12" comments in `collection.ts` and `Collection.tsx` to 7 milestones / 3 photos.
- [ ] **Step 4: Run `npm test` and `npm run typecheck`**, expect all pass.
- [ ] **Step 5: Commit** "Cut the collection to seven milestones sharing three photos".

### Task 2: Placeholders and documents

**Files:**
- Modify: `scripts/make_placeholders.py`, `README.md` (cat photo table), `docs/superpowers/specs/2026-12-13-pawfolio-design.md` (milestone list line 168, table line 176)
- Delete: the 12 `public/cats/milestone-*.jpg`; Create: `milestone-steady.jpg`, `milestone-choices.jpg`, `milestone-patience.jpg`

- [ ] **Step 1:** In the script, replace `MILESTONES` with `MILESTONE_GROUPS = ["steady", "choices", "patience"]` (comment: same as `PhotoGroup` in src/domain/cat.ts).
- [ ] **Step 2:** Delete the 12 old milestone files (they are placeholders), run `py -3.13 scripts/make_placeholders.py`; check that `git status` shows only the 12 deletions and 3 new milestone files as content changes (mood, empty and icon files regenerate identically or show as modified; restore them with `git checkout -- public` if modified, then rerun only the three new files is not needed).
- [ ] **Step 3:** README table: milestone row lists the three files, 800 x 800, "traguardi della Collezione (costanza: versamenti; scelte: diversificato e motivo nel diario; pazienza: sei mesi e un anno senza vendite affrettate)". Spec: milestone list says the seven milestones and three shared photos, table count 3.
- [ ] **Step 4:** `npm test`, `npm run build`; expect pass.
- [ ] **Step 5: Commit** "Replace the milestone placeholders with three group photos".
