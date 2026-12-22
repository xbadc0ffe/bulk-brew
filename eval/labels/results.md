# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold set in `eval/labels/` (how it was written and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 1. Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

Precision is match / (match + wrong + over-read): 95.6%. Cards whose every gold sentence agrees (match or agreed-unread): 169 of 200 (84.5%).

## Sentences

| Population     | Sentences | match       | unread    | wrong     | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | --------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 304 (88.9%) | 20 (5.8%) | 13 (3.8%) | 1 (0.3%)  | 4 (1.2%)      | 0 (0.0%) | 95.6%     | 169 of 200     |
| common         | 115       | 110 (95.7%) | 2 (1.7%)  | 2 (1.7%)  | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 98.2%     | 76 of 80       |
| uncommon       | 127       | 112 (88.2%) | 9 (7.1%)  | 5 (3.9%)  | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 95.7%     | 58 of 70       |
| rare or mythic | 100       | 82 (82.0%)  | 9 (9.0%)  | 6 (6.0%)  | 1 (1.0%)  | 2 (2.0%)      | 0 (0.0%) | 92.1%     | 35 of 50       |

## Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records. Examples are card names.

| Field        | Sentences | Examples                                                  |
| ------------ | --------- | --------------------------------------------------------- |
| count        | 4         | Phantasmal Form; Thassa's Ire; Ollenbock Escort           |
| to           | 3         | Machinate; Enlistment Officer; Tomorrow, Azami's Familiar |
| amount       | 2         | Hollow Marauder; Nekusar, the Mindrazer                   |
| counter      | 2         | Marath, Will of the Wild; Anthroplasm                     |
| keywords     | 1         | Ollenbock Escort                                          |
| object.whose | 1         | Serendib Djinn                                            |
| stats        | 1         | Phantasmal Form                                           |
| who          | 1         | Gollum's Bite                                             |

## Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.
