# Card needs: coverage over the pack

Written by `npm run needs:report` (packages/pipeline/src/needs-report.ts). Pack 2026-12-14, 34238 cards; config t6.c4.r2.a11.s9.l7.w13.k3.h11.n8.qfhj4a0.p1ea5y7w.g1f0e8xl. The full unparsed work list is in `data/review/needs/unparsed.md` (not committed).

## Abilities

| Cards                              | Abilities | Parsed cleanly | Share | No game-state fallback | Share |
| ---------------------------------- | --------- | -------------- | ----- | ---------------------- | ----- |
| Whole pack                         | 64573     | 62797          | 97.2% | 61516                  | 95.3% |
| Without Un-sets                    | 61870     | 60366          | 97.6% | 59276                  | 95.8% |
| Commons and uncommons (no Un-sets) | 35735     | 35236          | 98.6% | 34773                  | 97.3% |

Parsed cleanly: every part of the ability was read, by a template or by the game-state fallback. No game-state fallback: every part was read by a template that names what it reads.

1676 cards have an unparsed ability. Why abilities were left unparsed (the first reason in each):

| Reason                  | Abilities |
| ----------------------- | --------- |
| condition               | 437       |
| unread type             | 338       |
| unread card type        | 248       |
| trigger                 | 219       |
| unread counters         | 159       |
| unread graveyard        | 90        |
| cost                    | 55        |
| unread tokens           | 52        |
| unread commander        | 42        |
| unread number of        | 27        |
| unread life             | 21        |
| unread instead          | 19        |
| unread sacrifice        | 19        |
| unread energy           | 12        |
| unread discard          | 12        |
| unread devotion         | 9         |
| unread qualifier kicked | 9         |
| unread power            | 8         |

1412 conditions, trigger events, and cost parts no template reads name no resource word or type, so the reader takes them as game state (`resourceWords` in config/card-needs.json). The most common:

| Read as game state                                                         | Cards | Commons and uncommons |
| -------------------------------------------------------------------------- | ----- | --------------------- |
| `condition: if: you would draw a card`                                     | 18    | 0                     |
| `condition: if: a creature dealt damage this way would die this turn`      | 14    | 8                     |
| `condition: if: a creature an opponent controls would die`                 | 10    | 1                     |
| `condition: unless: their controller pays {M} for each of those creatures` | 9     | 5                     |
| `condition: if: ~ would enter`                                             | 9     | 0                     |
| `condition: if you don't put the card into your hand`                      | 8     | 6                     |
| `trigger: a player taps a land for mana`                                   | 8     | 1                     |
| `trigger: a player cycles a card`                                          | 7     | 7                     |

Top unparsed shapes (names, numbers, types, and mana symbols normalized):

| Shape                                                                           | Cards | Commons and uncommons | Examples                                                                             |
| ------------------------------------------------------------------------------- | ----- | --------------------- | ------------------------------------------------------------------------------------ |
| `trigger: a source you control deals noncombat damage to an opponent`           | 7     | 3                     | Asgardian Inspiration; Chandra's Incinerator; Chandra's Pyreling                     |
| `unread type: … TYPE ….`                                                        | 7     | 1                     | Earl of Squirrel; Hivestone; Rin and Seri, Inseparabler                              |
| `unread graveyard: Once during … … from your graveyard.`                        | 7     | 0                     | Danitha, New Benalia's Light; Edgar, Master Machinist; Gisa and Geralf               |
| `unread type: it assembles a TYPE.`                                             | 6     | 6                     | Garbage Elemental; Joyride Rigger; Overt Operative                                   |
| `trigger: a time counter is removed from ~ while it's exiled`                   | 6     | 0                     | Aeon Chronicler; Benalish Commander; Detritivore                                     |
| `trigger: enchanted TYPE is put into a graveyard`                               | 5     | 5                     | Genju of the Cedars; Genju of the Falls; Genju of the Fens                           |
| `trigger: the fourth plan counter is put on ~`                                  | 5     | 5                     | Claim the Kingdom; Death to Our Enemies; Political Triumph                           |
| `unread card type: Commander enchantment`                                       | 5     | 5                     | Taught by Bruce Tarl; Taught by Narset; Taught by Serra                              |
| `unread commander: Spell commander`                                             | 5     | 5                     | Clear, the Mind; Gather, the Townsfolk; Lava, Axe                                    |
| `condition: if a spell or ability an opponent controls causes you to discard ~` | 5     | 2                     | Dodecapod; Loxodon Smiter; Nullhide Ferox                                            |
| `unread type: TYPE`                                                             | 5     | 2                     | Alberix, the Trade Planet; Maître Tree; The Urza Finder                              |
| `unread commander: …, a TYPE card can also be your commander.`                  | 5     | 0                     | Chandra, Pride of Avishkar; Huatli, Inventor's Inspiration; Nissa, Pride of Zendikar |
| `unread type: Return … TYPE you control to their owner's hand.`                 | 4     | 4                     | Barrel Down Sokenzan; Charge Across the Araba; Plow Through Reito                    |
| `condition: if a card left your graveyard this turn`                            | 4     | 2                     | Gau, Feral Youth; Living History; Primary Research                                   |
| `unread type: ~ …, TYPE, TYPE, and TYPE.`                                       | 4     | 2                     | Burakos, Party Leader; Stonework Packbeast; Tajuru Paragon                           |

