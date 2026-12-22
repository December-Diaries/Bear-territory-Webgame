import * as THREE from 'three';
import {
  ZOMBIE_TYPES, ANIMALS, DAY_HP_SCALE, DAY_DMG_SCALE, DAY_SPEED_SCALE,
  buildDayWaves, TERRITORY_RADIUS, MAX_TRUST,
} from './config.js';
import {
  createHumanoidZombie, createQuadruped, createBird, makeBar, makeLabel, disposeObject,
} from './models.js';
import {
  TAU, clamp, lerp, damp, dampAngle, dist2D, rand, easeOutCubic,
} from './utils.js';

const ICE_GEO = new THREE.IcosahedronGeometry(1, 0);
ICE_GEO.userData.shared = true;
const ICE_MAT = new THREE.MeshStandardMaterial({
  color: 0x9fe8ff,
  emissive: 0x2e8fc4,
  emissiveIntensity: 0.55,
  transparent: true,
  opacity: 0.42,
  roughness: 0.12,
  metalness: 0.1,
  flatShading: true,
  depthWrite: false,
});

function makeIceShell(height, radius) {
  const mesh = new THREE.Mesh(ICE_GEO, ICE_MAT);
  mesh.position.set(0, height * 0.5, 0);
  mesh.scale.set(radius * 1.75, height * 0.56, radius * 1.75);
  mesh.visible = false;
  mesh.renderOrder = 2;
  return mesh;
}

function disposeBar(scene, bar) {
  if (!bar) return;
  scene.remove(bar.group);
  bar.dispose();
}

function disposeLabel(scene, label) {
  if (!label) return;
  scene.remove(label);
  if (label.material) {
    if (label.material.map) label.material.map.dispose();
    label.material.dispose();
  }
}

function placeBillboard(obj, x, y, z, camera) {
  obj.position.set(x, y, z);
  if (obj.quaternion) obj.quaternion.copy(camera.quaternion);
}

// ===========================================================================
// ZOMBIE
// ===========================================================================

export class Zombie {
  constructor(game, type, x, z, { day = 1, fromAnimal = false } = {}) {
    const def = ZOMBIE_TYPES[type];
    this.game = game;
    this.type = type;
    this.def = def;
    this.name = def.name;
    this.isConverted = fromAnimal;
    this.alive = true;
    this.targetable = true;
    this.removed = false;

    const hpScale = fromAnimal ? 1 + (day - 1) * 0.05 : DAY_HP_SCALE(day);
    const dmgScale = fromAnimal ? 1 + (day - 1) * 0.04 : DAY_DMG_SCALE(day);
    const speedScale = fromAnimal ? 1 + (day - 1) * 0.01 : DAY_SPEED_SCALE(day);

    this.maxHp = Math.round(def.hp * hpScale);
    this.hp = this.maxHp;
    this.speed = def.speed * speedScale;
    this.damage = def.damage * dmgScale;
    this.infect = def.infect;
    this.attackCooldown = def.attackCooldown;
    this.attackTimer = rand(0.15, 0.7);
    this.range = def.range;
    this.radius = def.radius;
    this.knockRes = def.knockRes;
    this.stunRes = def.stunRes;

    if (def.model === 'humanoid') {
      this.model = createHumanoidZombie(type);
    } else {
      const species = def.model.slice(2);
      this.model = createQuadruped(species, { infected: true });
    }
    this.height = this.model.height;

    this.group = new THREE.Group();
    this.group.add(this.model.group);
    this.group.position.set(x, 0, z);
    this.group.scale.setScalar(0.2);
    game.scene.add(this.group);

    this.iceShell = makeIceShell(this.height, this.radius);
    this.group.add(this.iceShell);

    this.bar = makeBar({ width: 1.05 + this.radius * 0.55, height: 0.1, color: 0xe86a55 });
    this.bar.group.visible = false;
    game.scene.add(this.bar.group);

    this.label = null;
    if (this.isConverted) {
      this.label = makeLabel(this.name.toUpperCase(), {
        color: '#ffb09a', bg: 'rgba(24,8,10,0.78)', fontSize: 34, height: 0.36,
      });
      game.scene.add(this.label);
    }

    this.yaw = Math.random() * TAU;
    this.group.rotation.y = this.yaw;
    this.frontWidth = 0;

    this.freezeTimer = 0;
    this.stunTimer = 0;
    this.slowed = false;
    this.spawnT = 0;
    this.kbx = 0;
    this.kbz = 0;
    this.attackAnim = 0;
    this.attackAnimDur = 0.34;

    this.target = null;
    this.retargetTimer = rand(0, 0.4);
    this.playerBias = fromAnimal ? 0.9 : rand(0.92, 1.12);
    this.walked = false;
  }

