# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold sets in `eval/labels/` (how they were written, what held out means, and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 8.

Precision is match / (match + wrong + over-read). The sets are scored apart and never added together: the first is used to fix the reader, so only the held-out set and the final set stay blind measures. The final set also scores labels and wants, and is the acceptance measure before a consumer of labels moves.

## First set (used to fix the reader)

Precision 98.1%. Cards whose every gold sentence agrees (match or agreed-unread): 183 of 200 (91.5%).

Every miss, with expected and got, is in `data/review/labels/gold-misses.md` (not committed).

### Sentences

| Population     | Sentences | match       | unread    | wrong    | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | -------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 342       | 318 (93.0%) | 15 (4.4%) | 4 (1.2%) | 2 (0.6%)  | 3 (0.9%)      | 0 (0.0%) | 98.1%     | 183 of 200     |
| common         | 115       | 112 (97.4%) | 1 (0.9%)  | 1 (0.9%) | 0 (0.0%)  | 1 (0.9%)      | 0 (0.0%) | 99.1%     | 78 of 80       |
| uncommon       | 127       | 119 (93.7%) | 6 (4.7%)  | 1 (0.8%) | 0 (0.0%)  | 1 (0.8%)      | 0 (0.0%) | 99.2%     | 65 of 70       |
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

Precision 95.8%. Cards whose every gold sentence agrees (match or agreed-unread): 168 of 200 (84.0%).

Held out: counts only, no card names. Its misses are in `data/review/labels/gold-misses-held-out.md` (not committed), which is not read while the reader or its grammar is being changed.

### Sentences

| Population     | Sentences | match       | unread     | wrong     | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | ---------- | --------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 339       | 295 (87.0%) | 22 (6.5%)  | 13 (3.8%) | 0 (0.0%)  | 9 (2.7%)      | 0 (0.0%) | 95.8%     | 168 of 200     |
| common         | 109       | 104 (95.4%) | 3 (2.8%)   | 2 (1.8%)  | 0 (0.0%)  | 0 (0.0%)      | 0 (0.0%) | 98.1%     | 75 of 80       |
| uncommon       | 117       | 98 (83.8%)  | 6 (5.1%)   | 6 (5.1%)  | 0 (0.0%)  | 7 (6.0%)      | 0 (0.0%) | 94.2%     | 59 of 70       |
| rare or mythic | 113       | 93 (82.3%)  | 13 (11.5%) | 5 (4.4%)  | 0 (0.0%)  | 2 (1.8%)      | 0 (0.0%) | 94.9%     | 34 of 50       |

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

## Final set (records, labels and wants)

Precision 97.5%. Cards whose every gold sentence agrees (match or agreed-unread): 126 of 144 (87.5%).

Held out: counts only, no card names. Its misses are in `data/review/labels/gold-misses-final.md` (not committed), which is not read while the reader or its grammar, the label rules, the wants grammar or the guidelines are being changed.

### Sentences

| Population     | Sentences | match       | unread    | wrong    | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | -------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 250       | 230 (92.0%) | 12 (4.8%) | 4 (1.6%) | 2 (0.8%)  | 2 (0.8%)      | 0 (0.0%) | 97.5%     | 126 of 144     |
| common         | 89        | 87 (97.8%)  | 1 (1.1%)  | 0 (0.0%) | 0 (0.0%)  | 1 (1.1%)      | 0 (0.0%) | 100.0%    | 55 of 56       |
| uncommon       | 81        | 75 (92.6%)  | 4 (4.9%)  | 2 (2.5%) | 0 (0.0%)  | 0 (0.0%)      | 0 (0.0%) | 97.4%     | 43 of 49       |
| rare or mythic | 80        | 68 (85.0%)  | 7 (8.8%)  | 2 (2.5%) | 2 (2.5%)  | 1 (1.3%)      | 0 (0.0%) | 94.4%     | 28 of 39       |

### Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records.

| Field  | Sentences |
| ------ | --------- |
| count  | 2         |
| amount | 1         |
| object | 1         |
| verb   | 1         |

### Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.

### Labels

Expected labels 196: found 180, missing 11, a stated attribute wrong 5. Recall 91.8%. False labels (a `notLabels` label the reader gave): 2, on 2 cards. Cards with every expected label found and no false label: 122 of the 134 cards that expect a label or rule one out (91.0%). Reader labels the gold does not list (not errors): 27.

All labels, then the ten labels the gold expects most:

| Label            | Expected | Found | Missing | Attribute wrong | False labels | Recall |
| ---------------- | -------- | ----- | ------- | --------------- | ------------ | ------ |
| All              | 196      | 180   | 11      | 5               | 2            | 91.8%  |
| pump             | 30       | 30    | 0       | 0               | 0            | 100.0% |
| counters         | 25       | 21    | 3       | 1               | 0            | 84.0%  |
| removal          | 19       | 18    | 0       | 1               | 0            | 94.7%  |
| token-maker      | 15       | 14    | 1       | 0               | 0            | 93.3%  |
| card-advantage   | 14       | 11    | 2       | 1               | 0            | 78.6%  |
| player-damage    | 13       | 13    | 0       | 0               | 0            | 100.0% |
| card-flow        | 10       | 10    | 0       | 0               | 1            | 100.0% |
| protection       | 8        | 7     | 0       | 1               | 0            | 87.5%  |
| sacrifice-outlet | 8        | 8     | 0       | 0               | 1            | 100.0% |
| tempo            | 6        | 6     | 0       | 0               | 0            | 100.0% |

Labels with a stated attribute wrong, by attribute (a label counts once under each attribute that differed):

| Attribute  | Labels |
| ---------- | ------ |
| repeatable | 3      |
| kind       | 1      |
| scope      | 1      |

### Wants

Expected wants 126: found 114, missing 9, a stated field wrong 3. Recall 90.5%. False wants (a want the card does not meet by itself, on a card the gold says wants nothing): 2, on 2 of 54 such cards. Cards with every expected want found and no false want: 112 of the 124 cards that expect a want or want nothing (90.3%). Read reader wants the gold does not list (not errors): 40; pieces the reader left unread: 5.

All wants, then by place, by strength, and the ten events and states the gold expects most:

| Wants             | Expected | Found | Missing | Field wrong | Recall |
| ----------------- | -------- | ----- | ------- | ----------- | ------ |
| All               | 126      | 114   | 9       | 3           | 90.5%  |
| from trigger      | 50       | 48    | 1       | 1           | 96.0%  |
| from effect       | 43       | 36    | 6       | 1           | 83.7%  |
| from cost         | 18       | 17    | 1       | 0           | 94.4%  |
| from condition    | 15       | 13    | 1       | 1           | 86.7%  |
| strength needs    | 93       | 87    | 5       | 1           | 93.5%  |
| strength scales   | 23       | 20    | 2       | 1           | 87.0%  |
| strength bonus    | 9        | 6     | 2       | 1           | 66.7%  |
| strength drawback | 1        | 1     | 0       | 0           | 100.0% |
| state control     | 49       | 46    | 2       | 1           | 93.9%  |
| enters            | 26       | 26    | 0       | 0           | 100.0% |
| state graveyard   | 10       | 7     | 3       | 0           | 70.0%  |
| attack            | 6        | 6     | 0       | 0           | 100.0% |
| cast              | 6        | 6     | 0       | 0           | 100.0% |
| state counters    | 6        | 5     | 1       | 0           | 83.3%  |
| damage            | 3        | 3     | 0       | 0           | 100.0% |
| dies              | 3        | 3     | 0       | 0           | 100.0% |
| state hand        | 3        | 1     | 1       | 1           | 33.3%  |
| gain-life         | 2        | 2     | 0       | 0           | 100.0% |

Wants with a stated field wrong, by field (a want counts once under each field that differed):

| Field     | Wants |
| --------- | ----- |
| self      | 2     |
| opponents | 1     |
| who       | 1     |
