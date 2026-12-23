# Bearhold — Keeper of the Wilds

A 3D survival web game made with **Three.js + WebGL**, no build step required.
You are a bear guarding a forest territory for **10 nights** against two rival factions:
the **Infected** horde and the **Hunters** who want the land for themselves.

Each night is a **survival timer** — dawn comes when the timer runs out, not when the last
enemy falls. Surviving faction members fall back and return the next night with more
experience. You pick **three forms** from your unlocked roster each night, chain different
abilities into **Combos**, and can recover DNA samples from Poachers to unlock the **Panda**
and **Sloth Bear** forms.

## Run it

From this folder:

```bash
python3 -m http.server 8123
```

Then open <http://localhost:8123> in a recent Chrome, Firefox, or Edge.

There is no bundler or install step. Three.js is vendored locally in `vendor/three.module.js`,
so the game runs offline once the folder is on disk. All art is procedural geometry, and all
sound — including a looping open-world background melody with pads, bass, plucks and a light
shaker — is synthesised live with the Web Audio API after your first click.

> A server is required because ES modules do not load from `file://`.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move relative to the camera; the bear smoothly turns toward its travel direction |
| Mouse | Look around during play (pointer-locked, cursor hidden; drag fallback if capture is blocked) |
| Left click / `Space` / `J` | Claw swipe in the direction the bear is facing |
| Right click / `F` / `K` | Form ability (2 charges; chain forms for Combos) |
| `1` `2` `3` | Switch directly to Form Slot 1, 2, or 3 |
| `Q` | Cycle the three chosen forms |
| Hold `E` near a wild animal | Soothe it: builds trust, cleanses infection, saves it for tomorrow. Pressing movement keys cancels the soothe so you never get pinned in place |
| `Z` / `X` / `C` | Command allies: **Aggression** / **Group** / **Flee** (or click the buttons in the allies panel when the cursor is free) |
| `P` / `Esc` | Pause (Resume, Restart run, or Return to Menu) |
| `M` | Mute |

> **Camera & controls:** during gameplay the pointer is locked to the scene — the cursor
> disappears and moving the mouse rotates the camera freely. `WASD` moves relative to the
> camera and the bear smoothly turns toward its travel direction, so `A/D` strafes without
> the camera spinning on its own. Whenever a menu overlay opens (loadout, pause, reward,
> victory, defeat, title) pointer lock is released so the cursor is free to click buttons;
> Resume / Enter the Night re-captures it. Pressing `Esc` during play frees the cursor and
> opens the pause menu. If pointer lock is blocked by the browser, click-drag orbits instead.

## The five forms

You always start with three forms and choose exactly three for each night. Every form
switches with a full transformation, particles, shockwave rings, light pulse and sound cue.

| Form | Passive | Ability |
| --- | --- | --- |
| **Grizzly — Earthshaker** | Sturdy hide: 25% less damage | **Quake Slam** — AoE damage + stun |
| **Polar — Winter's Breath** | Chill aura slows nearby enemies | **Glacial Roar (auto on switch)** — switching into Polar freezes nearby enemies, starts its switch cooldown, and loads **3 large cone frost shards** into your next 3 swipes (big icy cones sweep a 1.85m-radius corridor forward, pierce and freeze). No manual ability. |
| **Black Bear — Nightstep** | Fastest paws and quickest swipes | **Shadow Dash** — invulnerable dash hitting everything crossed |
| **Panda — Bamboo Warden** | Balanced guard: 18% less damage, harder shoves | **Bamboo Grove (auto on switch)** — switching into Panda raises the healing bamboo ring, starts its 16s switch cooldown, and loads **3 bamboo spears** into your next 3 swipes (wide-cone green projectiles that pierce, damage and stun). No manual ability. |
| **Sloth Bear — Drowsebringer** | Heavy paws: swipes briefly stun | **Drowsy Haze** — makes enemies drowsy, slowing movement and attacks |

