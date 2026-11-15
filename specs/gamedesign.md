### Game Design: **Pocket Metropolis**  
*Working title — an original city-building game inspired by classic tile-based city simulators*

> **IP note:** Use original names, artwork, characters, sounds, building designs, and interface styling. The mechanics may evoke classic city builders, but the finished game should not use protected branding or recognizable assets.

> **Revision note (rev 2).** The title of record is now **City Grid**; "Pocket Metropolis" survives
> below only as the original working title. Sections 1–24 are the singleplayer design as first
> written and remain valid. Sections 25–33 add what was missing: multiplayer, ownership and
> requests, modes and lobby, session lifecycle, progression, difficulty, communication, audio,
> accessibility, onboarding and the content inventory. Where a later section amends an earlier
> one, **§33 lists the amendment explicitly**. Architecture and stack live in `plan.md`;
> execution order lives in `../plan-v1.md`.

### 1. High Concept

**Pocket Metropolis** is an approachable 3D city-building simulation for mobile devices and browsers. The player becomes mayor of a small undeveloped region and turns it into a functioning city by:

- Painting residential, commercial, and industrial zones.
- Building roads and utility networks.
- Supplying electricity and water.
- Providing police, fire, and healthcare services.
- Balancing taxes, expenses, growth, traffic, pollution, and public approval.
- Completing character-driven quests and scenario objectives.
- Responding to disasters and unexpected civic events.

The design combines:

- A readable, systemic foundation based on simple **Residential–Commercial–Industrial demand**.
- Smaller, flexible zoning tiles and explicit utility networks.
- A friendly guide character, milestone rewards, quests, and lighthearted civic stories.
- A rotatable and zoomable Three.js city presented as a colorful miniature world.

### 2. Design Pillars

#### 2.1 Easy to Start, Difficult to Master

A new player should be able to zone land and see the first homes appear within two minutes. Long-term success should require understanding utility capacity, transportation, land value, service coverage, pollution, and finances.

#### 2.2 Every Action Has Visible Consequences

Players should immediately see:

- Roads connecting to buildings.
- Power lines becoming energized.
- Water pipes filling with water.
- Buildings changing when abandoned or upgraded.
- Service vehicles responding to emergencies.
- Pollution, crime, and traffic appearing through overlays and visual effects.

#### 2.3 Small Tiles, Organic Cities

The player paints individual logical tiles rather than placing large, rigid zone blocks. The simulation may combine adjacent tiles into larger development lots.

This permits:

- Narrow neighborhoods.
- Mixed street layouts.
- Waterfront districts.
- Small industrial pockets.
- Dense urban centers.
- Natural growth around existing infrastructure.

#### 2.4 A City With Personality

Residents and civic characters should turn simulation events into stories. The player is not only optimizing numbers; they are helping named citizens, resolving local disputes, and shaping the identity of the city.

#### 2.5 Short Sessions With Long-Term Progress

A player should accomplish something useful in a three-to-five-minute mobile session, while a city can remain engaging for many hours.

### 3. Target Platforms and Presentation

#### Platforms

- Modern desktop browsers.
- Mobile browsers.
- Installable Progressive Web App.
- Optional later packaging for Android and iOS.

#### Rendering

- Three.js with WebGL.
- Orthographic or low-perspective isometric camera.
- Low-poly 3D buildings and terrain.
- Distinct silhouettes and strong colors.
- Day/night lighting can be added after the core simulation is stable.

#### Orientation

- Landscape is the primary orientation.
- Portrait may be supported with a compact bottom toolbar and collapsible information panels.

### 4. Game Modes

#### 4.1 Guided Campaign

A sequence of regions and scenarios introduces mechanics gradually. Each scenario contains:

- A starting map.
- Starting treasury.
- Existing infrastructure, where appropriate.
- Mandatory objectives.
- Optional objectives.
- Narrative events.
- Restrictions or special conditions.
- Bronze, silver, and gold completion targets.

#### 4.2 Free Build

The player selects:

- Map size.
- Terrain seed.
- Starting treasury.
- Disaster frequency.
- Difficulty.
- Whether quests are enabled.
- Whether utility networks are simplified or fully simulated.

#### 4.3 Challenge Scenarios

Examples:

- Revitalize an abandoned industrial town.
- Supply water to a desert settlement.
- Repair a city following a major fire.
- Grow without exceeding a pollution target.
- Build a profitable city with limited land.
- Reduce crime before a major festival.
- Recover from a failing power grid.

### 5. Initial Gameplay Setup

At the beginning of a normal city:

1. The player names the city and mayor.
2. A guide character welcomes the player.
3. The camera frames a small undeveloped region.
4. The game grants a starting treasury.
5. The guide asks the player to:
   - Build a road.
   - Place a power plant.
   - Connect a power line.
   - Place a water pump or treatment plant.
   - Build water pipes.
   - Zone residential land.
6. Houses begin appearing once road, power, water, and demand requirements are met.
7. Commercial and industrial zoning are introduced.
8. Service buildings become relevant as population and risk increase.
9. The first mayoral milestone unlocks a reward and opens the wider quest system.

The tutorial should teach by giving the player small objectives rather than presenting a long manual.

> **As built (slices N12, N21).** Step 1 is the two text fields on the new-game
> screen — the only typed input in the game. Both are optional; an unnamed city
> is called after its region, which the generator already named. The city's name
> is a hashed lobby option, capped and sanitised through the engine's own
> `sanitiseText` so the box, the link and the checksum agree on one string.
>
> Ten tutorial quests cover road, zoning, power, water, first residents, first
> jobs, the tax rate, a first service building, a first park, and two hundred
> residents.

### 6. World and Tile Model

#### 6.1 Logical Grid

Recommended first implementation:

- Small map: `48 × 48` logical tiles.
- Standard map: `64 × 64`.
- Large map: `96 × 96`, enabled after performance testing.

Each tile stores:

- Terrain type.
- Elevation.
- Water status.
- Road status.
- Zone type.
- Utility connections.
- Building occupancy.
- Pollution.
- Land value.
- Crime.
- Fire risk.
- Health quality.
- Traffic intensity.
- Disaster state.

#### 6.2 Terrain Types

Core terrain:

- Grass.
- Forest.
- Fresh water.
- Coast or shallow water.
- Raised land or hills.
- Cleared land.

Later terrain:

- Sand.
- Marsh.
- Rock.
- Snow.
- Contaminated ground.

#### 6.3 Development Lots

Zoning is painted per tile, but the growth system may combine eligible adjacent tiles into lots:

- `1 × 1`: cottages, kiosks, workshops.
- `1 × 2`: shops, apartments, small factories.
- `2 × 2`: larger apartments, offices, factories.
- `3 × 3`: high-value or high-density structures.

The simulation selects a building footprint based on:

- Available contiguous zone tiles.
- Road access.
- Demand.
- Density setting.
- Land value.
- Utility availability.
- Local pollution.
- Service coverage.

### 7. Core Build Tools

#### 7.1 Inspect

Select a tile, road, utility, or building to display:

- Name and type.
- Occupancy.
- Tax contribution.
- Power and water status.
- Road access.
- Happiness.
- Health and safety conditions.
- Current problems.
- Upgrade requirements.

#### 7.2 Zone Paint Tools

Core zones:

- Residential.
- Commercial.
- Industrial.
- Dezone.

Each zoning tool supports:

- Single-tile marking.
- Brush painting.
- Rectangular drag.
- Line painting.
- Fill enclosed area, as a later feature.
- Undo of the most recent action.
- Cost preview before confirmation.

Density can be handled in one of two ways:

1. **Recommended MVP:** One zone type that upgrades naturally as land value and population rise.
2. **Expanded system:** Low-, medium-, and high-density versions of each zone.

The first approach is closer to the intended simple foundation and produces less menu clutter on mobile.

#### 7.3 Transportation Tools

MVP:

- Two-lane road.
- Demolish tool.

Later additions:

- ~~Avenue~~ — **built 2026-09-24** (T1): two lanes each way round a median, twice a road's
  capacity, and the commuter field prefers it. It is also the **road upgrade tool**: an avenue
  drawn over an existing road upgrades it in place for the avenue's price, which is the gesture a
  player reaches for, so the two rows above are one button rather than two (ruling 043).
- One-way road.
- ~~Bridge~~ — **built 2026-10-03** (S13): not a tool of its own. A road run simply crosses water,
  charged at `build.roadOverWater`, and the engine asks only two things of it — that the water it
  spans is no wider than `build.bridgeSpan` and that both ends stand on dry land. The renderer
  gives the crossing a deck `road.deckClearance` above the surface with a girder under it, ramps
  either side inside `road.maxGrade`, and clearance for a boat to pass beneath (A84, ruling 047).
- Pedestrian path.
- Bus stop.
- ~~Rail~~ — **built 2026-09-25** (T2): a line of track, and a station that is LIVE only when the
  line reaches the edge of the region. A live station is a door out of the map — it adds demand,
  pulls commuters and takes a fare — which is how §7.8's "the Outside" is modelled: gate buildings,
  not a second simulation (A65).
- Metro.

Every developed building requires access to a road tile within a defined distance, normally directly adjacent.

#### 7.4 Electricity Tools

- Power plant placement.
- Power line drawing.
- Power overlay.
- Demolish or reroute tool.

Initial power plants could include:

- Coal plant:
  - Low construction cost.
  - High pollution.
  - Reliable output.
- Gas plant:
  - Moderate pollution and cost.
  - Responsive output.
- Wind turbine:
  - Clean.
  - Low individual capacity.
  - Requires multiple placements.
- Solar plant:
  - Clean.
  - Higher initial cost.
  - Output may vary if weather is introduced.

Power travels through:

- Connected power lines.
- Conductive developed buildings.
- Optional road-integrated power infrastructure after an upgrade is unlocked.

The simulation should track:

- Maximum capacity.
- Current consumption.
- Reserve capacity.
- Disconnected networks.
- Outage tiles.

#### 7.5 Water Tools

- Water pump.
- Water treatment plant.
- Water tower or reservoir.
- Underground pipe drawing.
- Water overlay.

Rules:

- A basic pump must be near a valid water source or suitable groundwater.
- A treatment plant may provide larger capacity and reduce contamination.
- Pipes form underground networks.
- Buildings must be within a short connection distance of a supplied pipe.
- Industrial pollution can reduce nearby source-water quality.
- Poor water quality increases sickness and reduces desirability.

The water system tracks:

