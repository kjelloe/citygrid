# Region sweep — era 32

200 games per arm per configuration, 25 years each, **4 seats** and one
deputy per seat on one map. Numbers below belong to **era 32**; numbers from
a previous era are void, not roughly comparable (CLAUDE.md).

**What this sweep searches for:** the spread between seats, as a percentage of the mean —
treasury, residents and land. The totals say whether the region is alive; only the spread
says whether it is fair, and fairness is the whole of what these three options change.

- `null` — the defaults: a split treasury divided equally, aid on, disaster aid off
- `separate` — a treasury per seat: no sharing at all, which is the other half of the money rule
- `split-population` — a split treasury divided by the residents each seat houses
- `no-mutual-aid` — a station covers its own seat's ground and the commons, and stops at a neighbour
- `disaster-aid` — the solvent seats pay for a seat's emergency relief; with it off, the faucet does

## steady-64

| arm | alive | population | treasury total | treasury spread | residents spread | land spread | seats with nobody | relief paid | levied |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `null` | 200 of 200 | 4240 | 11034382 | 1% | 100% | 65% | 0 | 0 | 0 |
| `separate` | 200 of 200 | 4218 | 11114436 | 66% | 100% | 66% | 0 | 7 | 0 |
| `split-population` | 200 of 200 | 4240 | 11034382 | 64% | 100% | 65% | 0 | 0 | 0 |
| `no-mutual-aid` | 200 of 200 | 4265 | 10100683 | 1% | 107% | 68% | 0 | 0 | 0 |
| `disaster-aid` | 200 of 200 | 4240 | 11034382 | 1% | 100% | 65% | 0 | 0 | 0 |

## demanding-64

| arm | alive | population | treasury total | treasury spread | residents spread | land spread | seats with nobody | relief paid | levied |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `null` | 200 of 200 | 4046 | 6273547 | 2% | 113% | 69% | 0 | 55 | 0 |
| `separate` | 200 of 200 | 3955 | 6155785 | 99% | 119% | 71% | 0 | 174 | 0 |
| `split-population` | 200 of 200 | 3987 | 6165947 | 77% | 109% | 65% | 0 | 75 | 0 |
| `no-mutual-aid` | 200 of 200 | 3957 | 5475499 | 2% | 111% | 65% | 0 | 84 | 0 |
| `disaster-aid` | 200 of 200 | 4051 | 6273547 | 2% | 114% | 69% | 0 | 55 | 48869 |

## Rules that fired

| arm | disasters | relief | levies | configuration |
| --- | --- | --- | --- | --- |
| `null` | 216 | 0 | 0 | steady-64 |
| `separate` | 212 | 7 | 0 | steady-64 |
| `split-population` | 217 | 0 | 0 | steady-64 |
| `no-mutual-aid` | 250 | 0 | 0 | steady-64 |
| `disaster-aid` | 216 | 0 | 0 | steady-64 |
| `null` | 911 | 55 | 0 | demanding-64 |
| `separate` | 949 | 174 | 0 | demanding-64 |
| `split-population` | 1007 | 75 | 0 | demanding-64 |
| `no-mutual-aid` | 949 | 84 | 0 | demanding-64 |
| `disaster-aid` | 905 | 55 | 122 | demanding-64 |

## What moved

- **`separate`**: population 4240 → 4218 (-22), treasuryTotal 11034382 → 11114436 (+80054), treasurySpread 1% → 66% (+65%), residentsSpread 100% → 100% (=0%)
- **`split-population`**: population 4240 → 4240 (=0), treasuryTotal 11034382 → 11034382 (=0), treasurySpread 1% → 64% (+63%), residentsSpread 100% → 100% (=0%)
- **`no-mutual-aid`**: population 4240 → 4265 (+25), treasuryTotal 11034382 → 10100683 (-933699), treasurySpread 1% → 1% (=0%), residentsSpread 100% → 107% (+7%)
- **`disaster-aid`**: population 4240 → 4240 (=0), treasuryTotal 11034382 → 11034382 (=0), treasurySpread 1% → 1% (=0%), residentsSpread 100% → 100% (=0%)

## Does every arm reach a city

| arm | moved | its subject | how much of it this sample had |
| --- | --- | --- | --- |
| `separate` | 13 measure(s) | `residentsHoused` | 8282 of the 1 it takes to tell |
| `split-population` | 9 measure(s) | `residentsHoused` | 8282 of the 1 it takes to tell |
| `no-mutual-aid` | 15 measure(s) | `stations` | 273 of the 1 it takes to tell |
| `disaster-aid` | 3 measure(s) | `levyCount` | 122 of the 1 it takes to tell |

All 4 arms moved at least one measure on at least one configuration.