### Unlocking forms

- **Panda DNA** — a Poacher carrying it appears from Night 2.
- **Sloth Bear DNA** — a Poacher carrying it appears from Night 3.
- Defeat the Poacher and walk over the dropped sample to unlock that form. Samples left on
  the ground are recovered automatically at dawn. A surviving DNA carrier falls back and
  returns the next night with its sample and more experience.
- Unlocking a form shows a golden **priority banner** (`Panda unlocked` / `Sloth Bear
  unlocked`) on the top visual layer above toasts and regular banners; other pop-ups and
  messages shift below it and cannot overwrite it while it is showing.

### Ability charges, Combos and anti-spam

- **Grizzly, Black and Sloth** abilities hold **2 charges**, shared across those forms and
  recharged sequentially.
- **Polar and Panda have no manual ability:** switching into either **auto-casts its
  ability** (Glacial Roar / Bamboo Grove), starts that form's own **switch cooldown**
  (Polar 9s, Panda 16s, shown on the card), and loads **3 strikes**: Polar's swipes fire
  large cone **frost shards** (1.85m cone hit radius, sweep the whole travel segment, pierce
  and freeze), while Panda's swipes hurl cone **bamboo spears** (1.7m cone radius, pierce,
  damage and stun). Switching into the form is blocked until its cooldown finishes, and
  leaving it discards unused strikes. Neither spends shared ability charges.
- **Cooldowns are carried across form switches.** Morphing never resets charges or recharge
  progress; the HUD tracks them on every chosen form card (Polar and Panda cards show
  their switch cooldown bar and 3 strike pips).
- Cast a **different** form's ability within the Combo window (4.5s) to trigger a Combo.
  An auto-cast on switch also counts as that form's ability for combos — e.g. switch into
  Polar then cast Grizzly for **Shatterquake**, cast Panda then switch into Polar for
  **Winter Grove**, or switch into Panda then cast Sloth for **Lullaby Grove**. Combos add
  big radius/damage/status effects and a special callout.
- Repeating the **same** form's ability quickly is **strained**: 55% effect and +1.6s extra
  recharge, so spamming one skill is deliberately weaker than chaining two.

| Combo pair | Combo |
| --- | --- |
| Grizzly + Polar | **Shatterquake** — wider blast, bonus damage, freeze and stun |
| Black + Grizzly | **Meteor Pounce** — harder, wider dash that detonates on landing |
| Black + Panda | **Thornstep** — leaves a rejuvenating bamboo ring and heals you |
| Black + Polar | **Frostfang Dash** — dash freezes enemies crossed + icy landing |
| Black + Sloth | **Nightmare Step** — dash drags enemies into a drowsy haze |
| Grizzly + Panda | **Ironroot Bulwark** — fortifies bamboo, raises a fresh ring, stuns |
| Grizzly + Sloth | **Weighted Haze** — haze stuns and heavily slows |
| Polar + Panda | **Winter Grove** — freezes the grove edge and heals much faster |
| Polar + Sloth | **Winter Slumber** — freeze plus lingering deep drowsiness |
| Panda + Sloth | **Lullaby Grove** — grove drowsy-lulls enemies while healing surges |

## The two hostile factions