- Production capacity.
- Consumption.
- Storage, if reservoirs are implemented.
- Water quality.
- Connected and disconnected networks.
- Dry or contaminated tiles.

#### 7.6 Civic Buildings

Core civic buildings:

- Fire station.
- Police station.
- Hospital.

Each building has:

- Construction cost.
- Monthly maintenance.
- Staff or operating budget.
- Capacity.
- Coverage radius or travel-time coverage.
- Road access requirement.
- Utility requirements.

Optional later buildings:

- Clinic.
- Police headquarters.
- Fire headquarters.
- School.
- Park.
- Library.
- Waste facility.
- City hall.
- Emergency shelter.

### 8. Simulation Systems

#### 8.1 RCI Demand

The three primary demand categories are:

- **Residential:** Demand for places to live.
- **Commercial:** Demand for shops, services, and offices.
- **Industrial:** Demand for production and employment.

Demand should be shown as three vertical or horizontal bars.

Residential demand rises when:

- Jobs are available.
- Taxes are acceptable.
- Services are reliable.
- Pollution and crime are manageable.
- Housing supply is limited.

Commercial demand rises when:

- Population and purchasing power grow.
- Commercial space is limited.
- Traffic access is good.
- Taxes are acceptable.

Industrial demand rises when:

- Workers are available.
- Freight and road access are good.
- Industrial taxes are acceptable.
- Available industrial space is limited.

The demand formula should be transparent enough to explain through tooltips, but it does not need to expose every internal coefficient.

#### 8.2 Development Conditions

A zone tile becomes eligible for development when it has:

- Valid terrain.
- Road access.
- Electricity.
- Water.
- Positive demand.
- Sufficient desirability.
- No blocking structure.
- No unresolved disaster.

**Road access is beside, never on.** A tile that carries a road is not a development site, and
neither is one that carries a building — the two are the same rule from opposite sides, and a
network refuses to cross a building for the same reason (§7.4; ruling 046). Zoning painted across a
street is legal and harmless: the street's own tiles simply never develop. This was implemented in
G1 (era 15) and until then nearly a third of every deputy city — 90.9 lots of 295 — stood on the
carriageway.

A development score can conceptually use:

$$
D = R + U + L + S - P - C - T
$$

Where:

- \(R\) is road accessibility.
- \(U\) is utility reliability.
- \(L\) is land value.
- \(S\) is service quality.
- \(P\) is pollution.
- \(C\) is crime.
- \(T\) is excessive traffic or travel time.

The score selects whether the lot remains empty, develops, upgrades, downgrades, or becomes abandoned.

#### 8.3 Population and Employment

Residential buildings contain households. Commercial and industrial buildings provide jobs.

Track:

- Total population.
- Available housing.
- Employed residents.
- Available jobs.
- Unemployment.
- Worker shortages.
- Daily commuters.

A simplified simulation may use aggregate commuters rather than representing every resident as an individual agent.

#### 8.4 Traffic

For the MVP, traffic can be estimated from:

- Number of residents.
- Number and type of jobs.
- Road hierarchy.
- Shortest available routes.
- Road capacity.
- Destination attractiveness.

Traffic affects:

- Pollution.
- Emergency response.
- Commercial performance.
- Citizen satisfaction.
- Land value.
- Quest outcomes.

Visible vehicles should be a sampled representation of traffic rather than one vehicle per simulated commuter.

#### 8.5 Land Value

Land value is influenced positively by:

- Reliable utilities.
- Parks and waterfronts.
- Low crime.
- Good fire and healthcare coverage.
- Successful commercial areas.
- Low traffic.
- Distance from pollution.
- Special landmarks.

It is reduced by:

- Industrial pollution.
- Abandoned buildings.
- Crime.
- Fires.
- Congestion.
- Utility outages.
- Contaminated water.
- Excessive taxes.

#### 8.6 Police and Crime

Crime grows with:

- Population density.
- Unemployment.
- Low land value.
- Poor police coverage.
- Abandoned buildings.

Police stations provide:

- Preventative coverage.
- Response to incidents.
- Reduced crime growth.
- Increased commercial and residential desirability.

Police funding affects effective coverage and response speed.

#### 8.7 Fire Protection

Buildings have fire-risk values based on:

- Building type.
- Density.
- Age.
- Industrial activity.
- Utility faults.
- Nearby fires.
- Fire-station coverage.

When a fire begins:

1. An alert appears.
2. The player can select the incident.
3. A fire vehicle attempts to travel from an available station.
4. Traffic affects response time.
5. The fire may spread to neighboring buildings.
6. Damage depends on response speed and building resistance.
7. The player may need to demolish ruins or rebuild utilities.

**As built (B1a, era 4, 2026-09-18).** Step 5 was a sentence for the life of the project: measured on
three played 64x64 cities, a fire in the least covered building peaked at ONE tile alight, spread
zero times and took exactly the building it started in. A fire is unaddressed when at least
`fire.unfoughtPercent` of a building's own fire risk is still there after coverage — no station in
range — and it then spreads `fire.unfoughtSpread` times as readily while consuming its host at
`fire.unfoughtDamage` rather than `fire.damagePerTick`, so it outlives the house it started in.
Measured after: 44 tiles alight, 198 ticks, 20 buildings lost, against a covered fire that is out in
two. Step 7 is the deputy's too — it clears the burnt ground inside its town and zones it again,
because nothing had ever cleared a ruin in a headless city (36 dead tiles per city by year 25).

#### 8.8 Healthcare

Health is influenced by:

- Water quality.
- Pollution.
- Residential density.
- Traffic pollution.
- Hospital access.
- Disaster effects.

Hospitals provide:

- Treatment capacity.
- Health coverage.
- Reduced mortality or abandonment.
- Faster recovery from outbreaks.
- Improved citizen confidence.

If demand exceeds capacity, health quality falls even inside the nominal coverage area.

#### 8.9 Pollution

Core pollution types:

- Air pollution.
- Ground pollution.
- Water contamination.

Pollution sources include:

- Factories.
- Coal power plants.
- Traffic.
- Fires.
- Untreated waste, if added later.

Pollution should spread gradually and be clearly shown in an overlay.

### 9. Economy and Budget

#### 9.1 Income

Primary income:

- Residential tax.
- Commercial tax.
- Industrial tax.

Possible secondary income:

- Scenario grants.
- Quest rewards.
- Utility fees.
- Landmark tourism.
- Regional subsidies.

#### 9.2 Expenses

- Road maintenance.
- Power plant operation.
- Water production.
- Police budget.
- Fire department budget.
- Healthcare budget.
- Debt payments.
- Disaster repairs.

#### 9.3 Tax Controls

Provide separate tax sliders for:

- Residential.
- Commercial.
- Industrial.

Taxes affect both immediate revenue and long-term demand. Changes should not produce their full effect instantly; the response should occur over several simulation periods.

#### 9.4 Department Funding

Each service can use a funding slider, for example from `50%` to `150%`.

> **As built (slice N20).** `state.funding` carries a percentage per service,
> hashed. Coverage is scaled by it before distance falloff, and a department's
> upkeep is scaled by it too — that is the trade. Three steps in the budget row
> (Lean 50%, Normal 100%, Generous 150%) rather than a slider: a range input is
> a poor keyboard target and the decision is not the difference between 96% and
> 104%. A rate outside the range is **refused, not clamped**.

Lower funding:

- Reduces expenses.
- Shrinks coverage.
- Reduces capacity.
- Slows emergency response.

Higher funding:

- Increases capacity.
- Improves coverage or response.
- Raises monthly expenses.

#### 9.5 Debt

Optional loans allow recovery from financial trouble, but introduce recurring repayments. The player should receive warnings before bankruptcy rather than losing without notice.

*As built — L1 (A130), era 28, 2026-10-05.* Two commands, because a debt that cannot be paid down is
a trap: `takeLoan` and `repayLoan`. The ceiling is a ladder by the city's **rank** (4,000 / 12,000 /
30,000 / 60,000) and asking past it is its own refusal with its own words, because "not enough
money" is the wrong sentence for a bank talking about what you have already borrowed. Interest is a
**bill rather than compounding** — 6 per thousand a month, floored at 1 so a small debt is not free
— so a player who stops borrowing stops the problem growing, and a seat that cannot pay gets the
bankruptcy warning §9.5 asks for rather than a new failure mode. The budget drawer shows the debt,
the ceiling and the month's interest, and offers a quarter, half or all of the headroom. **The
deputy never borrows**: it is the measurement instrument, and era 28's sweep is identical to era
27's in all four arms because of it.

### 10. Core Gameplay Loops

#### 10.1 Immediate Building Loop

1. Identify demand or a city problem.
2. Select a construction or zoning tool.
3. Preview cost and validity.
4. Paint or place the item.
5. Connect roads and utilities.
6. Resume time.
7. Watch the city react.
8. Inspect the result.

This loop should take seconds.

#### 10.2 Growth Loop

1. Zone land.
2. Provide infrastructure.
3. New buildings develop.
4. Population and jobs increase.
5. Tax revenue grows.
6. New service problems appear.
7. The player expands or improves infrastructure.
8. Buildings upgrade and the city becomes denser.

This loop should take several minutes.

#### 10.3 Problem-Solving Loop

1. The city reports a problem.
2. The player opens an alert or overlay.
3. The source is identified.
4. The player changes infrastructure, policy, or funding.
5. The simulation recalculates conditions.
6. The player observes whether the intervention worked.

Examples include:

- Power shortage.
- Water contamination.
- Traffic congestion.
- Industrial unemployment.
- Hospital overcrowding.
- High crime.
- Poor fire coverage.

#### 10.4 Financial Loop

1. Expansion creates new operating costs.
2. Growth produces new tax income.
3. The player adjusts taxes and funding.
4. Satisfaction and demand react.
5. The player invests the resulting surplus or manages a deficit.

#### 10.5 Quest Loop

1. A character presents a civic request.
2. The player accepts, postpones, or rejects it.
3. Objectives appear in the quest tracker.
4. The player changes the city to meet the objectives.
5. The conditions must remain satisfied for a defined period.
6. The character returns with a resolution.
7. The player receives money, reputation, an unlock, or a cosmetic reward.

#### 10.6 Long-Term Mastery Loop

1. Reach population milestones.
2. Earn a higher mayoral rank.
3. Unlock new buildings and policies.
4. Complete region scenarios.
5. Obtain decorative and functional rewards.
6. Start more difficult maps with new environmental constraints.

