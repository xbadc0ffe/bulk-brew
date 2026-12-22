# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold set in `eval/labels/` (how it was written and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 2. Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

Precision is match / (match + wrong + over-read): 95.9%. Cards whose every gold sentence agrees (match or agreed-unread): 171 of 200 (85.5%).

## Sentences

| Population     | Sentences | match       | unread    | wrong     | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | --------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 306 (89.5%) | 20 (5.8%) | 11 (3.2%) | 2 (0.6%)  | 3 (0.9%)      | 0 (0.0%) | 95.9%     | 171 of 200     |
| common         | 115       | 111 (96.5%) | 3 (2.6%)  | 0 (0.0%)  | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 100.0%    | 77 of 80       |
| uncommon       | 127       | 113 (89.0%) | 9 (7.1%)  | 4 (3.1%)  | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 96.6%     | 59 of 70       |
| rare or mythic | 100       | 82 (82.0%)  | 8 (8.0%)  | 7 (7.0%)  | 2 (2.0%)  | 1 (1.0%)      | 0 (0.0%) | 90.1%     | 35 of 50       |

## Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records. Examples are card names.

| Field        | Sentences | Examples                                           |
| ------------ | --------- | -------------------------------------------------- |
| count        | 4         | Thassa's Ire; Ollenbock Escort; The Tale of Tamiyo |
| amount       | 2         | Hollow Marauder; Nekusar, the Mindrazer            |
| counter      | 2         | Marath, Will of the Wild; Anthroplasm              |
| keywords     | 1         | Ollenbock Escort                                   |
| object.whose | 1         | Serendib Djinn                                     |
| verb         | 1         | Deceiver of Form                                   |
| who          | 1         | Gollum's Bite                                      |

## Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.