- **The Infected (Zombies):** a relentless melee swarm — walkers, runners (Night 2+), brutes
  (Night 4+). They infect wild animals, can convert them into stronger infected, and chase
  anything that moves. Infected animals that survive can return as veterans too. Their
  identity is **rot and surges**:
  - Zombie bites apply **Rot**, a short damage-over-time with a sickly green screen edge
    and HUD status. Hunter hits never cause Rot.
  - Every ~15–21s the horde **surges**: all zombies move and attack faster for 5.5s while an
    extra pack bursts in from one edge, announced by a howl, a green trail signal and a
    pulsing `surge` tag on the Infected HUD chip.
  - **Zombie Boss — The Harebinder:** appears on **Night 4** (and again on Night 8 if the
    first was slain), spawning mid-night with an extended **cutscene entry** (about 4.6s) —
    letterbox bars, hidden HUD, a low hero camera orbit pushing in on the boss, a title card,
    a horn sting and ducked music. The camera then pulls back while every live rabbit in the
    field is lured hopping into a semicircle around him, trailing purple-green motes; the
    title card fades, he shrieks, and on screen **all gathered rabbits burst into Infected
    Hares**, which pop up, shake off the old fur and lunge toward the camera before play
    resumes. Once play resumes the boss also **hurls infected hares** at the bear every
    5.6–7.6s: the hare arcs through the air with a purple-green trail, lands near you and
    explodes out of the dirt (two hares per throw for a veteran boss or Night 8+). He
    repeats the warren call every 13s. Infected Hares are now real threats:
    **30 HP, 4.2 speed, 8 damage, faster 0.6s bite**, 1.5× larger model. The boss has a
    dedicated top-centre health bar, rabbit-ear crown, bone shoulder spurs, glowing caged
    chest core and tattered cloak. Slaying it bursts the horde's morale with a large burst
    and heals you 15. If it survives to dawn, it falls back into the zombie roster and
    returns as a veteran boss.
- **The Hunters:** a coordinated human militia — ranged scouts, trappers (Night 2+),
  armoured wardens (Night 4+) and DNA-carrying Poachers. They feel like a tactical squad,
  not another horde:
  - They **sweep in as a squad** (1–3 hunters) from one shared compass direction, announced
    by a directional callout ("Hunters sweep in from the North-East!"), a gold flare trail at
    the edge and a horn. They then regroup for a few seconds before the next sweep.
  - Ranged hunters **circle at their preferred range** and fire with a **telegraphed aim
    line** that pulses brighter and turns red just before the straight, dodgeable bolt
    fires. Stunning or freezing them cancels the shot.
  - **Trappers lob snare nets** at medium range. A snare roots the bear for 1.7s; when
    caught you get a prominent **`Trapped! Immobilized`** alert with countdown, a danger
    toast, floating `TRAPPED!` text and HUD status (`Snared`). You can still swipe, morph or
    shadow-dash free.
  - **Hunter Boss — The Iron Marshal:** rides in on **Night 6** with a ~4.2s cinematic
    cutscene (letterbox, hero orbit, title card, ducked music and a dedicated heavy-hitting
    entry theme of galloping hooves, brass fanfare and minigun spin-up). He is a white
    **horse-mounted commander in a cowboy hat** wielding a six-barrel **minigun**: after a
    0.68s spin-up telegraph he fires a 16-round burst (0.075s spacing, 6 damage/round before
    day scaling) in a straight stream you can sidestep, then cools down ~2.7–3.7s while
    circling on horseback. His health bar is labelled **Hunter Boss**.
    - **Minion — Marshal's Executioner:** spawns beside him and **never despawns**. It
      ignores the bear and cycles through your living allies **one by one** with a 0.55s
      harpoon wind-up that drags the target in, then closes and kills it in **one melee
      strike** (`EXECUTED!`). Once all allies have fallen it turns on the **infected zombies
      on the field** (non-boss), harpooning and executing each one in turn, staying alive
      and idle between waves (returning next night in the hunter survivor roster if alive
      at dawn). He is never auto-despawned — even if the Marshal dies. If he executes
      **more than 5 zombies** in a night, the next night's first hunter squad brings
      **extra hunters** (+1 at 6 kills, +2 at 9, +3 at 12, up to +4 at 15) to back the
      Marshal.
  - They still target you, your allies and wildlife, keep their distance, poach animals to
    become well-fed veterans, and block shots against bamboo walls. Hunters and zombies are
    **not hostile to each other** — both factions only want the bear's territory.