  get x() { return this.group.position.x; }
  get z() { return this.group.position.z; }

  _pickTarget() {
    const g = this.game;
    let best = null;
    let bestScore = Infinity;
    const px = this.group.position.x;
    const pz = this.group.position.z;

    const consider = (e, weight) => {
      if (!e || !e.alive || e.targetable === false) return;
      const ep = e.group.position;
      const d = dist2D(px, pz, ep.x, ep.z);
      let w = weight;
      if (e === g.player) w *= this.playerBias;
      if (e.isRabbit && d > 7) return;
      const score = d * w;
      if (score < bestScore) { bestScore = score; best = e; }
    };

    consider(g.player, 1.0);
    for (const a of g.allies) consider(a, 1.05);
    for (const w of g.wildAnimals) consider(w, 0.84);
    for (const r of g.rabbits) if (r.alive) consider(r, 1.3);

    // Fallback: if player is somehow unavailable, chase the player anyway
    if (!best) best = g.player;
    return best;
  }

  freeze(duration) {
    if (!this.alive) return;
    this.freezeTimer = Math.max(this.freezeTimer, duration);
    this.iceShell.visible = true;
    this.attackAnim = 0;
    this.kbx = 0;
    this.kbz = 0;
    const p = this.group.position;
    this.game.fx.burst(
      { x: p.x, y: this.height * 0.5, z: p.z },
      { count: 7, color: 0x9fe8ff, color2: 0xffffff, speed: 2.9, life: 0.55, size: 0.24, gravity: 0.7, up: 0.4, radius: this.radius },
    );
  }

