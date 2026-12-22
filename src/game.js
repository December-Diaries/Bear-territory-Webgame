import * as THREE from 'three';
import {
  MAX_DAYS, MAX_TRUST, ANIMALS, ALLY_NAMES, REWARDS, TERRITORY_RADIUS,
  dailyWildAnimals,
} from './config.js';
import { clamp, damp, rand, randInt, dist2D, TAU } from './utils.js';
import { World } from './world.js';
import { FX } from './fx.js';
import { AudioEngine } from './audio.js';
import { Input } from './input.js';
import { Player } from './bear.js';
import { Zombie, WildAnimal, Ally, Rabbit, Bird, WaveManager } from './entities.js';
import { UI } from './ui.js';

const DAY_TITLES = [
  'The First Night',
  'Eyes in the Pines',
  'Something Stirs',
  'The Long Dusk',
  'Heavy Footsteps',
  'Fangs of the Forest',
  'The Horde Wakes',
  'No Moon Tonight',
  'The Last Harvest',
  'Dawn Before Dawn',
];

export class Game {
  constructor(canvas) {
    this.canvas = canvas;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 320);
    this.scene.add(this.camera);

    this.world = new World(this.scene, this.renderer);
    this.fx = new FX(this.scene, this.camera, this.renderer, document.getElementById('float-layer'));
    this.fx.resize(window.innerWidth, window.innerHeight);
    this.audio = new AudioEngine();
    this.input = new Input(canvas, {
      onPause: () => this.onPauseKey(),
      onUnlock: () => this.onPointerUnlock(),
    });
    this.ui = new UI(this);
    this.player = new Player(this);

    // ---- run state
    this.state = 'title';
    this.day = 1;
    this.maxDays = MAX_DAYS;
    this.dayEnding = false;
    this.dawnTimer = 0;
    this.pendingNight = 0;
    this.phaseLabel = 'Dusk';
    this.waveManager = null;

    this.zombies = [];
    this.wildAnimals = [];
    this.allies = [];
    this.rabbits = [];
    this.birds = [];

    this.roster = [];
    this.allyBuff = 0;
    this.allyNameIndex = 0;
    this.nextRosterId = 1;
    this.rewardsTaken = [];
    this.pendingReward = null;
    this.stats = { kills: 0, saved: 0, days: 0 };

    // ---- camera
    this.cameraYaw = 0;
    this.cameraPitch = 0.42;
    this.cameraDist = 9.6;
    this.cameraTarget = new THREE.Vector3(0, 1.35, 1.5);
    this.titleYaw = 0.45;
    this.cinematicYaw = 0;

    this.muted = false;
    this.time = 0;
    this.groanTimer = 3;
    this.ignoreNextUnlock = false;

    // title screen preview
    this.player.group.position.set(0, 0, 1.4);
    this.player.facing = 0.35;
    this.player.group.rotation.y = this.player.facing;
    this.world.setPalette('dusk', true);
    this.ui.showStart();
    this.updateCamera(0, 'title', true);