- **Poaching:** if a hunter catches a wild animal, it poaches the animal instead of infecting
  it. Each poached animal makes that hunter **well-fed**: if it survives to dawn, it returns
  fatter the next night — visibly bulkier and larger, with more health and damage but a
  little extra weight slowing its stride. This is tracked on the hunter survivor roster.
- **Harpoons:** from **Night 4** one faction arms itself with harpoons; on **Night 7** the
  other catches up. Harpooners have a long 15s cooldown (plus a short faction-wide lockout)
  and fire a telegraphed line that drags you or an ally toward them. Dashing or moving away
  during the wind-up dodges it.
- **Veterancy:** any faction member alive at dawn becomes a survivor in that faction's
  roster, gains 1 XP (up to 6) and returns next night with more health, damage, speed and
  resistance. Roster size is capped per faction. Kill them now or face tougher veterans later.
- **Difficulty scaling** is mostly new mechanics and veterancy — runners, brutes, ranged
  hunters, wardens, harpoons, DNA carriers — with only gentle stat inflation per night.
- **Arena bounds:** enemies stay inside the clearing's outer ring (slightly inside the bear's
  own movement limit), so ranged hunters and poachers can never kite themselves out of reach
  of the bear or its allies.
- **Aim line vs attack line:** the hunter's aiming telegraph is a thick pulsing **warning-red**
  line with a closing red ring on the target. The shot itself fires a bright tracer and bolt
  in that hunter's **projectile colour** (amber for scouts, green for poachers, pale green for
  snares), so the charging aim and the actual attack are easy to tell apart.
- **Gun muzzle & aim animation:** bolts (and trapper snares) now spawn from a muzzle marker at
  the tip of the hunter's weapon, not their chest. While aiming, ranged hunters shoulder the
  crossbow/rifle, level their shooting arm, brace with the off-hand and lean in; firing kicks
  the weapon back with recoil.
- **Multi-hit poaching:** a hunter can no longer poach an animal in one hit. Wolves need
  **2 hunter hits**, boars and elk need **3** (melee or ranged both count). Each hit shows an
  orange poach bar under the animal and startles it away; finish the hits and the hunter
  becomes well-fed, but you have a window to drive them off or save the animal first.

## Minimap

The round minimap panel in the top-right is always north-up (**N up, E right, S down,
W left**) with a crosshair and cardinal ticks, so directions match the world:
zombies are green dots, hunters are orange triangles, the Harebinder is a purple dot ringed
in green, allies are gold/green dots, wild animals are cream dots, rabbits are tiny white
specks, bamboo groves are green rings and banners, and DNA pickups are white diamonds. The
white arrow is you, pointing in your facing direction; the outer ring marks your territory.

## How a night works

1. With only the three starting forms, the loadout screen is **skipped** — Enter the
   Forest drops you straight into Night 1 and dawns continue directly to the next night.
   Once a fourth form (Panda or Sloth Bear) is unlocked, the loadout screen appears before
   each night so you can pick **three forms** from the unlocked pool. Unlocked forms are
   shown as cards; locked ones sit in a slim unlock note, and four or five forms wrap at
   **three per row** (for example 3 above and 2 below, centered) instead of cramming into
   one row.
   Slots are assigned explicitly: **click a form card, then press `1`, `2`, or `3`** (or
   click the slot buttons that appear on the selected card) to put it in that battle slot.
   Assigning a slotted form to another slot swaps them; assigning an unassigned form
   replaces that slot's occupant. Three slots are always filled. In battle, keys `1/2/3`
   switch straight to those slots, matching the numbers shown on the HUD form cards.
2. Dusk settles for 1.6s, then night falls and the survival timer starts:
   **30s on Night 1, up to 48s on Night 10**.
3. The Night Director keeps pressure on from both factions (with active caps and spawn
   pacing that ramp up). Faction members alive at dawn retreat, get +1 XP and join next
   night's returning roster.
