# BLACKOUT SHIFT

**Flashlight stealth-horror extraction game** for Mobile Landscape (Android APK / PWA) and Desktop (Web / Electron).

> **Download Android APK:** Grab `BLACKOUT-SHIFT-android.apk` from [GitHub Releases](https://github.com/abeeerahmed/BlackoutShift/releases/latest).

---

## How to Play (Quick Start)

1. **Loot to Quota:** Explore the dark facility and grab salvage until your bag meets the Sector Quota (`$200` on Sector 01, scaling deeper).
2. **Use Stealth & Your Rig Shield:**
   - Walk normally or toggle **SNEAK** to move silently over broken glass, puddles, and traps.
   - Your suit starts every shift with **RIG 2/2**: the **1st monster hit** triggers an **Emergency Arc Shove** (stuns the attacker for 2.4s + speed burst to escape). The **2nd hit** while `RIG CRIT` is fatal!
3. **Call the Extraction Lift:** Once Quota is met, return to the Lift Bay console and press **USE / LIFT**. Survive the countdown alarm (`9–12s`) as monsters converge, then step inside the lift bay to extract and bank your cash.
4. **Upgrade & Descend:** Spend banked credits in the **ARMORY** on 3D Operator Suits, permanent rig upgrades, and single-run Pack gadgets.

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

### Pack Consumables (Buy in Armory — Keys `1–6` or `PACK ▲`)
| Slot | Item | Cost | What It Does & Best Use |
|---|---|---|---|
| `1` | **Flare Stick** | `$70` | Drops an 18s glowing floor flare. Lights dark rooms and **freezes Husks** even when you look away. |
| `2` | **EMP Charge** | `$110` | Stuns **all monsters within 220px for 4.5s**. Best saved for emergencies or holding the Extraction Lift. |
| `3` | **Spare Cell** | `$60` | Instantly restores **+65%** flashlight battery anywhere. |
| `4` | **Adrenaline Shot** | `$85` | Grants **6s infinite stamina + 25% movement speed** for escaping chases. |
| `5` | **Motion Sensor** | `$75` | Drops a 45s corridor radar beacon that pings any monster entering 120px. |
| `6` | **Smoke Canister** | `$80` | Deploys a 9s smoke screen that **breaks Watcher gaze & stops Husk aggro**. |

### Built-In Tactical Tools
- **Dual-Mode Flashlight (`V` / `STD` pill):**
  - `STD`: Balanced range and battery drain.
  - `HIGH`: Longer, brighter cone that **slows Watchers** when shone on them (higher battery drain).
  - `STLT`: Narrow stealth beam with very low drain and much harder for Watchers to spot.
- **Decoy Bolt (`G` / `BOLT`):** Bounces off walls with a loud metallic clink that pulls blind Stalkers away.
- **Tactical Sonar (`Q` / `SONAR`):** Marks all nearby monsters through walls and on the minimap for `4.2s`.

### World Objects & Salvage
- **Loot Tiers:** Data Drive (`$75`, light) • Fusion Cell (`$140`, medium) • Reactor Core (`$260`, heavy — slows movement) • Vault Prototype (`$340`) & Relic Core (`$480`, Sector 3+ Vaults).
- **Floor Batteries:** Instantly restore `+55%` flashlight battery.
- **Security CCTV Terminals:** Hack (`0.8s`) to reveal **all remaining loot, keycards & monsters** on your minimap for `10s`.
- **Floor Shock Traps:** Stepping on one uncrouched shocks & slows you. **SNEAK + USE** disarms traps for `+$45` scrap — or lure a monster onto one to stun it for `5.5s`!
- **Security Keycard vs. Vault Breaker:** Pick up a **Keycard** to open a locked Vault door **silently**, or flip the **Vault Breaker** (loud — alerts Stalkers).
- **Lockers & Doors:** Close doors behind you to break line of sight and stall monsters. Enter Lockers when out of direct sight (`< 120px` clear LOS means a chasing monster saw you enter!).
- **Hazards & Steam Vents:** Sneak over broken glass, flooded subway water, and Bio-Reactor electric coolant puddles. Stand near hissing **Steam Vents** to mask your footstep noise!

---

## Monsters & Counterplay

| Entity | Appears | Behavior | How to Survive |
|---|---|---|---|
| **The Stalker** | All Sectors | Blind acoustic hunter; emits **red ripples** through walls. | Tap **SNEAK**, avoid running/glass, close doors quietly, or toss **Bolts** away. |
| **The Watcher** | All Sectors | Sweeps hallways with a violet sight cone; flickers your beam & emits **purple ripples**. | Cut **LIGHT** (`F`), shut doors, drop **Smoke**, or briefly dazzle with **HIGH** beam. |
| **The Husk** | Sector 02+ | Freezes solid in flashlight beams or Flares; rushes fast when unseen (**white ripples**). | Back away while shining your beam on it, or drop a **Flare Stick** to lock it down. |
| **The Lurker** | Sector 03+ | Curls in dark rooms mimicking salvage; uncurls & pounces when disturbed (**amber ripples**). | Listen for low growls, sneak wide around dark shapes, or stun with **EMP**. |

---

## 3D Operator Suits & Upgrades

- **Standard Scavenger** (`Free`): Balanced mobility & battery life.
- **Hazmat Bio-Tech** (`$420`): **Immune to Bio-Reactor electric shock drain** + 20% longer battery life.
- **Night-Ops Spec-Ops** (`$680`): **-20% footstep noise**, +15% crouch speed, and +1 extra starting Decoy Bolt.
- **Permanent Rig Upgrades:** Tungsten Lens (beam range/efficiency), Muffled Soles (quieter & faster crouch), Rig Exoskeleton (less heavy-loot slowdown + stamina), Bolt Bandolier (+starting Bolts), Tactical Sonar (wider range & faster cooldown).

---

## Local Development & Building Apps

```bash
npm install
npm start            # Run local web & PWA server at http://localhost:4173
npm run app:desktop  # Launch native Electron desktop window
npm run build:android # Build Capacitor Android APK -> dist/BLACKOUT-SHIFT-debug.apk
```