  takeDamage(amount, { stun = 0, knockback = 0, dirX = 0, dirZ = 0, freezeBonus = true } = {}) {
    if (!this.alive) return 0;
    let dmg = amount;
    const frozen = this.freezeTimer > 0;
    if (frozen && freezeBonus) dmg *= 1.5;
    dmg = Math.round(dmg * 10) / 10;

    this.hp -= dmg;

    if (knockback > 0) {
      const k = knockback * 6 * (1 - this.knockRes);
      this.kbx += dirX * k;
      this.kbz += dirZ * k;
    }
    if (stun > 0) {
      this.stunTimer = Math.max(this.stunTimer, stun * (1 - this.stunRes));
    }

    const p = this.group.position;
    this.game.fx.damageText(
      { x: p.x, y: this.height + 0.15, z: p.z },
      `-${Math.round(dmg)}`,
      frozen ? 'crit' : '',
      dmg >= 34,
    );
    this.game.fx.burst(
      { x: p.x, y: this.height * 0.52, z: p.z },
      {
        count: 5,
        color: this.type.startsWith('z_') ? 0xcf6dff : 0xb7dd6c,
        color2: 0xf4f0b0,
        speed: 3.3,
        life: 0.34,
        size: 0.22,
        gravity: -4.5,
        up: 0.7,
        radius: this.radius * 0.55,
      },
    );

    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
    }
    return dmg;
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.targetable = false;
    const p = this.group.position;
    const g = this.game;
    g.fx.burst(
      { x: p.x, y: this.height * 0.55, z: p.z },
      {
        count: 20,
        color: this.type.startsWith('z_') ? 0xcf6dff : 0x9ed36a,
        color2: 0xfff0c0,
        speed: 5.2,
        life: 0.7,
        size: 0.32,
        gravity: -3.5,
        up: 1.4,
        radius: this.radius * 0.6,
      },
    );
    g.fx.ring({ x: p.x, y: 0, z: p.z }, { color: 0xb7dd6c, from: 0.4, to: 2.2, duration: 0.38, opacity: 0.5 });
    g.onZombieKilled(this);
  }

  update(dt, time, camera) {
    if (!this.alive) return;

    // spawn pop-in
    if (this.spawnT < 1) {
      this.spawnT = Math.min(1, this.spawnT + dt / 0.42);
      this.group.scale.setScalar(0.25 + 0.75 * easeOutCubic(this.spawnT));
    }

    // timers
    if (this.freezeTimer > 0) {
      this.freezeTimer -= dt;
      if (this.freezeTimer <= 0) {
        this.freezeTimer = 0;
        this.iceShell.visible = false;
      }
    }
    const frozen = this.freezeTimer > 0;
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    this.attackTimer -= dt;
    if (this.attackAnim > 0) this.attackAnim = Math.max(0, this.attackAnim - dt);

    // target
    this.retargetTimer -= dt;
    if (!this.target || !this.target.alive || this.retargetTimer <= 0) {
      this.target = this._pickTarget();
      this.retargetTimer = rand(0.45, 0.85);
    }

    // knockback
    if (Math.abs(this.kbx) > 0.02 || Math.abs(this.kbz) > 0.02) {
      this.group.position.x += this.kbx * dt;
      this.group.position.z += this.kbz * dt;
      const k = Math.exp(-6 * dt);
      this.kbx *= k;
      this.kbz *= k;
    }

    let moving = false;
    const canAct = !frozen && this.stunTimer <= 0;

    if (canAct && this.target) {
      const tpos = this.target.group.position;
      const dx = tpos.x - this.group.position.x;
      const dz = tpos.z - this.group.position.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const reach = this.range + (this.target.radius || 0.55);
      const yawToTarget = Math.atan2(dx, dz);

      if (dist > reach) {
        const slow = this.slowed ? 0.78 : 1;
        const sp = this.speed * slow;

        // separation from other zombies
        let sx = 0;
        let sz = 0;
        for (const other of this.game.zombies) {
          if (other === this || !other.alive) continue;
          const ox = this.group.position.x - other.group.position.x;
          const oz = this.group.position.z - other.group.position.z;
          const rSum = this.radius + other.radius;
          const d2 = ox * ox + oz * oz;
          if (d2 < rSum * rSum && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            const push = (rSum - d) / rSum;
            sx += (ox / d) * push;
            sz += (oz / d) * push;
          }
        }

        const nx = dx / dist;
        const nz = dz / dist;
        this.group.position.x += (nx + sx * 1.65) * sp * dt;
        this.group.position.z += (nz + sz * 1.65) * sp * dt;

        // stay in the arena
        const r = Math.hypot(this.group.position.x, this.group.position.z);
        if (r > 36) {
          this.group.position.x *= 36 / r;
          this.group.position.z *= 36 / r;
        }
        moving = true;
      } else if (this.attackTimer <= 0) {
        this.attackTimer = this.attackCooldown * rand(0.9, 1.12);
        this.attackAnim = this.attackAnimDur;
        if (this.target.onZombieAttack) this.target.onZombieAttack(this);
      }

      this.yaw = dampAngle(this.yaw, yawToTarget, 8, dt);
      this.group.rotation.y = this.yaw;
    }

    const attackP = this.attackAnim > 0 ? 1 - this.attackAnim / this.attackAnimDur : -1;
    if (!frozen) {
      this.model.update(dt, time, { moving, attackP });
    }
    this.walked = moving;

    // health bar + converted label
    const p = this.group.position;
    const showBar = this.hp < this.maxHp || this.freezeTimer > 0;
    this.bar.group.visible = showBar;
    if (showBar) {
      this.bar.setFraction(this.hp / this.maxHp);
      placeBillboard(this.bar.group, p.x, this.height + 0.3, p.z, camera);
    }
    if (this.label) {
      this.label.position.set(p.x, this.height + (showBar ? 0.62 : 0.34), p.z);
      this.label.visible = true;
    }
  }

  dispose() {
    if (this.removed) return;
    this.removed = true;
    const g = this.game;
    g.scene.remove(this.group);
    disposeObject(this.model.group);
    disposeBar(g.scene, this.bar);
    if (this.label) disposeLabel(g.scene, this.label);
  }
}

// ===========================================================================
// WILD ANIMAL — can be infected or soothed/saved
// ===========================================================================