4. Wild animals (wolf, boar, elk) appear daily. Zombies infect them and hunters poach them;
   hold `E` to soothe them. Any animal still alive at dawn is saved too. Saved animals join
   your defence next night — while poached animals fatten the hunters that return.
5. Allies that survive a night gain trust (up to ★★★★★). At **3★ they evolve into a
   Guardian** — a new armoured, rune-lit model with boosted health, damage, reach and speed.
   A downed ally falls back and returns next dawn without trust gain. Command your pack
   with `Z` **Aggression** (hunt nearby enemies), `X` **Group** (stay tight around you and
   guard), or `C` **Flee** (run from nearby enemies without fighting). Their ground rings
   shift gold, green, or ice-blue to match the active command. Allies keep personal space:
   they spread into staggered orbits as the pack grows, push apart from one another instead
   of clipping, avoid standing inside the bear, and each has a slightly different stride so
   they don't move like a single blob. Clearing stones and bushes are decorative only (no
   blocking colliders), and moving while holding `E` cancels soothing — the bear never gets
   stuck in place.
   - **Ally abilities (on landing hits, so Aggression shines):**
     - **Wolf — Pack Howl:** every 3 hits the wolf howls, giving you and every ally **+28%
       hit speed for 4.5s** (golden shimmer, rings, howl sound, HUD `Pack Howl` timer).
     - **Boar — Boar Dash:** every 3 hits the boar charges up to 7.5m through enemies,
       damaging, stunning and knocking back everything in its path with a dust trail.
     - **Elk — Antler Sweep:** every 4 hits the elk sweeps nearby enemies for AoE damage,
       0.65s stun and knockback.
     - The allies panel lists each animal's ability tag (`Pack Howl`, `Boar Dash`,
       `Antler Sweep`) with a tooltip.
6. When the timer reaches zero, dawn breaks: you restore a standard **+30 health** (capped at your maximum), surviving enemies
   fall back, and **the Merchant arrives** with three distinct permanent boons to choose
   from. Every boon has a rarity — **Common, Rare, Epic or Legendary** — with better odds
   as the nights go on. Alongside old favourites like Wild Honey and Iron Pelt he sells
   **Crisp Apple** (+10 max health, heal 25), **Warm Bread** (+14 max health, +5%
   damage), **Swirl Lollipop** (Rare: +10% hit speed, +5% speed), **Trail Mix** (Rare:
   allies +10% damage/health), **Cool Sunglasses** (Epic: heal 10 health every 10s),
   **Golden Lollipop** (Legendary: +18% hit speed, +12% damage, +10 max health) and
   **Moonstone Charm** (Legendary: +25% ability recharge, +20 max health). Pick one — you
   can keep changing your selection until you press **Continue**; the boon is only applied
   at that moment. Continue then opens the next night (or loadout if 4+ forms are unlocked).
7. Survive Night 10 to win (the final dawn still grants a last gift of the forest). Lose
   all health at any time and the run ends. Pause, defeat and victory screens all offer
   **Return to Menu**, which resets the run cleanly back to the title screen.

## Project layout

```
index.html            page shell, HUD, start/help/loadout/reward/pause overlays, import map
styles.css            UI, overlays, HUD, loadout grid, floating combat text
vendor/three.module.js  vendored Three.js r170
src/
  main.js             bootstraps the game and shows a friendly WebGL error
  game.js             state machine, 10-night loop, loadout, factions, groves, rewards
  world.js            sky shader, lighting palettes, ground, forest, fireflies
  models.js           detailed bear rig (5 forms), hunters, quadrupeds (infected +
                      guardian), bamboo, DNA pickups, birds, bars and labels
  bear.js             player controller: movement, swipes, 5 form abilities, charges,
                      combos, strain, harpoon pull, morphs
  entities.js         Enemy/Zombie/Hunter, Projectile, BambooWall, DnaPickup,
                      WildAnimal, Ally, Rabbit, Bird, NightDirector
  fx.js               pooled particles, rings, beams, slash arcs, dash ghosts,
                      lights, damage numbers, camera shake
  ui.js               HUD, loadout, form cards/charges, combo hint, Merchant shop, How to Play guide, toasts, banners
  audio.js            procedural Web Audio sound effects and ambient wind
  input.js            keyboard + pointer-locked mouse-look in play (cursor freed on overlays)
  config.js           forms, combo table, factions, enemy stats, rewards, scaling
  utils.js            small math helpers
```