### 11. Story and Quest System

#### 11.1 Tone

The story should be optimistic, witty, and gently satirical. Citizens can complain dramatically, but the game should remain welcoming rather than cynical.

#### 11.2 Guide Character

Create an original city-planning advisor who:

- Introduces systems.
- Celebrates milestones.
- Warns about serious failures.
- Translates statistics into plain language.
- Occasionally makes humorous mistakes or personal observations.
- Appears in short dialogue panels rather than interrupting play with lengthy scenes.

The advisor should have several emotional poses or animated reactions.

#### 11.3 Supporting Characters

Suggested recurring characters:

- Fire chief.
- Police captain.
- Hospital director.
- Utility engineer.
- Environmental advocate.
- Business association representative.
- Neighborhood organizer.
- Industrial foreman.
- Local journalist.
- Student or young resident representing future generations.

Characters should have competing priorities. The player is not expected to satisfy everyone simultaneously.

#### 11.4 Quest Categories

**Tutorial quests**

- Build the first road.
- Power ten buildings.
- Supply clean water.
- Attract the first one hundred residents.
- Build the first fire station.

**Growth quests**

- Reach a population target.
- Maintain positive income.
- Develop a commercial center.
- Create an industrial district.
- Upgrade a number of buildings.

**Service quests**

- Reduce crime.
- Improve fire coverage.
- Add hospital capacity.
- Resolve a water shortage.
- Restore power after an outage.

**Environmental quests**

- Reduce pollution.
- Protect a forest.
- Clean contaminated water.
- Replace a dirty power source.
- Preserve waterfront land.

**Character quests**

- Help a shopkeeper attract customers.
- Protect an old neighborhood from fires.
- Resolve a dispute between residents and a factory.
- Prepare for a city festival.
- Improve access to a hospital.

**Crisis quests**

- Manage a major fire.
- Respond to an outbreak.
- Recover from a storm.
- Handle a power plant failure.
- Repair a broken water network.

#### 11.5 Quest Objective Types

The quest engine should support reusable conditions:

- Build a specific structure.
- Zone a number of tiles.
- Reach a population value.
- Reach or maintain a budget value.
- Keep pollution below a threshold.
- Keep crime below a threshold.
- Reach a service coverage percentage.
- Supply a number of buildings with power or water.
- Resolve an incident within a time limit.
- Maintain conditions for several months.
- Choose between two policy outcomes.

#### 11.6 Choices and Consequences

Some quests should offer choices rather than a single correct answer.

Example: a factory wants permission to expand.

- **Approve expansion**
  - More industrial jobs.
  - Higher pollution.
  - Business reputation increases.
- **Require pollution controls**
  - Expansion costs more.
  - Lower pollution.
  - Environmental reputation increases.
- **Reject expansion**
  - Residents nearby are pleased.
  - Industrial demand or employment may suffer.

Consequences should primarily affect simulation variables and later dialogue, avoiding an unmanageably branching narrative.

#### 11.7 Mayor Rank

**Rewritten at P93 (A90).** This section used to describe a five-rank *personal* ladder that
unlocked buildings, maps, overlays and scenarios. §27.2 says the opposite — "unlocks belong to the
room, not the player… mayor rank never gates a building" — and only one of the two could be built.
§27.2's is the one that exists.

Rank is the **region's**, one shared number (`state.quests.vars`), granted by quest rewards:

1. **Settlement Steward** — the tutorial chain.
2. **Town Mayor** — five hundred residents.
3. **City Mayor** — a city hall, or two thousand residents.
4. **Regional Leader** — five thousand residents.

Rank gates **buildings and nothing else**, through `unlock` on a catalogue definition: the city
hall and the stadium at 2, the airport at 3, the university at 4. Maps, overlays, scenarios and
technologies are not gated on anything, and a fifth rank does not exist — a rank nothing grants is
a building nobody can ever build, which `test/unlock.test.js` refuses.

### 12. Events and Disasters

#### Routine Events

- Minor house fire.
- Traffic collision.
- Water-main break.
- Local festival.
- Business opening.
- Factory closure.
- Seasonal illness.
- Small power outage.
- Neighborhood petition.

#### Major Disasters

- Wildfire.
- Earthquake.
- Flood.
- Tornado or severe storm.
- Industrial explosion.
- Large-scale blackout.
- Water contamination crisis.
- **Downpour** — *as built, B13 (A61), 2026-10-05.* The eighth: rain that is a cause rather than a
  picture. It floods the tiles with a pipe under them, and only where the city's water demand is
  already over what its pumps make, so a stretched network is what turns a wet day into an event.
  A **storm** also throws one lightning strike through the ordinary fire system, which is the other
  half of the same ruling.

Disasters should be:

- Optional in free-build mode.
- Telegraphable when possible.
- Recoverable.
- Connected to existing systems.
- A source of meaningful choices rather than random punishment.

### 13. User Interface

#### 13.1 Main HUD

The always-visible HUD should contain:

**Top bar**

- Treasury.
- Current income or deficit trend.
- Population.
- City date.
- Game speed.
- Pause button.

**Demand indicator**

- Residential demand.
- Commercial demand.
- Industrial demand.

**Alert area**

- Power failures.
- Water shortages.
- Fires.
- Crime events.
- Hospital overload.
- Quest updates.

**Build toolbar**

- Inspect.
- Zones.
- Roads.
- Electricity.
- Water.
- Services.
- Bulldoze.
- Overlays.

**Budget**

- Tax rate.
- Monthly income, upkeep and net.

> **As built (slices N11, N24).** One **bottom bar**: demand, alerts, the
> readout, the tools, and a **Build** button opening a popover above it with
> every building in `data/buildings.json`, grouped power / water / services /
> amenities and cheapest first, each quoting its price at the current
> difficulty. Picking one closes the popover.
>
> Overlays, the budget and saving are behind a **left rail**, one drawer open at
> a time — they were three permanent rows and the panel had reached 55% of a
> phone screen. Help, Statistics and Settings sit on the same rail, under a
> rule, because they open a panel too.
>
> The budget is a tax slider, one line of books and three funding steps (§9.4),
> not the full-screen sheet §13.2 suggests.
>
> **Chrome is 32% of a 1280×720 window and 41% of a 390×844 phone.**
>
> Every control is reachable: `tools/reach_smoke.mjs` walks the HUD, opens
> whatever hides each one, and asserts a click at its centre lands on it — and
> that nothing without pixels is intercepting clicks meant for the map
> (ruling 029).

> **As built (slice N13).** A refused command names its reason in the readout,
> from `result.*` — before the click for anything the reducer can quote, and
> after it for anything it cannot. A build the player cannot afford turns the
> ghost red; that is a hint and not a rule, the command is still issued, and the
> reducer still answers (ruling 026).

#### 13.2 Mobile Layout

Recommended mobile layout:

- Top: treasury, population, and date.
- Bottom: scrollable category toolbar.
- Bottom-left: contextual undo button.
- Bottom-right: confirmation button when using a drag tool.
- Side: collapsible demand bars and alerts.
- Full-screen modal sheets for budget, statistics, and quests.

Buttons should be large enough for touch use. Hover-only information must also be available through taps or long presses.

#### 13.3 Desktop Layout

- Bottom or left build toolbar.
- Right-side contextual inspector.
- Top status bar.
- Mouse hover for previews and tooltips.
- Keyboard shortcuts for frequent tools.
- Optional minimap.

> **As built (slices N15–N16).** Above the panel, opposite the inspector, with a
> toggle — click or drag to move the camera. It is a picture: `role="img"`, not
> a tab stop, no key handling (ruling 028). The keyboard path to the same job is
> the map's own arrow-key panning, which aims rather than jumping to the centre.
> Hidden on a phone, which has no room for both the map and the city.
> Terrain, roads, zoning and buildings; a developed lot takes its zone's colour
> and a plant or station the civic colour, so the thing the player is looking
> for is findable at one pixel a tile.
>
> **The right-hand column closes (slice N27).** The advisor and the inspector
> each take a labelled × in their upper-right corner. The advisor remembers what
> was dismissed **per quest**, so the next one still speaks up, and a card
> waiting for a decision keeps no × — its choice buttons are the only place that
> decision can be made (ruling 027).

#### 13.4 Camera Controls

Desktop:

- Left drag: pan or select, depending on mode.
- Right drag: orbit — sideways turns, up and down tilts. Middle drag: pan.
- Mouse wheel: zoom.
- Keyboard: pan and rotate shortcuts.
- Double-click: focus selected object.

Mobile:

- One-finger drag: pan.
- Pinch: zoom.
- Two-finger twist: rotate.
- Tap: select.
- Long press: inspect or open contextual actions.

The camera should snap to comfortable angles and avoid disorienting free rotation.