export class WildAnimal {
  constructor(game, species, x, z) {
    const def = ANIMALS[species];
    this.game = game;
    this.species = species;
    this.def = def;
    this.name = def.name;
    this.alive = true;
    this.saved = false;
    this.targetable = true;
    this.radius = def.radius;
    this.isWild = true;

    this.calm = 0;
    this.corruption = 0;
    this.beingSoothed = false;
    this.warned = false;
    this.panic = 0;
    this.bolt = 0;
    this.wanderTimer = 0;
    this.wanderTarget = { x, z };
    this.yaw = Math.random() * TAU;
    this.seed = Math.random() * 20;

    this.model = createQuadruped(species, { infected: false });
    this.height = this.model.height;
    this.group = new THREE.Group();
    this.group.add(this.model.group);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = this.yaw;
    game.scene.add(this.group);

    this.barCalm = makeBar({ width: 1.25, height: 0.095, color: 0xf0b565 });
    this.barCalm.group.visible = false;
    game.scene.add(this.barCalm.group);
    this.barCorrupt = makeBar({ width: 1.25, height: 0.095, color: 0xc65b9f });
    this.barCorrupt.group.visible = false;
    game.scene.add(this.barCorrupt.group);

    this.label = makeLabel(`${this.name}  ·  hold E to soothe`, {
      color: '#f4ead8', bg: 'rgba(7,12,14,0.76)', fontSize: 34, height: 0.4,
    });
    this.label.visible = false;
    game.scene.add(this.label);
  }

  get x() { return this.group.position.x; }
  get z() { return this.group.position.z; }

  onZombieAttack(zombie) {
    this.corrupt(zombie.infect || 15, zombie);
  }

  corrupt(amount, source) {
    if (!this.alive || this.saved) return;
    this.corruption = Math.min(100, this.corruption + amount);
    this.panic = 1;
    if (!this.warned) {
      this.warned = true;
      this.game.ui.toast(`${this.name} is being infected — clear the zombies or soothe it!`, 'danger');
    }
    const p = this.group.position;
    this.game.fx.burst(
      { x: p.x, y: this.height * 0.6, z: p.z },
      { count: 5, color: 0xcf6dff, color2: 0xe2695a, speed: 2.4, life: 0.5, size: 0.26, gravity: -1.2, up: 0.9, radius: 0.4 },
    );
    if (this.corruption >= 100) {
      this.game.infectAnimal(this);
    }
  }

  soothe(dt) {
    if (!this.alive || this.saved) return;
    this.calm = Math.min(100, this.calm + 65 * dt);
    this.corruption = Math.max(0, this.corruption - 28 * dt);
  }