## Where to take it next

- **Tuning:** all form stats, combo metadata, enemy stats, harpoon timing, night duration
  and reward effects live in `src/config.js`.
- **Enemy mechanics:** factions are data-driven through `ZOMBIE_TYPES` / `HUNTER_TYPES` and
  `NightDirector`; new traits (like `harpoon`, `ranged`, `dnaCarrier`) can be layered in
  `Enemy.update` without touching the player.
- **Debugging:** `window.__bearhold` in the browser console is the live `Game` instance
  (useful for teleporting, unlocking forms, spawning enemies, or inspecting faction rosters).

## What was verified

Tested in headless Chromium at 1440×900: title → loadout → night flow, survival timer
ending nights with enemies still alive, both factions spawning with ranged hunter
projectiles, straight-line hunter bolts that miss when sidestepped, hunter wildlife targeting
and poaching (ranged and melee), well-fed hunters returning visibly fatter/tougher on the
next night's roster, harpoon unlock on Night 4/7 and drag pull, ability charge carry across
form switches, combo and same-form strain behaviour, Panda bamboo walls blocking enemies and
slow healing, Sloth drowsy status, Poacher DNA drop and Panda unlock, real loadout card swaps,
Guardian ally evolution/model, survivor XP returning the next night, pause → Return to Menu,
defeat/restart, and a full 10-night soak run through to victory with no console errors.

Latest fixes also verified: brighter dusk/night/dawn lighting, hunter positions clamped inside
melee reach, swipes staying in the bear's current facing, the looping procedural background
music scheduler, locked forms hidden from the loadout grid with three slots always selected,
Panda Grove healing reduced to ~19 HP per cast, and ally commands switching cleanly via
`Z`/`X`/`C`, HUD buttons, and verified Aggression/Group/Flee movement behaviour.

Boss and faction pass verified: The Harebinder's Night 4 cutscene, title card, boss health
bar, rabbit-to-Infected-Hare conversion (3 rabbits → 3 Infected Hares), repeat shriek
cooldown, death burst/heal/banner and second boss on Night 8; hunter squads clustering on one
edge with shared cooldown, telegraphed aim lifecycles, scout bolt firing, trapper snare
projectiles rooting the player with movement blocked until expiry; zombie bite Rot damage
and HUD/overlay, zombie surge spawns with speed timer and HUD tag; and a full 10-night soak
through to victory with no console errors.

Earlier abilities/unlock pass verified: switching into Polar auto-casted Glacial Roar (nearby
enemies frozen, shared charges untouched, switch cooldown, 3 frost shards); pressing the
ability key in Polar does nothing but shows the hint; 4 swipes launched only 3 friendly
piercing shards which froze both enemies in line; switching back before cooldown was blocked
with a toast, then allowed after 6s; switching back to polar re-armed 3 shards; polar→grizzly
auto-combo fired and incremented the combo counter. Merchant selection can be changed
repeatedly (stats unchanged, `rewardsTaken` empty until Continue, all cards stay enabled)
and applies exactly once on Continue. Unlocking Panda cleared old toasts, showed the priority
banner on top (`z-index 60` > toasts `40`), skipped regular banners, and shifted toasts below
the banner. A trapper snare showed the `Trapped! Immobilized` alert + danger toast + floating
`TRAPPED!` + HUD countdown, all clearing when the root expired. No console errors.

