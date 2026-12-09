# BLACKOUT SHIFT

**Flashlight stealth-horror extraction game** for Mobile Landscape (Android APK / PWA) and Desktop (Web / Electron).

> **Download Android APK:** Grab `BLACKOUT-SHIFT-android.apk` from [GitHub Releases](https://github.com/abeeerahmed/BlackoutShift/releases/latest).

---

## How to Play (Quick Start)

1. **Loot to Quota:** Explore the dark facility and grab salvage until your bag meets the Sector Quota (`$180` on Sector 01, scaling `+$115` per sector).
2. **Use Stealth & Your Rig Shield:**
   - Walk normally or toggle **SNEAK** to move silently over broken glass, puddles, and traps (moving while crouched drains stamina — pause in shadows to catch your breath).
   - Most rigs start every shift with **RIG 2/2** (**Dr. Kira** starts with **RIG 3/3**): a non-fatal hit triggers an **Emergency Arc Shove** (stuns the attacker for `2.4s` + speed burst to escape). The final hit while `RIG CRIT` is fatal!
3. **Call the Extraction Lift:** Once Quota is met, return to the Lift Bay console and press **USE / LIFT**. Survive the staged countdown alarm (`10–13s` on standard sectors; `6s` in Training) as monsters converge, then step inside the open lift bay to extract and bank your credits & Relic Cores.
4. **Upgrade & Descend:** Spend banked credits (`$`) and Relic Cores (`◆`) in the **ARMORY** on 6 Operator Suits, 5 permanent rig upgrades, Supply Crates, and single-run Pack gadgets. Complete rotating **Daily Quests** for bonus credits and sweep payouts.

> **Tip for New Players:** Tap **HOW TO PLAY** on the Lobby screen or play the **TRAINING** bay (Sector 00) first to practice doors, sneaking over glass, hacking CCTV, disarming traps, and escaping the lift!

---

## Controls

### Mobile Landscape (Android / Touch)
| Control | Action |
|---|---|
| **Left Thumbstick** | Smooth walking (never accidentally sprints!) |
| **SNEAK** (tap) | Toggle silent crouch ON/OFF (quiet footsteps, safe over glass, lets you disarm traps) |
| **RUN** (hold) | Hold to sprint away from danger |
| **Drag Right Side** | Aim your flashlight freely in 360° |
| **USE** (large button) | Grab loot/batteries/keycards, open/close doors, hide in lockers, hack CCTV, disarm traps, call Lift |
| **LIGHT** | Toggle flashlight ON/OFF (cut light when Watchers scan!) |
| **STD / HIGH / STLT** (top-right pill) | Cycle Beam Mode |
| **BOLT** | Throw a Decoy Bolt to lure blind Stalkers away |
| **SONAR** | Pulse sonar to reveal monsters through walls & on minimap |
| **180°** | Instant 180° quick look-behind |
| **PACK ▲** (bottom-center) | Open Pack consumables (`1–6`) or **DROP** heaviest item |

*Left-Handed Touch mode is available in **SETTINGS**.*

### Desktop (Keyboard & Mouse)
| Key | Action |
|---|---|
| `WASD` / Arrow Keys | Move |
| `Mouse` | Aim flashlight |
| `E` / `Space` | Interact (Grab, Open/Close Door, Hide, Hack CCTV, Disarm Trap, Call Lift) |
| `C` / `Ctrl` | Crouch / Sneak |
| `Shift` | Sprint |
| `F` | Flashlight ON / OFF |
| `V` | Cycle Beam Mode (`STANDARD` → `HIGH` → `STEALTH`) |
| `R` | Quick 180° Aim Flip |
| `G` / Right-Click | Throw Decoy Bolt |
| `Q` | Tactical Sonar Ping |
| `1` – `6` | Use Pack Consumables |
| `X` | Drop heaviest loot item to run faster |
| `M` / `Esc` | Toggle Minimap / Pause |

---

## Items, Gear & World Objects

### Pack Consumables (Buy in Armory — Keys `1–6` or `PACK ▲`, max 3 each)
| Slot | Item | Cost | What It Does & Best Use |
|---|---|---|---|
| `1` | **Flare Stick** | `$95` | Drops an 18s glowing floor flare. Lights dark rooms and **freezes Husks** even when you look away. |
| `2` | **EMP Charge** | `$150` | Stuns **all monsters within 220px for 4.5s** (including The Warden). Best saved for emergencies or holding the Extraction Lift. |
| `3` | **Spare Cell** | `$80` | Instantly restores **+65%** flashlight battery anywhere. |
| `4` | **Adrenaline Shot** | `$115` | Grants **6s infinite stamina + 25% movement speed** for escaping chases. |
| `5` | **Motion Sensor** | `$100` | Drops a 45s corridor radar beacon that pings any monster entering 120px. |
| `6` | **Smoke Canister** | `$110` | Deploys a 9s smoke screen that **breaks Watcher gaze & stops Husk aggro**. |

*Supply Crates (`$260` Tactical / Stealth Crates save `$65`; `2◆` Apex Relic Drop includes Flare + EMP + Cell + Smoke). Unused consumables sell back at 50%.*

### Built-In Tactical Tools
- **Tri-Mode Flashlight (`V` / `STD` pill):**
  - `STD`: Balanced range and battery drain.
  - `HIGH`: Longer, brighter cone that **slows Watchers** when shone on them (higher battery drain).
  - `STLT`: Narrow stealth beam with very low drain and much harder for Watchers to spot.
- **Decoy Bolt (`G` / `BOLT`):** Bounces off walls with a loud metallic clink that pulls acoustic hunters away.
- **Tactical Sonar (`Q` / `SONAR`):** Marks all nearby monsters through walls and on the minimap for `4.2s`.

### World Objects, Salvage & Environmental Events
- **Salvage Tiers:** Data Drive (`$45`, common) • Encrypted Ledger (`$70`, common, security rooms) • Fusion Cell (`$95`, uncommon) • Bio-Sample Canister (`$130`, uncommon, bio-labs) • Reactor Core (`$165`, rare, heavy) • Relic Fragment (`$195`, epic, Sector 2+) • Vault Prototype Core (`$210`, epic, Sector 1–2 Vaults) & Relic Core (`$310`, legendary, Sector 3+ Vaults).
- **Floor Batteries:** Instantly restore `+55%` flashlight battery.
- **Security CCTV Terminals:** Hack (`0.8s`) to reveal **all remaining loot, keycards & monsters** on your minimap for `10s`.
- **Floor Shock Traps:** Stepping on one uncrouched shocks & slows you. **SNEAK + USE** disarms traps for `+$45` scrap (`+$65` for Jax) — or lure a monster onto one to stun it for `5.5s`!
- **Security Keycard vs. Vault Breaker:** Pick up a **Keycard** to open a locked Vault door **silently**, or flip the **Vault Breaker** (loud — alerts acoustic hunters).
- **Lockers & Doors:** Close doors behind you to break line of sight and stall monsters (chasing/searching monsters bash non-locked doors). Enter Lockers when out of direct sight (`< 120px` clear LOS means a chasing monster saw you enter!).
- **Hazards, Steam Vents & Deck Events:** Sneak over broken glass, flooded subway water, and Bio-Reactor electric coolant puddles. Stand near hissing **Steam Vents** to mask footsteps. Dynamic deck events (**Power Surge**, **Backup Lamps**, **Steam Surge**, **Heavy Clang**, **EM Interference**) periodically shift visibility and patrols.

---

## Monsters & Counterplay

| Entity | Appears | Behavior | How to Survive |
|---|---|---|---|
| **The Stalker** | All Sectors | Blind acoustic hunter; investigates disturbances and sweeps nearby hiding spots (**red ripples**). | Tap **SNEAK**, avoid running/glass, close doors quietly, or toss **Bolts** away. |
| **The Watcher** | All Sectors | Sweeps hallways with a violet sight cone; flickers your beam & emits **purple ripples**. | Cut **LIGHT** (`F`), shut doors, drop **Smoke**, or briefly dazzle with **HIGH** beam. |
| **The Husk** | Sector 02+ | Freezes solid in flashlight beams or Flares; rushes fast when unseen (**white ripples**). | Back away while shining your beam on it, or drop a **Flare Stick** to lock it down. |
| **The Lurker** | Sector 03+ | Curls in dark rooms mimicking salvage; uncurls & pounces when disturbed (**amber ripples**). | Listen for low growls, sneak wide around dark shapes, or stun with **EMP**. |
| **The Warden** | Boss Sectors (`S04`, `S08`...) | Armored Apex Juggernaut; combines sight + hearing, smashes doors fast, and unleashes screen-shaking **Apex Roars** (**crimson ripples**). Extracting awards a `+$250` bounty + bonus Relic Core! | Break line of sight, save **EMP Charges** (`4.5s` stun), lure into Shock Traps, or sprint away with **Adrenaline**. |

---

## Operators & Rig Upgrades

| Operator | Unlock | Specialty & Starting Perk |
|---|---|---|
| **VEX** (Standard Scavenger) | Free | `-12%` heavy-loot slowdown + **1 free Flare Stick** each shift. |
| **DR. KIRA** (Bio-Field Medic) | Free | **RIG 3/3** shield armor + bonus max stamina & regen. |
| **JAX** (Tech Sapper) | `$850` or `6◆` | `2x` fast hack/breaker/disarm (`+$65` trap scrap), `+60px` sonar + **1 free Motion Sensor**. |
| **DR. SATO** (Hazmat Bio-Tech) | `$1350` or `10◆` | Immune to Bio-Reactor shock drain, `-25%` beam drain + **1 free Spare Cell**. |
| **NYX** (Phantom Recon) | `$2100` or `15◆` | `-28%` noise, `-30%` sneak drain, `+20%` crouch speed + **1 free Smoke Canister**. |
| **CMDR. KANE** (Apex Spec-Ops) | `$3200` or `22◆` | `+10%` sprint speed, `+2` extra Decoy Bolts, `-12%` noise + **1 free EMP Charge**. |

- **Permanent Rig Upgrades (3 levels each):** Tungsten Lens (beam range/efficiency), Muffled Soles (quieter/faster crouch & lower sneak drain), Rig Exoskeleton (less heavy-loot slowdown + stamina), Bolt Bandolier (`+1` starting Bolt/level), Tactical Sonar (wider range & `28s -> 13s` cooldown).

---

## Local Development, Testing & Building

```bash
npm install
npm start             # Run local web & PWA server at http://localhost:4173 (or PORT)
npm test              # Run automated unit & gameplay logic test suite (node:test)
npm run lint          # Syntax-check all modules & verify PWA precache manifest
npm run build         # Build web/PWA distribution bundle into www/
npm run app:desktop   # Launch native Electron desktop window
npm run build:android # Build Capacitor Android APK -> dist/BLACKOUT-SHIFT-debug.apk
```