  update(dt, time, camera, playerPos) {
    if (!this.alive) return;
    const pos = this.group.position;

    // nearest zombie
    let nearest = null;
    let nd = 8.2;
    for (const z of this.game.zombies) {
      if (!z.alive) continue;
      const d = dist2D(pos.x, pos.z, z.x, z.z);
      if (d < nd) { nd = d; nearest = z; }
    }

    let moving = false;
    if (nearest) {
      const dx = pos.x - nearest.x;
      const dz = pos.z - nearest.z;
      const dl = Math.hypot(dx, dz) || 1;
      let fx = dx / dl;
      let fz = dz / dl;
      const r = Math.hypot(pos.x, pos.z);
      if (r > 23) {
        const k = (r - 23) / 7;
        fx -= (pos.x / r) * k * 1.9;
        fz -= (pos.z / r) * k * 1.9;
        const l = Math.hypot(fx, fz) || 1;
        fx /= l;
        fz /= l;
      }
      const sp = this.def.speed * 0.97;
      pos.x += fx * sp * dt;
      pos.z += fz * sp * dt;
      this.yaw = dampAngle(this.yaw, Math.atan2(fx, fz), 9, dt);
      this.panic = 1;
      moving = true;
    } else {
      this.panic = Math.max(0, this.panic - dt * 0.7);
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        this.wanderTimer = rand(2.6, 5.5);
        const a = Math.random() * TAU;
        const rr = rand(5, 23);
        this.wanderTarget = { x: Math.cos(a) * rr, z: Math.sin(a) * rr };
      }
      const dx = this.wanderTarget.x - pos.x;
      const dz = this.wanderTarget.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.7) {
        const sp = this.def.speed * 0.23;
        pos.x += (dx / d) * sp * dt;
        pos.z += (dz / d) * sp * dt;
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 4.5, dt);
        moving = true;
      } else {
        this.yaw = dampAngle(this.yaw, this.yaw + Math.sin(time * 0.6 + this.seed) * 0.3, 1.5, dt);
      }
    }

    // stay inside the territory
    const r = Math.hypot(pos.x, pos.z);
    if (r > 28) {
      pos.x *= 28 / r;
      pos.z *= 28 / r;
    }

    this.group.rotation.y = this.yaw;
    this.model.update(dt, time, { moving });

    // calm drifts away slowly when not being soothed
    if (!this.beingSoothed && this.calm > 0) {
      this.calm = Math.max(0, this.calm - 4.5 * dt);
    }
    // infection creeps a little slower when calm (soothed bears resist)
    if (this.corruption > 0 && this.calm > 40) {
      this.corruption = Math.max(0, this.corruption - 2 * dt);
    }

    // billboards
    const showBars = this.corruption > 0.5 || this.calm > 0.5;
    this.barCalm.group.visible = showBars;
    this.barCorrupt.group.visible = showBars;
    if (showBars) {
      this.barCalm.setFraction(this.calm / 100);
      this.barCorrupt.setFraction(this.corruption / 100);
      placeBillboard(this.barCalm.group, pos.x, this.height + 0.66, pos.z, camera);
      placeBillboard(this.barCorrupt.group, pos.x, this.height + 0.5, pos.z, camera);
    }

    let playerDist = 99;
    if (playerPos) playerDist = dist2D(pos.x, pos.z, playerPos.x, playerPos.z);
    const showLabel = playerDist < 10 || this.corruption > 0.5;
    this.label.visible = showLabel;
    if (showLabel) {
      this.label.position.set(pos.x, this.height + (showBars ? 0.95 : 0.72), pos.z);
    }
  }

  dispose() {
    const g = this.game;
    g.scene.remove(this.group);
    disposeObject(this.model.group);
    disposeBar(g.scene, this.barCalm);
    disposeBar(g.scene, this.barCorrupt);
    disposeLabel(g.scene, this.label);
  }
}

// ===========================================================================
// ALLY — saved animal that fights alongside you
// ===========================================================================

export class Ally {
  constructor(game, entry, x, z) {
    this.game = game;
    this.entry = entry;
    this.species = entry.species;
    this.def = ANIMALS[entry.species];
    this.name = entry.name;
    this.trust = entry.trust;
    this.alive = true;
    this.targetable = true;
    this.isAlly = true;
    this.radius = this.def.radius;

    const trustHp = 1 + (entry.trust - 1) * 0.12;
    const trustDmg = 1 + (entry.trust - 1) * 0.14;
    const buff = 1 + game.allyBuff;
    this.maxHp = Math.round(this.def.hp * trustHp * buff);
    this.hp = this.maxHp;
    this.damage = this.def.damage * trustDmg * buff;
    this.speed = this.def.speed;
    this.range = this.def.range;
    this.cooldown = this.def.cooldown;

    this.model = createQuadruped(this.species, { infected: false });
    this.height = this.model.height;
    this.group = new THREE.Group();
    this.group.add(this.model.group);
    this.group.position.set(x, 0, z);
    this.yaw = Math.random() * TAU;
    this.group.rotation.y = this.yaw;
    game.scene.add(this.group);

    // soft golden ring marking a friend
    const ringGeo = new THREE.RingGeometry(this.radius * 1.35, this.radius * 1.62, 30);
    ringGeo.rotateX(-Math.PI / 2);
    this.ringMat = new THREE.MeshBasicMaterial({
      color: 0xf6d47a, transparent: true, opacity: 0.42,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      toneMapped: false,
    });
    this.ring = new THREE.Mesh(ringGeo, this.ringMat);
    this.ring.position.y = 0.04;
    this.ring.renderOrder = 2;
    this.group.add(this.ring);

    this.bar = makeBar({ width: 1.15, height: 0.09, color: 0x8ed081 });
    this.bar.group.visible = false;
    game.scene.add(this.bar.group);

    this.label = makeLabel(`${this.name} ${'★'.repeat(entry.trust)}`, {
      color: '#f6d47a', bg: 'rgba(20,15,7,0.76)', fontSize: 34, height: 0.38,
    });
    this.label.visible = false;
    game.scene.add(this.label);

    this.attackTimer = rand(0, 0.4);
    this.attackAnim = 0;
    this.attackAnimDur = 0.3;
    this.target = null;
    this.retarget = rand(0, 0.4);
    this.walked = false;
  }