Loadout-skip pass verified: with only the three starting forms, **Enter the Forest** goes
straight into active gameplay (no loadout screen), and after choosing a Merchant boon
**Continue** starts the next night directly. After unlocking Panda/Sloth (`unlockedForms`
> 3) the loadout appears before the next night; tests also verified forced 4-form unlock
shows the loadout normally. No console errors.

Balance/model pass verified: nights now run **30s on Night 1 up to 48s on Night 10** (down
from 40–67s); the Grizzly rig has a visibly larger back/rump mass (0.88×0.68×0.95) than its
chest (0.63×0.46×0.76), with the tail moved back to match, while other forms keep the
original proportions. Full 10-night soak still reaches victory with no console errors.

Grizzly revert verified: the single-piece torso / hump / resized-head experiments were
reverted and the Grizzly is back on the early multi-part rig (rump, chest, belly patch,
shoulder hump, neck, shaggy ruff, original upright head, ears, legs and tail), retaining
the earlier fuller back/rump bulk. Other forms are unchanged. Title/side/rear screenshots
and part visibility checks confirm the multi-part Grizzly is restored with no console
errors.

Polar clean-shard pass verified: Polar's frost shards are large forward **ConeGeometry**
projectiles (scaled 1.35) with `coneRadius: 1.85`, segment-swept hit detection and bigger
trails — test enemies 0.5m and 1.6m off the center line were both hit and frozen, while an
enemy far outside the cone took no shard damage. No console errors.

Defeat restart verified: the defeat screen now has a **Restart Night** button (primary)
alongside Rise Again (full run restart) and Return to Menu. It revives the bear at full
health, resets the current night from dusk with the same day number, clears the failed
night's enemies/projectiles, respawns the current roster allies and preserves unlocked
forms, selected forms, permanent boons and Merchant rewards. No console errors.

Hunter boss pass verified: Night 6's `specialQueue` spawns `marshal` (Hunter Boss bar title
and name, gold minimap ring); spawning him creates the white-horse / cowboy-hat / minigun
model plus one `Marshal's Executioner` minion and triggers the 4.2s cutscene, title card
fade, cinematic camera and `hunterBossEntry()` sound. After the cutscene his stationary
minigun burst fired 16 straight bullets and drained 85 HP from a stationary 5000-HP bear in
one pass. The Executioner cast harpoons, hooked and executed all three stationary test allies
one by one (`downedToday` set for each); killing the Marshal kept the Executioner alive and
showed his Hunter Boss death banner/toast while clearing the boss bar and stats. No console
errors.

Executioner/zombie pass verified: after executing all 3 stationary allies, the Executioner
harpooned (drag pull observed) and executed 6 stationary infected zombies one by one, stayed
alive with no targets (no despawn), counted `executionerZombieKills = 6`, and included the
Executioner in the hunter survivor roster at dawn. Finish-day set `hunterReinforcements = 1`
and added the extra-hunters note; the next night's first hunter squad spawned +1 bonus hunter
(3+ total), consumed the reinforcement flag and showed the bonus toast. A 5-kill count gave
0 reinforcements. No console errors.

Trapped/Merchant polish verified: the `TRAPPED! Immobilized by a snare` alert is much
larger (18px body, 28px TRAPPED! heading, 20px countdown, 2px danger border, larger
padding), and the floating world text `TRAPPED!` is now 36px. The dawn shop keeper is
renamed to **Merchant** throughout the UI, help guide and docs — heading now reads
`The Merchant Arrives` with no old shopkeeper name wording left in the page. No console errors.

Form-card sizing pass verified: HUD form cards now have fixed heights per class — the
auto-cast forms (Polar, Panda) are both **175px** tall, and the regular forms (Grizzly,
Black, Sloth) are both **148px**, all bottom-aligned. Ability text is line-clamped and the
cooldown bar is pinned to the bottom, so long Panda text no longer stretches its card. No
console errors.

