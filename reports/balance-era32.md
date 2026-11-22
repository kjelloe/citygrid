# Balance sweep — era 32

200 games per configuration, 25 years each.

Numbers below belong to **era 32**. Numbers from a previous era are void,
not roughly comparable (CLAUDE.md).

## relaxed-64

| measure | p25 | median | p75 |
| --- | --- | --- | --- |
| population | 1549 | 1866 | 2308 |
| treasury | 5122970 | 5669199 | 6142076 |

- living cities: 200 of 200
- cities that reached 100+ residents and ended empty: **0**
- peak treasury median 5669199, p95 **6691781**
- industrial demand median -157, p95 **-1**
- residential demand median -160
- pollution over developed land 1, over the whole region 4
- crime 1, congested tiles 14, stranded homes 15
- land value over developed land: p25 134, median **137**, p75 140
- rules that fired, over all 200 games: disasterStruck 117, disasterRelief 0, disasterLevy 0, bankrupt 0, unpaidUpkeep 0 — a rule reading 0 here cannot be measured in this configuration, whatever an arm says
- power grid 1 components; dark buildings: power median 0 p95 2, water median 0 p95 1 — in 0 of 200 cities the demand genuinely exceeded the capacity

## steady-64

| measure | p25 | median | p75 |
| --- | --- | --- | --- |
| population | 1497 | 1707 | 2176 |
| treasury | 3660833 | 3976965 | 4354315 |

- living cities: 200 of 200
- cities that reached 100+ residents and ended empty: **0**
- peak treasury median 3976965, p95 **4882295**
- industrial demand median -100, p95 **0**
- residential demand median -70
- pollution over developed land 1, over the whole region 4
- crime 1, congested tiles 15, stranded homes 15
- land value over developed land: p25 134, median **137**, p75 140
- rules that fired, over all 200 games: disasterStruck 239, disasterRelief 0, disasterLevy 0, bankrupt 0, unpaidUpkeep 0 — a rule reading 0 here cannot be measured in this configuration, whatever an arm says
- power grid 1 components; dark buildings: power median 0 p95 1, water median 0 p95 1 — in 1 of 200 cities the demand genuinely exceeded the capacity

## demanding-64

| measure | p25 | median | p75 |
| --- | --- | --- | --- |
| population | 1511 | 1575 | 1905 |
| treasury | 1856932 | 2162428 | 2424451 |

- living cities: 200 of 200
- cities that reached 100+ residents and ended empty: **0**
- peak treasury median 2162428, p95 **2769557**
- industrial demand median -51, p95 **22**
- residential demand median -59
- pollution over developed land 1, over the whole region 4
- crime 1, congested tiles 12, stranded homes 13
- land value over developed land: p25 133, median **136**, p75 140
- rules that fired, over all 200 games: disasterStruck 901, disasterRelief 23, disasterLevy 0, bankrupt 0, unpaidUpkeep 0 — a rule reading 0 here cannot be measured in this configuration, whatever an arm says
- power grid 2 components; dark buildings: power median 0 p95 4, water median 0 p95 2 — in 2 of 200 cities the demand genuinely exceeded the capacity

## steady-64-nodisasters

| measure | p25 | median | p75 |
| --- | --- | --- | --- |
| population | 1477 | 1572 | 1985 |
| treasury | 3576353 | 3957564 | 4352433 |

- living cities: 200 of 200
- cities that reached 100+ residents and ended empty: **0**
- peak treasury median 3957564, p95 **4860729**
- industrial demand median -61, p95 **16**
- residential demand median -70
- pollution over developed land 1, over the whole region 4
- crime 1, congested tiles 13, stranded homes 14
- land value over developed land: p25 135, median **138**, p75 141
- rules that fired, over all 200 games: disasterStruck 0, disasterRelief 0, disasterLevy 0, bankrupt 0, unpaidUpkeep 0 — a rule reading 0 here cannot be measured in this configuration, whatever an arm says
- power grid 1 components; dark buildings: power median 0 p95 0, water median 0 p95 0 — in 0 of 200 cities the demand genuinely exceeded the capacity

## The three logged debts

### 1. Runaway treasuries

Peak treasury p95 is **4882295** on steady-64.

**Still open.** Above the 1000000 line where money stops being a constraint.

### 2. Runaway industrial demand

Industrial demand p95 is **0** against a cap of 1500.

**Settled.** Below the cap, so the demand model is what is deciding.

### 3. Pollution averaged over the region

Over developed land: **1**. Over the whole region: 4.

**Settled.** The regional average carries signal.

## Verdict

1 debt(s) still open after this sweep: runaway treasuries.
Each is recorded above with the number that says so, which is the point of the sweep.