> **As built (slices N21, N27, N28, N29).** Double-click focuses the tile under
> the pointer — there is no selection model, so the tile *is* the object. The
> three buttons are **left: the tool, or a pan with no tool held; middle: pan;
> right: orbit** — sideways turns the camera, up and down tilts it between 12°
> and 82°. All of it works with a tool in hand, which is the point: they are the
> desktop equivalent of the second finger.
>
> The right button took four slices to settle, and the record is worth keeping.
> N21 documented right and middle as panning while `onPointerDown` returned
> early on both and they did nothing at all. N27 woke them and put **snapped
> rotation** on the right button, which is not what P32 asked for and reads from
> the hand as nothing happening and then the world flipping. N28 made it **pan**,
> which P34 reported as indistinguishable from the left button. It is an orbit.
>
> Rotation is free on the mouse and snapped on the keys: Q and E step the four
> comfortable angles of ruling 006 and land back on them from wherever a drag
> left the camera.
>
> **The pitch starts** at ~35.26°, the angle that puts one tile's diagonal on
> the screen's horizontal, and **moves** between 12° and 82° (N29). It was kept
> fixed at the N27 playtest and asked for again at the next one, which settled
> it: ruling 006 protects the four *yaw* angles and the ability to look behind a
> building, and a tilt gives more of both. 82° rather than 90° because a camera
> looking straight down is parallel to its own up vector and `lookAt` has no
> answer; 12° because below that the front row of buildings hides the city.
>
> Anything that reasons about what the camera can see has to read the pitch:
> `visibleBounds` stretches by 1/sin(pitch), or a low camera's distance is culled
> away and the city ends at a line across the screen.
>
> **Long press is not built**;
> with no tool held, a plain tap already inspects, and the contextual actions a
> long press would open do not exist yet (slice 5.3).
>
> Every binding is listed in the game on the controls card (`?`), which derives
> its tool half from `TOOLS` so it cannot advertise a key the game lacks.
>
> **As built (slice K3, ruling 042 §2, 2026-09-11).** The three buttons above are
> unchanged and two things joined them. **Both buttons held dolly**: moving the
> mouse up flies toward the ground point under the cursor and down away from it,
> span-scaled — the zoom a wheel-less trackpad never had — and the wheel is
> anchored the same way, so the two gestures agree about where the ground is.
> **A hand on `H`**, held or toggled from the camera cluster, turns the left
> button into a pan with a tool still selected; the ghost hides while it is on.
> `H` rather than the `Space` the work item asked for, because Space pauses.
>
> **In the street and in photo mode looking needs nothing held** (A58): the page
> takes the pointer with Pointer Lock, the mouse looks, and the left and right
> buttons walk forward and back with both together running. Where the browser
> refuses the lock — it needs a user gesture and a cross-origin frame is denied
> outright — the drag-look of Q43 is the fallback and is not a lesser mode.
> Because a scheme with no buttons in it has nothing on screen to discover, a
> **first-run card** names the gestures once, with "don't show this again" and a
> settings row to bring it back.
>
> **The pointer at the edge of the canvas pans** (A59), ramped rather than
> binary, on by default for a mouse and off for a finger — and on touch a drag
> that *starts* at the border pans instead, which is the same intent through a
> different hand.
>
> **As built (slice K2, 2026-09-11).** "Keyboard: pan and rotate shortcuts"
> above is now a RATE rather than a nudge per press: an arrow, `PageUp`,
> `PageDown`, `+` and `-` held move at the same speed the cluster's buttons do,
> `Shift` doubles it, and a tap is worth an eighth of a second of holding so a
> single press still moves. `Q` and `E` snap on a tap, as ruling 006 requires,
> and turn freely when held past 300 ms — releasing lands on the nearest of the
> four, so the snap is where a turn ENDS rather than a fence around the camera.
>
> **As built (slice K4, 2026-09-11).** "Double-click: focus selected object" is
> a double-click on the GROUND — there is no selection model, so the tile is the
> object — and in the street it walks there instead. **Home** frames what has
> been built rather than the whole map, and a second press returns to the view
> it interrupted. The cluster carries a **compass** in the pad's empty centre:
> a picture, not a control (ruling 028), reading the free yaw so it follows an
> orbit rather than jumping between the four angles.
>
> **As built (slice K5, 2026-09-11).** On a phone the cluster is that compass
> and nothing else — 44×44, reading the letter it faces — until it is tapped;
> open, the pad sits above two rows of buttons, and it closes on a tap anywhere
> else or after five idle seconds. The chrome is **30% of a 390×844 screen
> closed and 46% open**, against the playtest's 41% ceiling, which is the
> resting state rather than the transient one.

### 14. Tool Interaction Design

Every placement tool follows the same state model:

1. Player chooses a tool.
2. Valid tiles are highlighted.
3. Player taps, drags, or paints.
4. A ghost preview appears.
5. Cost is calculated.
6. Invalid tiles are marked in red.
7. The player confirms or cancels.
8. The action is committed as one undoable transaction.

On desktop, confirmation may be optional for inexpensive actions. On mobile, confirmation is safer for long drags and costly buildings.

#### Paint Modes

- Pencil: one tile at a time.
- Brush: circular or square brush.
- Line: roads, pipes, and power lines.
- Rectangle: zoning blocks.
- Eyedropper: select the tool represented by an existing tile.
- Bulldozer: remove structures and infrastructure.

Underground pipe placement should automatically activate a semitransparent underground view.

### 15. Menus

#### 15.1 Build Menu

Categories:

- Zones.
- Roads.
- Power.
- Water.
- Public safety.
- Healthcare.
- Parks and decorations.
- Special buildings.

Each build card displays:

- Icon.
- Name.
- Construction cost.
- Maintenance cost.
- Capacity or coverage.
- Unlock requirement.
- Short description.

#### 15.2 Budget Menu

Show:

- Current treasury.
- Monthly revenue.
- Monthly expenses.
- Projected balance.
- Tax controls.
- Department funding.
- Loan controls.
- Historical income chart.

#### 15.3 City Statistics

Key statistics:

- Population.
- Population growth.
- Housing capacity.
- Employment and unemployment.
- Job capacity by sector.
- RCI demand.
- Tax revenue by sector.
- Total expenses.
- Power capacity and consumption.
- Water capacity and consumption.
- Hospital capacity and patients.
- Police coverage.
- Fire coverage.
- Average land value.
- Crime level.
- Pollution level.
- Average traffic.
- Citizen approval.

Statistics should always provide a plain-language interpretation, such as:

> Industrial demand is high because your city has available workers and too few industrial jobs.

#### 15.4 Quest Menu

Sections:

- Active.
- Available.
- Completed.
- Story history.

Each quest displays:

- Requesting character.
- Description.
- Objectives.
- Progress.
- Deadline, if any.
- Rewards.
- Consequences of major choices.

#### 15.5 City Information Menu

- City name.
- Mayor name.
- Difficulty.
- Current rank.
- Milestones.
- Awards.
- Policies.
- Save/export options.

### 16. Information Overlays

Required overlays:

- Zoning.
- Electricity.
- Water.
- Traffic.
- Land value.
- Pollution.
- Crime.
- Fire coverage.
- Healthcare coverage.
- Population density.
- Building desirability.
- Leisure coverage. *(Added at T6: leisure and education are coverage layers
  like fire and health, and the two where MORE is better — their bands run the
  other way round, which is why the legend words matter more here than
  anywhere.)*
- Education coverage.

Overlay colors should remain consistent:

- Green: good or supplied.
- Yellow: strained or moderate.
- Red: failing or severe.
- Gray: unavailable or not applicable.

Do not rely only on color. Use icons, patterns, outlines, and labels for accessibility.

### 17. Notifications and Feedback

Notifications should have three levels:

#### Informational

- New building developed.
- Population milestone reached.
- Quest available.

#### Warning

- Power reserve is low.
- Hospital capacity is nearly full.
- Monthly budget is negative.

#### Critical

- Active fire.
- Water contamination.
- Major outage.
- Bankruptcy risk.

Selecting a notification should move the camera to the relevant location or open the relevant management panel.

### 18. Simulation Timing

Recommended speeds:

- Paused.
- Normal.
- Fast.
- Very fast.

Use separate timing layers:

- **Visual frame:** rendering and animation.
- **Fast simulation tick:** traffic samples, incidents, utility flow.
- **Monthly tick:** taxes, expenses, demand, development.
- **Annual tick:** milestones, awards, major evaluations.

Simulation calculations should not be tied directly to rendering frame rate.

A deterministic seeded simulation is preferable because it improves:

- Testing.
- Reproducible bug reports.
- Save compatibility.
- Scenario balancing.

### 19. Three.js Implementation Direction

#### 19.1 Architecture Separation

Keep simulation logic independent from Three.js.

Suggested modules:

- `GameState`
- `TileMap`
- `TerrainSystem`
- `ZoneSystem`
- `DevelopmentSystem`
- `RoadNetworkSystem`
- `PowerNetworkSystem`
- `WaterNetworkSystem`
- `DemandSystem`
- `EconomySystem`
- `TrafficSystem`
- `ServiceCoverageSystem`
- `CrimeSystem`
- `HealthSystem`
- `FireSystem`
- `PollutionSystem`
- `QuestSystem`
- `EventSystem`
- `SaveSystem`
- `ThreeRenderer`
- `InputController`
- `UIStore`

The simulation should be executable without rendering so automated tests can run cities for thousands of ticks.

#### 19.2 Rendering Strategy

For mobile performance:

- Use instanced meshes for repeated trees, roads, pipes, and small buildings.
- Merge static terrain geometry.
- Use low-poly assets.
- Limit transparent materials.
- Use texture atlases.
- Pool vehicles and effects.
- Update only changed tiles.
- Use level-of-detail models for larger maps.
- Avoid dynamic shadows on every object.
- Render utility overlays only when selected.

#### 19.3 Entity Representation

Do not make every tile a heavy JavaScript object if larger maps are planned. Consider typed arrays for frequently accessed tile properties:

- Terrain.
- Zone.
- Occupancy.
- Pollution.
- Crime.
- Land value.
- Utility flags.
- Road flags.

Buildings and special structures can remain full entities containing IDs, footprints, capacities, and state.

#### 19.4 Utility Networks

Represent roads, power lines, and pipes as graphs derived from tile connectivity.

Recalculate only affected network components after:

- Construction.
- Demolition.
- Disaster damage.
- Network restoration.

Do not perform a complete map-wide network search every frame.

### 20. Suggested Data Structures

A logical tile should conceptually contain:

```ts
interface TileState {
  terrainType: number;
  elevation: number;
  zoneType: number;
  buildingId: number | null;
  roadType: number;
  powerLine: boolean;
  waterPipe: boolean;
  powered: boolean;
  watered: boolean;
  pollution: number;
  crime: number;
  fireRisk: number;
  healthRisk: number;
  landValue: number;
  traffic: number;
}
```

A building definition should separate static configuration from runtime state:

```ts
interface BuildingDefinition {
  id: string;
  category: string;
  footprintWidth: number;
  footprintHeight: number;
  constructionCost: number;
  maintenanceCost: number;
  powerConsumption: number;
  waterConsumption: number;
  residentCapacity: number;
  jobCapacity: number;
  pollutionOutput: number;
  fireRisk: number;
}

interface BuildingState {
  instanceId: number;
  definitionId: string;
  originTile: number;
  developmentLevel: number;
  occupancy: number;
  condition: number;
  powered: boolean;
  watered: boolean;
  abandoned: boolean;
  onFire: boolean;
}
```

These are conceptual identifiers and should be adjusted before implementation to match the coding ally’s actual schema.

### 21. Save System

A save should contain:

- Format version.
- Map seed.
- Tile state.
- Building instances.
- Treasury and budget.
- Population and demand.
- Current date.
- Service funding.
- Active incidents.
- Quest state.
- Unlocks.
- Random-number-generator state.

Support:

- Automatic local saves.
- Multiple manual save slots.
- Export/import as a later feature.
- Save migrations when the schema changes.

For browsers, IndexedDB is preferable to relying only on local storage for larger saves.