Panda auto-switch pass verified: switching into Panda auto-casts Bamboo Grove (bamboo walls
raised, healing zone created), leaves shared ability charges untouched, starts a **16s**
switch cooldown, and loads **3 bamboo spears**. Four swipes launched exactly 3 green
`ConeGeometry` bamboo projectiles (coneRadius 1.7, pierce) which hit and stunned enemies
0.6m and 1.5m off the center line while an enemy far outside the cone was untouched. Pressing
the ability key in Panda only shows the hint. Re-entering Panda before the cooldown was
blocked with a toast, then allowed once it elapsed. Polar's switch cooldown is now **9s**.
HUD cards show switch-cooldown bars and strike pips for both forms. No console errors.

Title menu pass verified: the title screen is now just the BEARHOLD title, subtitle,
short lore and two buttons — a classy sapphire-blue white-text **Enter the Forest** button
and a separate **How to Play** button. How to Play opens a scrollable field guide covering
goal, controls, forms/combos, wildlife/allies, infected/boss and hunters; it closes via
Close, Back or Esc, and Enter the Forest still flows title → loadout → night. Verified at
1440×900 with no console errors.

Latest polish pass verified: the HUD stat and all boon text now say **Health** (no legacy
stat wording remains); every survived night restores a standard flat **+30 health** at dawn
(checked 40 → 70 and capped at max, shown in the Merchant header as `Dawn rest: +30
health`); and the Harebinder cutscene is trimmed to **4.6s** (shriek at 2.0s, title card
fading at 1.55s, rabbits staged by ~1.7s, hares popping/lunging after the shriek, play
resuming at 4.6s) with no console errors.

Latest round verified: holding `W` *during* the full 4.6s Harebinder cutscene walks the
bear immediately when it ends (no re-press needed) and any pre-cutscene snare/harpoon pull
is cleared; the Harebinder auto-throws an infected hare on a 5.6–7.6s timer and multi-hare
throws arc, spin and land at y=0/scale 1 near the bear; Wolf/Boar/Elk abilities trigger from
real combat hits (Pack Howl raised hit speed so Grizzly cooldown dropped 0.80 → 0.625 and
the HUD showed the timer; Boar Dash and Elk Sweep landed AoE stun/damage); the dawn
Merchant showed three unique rarity-tagged cards, blocked Continue until a pick, applied
the chosen boon permanently, and advanced to the next night's loadout; Apple, Bread,
Lollipop and Epic Sunglasses exist with the right rarities (Sunglasses healed 50 → 60 HP
after 10s and showed `Boon heal +10/10s`); and Return to Menu works from both defeat and
victory screens back to a clean title screen. No console errors.

Earlier pass verified: zero blocking colliders in the clearing and holding `E` + `W`
still walks the bear freely (soothing cancels on movement); five allies stressed onto the
same spot separated to 2.4m+ minimum pairwise distance; Infected Hare reports 30 HP, 4.2
speed, 8 damage and 1.5× model scale; the extended 5.8s Harebinder cutscene stages 3 rabbits
in front of the boss, fades its title card for the action, converts all 3 at the shriek into
staged Infected Hares, and lands their pop-up/lunge while keeping them frozen until the
cutscene ends.

Earlier verified: red aim line vs amber attack tracer colours, bolts spawning at the
scout's weapon muzzle with recoil triggered, 3-hit boar poaching (alive after hit 1, poached
after hit 3, hunter becomes well-fed), camera-relative WASD strafing with smooth bear turning
and no auto camera spin, pointer lock engaging on Enter the Night/Resume (cursor hidden, mouse
movement rotates the camera) and releasing on every overlay (pause, reward, victory, defeat,
loadout, title) so all buttons are clickable, loadout click-form + press-1/2/3 slot assignment,
slot swapping, slot-button assignment and matching HUD card order, and the north-up minimap
canvas rendering with N/E/S/W labels.