  get x() { return this.group.position.x; }
  get z() { return this.group.position.z; }

  onZombieAttack(zombie) {
    this.takeDamage(zombie.damage, zombie);
  }

  takeDamage(amount, source) {
    if (!this.alive) return;
    this.hp -= amount;
    const p = this.group.position;
    this.game.fx.damageText({ x: p.x, y: this.height + 0.1, z: p.z }, `-${Math.round(amount)}`, 'player');
    this.game.fx.burst(
      { x: p.x, y: this.height * 0.55, z: p.z },
      { count: 4, color: 0xff8b78, speed: 2.4, life: 0.35, size: 0.22, gravity: -3, up: 0.6, radius: 0.3 },
    );
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.targetable = false;
      this.game.onAllyDowned(this);
    }
  }

  update(dt, time, camera) {
    if (!this.alive) return;
    const g = this.game;
    const pos = this.group.position;

    this.attackTimer -= dt;
    if (this.attackAnim > 0) this.attackAnim = Math.max(0, this.attackAnim - dt);

    // pick nearest zombie
    this.retarget -= dt;
    if (!this.target || !this.target.alive || this.retarget <= 0) {
      let best = null;
      let bestD = 24;
      for (const z of g.zombies) {
        if (!z.alive) continue;
        const d = dist2D(pos.x, pos.z, z.x, z.z);
        if (d < bestD) { bestD = d; best = z; }
      }
      this.target = best;
      this.retarget = rand(0.35, 0.65);
    }

    let moving = false;
    let destX = null;
    let destZ = null;

    if (this.target && this.target.alive) {
      destX = this.target.group.position.x;
      destZ = this.target.group.position.z;
    } else {
      const follow = g.getAllyFollowPoint(this);
      destX = follow.x;
      destZ = follow.z;
    }

    const dx = destX - pos.x;
    const dz = destZ - pos.z;
    const dist = Math.hypot(dx, dz) || 0.001;

    if (this.target && this.target.alive) {
      const reach = this.range + (this.target.radius || 0.55);
      if (dist > reach) {
        const sp = this.speed;
        pos.x += (dx / dist) * sp * dt;
        pos.z += (dz / dist) * sp * dt;
        moving = true;
      } else if (this.attackTimer <= 0) {
        this.attackTimer = this.cooldown * rand(0.9, 1.1);
        this.attackAnim = this.attackAnimDur;
        this.target.takeDamage(this.damage, {
          knockback: 0.7,
          dirX: dx / dist,
          dirZ: dz / dist,
        });
        const tp = this.target.group.position;
        g.fx.burst(
          { x: tp.x, y: (this.target.height || 1.5) * 0.55, z: tp.z },
          { count: 4, color: 0xf6d47a, color2: 0xfff3cf, speed: 3, life: 0.3, size: 0.2, gravity: -3, up: 0.5, radius: 0.3 },
        );
        g.audio.hit();
      }
      this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 9, dt);
    } else if (dist > 1.4) {
      const sp = this.speed * 0.92;
      pos.x += (dx / dist) * sp * dt;
      pos.z += (dz / dist) * sp * dt;
      moving = true;
      this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 6, dt);
    } else {
      this.yaw = dampAngle(this.yaw, this.yaw + Math.sin(time * 0.6 + this.trust) * 0.2, 1.5, dt);
    }

    // stay in arena
    const r = Math.hypot(pos.x, pos.z);
    if (r > TERRITORY_RADIUS) {
      pos.x *= TERRITORY_RADIUS / r;
      pos.z *= TERRITORY_RADIUS / r;
    }

    this.group.rotation.y = this.yaw;
    const attackP = this.attackAnim > 0 ? 1 - this.attackAnim / this.attackAnimDur : -1;
    this.model.update(dt, time, { moving, attackP });

    // ring pulse
    this.ringMat.opacity = 0.3 + Math.sin(time * 2.2 + this.trust) * 0.09;

    const showBar = this.hp < this.maxHp;
    this.bar.group.visible = showBar;
    if (showBar) {
      this.bar.setFraction(this.hp / this.maxHp);
      placeBillboard(this.bar.group, pos.x, this.height + 0.34, pos.z, camera);
    }
    const player = g.player;
    const near = player && dist2D(pos.x, pos.z, player.group.position.x, player.group.position.z) < 15;
    this.label.visible = near || showBar;
    if (this.label.visible) {
      this.label.position.set(pos.x, this.height + (showBar ? 0.86 : 0.56), pos.z);
    }
  }

  dispose() {
    const g = this.game;
    g.scene.remove(this.group);
    disposeObject(this.model.group);
    this.ring.geometry.dispose();
    this.ringMat.dispose();
    disposeBar(g.scene, this.bar);
    disposeLabel(g.scene, this.label);
  }
}