### 22. MVP Scope

The first playable version should contain:

#### Map and Rendering

- One flat map with grass, trees, and water.
- Rotatable and zoomable Three.js view.
- Tile selection and placement preview.

#### Construction

- Residential, commercial, and industrial zoning.
- Road construction.
- One power plant and power lines.
- One water pump and water pipes.
- Fire station.
- Police station.
- Hospital.
- Bulldozer.

#### Simulation

- RCI demand.
- Zone development.
- Population and jobs.
- Electricity networks.
- Water networks.
- Basic tax economy.
- Simplified traffic.
- Pollution.
- Service coverage.
- Fires and emergency response.

#### Interface

- Main HUD.
- Build toolbar.
- Budget panel.
- Building inspector.
- RCI demand bars.
- Power, water, crime, fire, health, traffic, and pollution overlays.
- Alerts.
- Pause and speed controls.

#### Story

- One guide character.
- Ten tutorial quests.
- Five milestone quests.
- Three random civic events.
- One recoverable disaster scenario.

### 23. Recommended Development Order

#### Phase 1: City Canvas

- Grid and terrain.
- Camera controls.
- Tile selection.
- Placement preview.
- Save and load basic map state.

#### Phase 2: Roads and Zoning

- Road placement.
- RCI zoning.
- Road-access checks.
- Basic demand.
- Building development.

#### Phase 3: Utilities

- Power production and networks.
- Water production and pipe networks.
- Utility overlays.
- Building utility consumption.

#### Phase 4: Economy

- Construction costs.
- Taxes.
- Maintenance.
- Monthly budget.
- Failure and recovery warnings.

#### Phase 5: Civic Simulation

- Fire station and fire events.
- Police and crime.
- Hospital and health.
- Pollution and land value.

#### Phase 6: Traffic and Growth

- Route estimation.
- Congestion.
- Building upgrades.
- Abandonment.
- Larger development footprints.

#### Phase 7: Story Layer

- Dialogue system.
- Quest conditions.
- Character portraits.
- Choices and consequences.
- Scenario completion.

#### Phase 8: Mobile Optimization

- Touch controls.
- Responsive UI.
- Instancing and batching.
- Reduced-effects mode.
- Progressive Web App support.

### 24. MVP Success Criteria

The prototype is successful when a player can:

1. Start an empty map.
2. Build a road.
3. Place electricity and water infrastructure.
4. Paint all three zone types.
5. Watch buildings develop.
6. Grow a city with residents and jobs.
7. Collect taxes and pay maintenance.
8. Diagnose utility and service problems through overlays.
9. Build police, fire, and hospital services.
10. Respond to a fire or civic incident.
11. Complete guided quests.
12. Save, close, reload, and continue the same city.
13. Play comfortably using either mouse or touch controls.

The most important early milestone is not visual polish. It is creating a small city where zoning, roads, utilities, development, demand, and finances form a satisfying and understandable feedback loop.

### 25. Multiplayer

#### 25.1 Design goal

A player should be able to join a living region, understand one useful thing to do within a minute, contribute something, and leave without harming anyone.

Multiplayer must not make a city builder tense the way a competitive action game is tense. The friction between players should be **civic**: negotiation over land, pollution, water, power, commuters and tax rates. It should never be destruction.

Four rulings shape everything below:

1. Demand is **one regional pool** shared by all players, in every mode.
2. A room is a **persistent world**, not a match.
3. Unlocks are **room-level**, never per-player.
4. Singleplayer is the same game with one seat.

#### 25.2 Ownership

Every tile has an owner: unclaimed nature, a specific player, or the civic commons. What you build is yours. What you did not build is not yours to destroy.

| Action | Your land | Commons | Unclaimed | Another player's land |
|---|---|---|---|---|
| Build and zone | Yes | Mode-dependent | Claim first, mode-dependent | No |
| Demolish | Yes | Only what you built | Yes, it is nature | **No — request only** |
| Run a road, wire or pipe across | Yes | Yes | Yes | Only if that border is open |
| Inspect | Yes | Yes | Yes | Yes |

There is no fog of war. The whole map, and every statistic in it, is public to every player. Secrecy would only make coordination harder, and a city is a public thing.

Ownership must be readable at a glance: a colour, a pattern and a name, on the territory overlay and on the minimap. A newcomer should never be confused about whose street they are looking at.

#### 25.3 Demolition requests

When a player wants land or a building removed that belongs to someone else, they send a request. A request carries:

- A short title.
- The location, which the recipient can jump the camera to.
- An optional reason, in the requester's own words.
- An optional offer of compensation.

The owner sees it in an inbox and may approve, deny, or ignore it until it expires. Approval executes the demolition in one transaction, paid for by the requester, and transfers the compensation. The requester may withdraw. If the target burns down, is rebuilt beyond recognition, or is already gone, the request quietly becomes moot; if the land changes hands, the request follows the new owner with its clock reset.

Requests are part of the game record, not chat. They are limited in number per pair of players so that the inbox cannot itself be used as a weapon.

Each player sets a standing policy that applies when they are absent or simply prefer not to be asked:

- Decide each one myself.
- Automatically approve anything outside my core district.
- Automatically approve if the compensation is at least a set amount.
- Deny everything.

#### 25.4 Nuisance reports and derelict property

A **nuisance report** uses the same channel for pollution, noise and congestion crossing a border. It cannot force a change; it makes a complaint visible and attributable, and gives the tension a civil outlet.

*As built — X3a, 2026-10-04.* One record with two kinds: a nuisance report shares the inbox, the
per-pair cap and the clock with a demolition request, and differs in exactly one way — it cannot be
approved, only acknowledged.

*As built — X3c, 2026-10-05.* The **derelict override** is built in the reducer. A ruin is a tile
flag whose building is already gone, so nothing recorded when it became one; `state.derelicts`
(`[{ tile, sinceTick }]`, sorted by tile) is that clock, written beside every `FLAG_RUINED` and
cleared by the bulldozer. The requester may approve their own demolition request once **every**
target tile has stood derelict for `derelictYears` — the youngest tile answers — and the refusal in
between is its own code, `notDerelict`, because the ground is not the reason, the clock is. The
owner keeps every answer they had before: this is an extra door, not a replacement. The deputy
reads the list instead of scanning the map for ruins (six cities, byte-identical hashes in both
arms, so era 28 stands). "Derelict buildings are visibly marked" is the renderer's half and is
**not** built — it is X3b, with the inbox, which the client does not have at all yet.

A **derelict property rule** prevents the one grief move that ownership would otherwise make unanswerable — leaving a ruin to rot against a neighbour's park forever. A building abandoned for longer than a set number of years may have its demolition approved on a neighbour's request even against the owner's wishes. Derelict buildings are visibly marked.

#### 25.5 Cooperation

The design should make neighbours worth having:

- **Gifts and loans** of money between players.
- **Supply contracts**: sell power, water or waste capacity across a border at an agreed price per unit, billed monthly.
- **Open borders**: allow a neighbour to run roads, wires or pipes through your land.
- **Mutual aid**: emergency services cover across borders by default, revocable per neighbour as a visible political act.
- **Shared civic projects**: a hospital, transit line or landmark funded by several players, owned by the commons.
- **Joint quests**: objectives that only a group can complete.

#### 25.6 Shared consequences

This is what makes a shared map a shared *city*:

- **Demand is regional.** Residents and businesses belong to the region and settle where they are best served. Your tax cut pulls growth across the border; the hospital your neighbour did not build costs them population. In co-operative modes this simply means the city grows where it is best served.
- **Employment crosses borders.** Your residents may work in my district, and we both feel the commute.
- **Services cross borders.** My fire station protects your street if it is in range.
- **Pollution, noise and traffic cross borders**, regardless of ownership.
- **Disasters cross borders.** Fire and flood spread; response comes from whoever has coverage and has funded it; repairs are paid by the owner of the damaged property unless regional disaster aid is enabled. An underfunded neighbour is a risk to everyone.
- **Both regional and personal statistics are shown.** The mode decides which one the game celebrates.

#### 25.7 Drop-in, absence and departure

- A player may join at any time. The world never pauses for them.
- When a player leaves — deliberately or by disconnection — their city continues under a **deputy mayor** running a doctrine they chose, answering demolition requests by their standing policy. Nothing they own is destroyed by their absence.
- Reconnecting resumes the same seat, the same land and the same inbox.
- Only after a long configured absence may their land be released back to unclaimed.

#### 25.8 Time

One clock governs the room. Speed is chosen by majority vote, and the host may force it. No player can pause the world for everyone; pausing is a personal view state only. Building is allowed at every speed, exactly as in singleplayer.

### 26. Modes, lobby and options

#### 26.1 Modes

| Mode | Players | Land | Money | What it is about |
|---|---|---|---|---|
| **Shared City** | 1–16 | One city; build anywhere unclaimed. Ownership is recorded so that nobody can demolish your work | Shared treasury, or separate by option | Building one good city together |
| **Districts** | 2–16 | The map is divided into one exclusive district per seat | Separate treasuries and tax rates | Your district, your rules — borders, utilities and commuters force negotiation |
| | | *As built — X3d, 2026-10-06:* a BUILDING on another seat's district is refused (`outOfSector`) whatever the border policy; a ROAD, wire, pipe or rail crosses it with the same consent that crosses an owned border (`openBorders`, or that seat's `openTo`). A right of way is not a right to develop, and a region whose only route runs through a neighbour is a region nobody can play. | | |
| **Region Rivals** | 2–12 | Separate city sites with neutral land between them | Separate | Competing for the same regional population, trading across neutral ground |
| **Scenario Co-op** | 2–8 | Defined by the scenario | Defined by the scenario | A shared crisis: flood recovery, cleanup, a festival to prepare |

Singleplayer is Shared City with one seat.

#### 26.2 Player capacity

| Map | Logical tiles | Maximum players |
|---|---|---|
| Small | 48 × 48 | 4 |
| Standard | 64 × 64 | 8 |
| Large | 96 × 96 | 12 |
| Region | 128 × 128 | 16 |

#### 26.3 Lobby

The host creates a room and receives a join code. The lobby offers:

