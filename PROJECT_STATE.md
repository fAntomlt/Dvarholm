# Dvarholm — Project State & Handoff (Fresh-Chat Guide)

Use this file to start a fresh chat for **Milestone 3** or **Milestone 4** without carrying 80+ turns of old context.

## Stack & Commands
- **Stack:** Vite 6 + React 19 + TypeScript + PixiJS v8 + Vitest (`c:\Users\rimta\Desktop\AI\AgeGame`)
- **Shell Note (Windows PowerShell):** Always use `npm.cmd` (PowerShell blocks `npm.ps1`).
- **Dev Server:** User runs `npm.cmd run dev` locally (`http://localhost:5173/`). Do **not** keep a daemon running unless asked.
- **Fast 0-Token Gate:** `npm.cmd run check` (runs `scripts/check-standards.mjs` + `vitest run` + `tsc -b`).
- **Full Build:** `npm.cmd run build`

## Token-Saving Rules for New Work
1. Put new Milestone 3 / Milestone 4 code in **separate focused files** (`src/engine/diplomacy.ts`, `src/engine/diplomacyEncounters.ts`, `src/components/DiplomacyModal.tsx`, `src/styles/diplomacy.css`) — keep touches to `src/engine/simulation.ts` and `src/App.tsx` minimal.
2. Always follow `DESIGN_BIBLE.md` (Laws 1–15): visual-first minimal text, zero SaaS pills, zero raw emojis in UI, real icons, `.missing-val` red missing-cost styling, transparent `.forge-overlay`, real timers on everything, NO Heroes in Army/Conquest/Diplomacy wars.
3. Run `npm.cmd run check` after edits; only run LLM specialist auditors **once at milestone sign-off** (not on minor tweaks).

---

## Completed Systems (Verified Green)
- **Phases 0–3:** Isometric 2.5D valley map (`IsometricEstate.tsx`), 4 real-day Seasons (with bespoke seasonal maps & winter overlays), Hearth & passive Food upkeep, 12 crops (4 growth stages + neglect), Husbandry pens/orchards, Master's Forge (exact build targeting + stockpiled beams), Kitchen & Tavern Dice, Wilds Fishing & Hunting (rods/bows/bait/arrows), Visiting Caravan (randomized gold/mat shop + risky barter + sole selling outlet), Villager Petitions & Settler Arrivals, Warband & Armory (Heroes, Frontier Expeditions, Boss Delves, Bandit Raids).
- **Phase 4 Milestone 1 (Army & Military Buildings):**
  - 3 buildable structures: `Royal Barracks` (`15 + Lv*10` cap per class = 25/35/45/55/65, max 2/city), `Training Grounds` (T1–T5 tier research + attractions), `Field Infirmary` (heals wounded).
  - 6 classes (`Footmen`, `Pikemen`, `Archers`, `Crossbowmen`, `Cavalry`, `Siege Engineers`) × 5 tiers, RPS/diversity/siege battle resolver (`src/engine/army.ts`, `src/components/ArmyModal.tsx`). Separate from Heroes.
- **Phase 4 Milestone 2 (15-Territory Conquest, Multi-City & Defensive Big Wars):**
  - `src/engine/conquest.ts`, `src/components/ConquestModal.tsx`: 15 custom interlocked contoured SVG territories (not USA), 1 random starting territory = Dvarholm, hidden DFS maze-solvable difficulty gradient, adjacency-only 5h–8h conquest wars.
  - Victory → `'ruins'` → dispatch idle villagers (`DISPATCH_RUIN_CLEARERS`) → fresh empty starter city (`createFreshClearedCity`).
  - Multi-city management (`SWITCH_CITY`, `TRANSFER_VILLAGERS`, shared Treasury, per-city buildings/plots/nodes/husbandry/hearth/villagers/army, background ticking).
  - Defensive Big Wars unlock ONLY after conquering 1st territory (5h warning + 5h live battle; defeat wipes stationed garrison, halves Treasury mats, damages random buildings requiring `START_BUILDING_REPAIR` which pulls villagers off working buildings).