## Cards

The most severe kind among a card's abilities (an unparsed ability counts as a need). 3118 cards supply some need of their own.

| Cards | need | bonus | drawback | unconditional |
| ----- | ---- | ----- | -------- | ------------- |
| 34238 | 9363 | 766   | 222      | 23887         |

Resource references by family and kind (an alternative counts once per resource):

| Family                    | Refs | need | bonus | drawback |
| ------------------------- | ---- | ---- | ----- | -------- |
| tribe                     | 2715 | 2453 | 208   | 54       |
| type                      | 1670 | 1452 | 180   | 38       |
| counters                  | 1280 | 1218 | 51    | 11       |
| subtype                   | 809  | 720  | 80    | 9        |
| land                      | 788  | 564  | 111   | 113      |
| graveyard:creature        | 730  | 695  | 35    | 0        |
| graveyard:any             | 692  | 551  | 125   | 16       |
| colored                   | 516  | 477  | 37    | 2        |
| spells                    | 375  | 366  | 9     | 0        |
| cast:noncreature          | 222  | 212  | 9     | 1        |
| lifegain                  | 219  | 200  | 18    | 1        |
| cast:tribe                | 210  | 210  | 0     | 0        |
| graveyard:instant-sorcery | 210  | 185  | 25    | 0        |
| tokens                    | 208  | 203  | 4     | 1        |
| commander                 | 166  | 138  | 28    | 0        |
| death                     | 164  | 164  | 0     | 0        |
| discard                   | 147  | 83   | 64    | 0        |
| cast:subtype              | 137  | 110  | 27    | 0        |
| power                     | 131  | 114  | 12    | 5        |
| keyword                   | 123  | 114  | 9     | 0        |
| energy                    | 118  | 113  | 0     | 5        |
| graveyard:artifact        | 115  | 111  | 4     | 0        |
| graveyard:tribe           | 113  | 107  | 6     | 0        |
| graveyard:land            | 110  | 98   | 12    | 0        |
| cast:artifact             | 86   | 86   | 0     | 0        |
| graveyard:subtype         | 74   | 68   | 4     | 2        |
| sacrifice                 | 65   | 64   | 1     | 0        |
| devotion                  | 58   | 30   | 6     | 22       |
| graveyard:enchantment     | 54   | 53   | 1     | 0        |
| creatures                 | 44   | 39   | 3     | 2        |
| cast:mv                   | 43   | 43   | 0     | 0        |
| domain                    | 30   | 25   | 4     | 1        |
| cast:enchantment          | 29   | 28   | 1     | 0        |
| action                    | 29   | 29   | 0     | 0        |
| cast:historic             | 26   | 26   | 0     | 0        |
| graveyard:colored         | 21   | 21   | 0     | 0        |
| experience                | 17   | 14   | 3     | 0        |
| cast:legendary            | 17   | 17   | 0     | 0        |
| lifeloss                  | 17   | 16   | 1     | 0        |
| graveyard:planeswalker    | 16   | 15   | 1     | 0        |
| graveyard:legendary       | 14   | 14   | 0     | 0        |
| cast:kicked               | 12   | 12   | 0     | 0        |
| format                    | 10   | 0    | 0     | 10       |
| graveyard:historic        | 8    | 6    | 1     | 1        |
| cast:planeswalker         | 8    | 7    | 1     | 0        |
| cast:land                 | 8    | 7    | 1     | 0        |
| cast:commander            | 6    | 6    | 0     | 0        |
| exile                     | 5    | 5    | 0     | 0        |
| cast:counters             | 4    | 4    | 0     | 0        |
| cast:keyword              | 3    | 3    | 0     | 0        |
| graveyard:battle          | 3    | 3    | 0     | 0        |
| cast:power                | 3    | 3    | 0     | 0        |
| graveyard:snow            | 2    | 2    | 0     | 0        |
| color                     | 1    | 1    | 0     | 0        |
| graveyard:keyword         | 1    | 1    | 0     | 0        |
| cast:snow                 | 1    | 1    | 0     | 0        |
| cast:experience           | 1    | 1    | 0     | 0        |