// ===========================================================================
// AMBIENT RABBIT — fast, rarely infectable
// ===========================================================================

export class Rabbit {
  constructor(game, x, z) {
    this.game = game;
    this.alive = true;
    this.targetable = true;
    this.isRabbit = true;
    this.radius = 0.28;
    this.speed = 7.4;
    this.bolt = 0;
    this.wanderTimer = 0;
    this.wanderTarget = { x, z };
    this.yaw = Math.random() * TAU;
    this.seed = Math.random() * 10;
    this.model = createQuadruped('rabbit', { infected: false });
    this.group = new THREE.Group();
    this.group.add(this.model.group);
    this.group.position.set(x, 0, z);
    this.group.rotation.y = this.yaw;
    game.scene.add(this.group);
  }

  get x() { return this.group.position.x; }
  get z() { return this.group.position.z; }

  onZombieAttack(zombie) {
    // rabbits are quick: usually they escape, very rarely they turn
    if (Math.random() < 0.13) {
      this.game.infectRabbit(this);
      return;
    }
    this.bolt = 2.6;
    const pos = this.group.position;
    const dx = pos.x - zombie.group.position.x;
    const dz = pos.z - zombie.group.position.z;
    const dl = Math.hypot(dx, dz) || 1;
    pos.x += (dx / dl) * 1.2;
    pos.z += (dz / dl) * 1.2;
    this.game.ui.toast('A rabbit slipped away from the horde!', 'info', 1.8);
  }

  update(dt, time) {
    if (!this.alive) return;
    const pos = this.group.position;
    this.bolt = Math.max(0, this.bolt - dt);

    let nearest = null;
    let nd = 6.5;
    for (const z of this.game.zombies) {
      if (!z.alive) continue;
      const d = dist2D(pos.x, pos.z, z.x, z.z);
      if (d < nd) { nd = d; nearest = z; }
    }

    let moving = false;
    if (nearest || this.bolt > 0) {
      let fx = 0;
      let fz = 0;
      if (nearest) {
        const dx = pos.x - nearest.x;
        const dz = pos.z - nearest.z;
        const dl = Math.hypot(dx, dz) || 1;
        fx = dx / dl;
        fz = dz / dl;
      } else {
        fx = Math.sin(this.yaw);
        fz = Math.cos(this.yaw);
      }
      // steer toward the middle when hitting the boundary
      const r = Math.hypot(pos.x, pos.z);
      if (r > 27) {
        fx -= (pos.x / r) * 1.4;
        fz -= (pos.z / r) * 1.4;
        const l = Math.hypot(fx, fz) || 1;
        fx /= l;
        fz /= l;
      }
      const sp = this.speed * (nearest ? 1 : 1.25);
      pos.x += fx * sp * dt;
      pos.z += fz * sp * dt;
      this.yaw = dampAngle(this.yaw, Math.atan2(fx, fz), 12, dt);
      moving = true;
    } else {
      this.wanderTimer -= dt;
      if (this.wanderTimer <= 0) {
        this.wanderTimer = rand(1.6, 3.6);
        const a = Math.random() * TAU;
        const rr = rand(5, 25);
        this.wanderTarget = { x: Math.cos(a) * rr, z: Math.sin(a) * rr };
      }
      const dx = this.wanderTarget.x - pos.x;
      const dz = this.wanderTarget.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.8) {
        const sp = 2.2;
        pos.x += (dx / d) * sp * dt;
        pos.z += (dz / d) * sp * dt;
        this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 7, dt);
        moving = true;
      }
    }

    const r = Math.hypot(pos.x, pos.z);
    if (r > 29.5) { pos.x *= 29.5 / r; pos.z *= 29.5 / r; }
    this.group.rotation.y = this.yaw;
    this.model.update(dt, time, { moving });
  }

  dispose() {
    this.game.scene.remove(this.group);
    disposeObject(this.model.group);
  }
}

