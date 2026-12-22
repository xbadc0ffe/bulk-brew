# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold set in `eval/labels/` (how it was written and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 1. Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

Precision is match / (match + wrong + over-read): 91.5%. Cards whose every gold sentence agrees (match or agreed-unread): 163 of 200 (81.5%).

## Sentences

| Population     | Sentences | match       | unread    | wrong      | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | ---------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 291 (85.1%) | 20 (5.8%) | 26 (7.6%)  | 1 (0.3%)  | 4 (1.2%)      | 0 (0.0%) | 91.5%     | 163 of 200     |
| common         | 115       | 107 (93.0%) | 2 (1.7%)  | 5 (4.3%)   | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 95.5%     | 74 of 80       |
| uncommon       | 127       | 107 (84.3%) | 9 (7.1%)  | 10 (7.9%)  | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 91.5%     | 55 of 70       |
| rare or mythic | 100       | 77 (77.0%)  | 9 (9.0%)  | 11 (11.0%) | 1 (1.0%)  | 2 (2.0%)      | 0 (0.0%) | 86.5%     | 34 of 50       |

## Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records. Examples are card names.

| Field         | Sentences | Examples                                                  |
| ------------- | --------- | --------------------------------------------------------- |
| amount        | 8         | Vessel of Nascency; Machinate; Enlistment Officer         |
| count         | 6         | Phantasmal Form; Slime Against Humanity; Thassa's Ire     |
| to            | 3         | Machinate; Enlistment Officer; Tomorrow, Azami's Familiar |
| counter       | 2         | Marath, Will of the Wild; Anthroplasm                     |
| object.count  | 2         | Path to the World Tree; Agrus Kos, Spirit of Justice      |
| keywords      | 1         | Ollenbock Escort                                          |
| object.kind   | 1         | Genju of the Fields                                       |
| object.select | 1         | Sudden Setback                                            |
| object.whose  | 1         | Serendib Djinn                                            |
| other.count   | 1         | Yoshimaru, Scrappy Stray                                  |
| stats         | 1         | Phantasmal Form                                           |
| who           | 1         | Gollum's Bite                                             |

## Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.