## Credits

Role credits (cards the roles.json matchers give the role, Un-sets left out) by the kind of the clause that earns them; untied means no clause matched the role pattern, so the credit depends on every need the card has:

| Role              | Cards | need | bonus | drawback | unconditional | untied |
| ----------------- | ----- | ---- | ----- | -------- | ------------- | ------ |
| removal           | 4708  | 471  | 20    | 2        | 3768          | 447    |
| sweeper           | 841   | 68   | 4     | 0        | 681           | 88     |
| cardAdvantage     | 4974  | 908  | 2     | 0        | 3903          | 161    |
| cheapInteraction  | 2367  | 104  | 8     | 1        | 2044          | 210    |
| finisher          | 5041  | 0    | 0     | 0        | 5041          | 0      |
| commanderFinisher | 1578  | 0    | 0     | 0        | 1578          | 0      |
| ramp              | 814   | 88   | 0     | 0        | 650           | 76     |
| earlyCreature     | 4865  | 0    | 0     | 0        | 4865          | 0      |
| evasiveThreat     | 3842  | 51   | 0     | 0        | 3782          | 9      |

Theme credits (the theme rules at 60 cards, each card once per style):

| Credit              | Cards | need | bonus | drawback | unconditional | untied |
| ------------------- | ----- | ---- | ----- | -------- | ------------- | ------ |
| aristocrats:payoff  | 361   | 148  | 0     | 0        | 188           | 25     |
| aristocrats:setup   | 2683  | 532  | 14    | 1        | 2136          | 0      |
| artifacts:payoff    | 453   | 307  | 77    | 1        | 45            | 23     |
| artifacts:setup     | 4445  | 125  | 4     | 0        | 4312          | 4      |
| auras:payoff        | 1618  | 68   | 12    | 0        | 1535          | 3      |
| auras:setup         | 1165  | 66   | 4     | 0        | 1095          | 0      |
| bigCreatures:payoff | 2921  | 67   | 3     | 0        | 2851          | 0      |
| bigCreatures:setup  | 1543  | 185  | 1     | 0        | 1122          | 235    |
| burn:payoff         | 270   | 173  | 3     | 0        | 93            | 1      |
| burn:setup          | 747   | 70   | 6     | 0        | 671           | 0      |
| counters:payoff     | 249   | 203  | 7     | 0        | 23            | 16     |
| counters:setup      | 2341  | 516  | 22    | 0        | 1713          | 90     |
| enchantments:payoff | 128   | 108  | 6     | 0        | 2             | 12     |
| enchantments:setup  | 3679  | 4    | 0     | 0        | 3675          | 0      |
| energy:payoff       | 112   | 66   | 0     | 0        | 46            | 0      |
| energy:setup        | 31    | 5    | 0     | 0        | 26            | 0      |
| flyers:payoff       | 379   | 54   | 2     | 0        | 323           | 0      |
| flyers:setup        | 3731  | 52   | 1     | 0        | 3678          | 0      |
| goad:payoff         | 11    | 0    | 0     | 0        | 11            | 0      |
| goad:setup          | 148   | 15   | 0     | 1        | 132           | 0      |
| graveyard:payoff    | 2086  | 1047 | 75    | 13       | 624           | 327    |
| graveyard:setup     | 2087  | 197  | 2     | 6        | 1752          | 130    |
| groupHug:payoff     | 66    | 1    | 0     | 0        | 65            | 0      |
| groupHug:setup      | 287   | 19   | 1     | 0        | 267           | 0      |
| landfall:payoff     | 209   | 20   | 0     | 0        | 189           | 0      |
| landfall:setup      | 507   | 93   | 1     | 0        | 345           | 68     |
| lifegain:payoff     | 195   | 178  | 5     | 0        | 12            | 0      |
| lifegain:setup      | 1981  | 402  | 3     | 0        | 1571          | 5      |
| mill:payoff         | 65    | 12   | 0     | 0        | 53            | 0      |
| mill:setup          | 244   | 36   | 0     | 0        | 208           | 0      |
| spells:payoff       | 463   | 346  | 3     | 0        | 109           | 5      |
| spells:setup        | 7438  | 64   | 0     | 0        | 7369          | 5      |
| tappers:payoff      | 70    | 1    | 1     | 0        | 68            | 0      |
| tappers:setup       | 445   | 6    | 0     | 0        | 225           | 214    |
| tokens:payoff       | 775   | 69   | 10    | 0        | 686           | 10     |
| tokens:setup        | 1626  | 406  | 13    | 1        | 1206          | 0      |