- Map size, which sets the player capacity.
- Terrain style: flat, rolling or hilly.
- Water: none, lakes, river, coastal or archipelago.
- Tree density.
- Seed, with a preview of the generated region, a regenerate button, and the region's name.
- Difficulty, starting treasury, disasters on or off, quests on or off.
- Mode and its options: district assignment, claim rules, treasury sharing, default border policy, request expiry, whether free-text reasons are allowed, mutual aid, disaster aid, derelict threshold, absence policy.
- Seats: join, ready, spectate, choose colour and city name; the host may remove a player.
- Whether late joining stays open.

Late joining is open by default. A room that nobody can join is a room that dies.

> **As built (slice N12).** The singleplayer half of this screen exists as
> `client/lobby/` and offers size, difficulty, terrain, water, disasters, seed
> with regenerate, and the region's name and composition. Everything else in the
> list above is multiplayer and waits for slice 5.2, which adds rows to the same
> table rather than replacing the screen. **Tree density is the one
> singleplayer option not offered** — it changes the look rather than the game,
> and the row is one entry in `ROWS` when it is wanted.
>
> A URL naming a seed skips the screen and starts that exact city, which is what
> makes a city a shareable link.

#### 26.4 District generation

In Districts mode the map is divided at generation time, before anyone plays:

- Borders follow terrain — rivers, ridges and coastlines — so a district looks like a place rather than a rectangle.
- Every district must have comparable buildable land, access to at least one water source, and at least two connections to its neighbours. A region that fails is regenerated.
- A band of **commons** tiles runs along each border, where anyone may build roads and only the builder may remove them.
- Unclaimed districts stay ready for players who arrive later.

### 27. Session lifecycle, progression and difficulty

#### 27.1 A room is a world

Rooms are persistent. There is no victory condition and no forced ending in any mode. The clock runs while players are connected and sleeps when the room is empty. A city may be built over days or weeks.

Region Rivals marks a **season** every twenty-five city years: a ranking, a recap and an entry in the room's history — without ending the world, resetting the map, or evicting anyone from a city they have spent a week building.

Scenario Co-op ends when its objective is met or its timer runs out, with bronze, silver and gold results.

A room has a lifetime policy so that dead worlds are eventually reclaimed, the host may pin a room as permanent, and any player may export the region and continue it alone in singleplayer.

#### 27.2 Progression

Unlocks belong to the room, not the player. They are earned by the room's own milestones, and a player joining a mature region immediately has the full build menu that region has earned. The alternative — a personal unlock ladder — would punish exactly the drop-in player this design is built around.

Mayor rank persists in a player's local profile as recognition, awards and decoration. It never gates a building.

In competitive modes, quest rewards are capped in money so that quest luck cannot decide a season.

#### 27.3 Difficulty

Difficulty is one room-wide setting. It scales starting treasury, tax yield, construction and maintenance costs, how sharply demand reacts, disaster frequency, how much service each funded unit buys, and how quickly land value recovers from damage.

There are no per-player handicaps. A shared region with different rules for different players would be unreadable.

### 28. Communication, safety and moderation

- **Location pings are the primary channel**: a small fixed set of translated phrases — *help here*, *building soon*, *fire*, *look at this*, *thank you* — attached to a place on the map. They need no translation, no moderation, and they work on a phone.
- **Chat is optional per room**, held to the same limits as request text, and is never part of the game record.
- **Player and city names** are player-authored text and are treated with the same care as request text: length-limited, sanitised, and always displayed as plain text.
- **Players can** mute another player, block requests from them, and report them.
- **Hosts can** remove a player, close late joining, and decide what happens to a removed player's land — held under regency, or released after a grace period.
- Free-text reasons can be switched off entirely for a room, leaving a fixed list of reasons. A public room for strangers and a private room for friends need different settings, and the lobby should say so.

### 29. Audio design

Half of "every action has visible consequences" is audible. Sound carries information for a player who is not looking at the right part of the map.

- **Feedback**: tool selection, valid and invalid placement, construction, demolition, a committed transaction. Short, dry, immediate.
- **Notification**: three distinct timbres for informational, warning and critical, so that severity is recognisable without reading.
- **Ambience**: a bed that follows the camera — quiet residential streets, commercial bustle, industrial hum, traffic, water, wind over empty land — driven by the same data as the overlays.
- **Events**: sirens for live incidents, construction, disasters, and a short musical sting for each recurring character.
- **Multiplayer courtesy**: a soft cue for an incoming request or ping, rate-limited and mutable. Nothing another player does may make a loud noise on your machine.
- **Mixer**: master, effects, ambience and music, with a one-tap mute. Audio stays silent until the player's first interaction.

### 30. Accessibility

- **Never colour alone.** Overlays combine colour with pattern, icon and label.
- **Player identity is the hard case.** Sixteen colours cannot be told apart reliably, least of all with colour-vision deficiency. A player is therefore a colour *and* a pattern *and* a name wherever identity matters, and the palette is verified against simulated colour-vision deficiency rather than by eye.
- Text scales to twice its size without breaking the layout.
- Touch targets are large; every hover-only affordance also works by tap or long press.
- A reduced-motion setting disables camera easing, time-lapse and heavy particle effects.
- A high-contrast interface theme is available.
- The game is fully operable from the keyboard on desktop, including the build toolbar and the request inbox.
- Statistics are always accompanied by a plain-language interpretation. This is an accessibility feature as much as a usability one.

> **As built (slice N13), against this list.**
>
> | | |
> |---|---|
> | Never colour alone | **Done** — every overlay ships a legend with colour, a per-band pattern and the word, and the inspector repeats the bands in words |
> | Player identity | Not built — one seat, no territory overlay yet (slice 5.3) |
> | 200% text | **Done and gated (slice N14)** — both screens, desktop and phone: no sideways scroll, no clipped text. Found and fixed one failure, the top bar on a 390px phone |
> | Touch targets | **Done and gated** — every control ≥ 40 px, checked on a 390×844 viewport by `ui_smoke` and `lobby_smoke` |
> | Reduced motion | **Done** — a setting with Follow-the-system / On / Off, and an explicit On or Off beats `prefers-reduced-motion` |
> | High contrast | **Done, and now actually measured** — it had been setting `--bg`/`--fg` while 61 rules used the system colours `Canvas`/`CanvasText`, which those variables cannot touch, so for two slices it repainted almost nothing. `a11y_smoke` asserts computed colours change, not that the attribute landed |
> | Keyboard operation | **Done (slice N14, ruling 028)** — each toolbar is one tab stop with arrow, Home and End navigation; the map is focusable and pans with the arrows; shortcuts for every frequent tool; an open dialog owns the keyboard. Gated by `a11y_smoke` |
> | Plain-language statistics | **Done (slice N15)** — ten series, each with a sentence saying what the number is and which direction is good; the sparkline is inline SVG carrying that sentence as its label, so a chart and its text alternative cannot drift |

### 31. Onboarding

**In singleplayer**, the tutorial teaches through small objectives from the guide character, never through a manual, as described in §5.

**Joining an existing region is a separate problem.** A player arriving in a three-hour-old city needs to be useful within a minute. On joining, they are shown a short situation card:

- What this region is and how it is doing.
- Whose land is whose.
- What the region needs most right now.
- Two or three concrete openings: an unclaimed district, a public request for help, a joint project short of funds, a neighbourhood with no fire cover.

A player may also spectate before taking a seat, which is the gentlest tutorial available.

### 32. Content inventory

| Asset class | First release target |
> | Installable / offline | **Done (slices N19, N28)** — one versioned cache, a manifest, and `tools/offline_smoke.mjs` which turns the network off and then plays. Icons are SVG; a launcher that insists on PNG will not install it. N28 made the cache replaceable: the worker is registered at `./sw.js?v=<version>`, because a browser re-installs one only when its own bytes change, and `tools/update_smoke.mjs` deploys twice to prove a new build arrives (ruling 031) |
|---|---|
| Building models | About sixty — three zone categories across four development levels and two value tiers, plus civic and utility buildings |
| Terrain and props | About twenty-five — trees, rocks, shoreline, rubble, fountains, poles, pipes |
| Vehicles | Eight pooled types |
| Character art | The advisor with about six expressions; ten supporting characters with about three each |
| Interface icons | About eighty |
| Audio | About forty effects, six ambience beds, three music tracks |
| Writing | Ten tutorial quests, twenty-five further quests, about forty advisory messages, character dialogue — in English and Norwegian |

Art direction is settled once, before the first model: silhouette first, flat colour with baked shading, a single texture atlas, and a palette in which the sixteen player colours stay legible against every building colour.

### 33. Amendments to sections 1–24