    window.addEventListener('resize', () => this.onResize());
  }

  start() {
    this.clock = new THREE.Clock();
    const loop = () => {
      requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      this.time += dt;
      this.update(dt);
      this.renderer.render(this.scene, this.camera);
    };
    requestAnimationFrame(loop);
  }

  // ======================================================================
  // UI hooks
  // ======================================================================

  uiClickStart() {
    this.audio.init();
    this.audio.click();
    this.startRun();
  }

  uiClickReward() {
    this.audio.click();
    this.continueAfterReward();
  }

  uiClickRestart() {
    this.audio.init();
    this.audio.click();
    this.startRun();
  }

  toggleMute() {
    this.audio.init();
    this.muted = !this.muted;
    this.audio.setMuted(this.muted);
    this.ui.setMuted(this.muted);
  }

  onPauseKey() {
    if (this.state === 'playing') this.pause();
    else if (this.state === 'paused') this.resume();
  }

  onPointerUnlock() {
    if (this.ignoreNextUnlock) {
      this.ignoreNextUnlock = false;
      return;
    }
    if (this.state === 'playing') this.pause();
  }

  releasePointer() {
    if (this.input.locked) {
      this.ignoreNextUnlock = true;
      this.input.exitLock();
    } else {
      this.ignoreNextUnlock = false;
    }
  }

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.input.enabled = false;
    this.releasePointer();
    this.ui.updateChannelPrompt(null, this.player);
    this.ui.showPause();
  }

  resume() {
    if (this.state !== 'paused') return;
    this.audio.init();
    this.audio.click();
    this.state = 'playing';
    this.input.enabled = true;
    this.ignoreNextUnlock = false;
    this.ui.hidePause();
    this.input.requestLock();
  }

  // ======================================================================
  // Run / day lifecycle
  // ======================================================================

  clearWorldEntities() {
    for (const z of this.zombies) z.dispose();
    for (const w of this.wildAnimals) w.dispose();
    for (const a of this.allies) a.dispose();
    for (const r of this.rabbits) r.dispose();
    for (const b of this.birds) b.dispose();
    this.zombies = [];
    this.wildAnimals = [];
    this.allies = [];
    this.rabbits = [];
    this.birds = [];
  }

  startRun() {
    this.audio.init();
    this.audio.startAmbient();
    this.ui.resetRunUi();
    this.ui.hideAllOverlays();
    this.ui.showHud(true);
    this.fx.reset();
    this.clearWorldEntities();

    this.day = 1;
    this.maxDays = MAX_DAYS;
    this.roster = [];
    this.allyBuff = 0;
    this.allyNameIndex = 0;
    this.nextRosterId = 1;
    this.rewardsTaken = [];
    this.pendingReward = null;
    this.stats = { kills: 0, saved: 0, days: 0 };
    this.dayEnding = false;
    this.dawnTimer = 0;
    this.waveManager = null;
    this.groanTimer = 3;

    this.player.reset();
    this.player.hp = this.player.maxHp;

    this.cameraYaw = 0;
    this.cameraPitch = 0.42;
    this.cameraDist = 9.6;
    this.cameraTarget.set(this.player.group.position.x, 1.35, this.player.group.position.z);

    this.ignoreNextUnlock = false;
    this.input.enabled = true;
    this.input.requestLock();
    this.state = 'playing';
    this.ui.setMuted(this.muted);

    this.startDay(1);
    this.updateCamera(0, 'follow', true);
  }

  startDay(day) {
    this.day = day;
    this.dayEnding = false;
    this.dawnTimer = 0;
    this.pendingNight = 1.0;
    this.phaseLabel = 'Dusk';
    this.waveManager = new WaveManager(this, day);
    this.world.setPalette('dusk', true);

    // clear yesterday's allies, ambient life and any leftovers before spawning
    // the new day's cast
    this.clearWorldEntities();

    // prep roster
    for (const entry of this.roster) {
      entry.downedToday = false;
      entry.entity = null;
      entry.spawnedToday = false;
    }

    const pp = this.player.group.position;

    // old allies return to fight
    let allyIdx = 0;
    for (const entry of this.roster) {
      if (entry.joinDay > day) continue;
      const a = (allyIdx / Math.max(1, this.roster.length)) * TAU + 0.6;
      const rr = 2.6 + (allyIdx % 3) * 0.8;
      let x = pp.x + Math.cos(a) * rr;
      let z = pp.z + Math.sin(a) * rr;
      const cr = Math.hypot(x, z);
      if (cr > TERRITORY_RADIUS - 1) {
        x *= (TERRITORY_RADIUS - 1) / cr;
        z *= (TERRITORY_RADIUS - 1) / cr;
      }
      const ally = new Ally(this, entry, x, z);
      entry.entity = ally;
      entry.spawnedToday = true;
      this.allies.push(ally);
      if (entry.joinDay === day) {
        this.ui.toast(`${entry.name} the ${ANIMALS[entry.species].name} answered your call.`, 'gold', 3.6);
        this.fx.ring({ x, z }, { color: 0xf6d47a, from: 0.3, to: 2.2, duration: 0.6, opacity: 0.7 });
      }
      allyIdx++;
    }

    // wild animals for the day
    const speciesList = dailyWildAnimals(day);
    for (const species of speciesList) {
      const pos = this._findWildSpawn();
      const animal = new WildAnimal(this, species, pos.x, pos.z);
      this.wildAnimals.push(animal);
      this.fx.ring({ x: pos.x, z: pos.z }, { color: 0x9ed58c, from: 0.3, to: 1.8, duration: 0.7, opacity: 0.4 });
    }

    // ambient life
    for (let i = 0; i < 3; i++) {
      const p = this._findOpenSpot(8, 27, 4);
      this.rabbits.push(new Rabbit(this, p.x, p.z));
    }
    for (let i = 0; i < 5; i++) {
      const a = Math.random() * TAU;
      const r = rand(2, 13);
      this.birds.push(new Bird(this, Math.cos(a) * r, Math.sin(a) * r));
    }

    this.ui.hideBanner();
    this.ui.banner(
      `Night ${day} of ${this.maxDays}`,
      DAY_TITLES[clamp(day - 1, 0, DAY_TITLES.length - 1)],
      'The infected are gathering at the edge of your territory.',
      3.0,
    );
    this.audio.dayStart();
    this.updateCamera(0, 'follow', true);
  }

  _findOpenSpot(minR, maxR, minFromPlayer = 5) {
    const pp = this.player.group.position;
    for (let attempt = 0; attempt < 40; attempt++) {
      const a = Math.random() * TAU;
      const r = rand(minR, maxR);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (dist2D(x, z, pp.x, pp.z) < minFromPlayer) continue;
      let ok = true;
      for (const c of this.world.colliders) {
        if (dist2D(x, z, c.x, c.z) < c.r + 1.0) { ok = false; break; }
      }
      if (ok) return { x, z };
    }
    return { x: rand(-maxR, maxR), z: rand(-maxR, maxR) };
  }

  _findWildSpawn() {
    const pp = this.player.group.position;
    for (let attempt = 0; attempt < 60; attempt++) {
      const a = Math.random() * TAU;
      const r = rand(11, 24);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (dist2D(x, z, pp.x, pp.z) < 8) continue;
      let ok = true;
      for (const w of this.wildAnimals) {
        if (dist2D(x, z, w.x, w.z) < 6) { ok = false; break; }
      }
      if (!ok) continue;
      for (const c of this.world.colliders) {
        if (dist2D(x, z, c.x, c.z) < c.r + 1.2) { ok = false; break; }
      }
      if (ok) return { x, z };
    }
    return { x: rand(-16, 16), z: rand(-16, 16) };
  }

  // ======================================================================
  // Spawning & entity events
  // ======================================================================

  spawnZombie(type) {
    const pp = this.player.group.position;
    let bestX = 0;
    let bestZ = 0;
    let bestD = -1;
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * TAU;
      const r = rand(31.5, 34.2);
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const d = dist2D(x, z, pp.x, pp.z);
      if (d > bestD) { bestD = d; bestX = x; bestZ = z; }
      if (d > 21) break;
    }
    const zombie = new Zombie(this, type, bestX, bestZ, { day: this.day });
    this.zombies.push(zombie);
    this.fx.burst(
      { x: bestX, y: 1.0, z: bestZ },
      { count: 10, color: 0x8fbf6a, color2: 0x7a4a8f, speed: 2.8, life: 0.6, size: 0.3, gravity: 0.5, up: 0.9, radius: 0.5 },
    );
    this.fx.ring({ x: bestX, y: 0, z: bestZ }, { color: 0x88aa66, from: 0.3, to: 1.9, duration: 0.5, opacity: 0.45 });
  }

  onWaveStarted(index, total) {
    if (index > 0) {
      const last = index === total - 1;
      this.ui.toast(
        last ? 'Final wave incoming — hold the line!' : `Wave ${index + 1} of ${total} incoming`,
        last ? 'danger' : 'info',
        last ? 2.6 : 1.8,
      );
    }
  }

  onZombieKilled(zombie) {
    this.stats.kills++;
    if (zombie.isConverted) {
      // laid to rest; subtle feedback handled by FX
    }
  }

  onAllyDowned(ally) {
    const entry = ally.entry;
    if (entry) {
      entry.downedToday = true;
      entry.entity = null;
    }
    const p = ally.group.position;
    this.fx.burst(
      { x: p.x, y: 1.0, z: p.z },
      { count: 14, color: 0xf6d47a, color2: 0xffffff, speed: 3.2, life: 0.65, size: 0.28, gravity: 0.4, up: 1.2, radius: 0.5 },
    );
    this.ui.toast(`${ally.name} the ${ANIMALS[ally.species].name} fell back — returns at dawn.`, 'info', 3.2);
  }

  addRosterEntry(species, joinDay, trust = 1) {
    const base = ALLY_NAMES[this.allyNameIndex % ALLY_NAMES.length];
    const suffix = this.allyNameIndex >= ALLY_NAMES.length ? ` ${Math.floor(this.allyNameIndex / ALLY_NAMES.length) + 1}` : '';
    this.allyNameIndex++;
    const entry = {
      id: this.nextRosterId++,
      species,
      name: base + suffix,
      trust,
      joinDay,
      downedToday: false,
      spawnedToday: false,
      entity: null,
    };
    this.roster.push(entry);
    return entry;
  }

  infectAnimal(animal) {
    if (!animal.alive || animal.saved) return;
    const x = animal.x;
    const z = animal.z;
    const def = animal.def;
    animal.alive = false;
    animal.targetable = false;
    const idx = this.wildAnimals.indexOf(animal);
    if (idx >= 0) this.wildAnimals.splice(idx, 1);

    // dispose the healthy model, then raise the infected one
    animal.dispose();
    const zombie = new Zombie(this, def.zombieType, x, z, { day: this.day, fromAnimal: true });
    this.zombies.push(zombie);

    this.fx.ring({ x, z }, { color: 0xcf6dff, from: 0.4, to: 3.4, duration: 0.6, opacity: 0.85 });
    this.fx.burst(
      { x, y: 1.15, z },
      { count: 28, color: 0xcf6dff, color2: 0x7a1f3a, speed: 5.2, life: 0.85, size: 0.34, gravity: -1.5, up: 1.3, radius: 0.6 },
    );
    this.fx.flashLight({ x, z }, 0xc65b9f, 9, 0.45);
    this.fx.shake(0.3);
    this.audio.infect();
    this.ui.toast(`A ${def.name.toLowerCase()} has turned — it fights for the horde now!`, 'danger', 4.2);
  }

  infectRabbit(rabbit) {
    if (!rabbit.alive) return;
    const x = rabbit.x;
    const z = rabbit.z;
    rabbit.alive = false;
    rabbit.targetable = false;
    const idx = this.rabbits.indexOf(rabbit);
    if (idx >= 0) this.rabbits.splice(idx, 1);
    rabbit.dispose();

    const zombie = new Zombie(this, 'z_rabbit', x, z, { day: this.day, fromAnimal: true });
    this.zombies.push(zombie);
    this.fx.burst(
      { x, y: 0.5, z },
      { count: 14, color: 0xcf6dff, color2: 0xff8a6a, speed: 3.4, life: 0.6, size: 0.26, gravity: -1, up: 1.0, radius: 0.3 },
    );
    this.audio.infect();
    this.ui.toast('A rabbit has turned! The infection spreads fast.', 'danger', 2.8);
  }

  saveAnimal(animal, { auto = false } = {}) {
    if (!animal.alive || animal.saved) return;
    animal.saved = true;
    animal.alive = false;
    animal.targetable = false;
    const x = animal.x;
    const z = animal.z;
    const { species } = animal;
    const { name } = animal;
    const idx = this.wildAnimals.indexOf(animal);
    if (idx >= 0) this.wildAnimals.splice(idx, 1);
    animal.dispose();

    this.fx.ring({ x, z }, { color: 0xf6d47a, from: 0.4, to: 4.2, duration: 0.7, opacity: 0.9 });
    this.fx.burst(
      { x, y: 1.2, z },
      { count: 28, color: 0xf6d47a, color2: 0xfff6d8, speed: 4.6, life: 0.95, size: 0.3, gravity: 0.5, up: 1.7, radius: 0.6 },
    );
    this.fx.flashLight({ x, z }, 0xf6d47a, 7, 0.5);
    this.audio.save();

    this.addRosterEntry(species, this.day + 1, 1);
    this.stats.saved++;

    if (auto) {
      this.ui.toast(`${name} the ${ANIMALS[species].name} survived the night — joins you tomorrow.`, 'gold', 4.0);
    } else {
      this.ui.toast(
        `${name} the ${ANIMALS[species].name} trusts you — joins your defence tomorrow!`,
        'gold',
        4.2,
      );
    }
  }

  getAllyFollowPoint(ally) {
    const i = this.allies.indexOf(ally);
    const count = Math.max(1, this.allies.length);
    const a = (i / count) * TAU + Math.PI * 0.5;
    const p = this.player.group.position;
    return {
      x: clamp(p.x + Math.cos(a) * 3.4, -TERRITORY_RADIUS + 1, TERRITORY_RADIUS - 1),
      z: clamp(p.z + Math.sin(a) * 3.4, -TERRITORY_RADIUS + 1, TERRITORY_RADIUS - 1),
    };
  }

  // ======================================================================
  // Day end
  // ======================================================================

  finishDay() {
    if (this.dayEnding) return;
    this.dayEnding = true;
    this.dawnTimer = 2.1;
    this.phaseLabel = 'Dawn';
    this.pendingNight = 0;
    this.world.setPalette('dawn');
    this.ui.updateChannelPrompt(null, this.player);
    this.audio.dawn();

    // a little recovery at first light
    this.player.heal(Math.max(1, Math.round(this.player.maxHp * 0.35)));

    // any wild animals still standing are considered saved by dawn
    for (const w of [...this.wildAnimals]) {
      if (w.alive && !w.saved) this.saveAnimal(w, { auto: true });
    }

    // allies that stayed on their feet grow closer to you
    for (const entry of this.roster) {
      if (entry.joinDay <= this.day && entry.entity && entry.entity.alive) {
        entry.trust = Math.min(MAX_TRUST, entry.trust + 1);
      }
      entry.entity = null;
    }

    this.ui.banner(
      'Dawn breaks',
      'You held the night',
      this.day >= this.maxDays ? 'Ten nights survived.' : `Night ${this.day} is survived.`,
      2.0,
    );
  }

  openDawnReward() {
    this.stats.days = this.day;
    const notes = [];
    for (const e of this.roster) {
      const def = ANIMALS[e.species];
      if (e.joinDay > this.day) {
        notes.push(`<b>${e.name} the ${def.name}</b> will join your defence tomorrow.`);
      } else {
        notes.push(`<b>${e.name} the ${def.name}</b> stood beside you — trust ${'★'.repeat(e.trust)}.`);
      }
    }
    if (notes.length === 0) {
      notes.push('No animals joined your cause yet — protect them tonight and they may stand with you.');
    }

    // roll a random reward, avoiding repeats until the pool runs dry
    let pool = REWARDS.filter((r) => !this.rewardsTaken.includes(r.id));
    if (pool.length === 0) pool = REWARDS;
    const reward = pool[Math.floor(Math.random() * pool.length)];
    reward.apply(this);
    this.rewardsTaken.push(reward.id);
    this.pendingReward = reward;

    this.ui.updateChannelPrompt(null, this.player);

    if (this.day >= this.maxDays) {
      this.state = 'victory';
      this.input.enabled = false;
      this.releasePointer();
      this.ui.showHud(false);
      this.audio.victory();
      const totalTrust = this.roster.reduce((s, e) => s + e.trust, 0);
      this.ui.showVictory(
        [
          { label: 'Nights survived', value: this.day },
          { label: 'Zombies banished', value: this.stats.kills },
          { label: 'Animals saved', value: this.stats.saved },
          { label: 'Allies', value: this.roster.length },
          { label: 'Trust earned', value: totalTrust },
          { label: 'Gifts received', value: this.rewardsTaken.length },
        ],
        reward,
      );
    } else {
      this.state = 'reward';
      this.input.enabled = false;
      this.releasePointer();
      this.ui.showHud(false);
      this.audio.reward();
      this.ui.showReward({
        day: this.day,
        reward,
        allyNotes: notes.slice(0, 5),
        isFinal: false,
      });
    }
    this.cinematicYaw = this.cameraYaw;
  }

  continueAfterReward() {
    if (this.state !== 'reward') return;
    const next = this.day + 1;
    this.state = 'playing';
    this.pendingReward = null;
    this.ui.hideAllOverlays();
    this.ui.showHud(true);
    this.audio.init();
    this.audio.click();
    this.input.enabled = true;
    this.ignoreNextUnlock = false;
    this.input.requestLock();
    this.startDay(next);
  }

  onPlayerDefeated() {
    if (this.state !== 'playing') return;
    this.state = 'defeat';
    this.dayEnding = false;
    this.input.enabled = false;
    this.releasePointer();
    this.ui.updateChannelPrompt(null, this.player);
    this.ui.showHud(false);
    this.audio.defeat();
    const nights = Math.max(0, this.day - 1);
    this.ui.showDefeat(
      [
        { label: 'Nights endured', value: nights },
        { label: 'Zombies banished', value: this.stats.kills },
        { label: 'Animals saved', value: this.stats.saved },
      ],
      `The infected swallowed the clearing on night ${this.day}. The forest remembers your stand.`,
    );
    this.cinematicYaw = this.cameraYaw;
  }

  // ======================================================================
  // Camera
  // ======================================================================

  updateCamera(dt, mode = 'follow', instant = false) {
    const pp = this.player.group.position;
    const target = this.cameraTarget;
    let lookAtX;
    let lookAtY;
    let lookAtZ;
    let camX;
    let camY;
    let camZ;

    if (mode === 'title') {
      const yaw = this.titleYaw;
      const pitch = 0.3;
      const dist = 10.8;
      const tX = pp.x;
      const tY = 1.15;
      const tZ = pp.z;
      const cosP = Math.cos(pitch);
      camX = tX + Math.sin(yaw) * cosP * dist;
      camY = tY + Math.sin(pitch) * dist;
      camZ = tZ + Math.cos(yaw) * cosP * dist;
      // look slightly to the left so the bear sits on the right side of the frame
      lookAtX = tX - Math.cos(yaw) * 2.5;
      lookAtY = tY + 0.15;
      lookAtZ = tZ + Math.sin(yaw) * 2.5;
      this.camera.position.set(camX, Math.max(0.8, camY), camZ);
      this.camera.lookAt(lookAtX, lookAtY, lookAtZ);
      return;
    }

    if (mode === 'cinematic') {
      const yaw = this.cinematicYaw;
      const pitch = 0.3;
      const dist = 11.5;
      const tX = pp.x;
      const tY = 1.2;
      const tZ = pp.z;
      const cosP = Math.cos(pitch);
      camX = tX + Math.sin(yaw) * cosP * dist;
      camY = tY + Math.sin(pitch) * dist;
      camZ = tZ + Math.cos(yaw) * cosP * dist;
      this.camera.position.set(camX, Math.max(0.8, camY), camZ);
      this.camera.lookAt(tX, tY + 0.1, tZ);
      return;
    }

    const desiredX = pp.x;
    const desiredY = 1.35;
    const desiredZ = pp.z;
    if (instant) {
      target.set(desiredX, desiredY, desiredZ);
    } else {
      target.x = damp(target.x, desiredX, 10, dt);
      target.y = damp(target.y, desiredY, 10, dt);
      target.z = damp(target.z, desiredZ, 10, dt);
    }

    const yaw = this.cameraYaw;
    const pitch = this.cameraPitch;
    const dist = this.cameraDist;
    const cosP = Math.cos(pitch);
    camX = target.x + Math.sin(yaw) * cosP * dist;
    camY = target.y + Math.sin(pitch) * dist;
    camZ = target.z + Math.cos(yaw) * cosP * dist;
    const minY = 0.9;
    this.camera.position.set(camX, Math.max(minY, camY), camZ);
    this.fx.applyShake(this.camera);
    this.camera.lookAt(target.x, target.y, target.z);
  }

  onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fx.resize(w, h);
  }

  // ======================================================================
  // Main update
  // ======================================================================

  update(dt) {
    switch (this.state) {
      case 'title':
        this.titleYaw += dt * 0.075;
        this.player.updateIdle(dt, this.time);
        this.world.update(dt, this.time);
        this.fx.update(dt, this.time);
        this.updateCamera(dt, 'title');
        this.input.endFrame();
        return;

      case 'paused':
        this.world.update(dt * 0.35, this.time);
        this.fx.update(dt * 0.2, this.time);
        this.input.endFrame();
        return;

      case 'reward':
      case 'victory':
        this.cinematicYaw += dt * 0.08;
        this.player.updateIdle(dt, this.time);
        this.world.update(dt, this.time);
        this.fx.update(dt, this.time);
        this.updateCamera(dt, 'cinematic');
        this.input.endFrame();
        return;

      case 'defeat':
        this.world.update(dt, this.time);
        this.fx.update(dt, this.time);
        this.updateCamera(dt, 'cinematic');
        this.input.endFrame();
        return;

      case 'playing':
        this.updatePlaying(dt);
        return;

      default:
        this.input.endFrame();
    }
  }

  updatePlaying(dt) {
    const input = this.input;
    const player = this.player;
    const camera = this.camera;

    if (input.wasPressed('KeyM')) this.toggleMute();

    // camera look
    const look = input.consumeLook();
    const sens = 0.0026;
    this.cameraYaw -= look.dx * sens;
    this.cameraPitch = clamp(this.cameraPitch + look.dy * sens, 0.12, 1.05);
    this.cameraDist = clamp(this.cameraDist + look.wheel * 0.0025, 6.5, 13.5);

    // dusk → night transition
    if (!this.dayEnding) {
      if (this.pendingNight > 0) {
        this.pendingNight -= dt;
        this.phaseLabel = 'Dusk';
        if (this.pendingNight <= 0) {
          this.world.setPalette('night');
          this.phaseLabel = 'Night';
        }
      } else {
        this.phaseLabel = 'Night';
      }
    } else {
      this.phaseLabel = 'Dawn';
    }

    // -------------------- soothe target
    const pp = player.group.position;
    let nearAnimal = null;
    let nearDist = 4.3;
    for (const w of this.wildAnimals) {
      if (!w.alive || w.saved) continue;
      const d = dist2D(pp.x, pp.z, w.x, w.z);
      if (d < nearDist) { nearDist = d; nearAnimal = w; }
    }
    const wantChannel = !!(nearAnimal && input.isDown('KeyE') && player.alive);
    for (const w of this.wildAnimals) w.beingSoothed = wantChannel && w === nearAnimal;
    this.ui.updateChannelPrompt(player.alive ? nearAnimal : null, player);

    // -------------------- player
    player.update(dt, this.time, input, this.cameraYaw, wantChannel ? nearAnimal : null);
    if (this.state !== 'playing') {
      input.endFrame();
      return;
    }
    if (wantChannel && nearAnimal && nearAnimal.alive) {
      nearAnimal.soothe(dt);
      if (nearAnimal.calm >= 100) this.saveAnimal(nearAnimal, { auto: false });
    }

    // -------------------- polar chill aura
    const isPolar = player.formId === 'polar' && player.alive;
    const auraR = player.getAuraRadius() + 0.35;
    for (const z of this.zombies) {
      z.slowed = isPolar && z.alive && dist2D(z.x, z.z, pp.x, pp.z) <= auraR;
    }

    // -------------------- zombies
    for (const z of [...this.zombies]) {
      if (z.alive) z.update(dt, this.time, camera);
    }

    // -------------------- allies
    for (const a of this.allies) {
      if (a.alive) a.update(dt, this.time, camera);
    }

    // -------------------- wildlife
    const playerPos = { x: pp.x, z: pp.z };
    for (const w of [...this.wildAnimals]) {
      if (w.alive) w.update(dt, this.time, camera, playerPos);
    }
    for (const r of [...this.rabbits]) {
      if (r.alive) r.update(dt, this.time);
    }
    for (const b of this.birds) {
      if (b.alive) b.update(dt, this.time);
    }

    // -------------------- cleanup dead entities
    this.zombies = this.zombies.filter((z) => {
      if (z.alive) return true;
      z.dispose();
      return false;
    });
    this.allies = this.allies.filter((a) => {
      if (a.alive) return true;
      a.dispose();
      return false;
    });
    this.rabbits = this.rabbits.filter((r) => {
      if (r.alive) return true;
      r.dispose();
      return false;
    });
    this.birds = this.birds.filter((b) => {
      if (b.alive) return true;
      b.dispose();
      return false;
    });

    // -------------------- waves / day end
    if (!this.dayEnding) {
      this.waveManager.update(dt);
      if (this.waveManager.done && this.zombies.length === 0) {
        this.finishDay();
      }
    } else {
      this.dawnTimer -= dt;
      if (this.dawnTimer <= 0) {
        this.openDawnReward();
        input.endFrame();
        return;
      }
    }

    // ambient zombie groans
    if (this.zombies.length > 0) {
      this.groanTimer -= dt;
      if (this.groanTimer <= 0) {
        this.groanTimer = rand(2.3, 5.2) / Math.max(1, Math.min(2.4, this.zombies.length * 0.35));
        this.audio.zombie();
      }
    }

    // -------------------- world, fx, camera, hud
    this.world.update(dt, this.time);
    this.fx.update(dt, this.time);
    this.updateCamera(dt, 'follow');
    this.ui.updateHud();
    input.endFrame();
  }
}