---

## Remaining Phase 4 Milestones (Locked Specs)

### Milestone 3 — Multi-Kingdom Diplomacy Map & 55+ Communication Encounters
- **Even Bigger Pannable Kingdoms Map:** Separate world map of varied-size AI kingdoms + Dvarholm (territory sizes here do **not** change from Užkariavimas). Clickable kingdoms + smooth drag/pan.
- **Friendship System:** Starts at **Neutral Lv.1** with every kingdom. Can drop to **Lv.0** and negative **`-X`** (worse transit penalties, locked trade/contracts/aid), and rises uncapped (`Lv.3` unlocks Trade, `Lv.5` unlocks Contracts, `Lv.7` unlocks Allied War Aid).
- **Direct vs. Unsanctioned Transit:**
  - Adjacent kingdoms: direct communication, **10m** one-way travel.
  - Non-adjacent kingdoms: `+10m` per territory crossed one-way. If middle-man kingdom(s) are not friendly/sanctioned, show warning naming the middle-man kingdom(s) ("unsanctioned transit").
  - Proceeding sends a visible caravan/messenger across the map; **3–5 timed interactive prompts** trigger on the **outbound** journey only (zero prompts on return). If the player is offline/away when a prompt triggers, the journey **pauses and waits** for the player's choice.
  - Wrong choices punish the envoy (casualties, forced retreat, or gold bribe to continue), scaling harsher when middle-man Friendship is negative.
- **50–60 Communication Encounters:**
  - Rich library of 50–60 varied medieval diplomatic encounters (troop excursions, royal dances/balls, hosting villagers during reconstructions, hunting feasts, bard exchanges, scholar visits, etc.).
  - Outbound: select a kingdom, see the offered encounter explanation + send messenger button (not a manual picker).
  - Inbound: foreign cavalry randomly arrives on our map (1h cooldown per kingdom); clicking it opens the encounter (Accept → friendship bonus; Decline → friendship penalty).
  - Active encounter indicator on the map that opens a visual scene showing what is happening. **1h cooldown** per kingdom after an encounter.

### Milestone 4 — Lv.3 Escorted Trade Caravans, Lv.5 Royal Contracts & Lv.7 Allied War Aid
- **Lv.3 Escorted Trade Caravans:**
  - Random mats for random mats with a balanced value hierarchy (**Gold highest → Herbs lowest**, no arbitrage exploits).
  - Friendship level scales trade volume & exchange rate.
  - Travel time = `10m/territory` each way + **1h cooldown**.
  - Bandit ambushes occur during transit → player allocates soldiers to escort the caravan. Win improves Friendship; defeat loses cargo/escorts and drops Friendship.
- **Lv.5 Royal Contracts:**
  - Timed delivery or garrison orders from friendly kingdoms (`Lv.5+`) rewarding Gold + Friendship.
- **Lv.7 Allied War Aid:**
  - **Lend Aid to Ally:** Ally requests troops (up to **20%** of our total troops; player chooses which owned territory to send from). Accept → up to **1,000g** + **permanent passive Gold tax bonus** + some troop casualties. Decline → **-1 Friendship level**.
  - **Request Aid from Ally:** Send messenger during our **5h Defensive Big War warning** OR before an offensive Conquest War (gives a **24h real-time window** to launch). Ally lends up to **20%** bonus troops (allies get nothing in return).

---

## Starter Prompt for a Fresh Chat (Copy-Paste)
> Read `PROJECT_STATE.md` and `DESIGN_BIBLE.md`. Let's build **Milestone 3 (Multi-Kingdom Diplomacy Map, Unsanctioned Transit Prompts & 55+ Communication Encounters)** in its own clean modules (`src/engine/diplomacy.ts`, `src/engine/diplomacyEncounters.ts`, `src/components/DiplomacyModal.tsx`, `src/styles/diplomacy.css`) with minimal edits to `simulation.ts` and `App.tsx`. Run `npm.cmd run check` and `npm.cmd run build` when done.
