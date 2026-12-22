# Labeller gold set results

Written by `npm run labels:gold` (packages/pipeline/src/labels-gold.ts) from the blind gold sets in `eval/labels/` (how they were written, what held out means, and the matching rule: `eval/labels/README.md`). Pack 2026-12-21; grammar `config/labeller.json` version 4.

Precision is match / (match + wrong + over-read). The sets are scored apart and never added together: the first is used to fix the reader, so only the held-out set and the final set stay blind measures. The final set also scores labels and wants, and is the acceptance measure before a consumer of labels moves.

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

## Final set (records, labels and wants)

Precision 97.0%. Cards whose every gold sentence agrees (match or agreed-unread): 122 of 144 (84.7%).

Held out: counts only, no card names. Its misses are in `data/review/labels/gold-misses-final.md` (not committed), which is not read while the reader or its grammar, the label rules, the wants grammar or the guidelines are being changed.

### Sentences

| Population     | Sentences | match       | unread    | wrong    | over-read | agreed-unread | missing  | Precision | Cards agreeing |
| -------------- | --------- | ----------- | --------- | -------- | --------- | ------------- | -------- | --------- | -------------- |
| All            | 250       | 226 (90.4%) | 15 (6.0%) | 5 (2.0%) | 2 (0.8%)  | 2 (0.8%)      | 0 (0.0%) | 97.0%     | 122 of 144     |
| common         | 89        | 86 (96.6%)  | 2 (2.2%)  | 0 (0.0%) | 0 (0.0%)  | 1 (1.1%)      | 0 (0.0%) | 100.0%    | 54 of 56       |
| uncommon       | 81        | 75 (92.6%)  | 4 (4.9%)  | 2 (2.5%) | 0 (0.0%)  | 0 (0.0%)      | 0 (0.0%) | 97.4%     | 43 of 49       |
| rare or mythic | 80        | 65 (81.3%)  | 9 (11.3%) | 3 (3.8%) | 2 (2.5%)  | 1 (1.3%)      | 0 (0.0%) | 92.9%     | 25 of 39       |

### Wrong sentences by field

A wrong sentence counts once under each field that differed; `count` is the number of records.

| Field        | Sentences |
| ------------ | --------- |
| amount       | 1         |
| count        | 1         |
| keywords     | 1         |
| object       | 1         |
| object.whose | 1         |
| verb         | 1         |

### Ability shapes

Aligned sentences whose ability shape differs from the gold's (not part of the counts above): 0.

### Labels

Expected labels 196: found 179, missing 14, a stated attribute wrong 3. Recall 91.3%. False labels (a `notLabels` label the reader gave): 2, on 2 cards. Cards with every expected label found and no false label: 120 of the 134 cards that expect a label or rule one out (89.6%). Reader labels the gold does not list (not errors): 16.

All labels, then the ten labels the gold expects most:

| Label            | Expected | Found | Missing | Attribute wrong | False labels | Recall |
| ---------------- | -------- | ----- | ------- | --------------- | ------------ | ------ |
| All              | 196      | 179   | 14      | 3               | 2            | 91.3%  |
| pump             | 30       | 30    | 0       | 0               | 0            | 100.0% |
| counters         | 25       | 20    | 3       | 2               | 0            | 80.0%  |
| removal          | 19       | 19    | 0       | 0               | 0            | 100.0% |
| token-maker      | 15       | 14    | 1       | 0               | 0            | 93.3%  |
| card-advantage   | 14       | 12    | 2       | 0               | 0            | 85.7%  |
| player-damage    | 13       | 13    | 0       | 0               | 0            | 100.0% |
| card-flow        | 10       | 10    | 0       | 0               | 1            | 100.0% |
| protection       | 8        | 5     | 2       | 1               | 0            | 62.5%  |
| sacrifice-outlet | 8        | 8     | 0       | 0               | 1            | 100.0% |
| tempo            | 6        | 6     | 0       | 0               | 0            | 100.0% |

Labels with a stated attribute wrong, by attribute (a label counts once under each attribute that differed):

| Attribute  | Labels |
| ---------- | ------ |
| repeatable | 1      |
| scope      | 1      |
| side       | 1      |

### Wants

Expected wants 126: found 101, missing 20, a stated field wrong 5. Recall 80.2%. False wants (a want the card does not meet by itself, on a card the gold says wants nothing): 1, on 1 of 54 such cards. Cards with every expected want found and no false want: 103 of the 124 cards that expect a want or want nothing (83.1%). Read reader wants the gold does not list (not errors): 16; pieces the reader left unread: 5.

All wants, then by place, by strength, and the ten events and states the gold expects most:

| Wants             | Expected | Found | Missing | Field wrong | Recall |
| ----------------- | -------- | ----- | ------- | ----------- | ------ |
| All               | 126      | 101   | 20      | 5           | 80.2%  |
| from trigger      | 50       | 47    | 3       | 0           | 94.0%  |
| from effect       | 43       | 34    | 8       | 1           | 79.1%  |
| from cost         | 18       | 9     | 6       | 3           | 50.0%  |
| from condition    | 15       | 11    | 3       | 1           | 73.3%  |
| strength needs    | 93       | 77    | 13      | 3           | 82.8%  |
| strength scales   | 23       | 19    | 3       | 1           | 82.6%  |
| strength bonus    | 9        | 4     | 4       | 1           | 44.4%  |
| strength drawback | 1        | 1     | 0       | 0           | 100.0% |
| state control     | 49       | 36    | 9       | 4           | 73.5%  |
| enters            | 26       | 25    | 1       | 0           | 96.2%  |
| state graveyard   | 10       | 7     | 3       | 0           | 70.0%  |
| attack            | 6        | 5     | 1       | 0           | 83.3%  |
| cast              | 6        | 6     | 0       | 0           | 100.0% |
| state counters    | 6        | 4     | 2       | 0           | 66.7%  |
| damage            | 3        | 3     | 0       | 0           | 100.0% |
| dies              | 3        | 3     | 0       | 0           | 100.0% |
| state hand        | 3        | 1     | 1       | 1           | 33.3%  |
| gain-life         | 2        | 2     | 0       | 0           | 100.0% |

Wants with a stated field wrong, by field (a want counts once under each field that differed):

| Field       | Wants |
| ----------- | ----- |
| object.kind | 3     |
| opponents   | 1     |
| self        | 1     |
| who         | 1     |
