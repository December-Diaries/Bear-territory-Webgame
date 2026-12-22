# Bearhold — Three Coats

A 3D survival web game made with **Three.js + WebGL**, no build step required.
You are a bear guarding a forest territory for **10 nights** against the infected.
You can shift between three coats — Grizzly, Polar, and Black Bear — each with its own
optional mechanic. Wild animals can be infected and turned into enemies, or saved so they
join your defence the next night and grow their trust in you.

## Run it

From this folder:

```bash
python3 -m http.server 8123
```

Then open <http://localhost:8123> in a recent Chrome, Firefox, or Edge.

There is no bundler or install step. Three.js is vendored locally in `vendor/three.module.js`,
so the game runs offline once the folder is on disk. All art is procedural geometry, and all
sound is synthesised with the Web Audio API.

> A server is required because ES modules do not load from `file://`.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` / arrows | Move (relative to the camera) |
| Mouse | Look around (click the scene to capture the pointer; `Esc` pauses) |
| Left click / `Space` / `J` | Claw swipe |
| Right click / `F` / `K` | Form ability |
| `1` `2` `3` / `Q` | Switch bear form (Grizzly / Polar / Black Bear / cycle) |
| Hold `E` near a wild animal | Soothe it: builds trust, cleanses infection, saves it for tomorrow |
| `P` / `Esc` | Pause |
| `M` | Mute |

## The three coats

Every form can clear every night — no form is ever required — but each bends the fight:

- **Grizzly — Earthshaker.** Sturdy hide: takes 25% less damage. *Quake Slam* damages and
  stuns every zombie in a wide radius. Best when the horde crowds you.
- **Polar — Winter's Breath.** A chill aura slows nearby zombies. *Glacial Roar* freezes
  everything nearby solid; frozen zombies take 50% extra damage. Best for crowd control
  and rescuing cornered animals.
- **Black Bear — Nightstep.** Fastest paws and quickest swipes. *Shadow Dash* carries you
  through zombies, striking each one while you pass unharmed. Best for repositioning and
  reaching a panicking animal before it turns.

Switching forms plays a full transformation: colours, shoulder hump, body proportions,
squash-and-stretch, an emissive flash, form-specific particles (embers / frost / shadow
wisps), shockwave rings, a point-light pulse, and a distinct sound cue. Each form also
leaves a faint ambient trail and a coloured aura ring on the Polar's chill radius.

## How a night works

1. Dusk settles for a moment, then the forest turns to night.
2. Three to five waves of zombies shamble in from the tree line. Composition scales over
   the 10 nights: walkers first, runners from night 3, brutes from night 5.
3. Wild animals (wolf, boar, elk) appear each day — rarer as nights pass. Zombies attack
   them and fill an infection bar. At 100% infection the animal transforms into a stronger
   infected enemy and joins the horde.
4. Hold `E` next to a wild animal to soothe it: trust fills, infection drains, and once
   trust reaches 100% it escapes to safety and joins your defence the **next** night.
   Any animal still alive at dawn is also counted as saved.
5. Saved animals fight beside you the following nights. Each night they survive to dawn,
   their **trust** increases (up to ★★★★★), making them tougher and stronger. If an ally
   is overwhelmed it falls back and returns the next dawn, with no trust gain that night.
6. Rabbits and birds live in the clearing. Rabbits bolt from the horde and are only rarely
   turned; birds simply fly above the danger and cannot be infected.
7. When the last wave falls, dawn breaks, you recover 35% vitality, and the forest offers
   one **random reward** (12 possible gifts: health, damage, speed, cooldown, form-specific
   upgrades, ally buffs, regeneration, damage resistance, and more). Rewards avoid repeats
   until the pool runs dry.
8. Survive night 10 to win. Lose all vitality and the run ends; you can restart at any time.

## Project layout

```
index.html            page shell, HUD, overlays, import map for Three.js
styles.css            UI, overlays, HUD, floating damage text
vendor/three.module.js  vendored Three.js r170
src/
  main.js             bootstraps the game and shows a friendly WebGL error
  game.js             state machine, 10-day loop, waves, rewards, allies, camera
  world.js            sky shader, lighting palettes, ground, forest, fireflies
  models.js           procedural bear rig, quadruped/animal rigs, zombies, birds,
                      floating bars and labels
  bear.js             player controller: movement, swipes, form abilities, morphs
  entities.js         Zombie, WildAnimal, Ally, Rabbit, Bird, WaveManager
  fx.js               pooled particles, rings, slash arcs, dash ghosts, lights,
                      damage numbers, camera shake
  ui.js               HUD, form cards, toasts, banners, overlays
  audio.js            procedural Web Audio sound effects and ambient wind
  input.js            keyboard, mouse, pointer lock with drag-to-look fallback
  config.js           forms, animal/zombie stats, rewards, wave composition
  utils.js            small math helpers
```

## Where to take it next

- **Endless mode:** the run limit is `MAX_DAYS` in `src/config.js` and
  `this.maxDays` in `src/game.js`. `openDawnReward()` currently checks
  `this.day >= this.maxDays` to show victory; replacing that single branch with a
  "continue / retire" choice unlocks endless play. Waves scale from `buildDayWaves(day)`
  and animals from `dailyWildAnimals(day)`, so those functions already accept any day.
- **Tuning:** all form stats, enemy stats, spawn rates and reward effects live in
  `src/config.js`.
- **Debugging:** `window.__bearhold` in the browser console is the live `Game` instance
  (useful for teleporting, spawning, or inspecting state while learning).

## What was verified

Tested in headless Chromium at 1440×900: title screen, starting a run, pause/resume,
form morphing and attacks, all three abilities, animal soothing/saving, infection
conversion into infected enemies, ally survival and trust growth across days, the reward
overlay, all 10 nights through to the victory screen, defeat and restart, and clean entity
cleanup between days. No console errors were reported.