| Section | Amendment |
|---|---|
| Title | The game is **City Grid**. "Pocket Metropolis" was the working title. |
| §3 Rendering | Confirmed: three.js with WebGL2, low-poly meshes, orthographic low-isometric camera. One art style ships, chosen by a probe that compares a clean low-poly diorama, a pixel-art post-process over the same meshes, and a hand-painted atlas. A drawn-sprite pipeline is post-v1 only. |
| §4 Game modes | Adds the four multiplayer modes in §26.1. Guided Campaign and Free Build remain singleplayer. |
| §6.1 Logical grid | Each tile also stores **owner** and **district**. |
| §7.2–7.6 Build tools | Every placement tool is checked against ownership. Bulldoze applies only to your own property, nature, and what you built on the commons. A **request** tool is added for everything else. |
| §8.1 RCI demand | In a shared region, demand is a single regional pool allocated between players by relative attractiveness (§25.6). |
| §8.7 Fire protection | Fire crosses borders; response comes from whoever has coverage; liability is defined in §25.6. |
| §11.7 Mayor rank | **Struck at P93 (A90).** The five-rank personal ladder in §11.7 contradicted §27.2's "unlocks belong to the room… mayor rank never gates a building", and only one of them could be built: §27.2's. Rank is the REGION's, one shared quest variable, and it is what `unlock` gates on. The list of five ranks and the things they unlock is not the design any more. **Amended at T5a:** rank is what `unlock` gates on, and the rank it reads is the REGION's — one shared quest variable, which is §27.2's rule rather than this section's personal ladder. Three ranks exist in the data, not five: 1 from the tutorial, 2 at 500 residents, 3 for a city hall or 2,000 residents. `cityHall` is the only `unlock: 2` and `airport` the only `unlock: 3`; larger maps, advanced overlays and new scenarios are not gated on anything (Q122). |
| §12 Events and disasters | Disasters spread across borders and carry liability and optional regional aid. |
| §11 Amenity reaches land value by TWO routes, and they answer different questions | **Added at H2 (A98, Q132).** A park feeds the **leisure layer** (era 10) and carries its own **`landValueBonus`** (G3), and both reach land value. They are not one idea twice. The **layer** answers *how much amenity reaches this tile*: it is deposited per building over its radius, **scaled by the funding slider**, halved for an unpowered or unwatered building, smoothed, stored, drawn as an overlay and read by the inspector — a city that cuts its leisure budget feels it everywhere. The **bonus** answers *what this building is worth to the street outside it*: flat, unscaled by funding, nothing at all from a ruined building, and it is why a rail station or a city hall is worth building beside housing when neither deposits coverage at all. Measured in one scripted town over 40 seeds: the layer and the park's clean air are worth **+33** land value, the bonus **+21** on top. A definition may carry either, both, or neither. |
| §8.2 / §11.3 Land value — a building's own worth | **Added at G3 (A88, A91).** `def.landValueBonus` is a deposit onto the land value field over `def.radius`, with coverage's falloff: the full bonus at the building, nothing at the radius, and **nothing at all from a ruined building** — a fire must not improve the neighbourhood. Park 20, marina 30, rail station 14, ferry terminal 8, and the city hall gains 16 over radius 8 so that a civic centre is worth building for its own sake (A91). Measured in one scripted town over 40 seeds: a park used to be worth +33 land value (its clean air and, since era 10, its leisure layer) and is now worth +55, with crime 13.3 → 6.7 by the path §11.3 already describes. A park therefore reaches land value by two routes, which **Q132** asks about on purpose. |
| §11.3 Crime | **Added at P93 (A93).** Leisure and education coverage reach crime, through land value: `crimePass` reads land value and `landValuePass` reads the two amenity layers (T6). Measured: era 10's sweep moved crime 11–12 → 6–7 and era 11 took it to 4. Nobody designed it and it is accepted — a city with schools and libraries is a safer city — so it is written down here rather than left as a surprise two eras deep in a log. A88's `landValueBonus` will push it down again, by the same path. |
| §13 User interface | The HUD adds a player roster, a request inbox, a territory overlay toggle, a speed-vote indicator, an activity feed and a minimap. |
| §13 / §17 The feed and the RECORD are two things | **Added at X4h (2026-10-09).** X3b found that the alert list IS the activity feed §13 asks for, once `sim.onChange` stopped dropping other seats' events — so no second feed was built. What the alerts cannot be is a record: they live in the page, collapse by kind, expire after two sim-years and are capped at what fits on screen, so a player who closed the tab an hour ago has none of them. The **history** panel is the other half and it is **hashed state**: a ring of 24 entries holding who came and went, who was handed to a deputy, what was asked of you and how it ended, and what the weather did. It rides the save and arrives in the `WELCOME`, so two clients cannot disagree about what happened. It deliberately does **not** record what anybody BUILT — a regent deputy lays a hundred streets in a year and the city is already the record of those. |
| §13.4 Camera | Four-angle snapped rotation is a **hard requirement**, not an optional affordance. It is the constraint that decides the art pipeline. **Amended at P34:** the four angles are what the keys and the two-finger twist give; the right mouse button orbits freely and tilts the pitch between 12° and 82°. The ruling protects looking behind a building, and an orbit gives more of that, not less (ruling 006, amended). |
| §14 Tool interaction | The request flow is a first-class tool interaction: select foreign property, describe, optionally offer compensation, send. |
| §16 Overlays | Adds **territory** and **contracts** overlays. |
| §17 Notifications | Adds request, ping, contract and player-presence notifications, all mutable. |
| §18 Simulation timing | In a shared region the clock is owned by the room: speed by vote, no global pause (§25.8). |
| §21 Save system | Adds room persistence with periodic checkpoints, and a build identifier in every save so that an outdated client cannot silently corrupt a region. |
| §22 MVP scope | The first playable version is **singleplayer**, as scoped in §22. The first multiplayer release adds Shared City, drop-in and demolition requests. Guided Campaign scenarios (§4.1) are post-v1, but their six engine hooks are built with the slices that own them (ruling 012). |

### 33.1 Further rulings (P8)