## Tag cross-check

- 6168 cards carry a dependency tag (`lifegain-matters`, `counters-matter`, `typal-*`, `synergy-*`, `*-matter(s)`) but the reader finds no reference at all: `synergy-*` 2310, `*-matter(s)` 4066, `typal-*` 447, `lifegain-matters` 30, `counters-matter` 201.
- 987 cards have a need the reader finds (not self-supplied) and carry no such tag; by family: graveyard:creature 281, type 138, graveyard:any 120, land 97, death 66, graveyard:artifact 41, graveyard:instant-sorcery 41, counters 40, subtype 33, graveyard:land 32, spells 27, graveyard:enchantment 26.

Top tags on cards the reader calls unconditional:

| Tag                    | Cards | Commons and uncommons | Examples                                                                                       |
| ---------------------- | ----- | --------------------- | ---------------------------------------------------------------------------------------------- |
| power-matters          | 900   | 511                   | Abyssal Hunter; Access Tunnel; Adaptive Snapjaw                                                |
| attacking-matters      | 759   | 431                   | Accorder Paladin; Adeline, Resplendent Cathar; Admiral's Order                                 |
| mana-value-matters     | 448   | 187                   | Aang, at the Crossroads // Aang, Destined Savior; Abundant Maw; Accelerated Mutation           |
| typal-creature         | 338   | 203                   | Adaptive Automaton; Aether Shockwave; Agadeem Occultist                                        |
| lands-matter           | 297   | 167                   | Admonition Angel; Adventuring Gear; Aesi, Tyrant of Gyre Strait                                |
| name-matters           | 286   | 123                   | 1996 World Champion; Academic Probation; Accumulated Knowledge                                 |
| hand-size-matters      | 234   | 94                    | Adamaro, First to Desire; Akki Underling; Alrund, God of the Cosmos // Hakka, Whispering Raven |
| creature-count-matters | 208   | 107                   | Adeline, Resplendent Cathar; Advice from the Fae; Ajani, Wise Counselor                        |
| counters-matter        | 198   | 105                   | Afiya Grove; Ammit Eternal; Arcbound Bruiser                                                   |
| synergy-artifact       | 195   | 126                   | A Realm Reborn; Aang and Katara; Aang's Iceberg                                                |

Top needs on cards with no dependency tag:

| First need                           | Cards | Commons and uncommons | Examples                                                                   |
| ------------------------------------ | ----- | --------------------- | -------------------------------------------------------------------------- |
| selection: graveyard:creature        | 225   | 145                   | Adun Oakenshield; Aid the Fallen; Altar of Bhaal // Bone Offering          |
| selection: graveyard:any             | 84    | 51                    | Aegis Sculptor; Aether Helix; Auroral Procession                           |
| trigger: death                       | 66    | 29                    | Abzan Ascendancy; Agent Venom; Anafenza, Unyielding Lineage                |
| selection: graveyard:instant-sorcery | 39    | 35                    | Anarchist; Archaeomancer; Ardent Dustspeaker                               |
| selection: type:artifact             | 34    | 24                    | Animating Faerie // Bring to Life; Arms Race; Ashe, Princess of Dalmasca   |
| selection: counters:any              | 30    | 27                    | Adaptive Sporesinger; Atomize; Blightbelly Rat                             |
| selection: graveyard:land            | 28    | 8                     | Altanak, the Thrice-Called; Carnivorous Cultivator // Enroot; Cartographer |
| cost: graveyard:creature             | 26    | 14                    | Ashnod, Flesh Mechanist; Back from the Brink; Balduvian Dead               |
| cost: type:snow                      | 25    | 21                    | Adarkar Windform; Ascendant Spirit; Boreal Centaur                         |
| selection: graveyard:artifact        | 24    | 19                    | Archaeomender; Argivian Restoration; Bringer of the White Dawn             |

## Lands that enter tapped

Lands the pack marks `entersTapped` (Un-sets left out): how `landEntry` in lands.ts reads them in a deck of the land's own colors (conditional when its chance to enter tapped is below 1 at 60 or 100 cards) against how the reader reads the tapped line.

| landEntry     | Reader                        | Lands |
| ------------- | ----------------------------- | ----- |
| always tapped | a condition naming a resource | 33    |
| always tapped | a condition on game state     | 1     |
| always tapped | always tapped                 | 492   |
| conditional   | a condition naming a resource | 67    |
| conditional   | a condition on game state     | 77    |

## Speed

Reading: 157 ms per 1,000 cards (5.4 s for the pack, fresh cache). Credits: 74589 role and theme credits in 4.3 s.
