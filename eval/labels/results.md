# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold sets in `eval/labels/` (how they were written, what held out means, and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 4.

Precision is match / (match + wrong + over-read). The sets are scored apart and never added together: the first is used to fix the reader, so only the held-out set stays a blind measure.

## First set (used to fix the reader)

Precision 98.1%. Cards whose every gold sentence agrees (match or agreed-unread): 180 of 200 (90.0%).

Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

### Sentences

| Population     | Sentences | match       | unread    | wrong    | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | -------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 315 (92.1%) | 18 (5.3%) | 4 (1.2%) | 2 (0.6%)  | 3 (0.9%)      | 0 (0.0%) | 98.1%     | 180 of 200     |
| common         | 115       | 111 (96.5%) | 2 (1.7%)  | 1 (0.9%) | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 99.1%     | 77 of 80       |
| uncommon       | 127       | 117 (92.1%) | 8 (6.3%)  | 1 (0.8%) | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 99.2%     | 63 of 70       |
| rare or mythic | 100       | 87 (87.0%)  | 8 (8.0%)  | 2 (2.0%) | 2 (2.0%)  | 1 (1.0%)      | 0 (0.0%) | 95.6%     | 40 of 50       |

### Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records. Examples are card names.

| Field  | Sentences | Examples                     |
| ------ | --------- | ---------------------------- |
| count  | 2         | Bioshift; The Tale of Tamiyo |
| verb   | 2         | Bioshift; Deceiver of Form   |
| amount | 1         | Hollow Marauder              |

### Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.

## Held-out set

Precision 95.7%. Cards whose every gold sentence agrees (match or agreed-unread): 165 of 200 (82.5%).

Held out: counts only, no card names. Its misses are in `data/review/labels/gold-misses-held-out.md` (not committed), which is not read while the reader or its grammar is being changed.

### Sentences

| Population     | Sentences | match       | unread     | wrong     | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | ---------- | --------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 339       | 292 (86.1%) | 25 (7.4%)  | 13 (3.8%) | 0 (0.0%)  | 9 (2.7%)      | 0 (0.0%) | 95.7%     | 165 of 200     |
| common         | 109       | 103 (94.5%) | 4 (3.7%)   | 2 (1.8%)  | 0 (0.0%)  | 0 (0.0%)      | 0 (0.0%) | 98.1%     | 74 of 80       |
| uncommon       | 117       | 97 (82.9%)  | 7 (6.0%)   | 6 (5.1%)  | 0 (0.0%)  | 7 (6.0%)      | 0 (0.0%) | 94.2%     | 58 of 70       |
| rare or mythic | 113       | 92 (81.4%)  | 14 (12.4%) | 5 (4.4%)  | 0 (0.0%)  | 2 (1.8%)      | 0 (0.0%) | 94.8%     | 33 of 50       |

### Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records.

| Field        | Sentences |
| ------------ | --------- |
| amount       | 4         |
| object.types | 3         |
| count        | 2         |
| duration     | 2         |
| keywords     | 2         |
| object       | 2         |
| stats        | 1         |
| verb         | 1         |

### Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.