| Topic | Ruling |
|---|---|
| **Advisor tone** (§11.2) | Default persona **cheerful, optimistic to a fault** — relentlessly positive about a city that is on fire. Alternate personas planned: British sarcastic, German strict. Dialogue is keyed by persona from the first line, and persona is a client display preference that never reaches game state (ruling 010). |
| **Music** (§29) | Three ambience tracks. Sound on/off and volume adjustable, as separate master, effects, ambience and music controls. |
| **Localisation** (§30) | English and Norwegian from the first string. No user-facing text is ever written inline; key parity between catalogues is enforced by test (ruling 008). |
| **Room privacy** (§26.3) | A room is **private** — join code, with a QR representation for sharing to a phone — **or public**, open to anyone with the address. Public does not mean listed: there is no global directory at v1 (ruling 009). |
| **Communication** (§28) | Location pings, a set of standard commands (*remove*, *I'm working here*), and an **AFK status**. AFK is a player-state field shown in the roster, not a chat message, so it can gate request auto-policies. |
| **Derelict and absence** (§25.4, §25.7) | Both thresholds start at **5 city years**, era 0, for the sweep to challenge. |
| **Hosting** (§26) | Self-hosted and LAN only. Reachable by join code, direct address, or LAN discovery. A master index is a documented later addition with inert hooks in place (ruling 009). |
| **Map size on mobile** (§26.2) | The lobby **advises** a smaller region on a phone and warns above it, but never forbids — a phone must be able to join a large region someone else made, degrading rather than breaking (ruling 011). |
| **Shared City money** (§26.1) | Game option: one shared treasury, **or a fixed split of income** between seats. The split rule lives in `data/modes.json`. |
| **Art** (§3) | User-selectable style is a goal, so the render-style seam is a v1 requirement. Until the real art exists, every asset is a deliberately unfinished placeholder, and `specs/asset-list.md` is the generated brief for what needs drawing (ruling 013). |

### 34. As built

*Refinements that emerged from implementing the design rather than from designing it. Each is a
decision the code had to make and the design had not; they are recorded here so the design and the
game do not quietly diverge. Rulings are cited where one exists.*

| Area | As built |
|---|---|
| **Utilities gate development** (§8.2) | Electricity and water are a hard gate in both directions: nothing develops where nothing can be supplied, and a lot that loses its supply decays rather than merely scoring worse. Penalising was tried and absorbed — with demand high enough, an unpowered tower block kept growing (ruling 016). |
| **Supply reaches, it does not touch** (§7.4, §7.5) | A building connects to a network if a carrier is near it, not under it. Power lines and pipes therefore look like infrastructure running along streets rather than plumbing threaded through every plot. |
| **Groundwater** (§7.5) | A pump on a shore is cheaper and stronger; a groundwater pump works anywhere and costs more. This is what makes a dry region a different game rather than an impossible one, and it is why per-district surface-water access is a *reported* fairness metric rather than a gate. |
| **Brown-out, not lottery** (§7.4) | A supply network short of capacity serves nobody in that network, rather than a random subset. "Some of your city, chosen by chance" is unreadable and unfixable from the player's side. |
| **Buildings have condition** (§8.2) | A lot does not fail on one bad month. Condition falls while conditions are poor and recovers when they improve; only exhausted condition downgrades or abandons. One bad month is weather, four is a decision — and the player gets time to notice. |
| **The city is assessed in slices** (§18) | A quarter of the map is assessed for growth and decay each month, rotating. Assessing everything every month made the whole city move as one and oscillate: it developed together, crashed together, and was abandoned together. |
| **Fire takes the whole lot** (§8.7) | A building burns down entirely rather than tile by tile, and leaves ruins that block rebuilding until they are cleared. Half a burnt building is not a state the rest of the simulation can reason about, and clearing ruins makes recovery an act rather than a wait. |
| **Distribution has no upkeep** (§9.2) | Roads cost upkeep; the wires and pipes that follow them do not. One street, one maintenance bill. Charging each separately put the median city on a permanent deficit. |
| **Placed buildings are not zoned lots** (§8.2) | Power stations, pumps and civic buildings are placed deliberately and stay until removed deliberately. They are excluded from the growth and decay model entirely — which had to be learned the hard way, after the development pass quietly demolished ten power stations. |
| **System order is declared** (§18) | The monthly systems run in a fixed, declared order — civic, utilities, development, ignition, economy — rather than in whatever order their files were imported. Land value must be current before a lot is scored against it. |
| **A style is not a filter** (§3) | A visual style owns geometry, shading and palette; the post-process is the least of the four and two of the three candidates use none at all. A screen-space outline actively fights detailed geometry — the more windows and roof clutter a building gains, the more the edge test fires, until the image is mud (ruling 017). |
| **Buildings are individual** (§3) | Four silhouettes per category, chosen from the building's id, with per-building height, colour and quarter-turn rotation on top. None of it is game state: shape, spin, colour, tree species and car colour all derive from ids, so two clients agree without any of it being saved, replayed or hashed. |
| **Detail is flat panels** (§19.2) | Windows, doors, signs and sills are quads held proud of the wall, not boxes. A window box costs twelve triangles and a window quad costs two, and at this camera they are indistinguishable — which is what makes a city of detailed buildings affordable. |
| **The player palette is searched** (§30) | Sixteen seat colours chosen by farthest-point search scored on the worst pair across three colour-vision deficiencies at once, not by eye. Hand-picking failed its own test with seven collapsing pairs (ruling 018). |
| **Level of detail is required** (§19.2) | Measured at the reference's detail level, a 187-building city is 201k triangles against a 80k mobile budget written when a building was a box. Distant buildings do not need window sills. LOD by camera distance moves from "later" to required. |
| Level of detail | A configurable triangle budget (`setBudget`, default 80,000) spent by two gates: what is resolvable at the current zoom, then a fixed ladder of sacrifices. Enforced against the renderer's own triangle counter after an actual render rather than against a cost model, because the model was wrong four times running (ruling 019). Measured 19k–69k across every zoom on a saturated 128×128 sixteen-seat region. Terrain sets a floor that no amount of stripping goes below, which is why the default is 80k and not 40k — roads were part of that floor until N30 painted them into the terrain mesh. **The cost model was measured for buildings and trees and remembered for the ground, and went 23% wrong the moment a road became a skirted box (P35).** It is measured throughout now, and `tools/budget_gate.mjs` compares the estimate with what three actually drew |
| Style separation | Face-shading contrast is a per-style property applied before geometry is built (plain 0.65, painted 1.0, pixel 1.3), because the bake dominates the lights and three styles sharing one bake are three colour schemes (ruling 020). Plain is the soft style: fill outweighs key, the sun stands high so shadows sit under buildings, and the shadow is blurred and pale rather than small |
| Buildings | Two instanced meshes per variant, walls and roof, sharing one matrix and carrying independent colours (ruling 021). A roof is a hue — house tile and slate, or the flat greys of felt — not a darkened wall, because a multiplier can only darken and a cream house then gets a cream-brown roof. Pitched roofs terrace into stepped bands at full detail, which is the reference's most recognisable trait. Houses and civic buildings stand on a garden plot |
| Art style | **Plain** ships (ruling 022): soft cool light, a bright cosy palette, shadows. Chosen for being the cheapest to produce — no atlas, every asset is procedural geometry, so a new building is a function rather than eight drawn sprites — and the most legible, because soft light keeps every face bright enough to read its own colour, which the overlays and ownership tints depend on. `pixel` and `painted` remain as the RenderStyle seam and receive no art investment. Specified in full in `specs/art-direction.md` §3 |
| Input | One code path for mouse, pen and touch via pointer events. The gesture state machine and the run-length coalescing are pure and tested without a browser, because that is where every hard input bug lives — a tap read as a drag, a pinch that also pans, the map leaping when one of two fingers lifts, a twist that rotates every frame. One finger paints when a tool is selected and pans when none is; two fingers are always the camera. A drag becomes ONE run-length encoded command. Sampled pointer events are filled in with Bresenham, or a fast drag leaves a road with holes in it. Cost preview asks the engine to price the stroke rather than reimplementing the rules |
| HUD | Model/view split as `plan.md` §7.1 asks: `hud-model`, `rci-model`, `alerts-model`, `inspector-model` and `overlays` are pure and tested without a browser; `hud.js` turns them into elements and holds no opinion about what is allowed. The alert area collapses repeats, ranks by severity before capping at six, and only reports whitelisted kinds (ruling 023) — one measured run produced 59 power shortfalls against the single fire that mattered |
| Overlays | All eleven of §16, banded by pure functions over state. Grey means not applicable and is never painted, so the sea is not amber for crime. Each band carries a colour AND a mark on the map AND a word in the legend and the inspector, because §16 and §30 both say never colour alone. One traversal per frame and at most four extra draw calls whichever overlay is showing. Power reads the powered FLAG rather than the wire layer — a wire whose plant has burnt down is exactly the state the overlay exists to show |
| Saving | Three manual slots and a separate autosave once per game year of ticks, **counted from the tick the session opened on** (CG68) — so a new city's first autosave lands a game year in and the city you were playing is still there until it does; it used to be written at the first tick of any new session, which took that city. An autosave that overwrote a deliberate save would take something it cannot give back either, which is why it has its own slot. IndexedDB, with every call degrading to "saving is unavailable" rather than taking the game down. Export/import round-trips to the same state hash |
| Disasters | All seven majors of §12, one at a time, each telegraphed a month ahead naming its place. Damage runs through existing systems rather than private mechanics. A strike tops the treasury up to a floor, so a city is always left able to rebuild. Recoverability is measured at the blast, not years later (ruling 025) |
| Traffic | One multi-source BFS distance field from every job per month; each home walks downhill through it laying load. 0.70ms on a saturated 128×128 against an 8ms budget. Congestion correlates with people-per-road (r=0.55) and not with the seed (r=-0.08) — in era 1; since B9 (era 3) the deputy's road grows with its town, people-per-road stopped standing in for load (r=0.07), and the gate reads driving demand, cars × routed commute (r=0.92, 0.87 in era 1). Everyone takes the shortest route even when full — there is no rerouting, and that is the honest limit of a distance field |
| Quests | Pure JSON over a closed condition language, validated at load (ruling 024). Progress is hashed and kept sorted. A quest with choices waits for one: the player is the objective |
| Balance | Era 1, pinned against `reports/balance-era1.md` (200 games × 4 configurations). Two logged debts settled; runaway treasuries **accepted with numbers** rather than tuned away, after the obvious lever re-measured a failure the era-0 note had already recorded |
| **A panel uses the window before it scrolls** (§13, CG95–CG100, CG47) | Every screen the rail opens is a column of rows, and a column of rows is the one layout that fails silently: the rail itself had no overflow rule and put Settings 42 px below an 800×480 window, and the three dialogs scrolled with no scrollbar — a `<dialog>` is `overflow: auto` with a UA `max-height`, so 1,684 px of statistics in a 420 px box clips nothing and says nothing. Settings is four groups (Look, Play, Sound, Language), the dialogs take as many columns as fit a declared `width` (`max-width` does nothing: a `<dialog>` is `width: fit-content`, and a shrink-to-fit multi-column box uses one column), and the column count is a column WIDTH so 200% text gets one again. Gated by `reach_smoke`, which until CG100 had never opened a dialog, because everything it walks is inside `#hud` — and which measures the FIRST-RUN CARD at both viewports since CG47, where a key column sized `auto` around `ArrowUp ArrowDown ArrowLeft ArrowRight` left the explanations 56 px of a 440 px card |

*Wave 5's rows, added 2026-10-09 — the multiplayer half of §25 and §26 as it was actually built
(`workitems-multiplayer.md` X0–X4i, eras 29–31). The design wrote these as options and modes; the
code had to decide what each one means on a wire, in a reducer, and on a screen.*

| Area | As built (multiplayer) |
|---|---|
| **Commands cross the wire, state does not** (§26) | A frame carries accepted commands with a `(tick, seq)` order and every client runs the same reducer. The server owns the clock and degrades the game clock rather than the pump. A state hash is compared every sim-month, so a divergence names the month that caused it rather than being found at year five |
| **The code is the room's name** (§26.3, X2a) | Six Crockford base32 characters — no `I`, `L`, `O` or `U` — normalised on the way in, so a player may type `abc-123`. A typed code is untrusted input: capped before it is walked, separators removed and nothing else, because a normaliser that strips what it does not recognise turns `"<script>ABCDEF"` into a join. The registry owns uniqueness, including against the rooms asleep on the disk (A143) |
| **The door refuses in words** (X1b, X2d) | Every refusal is its own sentence: a bad code, a room that does not exist, a taken seat, a full room, a save the room cannot read, a build the client is too old for. "Pick another seat" and "go away" are different news, and a refusal with no words is a dropped socket as far as a player can tell |
| **A refusal is a door** (X3b) | `notOwner` on a neighbour's ground is not an end but an offer: the ghost names the owner and the refusal becomes *ask them to clear one tile?* The permission check stays in the reducer — a check that exists only in the UI is a suggestion |
| **Requests are records, not messages** (§25.3, X3a–X3b) | One request record with two kinds (a demolition request and a nuisance report), an inbox cap per pair because a channel with no cap is a weapon, an expiry on the option's clock, a standing answer the month applies, and `resolvedBy` on the record because an owner's approval and a neighbour's derelict override are different news. Player text is capped, sanitised and rendered as plain text |
| **Leaving is safe** (§26, X4a–X4d, CG6) | The seat is held for two minutes of wall clock, then a deputy plays it under the doctrine the seat set, then after `abandonYears` of city time the ground goes to the commons. Two clocks on purpose: absence is real time (a paused room would never hand over) and abandonment is city years. **The ROOM is handed on with the seat**: only the host may Start a room or turn its clock, so a host who closed their tab left a room that could do neither, for ever — it goes to the lowest seat somebody is sitting in when the hold expires, and to nobody in an empty room, so the next player to type the code is the host. It does not come back; the room has a host again, and taking it off them is the same stop one beat later |
| **The native client is a download, not a store** (§26, CG8) | A desktop player gets the Linux or Windows build from the same page a browser player is on: one line on the lobby, this game's builds only, and the file streams from the server itself so a box can offer a disk it has tunnelled rather than published. Hidden on a phone, which cannot run one, and on a box that has none |
| **In a room the city is the room's** (§21, §26, CG66) | Save and Export work in a room — a copy of the evening to keep, and the way to host it again later — and **Load and Import are not offered at all**: a page that restarted its own reducer would play the save while the room carried on with the city it has, and nothing but the monthly hash would ever say so. The two controls are locked with a sentence rather than hidden, because an empty slot is already disabled with a reason beside it and a control that vanishes is one a player cannot find again. The transport refuses the load as well: it used to read the load as the next welcome and hold every command, ready, start, speed, kick, chat and resync until a reconnect |
| **A room nobody is in sleeps, then sleeps on disk** (§3.7, X4d, X4f) | An empty room stops beating at once, which is reversible and free; five minutes later it is written out and dropped, and the door reads it back when somebody types its code |
| **The feed and the record are two things** (§13, §17, X3b, X4h, CG29) | The alert list IS the activity feed, and it lives in the page. **Every frame feeds it**, including the frame that answers one of your own commands: that frame carries the other seats' commands and the ticks the room owed, and the page used to drop it whole — so the seat that pressed Ping was the only one in the room who did not see it, and a player who builds every few seconds saw almost no alert at all. The history panel is the record: 24 entries of hashed state — who came and went, who was handed to a deputy, what was asked of you and how it ended, what the weather did. Not what anybody BUILT; the city is already that record |
| **The region's money and aid are rules** (§2.6, §26.1, X4g, era 31) | A split treasury divides equally or by the residents each seat houses, and the shares sum to the net exactly. Mutual aid can be withheld, and a station then stops at another seat's border while still covering its own ground and the commons. Emergency relief reaches every seat that cannot rebuild whatever the options say — §12's recoverability is not a fairness option's to take away — and `disasterAid` decides whether the solvent seats pay for it or the faucet does |
| **What a socket says, and what the room decides** (§26, CG2) | A command relay trusts a client about which command it wants and nothing else. The actor is the seat the socket is on, never the one the command names; a socket's vocabulary is an allowlist of the player's own commands, derived from the controls the client has rather than listed by hand; every clock in the room is the room's, including the one a seat-hold is measured against; a seat token is sixteen random bytes. All four were wrong at once until an outside audit read the server as a stranger — and the allowlist's first version refused the away button, because a command a player has a control for is a player's command |
| **One positional subsystem, three readers** (CLAUDE.md) | Anything with a position learns ownership, the territory overlay and the sector-fairness transform in the sweep, or a fairness battery silently measures a malformed world. The territory overlay's legend names every seat in the room, and the roster marks which one is you |