// ===========================================================================
// AMBIENT BIRD — flies away from danger, never infected
// ===========================================================================

export class Bird {
  constructor(game, x, z) {
    this.game = game;
    this.alive = true;
    this.targetable = false;
    this.model = createBird();
    this.group = this.model.group;
    this.cx = x;
    this.cz = z;
    this.radius = rand(2.5, 8);
    this.height = rand(1.7, 3.4);
    this.angle = Math.random() * TAU;
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.speed = rand(0.32, 0.55);
    this.scare = 0;
    this.seed = Math.random() * TAU;
    this.yaw = 0;
    game.scene.add(this.group);
    this.group.position.set(x, this.height, z);
  }

  update(dt, time) {
    if (!this.alive) return;
    const pos = this.group.position;
    let danger = false;
    for (const z of this.game.zombies) {
      if (!z.alive) continue;
      if (dist2D(pos.x, pos.z, z.x, z.z) < 7) { danger = true; break; }
    }
    this.scare = damp(this.scare, danger ? 1 : 0, 3, dt);

    this.angle += dt * this.speed * this.dir * (1 + this.scare * 1.6);
    const rad = this.radius * (1 + this.scare * 0.45);
    const nx = this.cx + Math.cos(this.angle) * rad;
    const nz = this.cz + Math.sin(this.angle) * rad;
    const ny = this.height + this.scare * 3.2 + Math.sin(time * 1.7 + this.seed) * 0.25;
    pos.set(nx, ny, nz);

    const yaw = Math.atan2(-Math.sin(this.angle) * this.dir, Math.cos(this.angle) * this.dir);
    this.group.rotation.y = dampAngle(this.group.rotation.y, yaw, 5, dt);
    this.group.rotation.x = Math.sin(time * 2 + this.seed) * 0.07;
    this.model.update(dt, time, { moving: true });
  }

  dispose() {
    this.game.scene.remove(this.group);
    disposeObject(this.group);
  }
}

// ===========================================================================
// WAVE DIRECTOR
// ===========================================================================

export class WaveManager {
  constructor(game, day) {
    this.game = game;
    this.day = day;
    this.waves = buildDayWaves(day);
    this.totalWaves = this.waves.length;
    this.waveIndex = -1;
    this.spawnQueue = [];
    this.spawnTimer = 0;
    this.gapTimer = 2.2; // short dusk breather before the first wave
    this.waveTimer = 0;
    this.done = false;
  }

  get pendingSpawns() {
    let n = this.spawnQueue.length;
    for (let i = this.waveIndex + 1; i < this.waves.length; i++) n += this.waves[i].length;
    return n;
  }

  update(dt) {
    if (this.done) return;
    const aliveZombies = this.game.zombies.reduce((n, z) => n + (z.alive ? 1 : 0), 0);

    if (this.waveIndex === -1) {
      this.gapTimer -= dt;
      if (this.gapTimer <= 0) this._startWave(0);
      return;
    }

    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const type = this.spawnQueue.shift();
        this.game.spawnZombie(type);
        this.spawnTimer = 0.48 + Math.random() * 0.22;
      }
      return;
    }

    if (this.waveIndex < this.waves.length - 1) {
      this.waveTimer += dt;
      if (aliveZombies <= 1 || this.waveTimer > 22) {
        this.gapTimer -= dt;
        if (this.gapTimer <= 0) this._startWave(this.waveIndex + 1);
      }
    } else if (aliveZombies === 0) {
      this.done = true;
    }
  }

  _startWave(i) {
    this.waveIndex = i;
    this.spawnQueue = this.waves[i].slice();
    this.spawnTimer = 0.25;
    this.gapTimer = 1.7;
    this.waveTimer = 0;
    this.game.onWaveStarted(i, this.totalWaves);
  }
}
