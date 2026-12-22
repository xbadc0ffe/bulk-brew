# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold set in `eval/labels/` (how it was written and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 4. Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

Precision is match / (match + wrong + over-read): 98.1%. Cards whose every gold sentence agrees (match or agreed-unread): 180 of 200 (90.0%).

## Sentences

| Population     | Sentences | match       | unread    | wrong    | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | -------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 315 (92.1%) | 18 (5.3%) | 4 (1.2%) | 2 (0.6%)  | 3 (0.9%)      | 0 (0.0%) | 98.1%     | 180 of 200     |
| common         | 115       | 111 (96.5%) | 2 (1.7%)  | 1 (0.9%) | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 99.1%     | 77 of 80       |
| uncommon       | 127       | 117 (92.1%) | 8 (6.3%)  | 1 (0.8%) | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 99.2%     | 63 of 70       |
| rare or mythic | 100       | 87 (87.0%)  | 8 (8.0%)  | 2 (2.0%) | 2 (2.0%)  | 1 (1.0%)      | 0 (0.0%) | 95.6%     | 40 of 50       |

## Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records. Examples are card names.

| Field  | Sentences | Examples                     |
| ------ | --------- | ---------------------------- |
| count  | 2         | Bioshift; The Tale of Tamiyo |
| verb   | 2         | Bioshift; Deceiver of Form   |
| amount | 1         | Hollow Marauder              |

## Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.
