import * as THREE from 'three';
import { BearModel } from './models.js';
import { FORMS, FORM_ORDER, TERRITORY_RADIUS } from './config.js';
import {
  TAU, clamp, lerp, damp, dampAngle, angleDiff, dist2D, rand, easeOutCubic,
} from './utils.js';

export class Player {
  constructor(game) {
    this.game = game;
    this.model = new BearModel();
    this.group = this.model.group;
    game.scene.add(this.group);
    this.group.position.set(0, 0, 1.5);
    this.radius = 0.88;
    this.alive = true;
    this.targetable = true;
    this.isPlayer = true;
    this.facing = 0;
    this.formsUsed = new Set(['grizzly']);
    this.dash = null;
    this.channeling = false;

    // form aura light parented to the bear
    this.formLight = new THREE.PointLight(FORMS.grizzly.glow, 0.7, 7, 2);
    this.formLight.position.set(0, 1.9, 0);
    this.group.add(this.formLight);

    // polar chill aura ring (world-space so its radius is easy to read)
    const ringGeo = new THREE.RingGeometry(0.955, 1.0, 72);
    ringGeo.rotateX(-Math.PI / 2);
    this.auraMat = new THREE.MeshBasicMaterial({
      color: 0x8fe4ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    this.auraRing = new THREE.Mesh(ringGeo, this.auraMat);
    this.auraRing.visible = false;
    this.auraRing.renderOrder = 2;
    game.scene.add(this.auraRing);

    this.resetStats();
  }

  resetStats() {
    this.maxHp = 100;
    this.hp = 100;
    this.damageMult = 1;
    this.speedMult = 1;
    this.abilityCdMult = 1;
    this.resistBonus = 0;
    this.regen = 0;

    this.grizzlyRadiusBonus = 0;
    this.grizzlyDamageBonus = 0;
    this.polarFreezeBonus = 0;
    this.polarAuraBonus = 0;
    this.blackDashBonus = 0;
    this.blackDamageBonus = 0;
    this.blackCdBonus = 0;

    this.formId = 'grizzly';
    this.form = FORMS.grizzly;
    this.model.setForm(this.form);
    this.formLight.color.set(this.form.glow);

    this.attackTimer = 0;
    this.attackAnimT = 0;
    this.attackAnimDur = 0.3;
    this.abilityTimer = 0;
    this.morphLock = 0;
    this.invuln = 0;
    this.hurtSfxTimer = 0;
    this.dash = null;
    this.channeling = false;
    this.movingAmt = 0;
    this.currentSpeed = 0;
    this.auraTimer = 0;
    this.channelFxTimer = 0;
    this.alive = true;
    this.targetable = true;
    this.formsUsed = new Set(['grizzly']);
    this.auraRing.visible = false;
    this.formsUsed = new Set(['grizzly']);
  }

  reset() {
    this.resetStats();
    this.group.position.set(0, 0, 3.2);
    this.facing = Math.PI;
    this.group.rotation.y = this.facing;
    this.model.group.rotation.set(0, 0, 0);
    this.model.setForm(FORMS.grizzly);
  }

  // ======================================================================
  // Damage / healing
  // ======================================================================

  onZombieAttack(zombie) {
    this.takeDamage(zombie.damage, zombie);
  }

  takeDamage(amount, source) {
    if (!this.alive) return;
    if (this.invuln > 0 || (this.dash && this.dash.active)) return;
    const resist = clamp(this.form.resist + this.resistBonus, 0, 0.78);
    const dmg = Math.max(1, amount * (1 - resist));
    this.hp = Math.max(0, this.hp - dmg);
    this.model.flashHurt();

    const pos = this.group.position;
    const g = this.game;
    g.fx.shake(0.22);
    g.fx.damageText({ x: pos.x, y: 2.2, z: pos.z }, `-${Math.round(dmg)}`, 'player', dmg >= 18);
    g.fx.burst(
      { x: pos.x, y: 1.25, z: pos.z },
      { count: 6, color: 0xff7a5c, color2: 0xffd0a0, speed: 3.0, life: 0.4, size: 0.26, gravity: -3, up: 0.8, radius: 0.5 },
    );
    g.ui.flashDamage(clamp(dmg / 22, 0.22, 0.85));
    if (this.hurtSfxTimer <= 0) {
      g.audio.hurt();
      this.hurtSfxTimer = 0.18;
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.targetable = false;
      this.die();
    }
  }

  die() {
    this.dash = null;
    this.channeling = false;
    this.auraRing.visible = false;
    const pos = this.group.position;
    this.game.fx.burst(
      { x: pos.x, y: 1.1, z: pos.z },
      { count: 28, color: 0xff8b6b, color2: 0xffe0b0, speed: 5.5, life: 0.9, size: 0.36, gravity: -3, up: 1.5, radius: 0.6 },
    );
    this.game.fx.shake(0.6);
    this.game.onPlayerDefeated();
  }

  heal(amount) {
    if (!this.alive) return;
    const before = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + amount);
    const healed = Math.round(this.hp - before);
    if (healed > 0) {
      const pos = this.group.position;
      this.game.fx.damageText({ x: pos.x, y: 2.2, z: pos.z }, `+${healed}`, 'heal');
    }
  }

  // ======================================================================
  // Forms
  // ======================================================================

  getAuraRadius() {
    return FORMS.polar.auraRadius + this.polarAuraBonus;
  }

  getAbilityCdMax() {
    const f = this.form;
    let cd = f.abilityCooldown;
    if (f.id === 'black') cd -= this.blackCdBonus;
    return Math.max(1.2, cd) * this.abilityCdMult;
  }

  setForm(formId, { force = false } = {}) {
    if (!this.alive) return;
    if (!force && (formId === this.formId || this.morphLock > 0)) return;
    if (formId === this.formId) return;

    const form = FORMS[formId];
    const prev = this.formId;
    this.formId = formId;
    this.form = form;
    this.model.morphTo(form);
    this.morphLock = 0.35;
    this.formsUsed.add(formId);
    this.formLight.color.set(form.glow);
    this.game.audio.form(formId);
    this.game.ui.onFormChanged(formId);
    this.playMorphFX(formId, prev);
  }

  playMorphFX(formId, prev) {
    const g = this.game;
    const fx = g.fx;
    const p = { x: this.group.position.x, z: this.group.position.z };

    if (formId === 'grizzly') {
      fx.ring(p, { color: 0xffb45a, from: 0.5, to: 4.6, duration: 0.58, opacity: 0.9 });
      fx.ring(p, { color: 0xffe2a8, from: 0.25, to: 2.6, duration: 0.4, opacity: 0.7 });
      fx.burst({ x: p.x, y: 1.0, z: p.z }, {
        count: 28, color: 0xffb45a, color2: 0xb5552a, speed: 5.2, speedMin: 1.2,
        life: 0.75, size: 0.34, gravity: 0.4, up: 1.9, radius: 0.7, drag: 1.8,
      });
      fx.flashLight(p, 0xffb45a, 8, 0.45);
      fx.shake(0.28);
    } else if (formId === 'polar') {
      fx.ring(p, { color: 0x8fe4ff, from: 0.5, to: 4.8, duration: 0.62, opacity: 0.95 });
      fx.ring(p, { color: 0xe8fbff, from: 0.2, to: 3.0, duration: 0.46, opacity: 0.75 });
      fx.burst({ x: p.x, y: 1.1, z: p.z }, {
        count: 34, color: 0x9fe8ff, color2: 0xffffff, speed: 4.6, speedMin: 0.9,
        life: 0.95, size: 0.3, gravity: -0.4, up: 1.3, radius: 0.8, drag: 1.3,
      });
      fx.flashLight(p, 0x8fe4ff, 10, 0.5);
      fx.shake(0.14);
    } else {
      fx.ring(p, { color: 0xb994ff, from: 0.4, to: 3.9, duration: 0.42, opacity: 0.85 });
      fx.burst({ x: p.x, y: 1.0, z: p.z }, {
        count: 26, color: 0xb994ff, color2: 0x4b2a8f, speed: 6.2, speedMin: 1.0,
        life: 0.6, size: 0.32, gravity: 0.5, up: 1.4, radius: 0.6, drag: 2.2,
      });
      fx.ghost({ x: p.x, z: p.z }, this.facing, 0xb994ff);
      fx.flashLight(p, 0xb994ff, 7, 0.36);
      fx.shake(0.16);
    }
  }

  // ======================================================================
  // Combat
  // ======================================================================

  performAttack(input, cameraYaw, moveDir, moved) {
    const form = this.form;
    const g = this.game;
    const pos = this.group.position;

    if (!moved && !this.channeling) {
      // idle attack aims where the camera looks
      this.facing = cameraYaw + Math.PI;
    }

    this.attackTimer = form.attackCooldown;
    this.attackAnimDur = Math.min(0.34, form.attackCooldown * 0.85);
    this.attackAnimT = this.attackAnimDur;

    g.audio.attack(this.formId);
    g.fx.slash(pos, this.facing, {
      color: form.glow,
      range: form.attackRange,
      arc: form.attackArc * 2,
      duration: 0.24,
    });

    const fxX = pos.x + Math.sin(this.facing) * form.attackRange * 0.55;
    const fxZ = pos.z + Math.cos(this.facing) * form.attackRange * 0.55;
    g.fx.burst({ x: fxX, y: 1.1, z: fxZ }, {
      count: 6, color: form.glow, color2: 0xffffff, speed: 2.6, speedMin: 0.5,
      life: 0.32, size: 0.22, gravity: -1.5, up: 0.6, radius: 0.35,
    });

    const dmg = form.attackDamage * this.damageMult;
    let hitAny = false;
    for (const z of g.zombies) {
      if (!z.alive) continue;
      const dx = z.x - pos.x;
      const dz = z.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > form.attackRange + z.radius + 0.15) continue;
      const ang = Math.atan2(dx, dz);
      if (Math.abs(angleDiff(this.facing, ang)) > form.attackArc + 0.12) continue;
      z.takeDamage(dmg, {
        knockback: form.knockback,
        dirX: dx / (d || 1),
        dirZ: dz / (d || 1),
        stun: this.formId === 'grizzly' ? 0.28 : 0,
      });
      hitAny = true;
    }

    if (hitAny) {
      g.audio.hit();
      g.fx.shake(this.formId === 'grizzly' ? 0.16 : 0.1);
    }
  }

  performAbility(input, cameraYaw, moveDir, moved) {
    const form = this.form;
    const g = this.game;
    const fx = g.fx;
    const pos = this.group.position;
    const p = { x: pos.x, z: pos.z };

    this.abilityTimer = this.getAbilityCdMax();

    if (this.formId === 'grizzly') {
      const radius = 6.2 + this.grizzlyRadiusBonus;
      const dmg = (55 + this.grizzlyDamageBonus) * this.damageMult;
      fx.ring(p, { color: 0xffb45a, from: 0.5, to: radius, duration: 0.55, opacity: 0.95 });
      fx.ring(p, { color: 0xffe6b0, from: 0.25, to: radius * 0.64, duration: 0.4, opacity: 0.8 });
      fx.burst({ x: p.x, y: 0.35, z: p.z }, {
        count: 34, color: 0xffb45a, color2: 0x8f5a32, speed: 8.5, speedMin: 1.6,
        life: 0.75, size: 0.42, gravity: -2.8, up: 1.4, radius: 1.1, drag: 1.8,
      });
      fx.flashLight(p, 0xffb45a, 10, 0.5);
      fx.shake(0.72);
      g.audio.slam();

      for (const z of g.zombies) {
        if (!z.alive) continue;
        const dx = z.x - pos.x;
        const dz = z.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d > radius + z.radius) continue;
        z.takeDamage(dmg, {
          stun: 2.0,
          knockback: 3.6,
          dirX: dx / (d || 1),
          dirZ: dz / (d || 1),
        });
      }
    } else if (this.formId === 'polar') {
      const radius = 8.2;
      const freezeDur = 3.6 + this.polarFreezeBonus;
      const dmg = 14 * this.damageMult;
      fx.ring(p, { color: 0x8fe4ff, from: 0.5, to: radius, duration: 0.7, opacity: 0.92 });
      fx.ring(p, { color: 0xe8fbff, from: 0.2, to: radius * 0.7, duration: 0.5, opacity: 0.8 });
      fx.burst({ x: p.x, y: 0.6, z: p.z }, {
        count: 40, color: 0x9fe8ff, color2: 0xffffff, speed: 9.0, speedMin: 1.5,
        life: 0.95, size: 0.34, gravity: -0.5, up: 1.8, radius: 1.2, drag: 1.35,
      });
      fx.flashLight(p, 0x8fe4ff, 11, 0.55);
      fx.shake(0.32);
      g.audio.roar();

      for (const z of g.zombies) {
        if (!z.alive) continue;
        const dx = z.x - pos.x;
        const dz = z.z - pos.z;
        const d = Math.hypot(dx, dz);
        if (d > radius + z.radius) continue;
        z.takeDamage(dmg, {
          knockback: 0.9,
          dirX: dx / (d || 1),
          dirZ: dz / (d || 1),
          freezeBonus: false,
        });
        if (z.alive) z.freeze(freezeDur);
      }
    } else {
      // black bear — shadow dash
      let dirX;
      let dirZ;
      if (moved) {
        dirX = moveDir.x;
        dirZ = moveDir.z;
      } else {
        dirX = -Math.sin(cameraYaw);
        dirZ = -Math.cos(cameraYaw);
      }
      const dl = Math.hypot(dirX, dirZ) || 1;
      dirX /= dl;
      dirZ /= dl;
      this.facing = Math.atan2(dirX, dirZ);

      const dist = 9 + this.blackDashBonus;
      let toX = pos.x + dirX * dist;
      let toZ = pos.z + dirZ * dist;
      const rr = Math.hypot(toX, toZ);
      if (rr > TERRITORY_RADIUS) {
        toX *= TERRITORY_RADIUS / rr;
        toZ *= TERRITORY_RADIUS / rr;
      }

      this.dash = {
        t: 0,
        dur: 0.22,
        fromX: pos.x,
        fromZ: pos.z,
        toX,
        toZ,
        dirX,
        dirZ,
        damage: (28 + this.blackDamageBonus) * this.damageMult,
        hit: new Set(),
        trailTimer: 0,
        active: true,
      };
      this.invuln = Math.max(this.invuln, 0.36);
      fx.ring(p, { color: 0xb994ff, from: 0.4, to: 2.7, duration: 0.34, opacity: 0.85 });
      fx.burst({ x: p.x, y: 1.0, z: p.z }, {
        count: 20, color: 0xb994ff, color2: 0x3c1f7a, speed: 6.5, speedMin: 1.0,
        life: 0.55, size: 0.3, gravity: 0.5, up: 1.2, radius: 0.6, drag: 2.2,
      });
      fx.ghost(p, this.facing, 0xb994ff);
      fx.shake(0.18);
      g.audio.dash();
    }
  }

  // ======================================================================
  // Per-frame update
  // ======================================================================

  update(dt, time, input, cameraYaw, channelTarget) {
    if (!this.alive) {
      this.model.update(dt, time, {});
      return;
    }
    const g = this.game;
    const pos = this.group.position;

    // timers
    this.attackTimer = Math.max(0, this.attackTimer - dt);
    this.abilityTimer = Math.max(0, this.abilityTimer - dt);
    this.morphLock = Math.max(0, this.morphLock - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.hurtSfxTimer = Math.max(0, this.hurtSfxTimer - dt);
    if (this.attackAnimT > 0) this.attackAnimT = Math.max(0, this.attackAnimT - dt);
    if (this.regen > 0 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + this.regen * dt);
    }

    this.channeling = !!channelTarget;

    // ---- form switching
    if (input.wasPressed('Digit1')) this.setForm('grizzly');
    else if (input.wasPressed('Digit2')) this.setForm('polar');
    else if (input.wasPressed('Digit3')) this.setForm('black');
    else if (input.wasPressed('KeyQ')) {
      const i = FORM_ORDER.indexOf(this.formId);
      this.setForm(FORM_ORDER[(i + 1) % FORM_ORDER.length]);
    }

    // ---- movement basis relative to camera
    const mv = input.moveVector();
    const forwardX = -Math.sin(cameraYaw);
    const forwardZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);
    let dirX = forwardX * mv.z + rightX * mv.x;
    let dirZ = forwardZ * mv.z + rightZ * mv.x;
    const dirLen = Math.hypot(dirX, dirZ);
    if (dirLen > 0.001) { dirX /= dirLen; dirZ /= dirLen; }

    let moving = false;
    let speedNorm = 0;

    // ---- shadow dash overrides normal motion
    if (this.dash && this.dash.active) {
      const d = this.dash;
      d.t += dt;
      const progress = clamp(d.t / d.dur, 0, 1);
      const e = easeOutCubic(progress);
      pos.x = lerp(d.fromX, d.toX, e);
      pos.z = lerp(d.fromZ, d.toZ, e);

      d.trailTimer -= dt;
      if (d.trailTimer <= 0) {
        d.trailTimer = 0.032;
        g.fx.ghost({ x: pos.x, z: pos.z }, this.facing, 0xb994ff);
        g.fx.burst({ x: pos.x, y: 1.0, z: pos.z }, {
          count: 2, color: 0xb994ff, color2: 0x5a33a8, speed: 1.6, life: 0.4, size: 0.24, gravity: 0.3, up: 0.5, radius: 0.4, drag: 1.5,
        });
      }

      for (const z of g.zombies) {
        if (!z.alive || d.hit.has(z)) continue;
        const zx = z.x - pos.x;
        const zz = z.z - pos.z;
        if (Math.hypot(zx, zz) < 1.5 + z.radius) {
          d.hit.add(z);
          z.takeDamage(d.damage, {
            knockback: 1.4, dirX: d.dirX, dirZ: d.dirZ,
          });
          g.fx.shake(0.1);
          g.audio.hit();
        }
      }

      if (progress >= 1) {
        d.active = false;
        this.dash = null;
      }
    } else {
      // ---- normal movement
      const speed = this.form.speed * this.speedMult;
      if (this.channeling && channelTarget) {
        const ax = channelTarget.x - pos.x;
        const az = channelTarget.z - pos.z;
        if (Math.hypot(ax, az) > 0.01) {
          this.facing = dampAngle(this.facing, Math.atan2(ax, az), 10, dt);
        }
      } else if (mv.any && dirLen > 0.001) {
        const attackSlow = this.attackAnimT > 0 ? 0.68 : 1;
        const sp = speed * attackSlow;
        pos.x += dirX * sp * dt;
        pos.z += dirZ * sp * dt;
        this.facing = dampAngle(this.facing, Math.atan2(dirX, dirZ), 14, dt);
        moving = true;
        this.currentSpeed = sp;
        speedNorm = clamp(sp / 6.6, 0.4, 1.25);
      }
    }

    // ---- keep inside territory & out of rocks
    const r = Math.hypot(pos.x, pos.z);
    if (r > TERRITORY_RADIUS) {
      pos.x *= TERRITORY_RADIUS / r;
      pos.z *= TERRITORY_RADIUS / r;
    }
    for (const c of g.world.colliders) {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const minD = c.r + 0.72;
      const d = Math.hypot(dx, dz);
      if (d < minD && d > 0.0001) {
        const push = (minD - d);
        pos.x += (dx / d) * push;
        pos.z += (dz / d) * push;
      }
    }
    this.group.position.y = 0;

    // ---- attacks & abilities
    if (!(this.dash && this.dash.active)) {
      if (input.consumeAttack() && this.attackTimer <= 0) {
        this.performAttack(input, cameraYaw, { x: dirX, z: dirZ }, moving);
      }
      if (input.consumeAbility() && this.abilityTimer <= 0) {
        this.performAbility(input, cameraYaw, { x: dirX, z: dirZ }, moving);
      }
    }

    // ---- channeling sparkles
    this.channelFxTimer -= dt;
    if (this.channeling && channelTarget && this.channelFxTimer <= 0) {
      this.channelFxTimer = 0.06;
      g.fx.burst(
        { x: channelTarget.x + rand(-0.35, 0.35), y: rand(0.7, 1.7), z: channelTarget.z + rand(-0.35, 0.35) },
        { count: 1, color: 0xffe1a0, color2: 0xfff6d8, speed: 0.7, speedMin: 0.2, life: 0.85, size: 0.2, gravity: 0.5, up: 0.6, radius: 0.1, drag: 0.6 },
      );
    }

    // ---- form aura sparks
    this.auraTimer -= dt;
    if (this.auraTimer <= 0) {
      this.auraTimer = this.formId === 'grizzly' ? 0.09 : this.formId === 'polar' ? 0.11 : 0.07;
      const ox = rand(-0.75, 0.75);
      const oz = rand(-0.75, 0.75);
      const oy = rand(0.35, 1.75);
      if (this.formId === 'grizzly') {
        g.fx.burst({ x: pos.x + ox, y: oy, z: pos.z + oz }, {
          count: 1, color: 0xffb45a, color2: 0xff7a35, speed: 0.35, speedMin: 0.1,
          life: 0.85, size: 0.16, gravity: 0.65, up: 0.75, radius: 0.1, drag: 0.6,
        });
      } else if (this.formId === 'polar') {
        g.fx.burst({ x: pos.x + ox * 1.15, y: oy + 0.2, z: pos.z + oz * 1.15 }, {
          count: 1, color: 0xbfefff, color2: 0xffffff, speed: 0.35, speedMin: 0.1,
          life: 1.15, size: 0.15, gravity: -0.35, up: 0.15, radius: 0.15, drag: 0.4,
        });
      } else {
        g.fx.burst({ x: pos.x + ox, y: oy * 0.7, z: pos.z + oz }, {
          count: 1, color: 0x9b6bff, color2: 0x4b2a8f, speed: 0.4, speedMin: 0.1,
          life: 0.75, size: 0.19, gravity: 0.3, up: 0.35, radius: 0.1, drag: 0.8,
        });
      }
    }

    // ---- polar aura ring
    const showAura = this.formId === 'polar';
    this.auraRing.visible = showAura;
    if (showAura) {
      const ar = this.getAuraRadius();
      this.auraRing.position.set(pos.x, 0.065, pos.z);
      this.auraRing.scale.setScalar(ar);
      this.auraRing.rotation.y = time * 0.18;
      this.auraMat.opacity = 0.13 + Math.sin(time * 2.1) * 0.035;
    }

    // ---- model animation
    this.movingAmt = damp(this.movingAmt, moving ? 1 : 0, 10, dt);
    this.group.rotation.y = this.facing;
    const attackP = this.attackAnimT > 0 ? 1 - this.attackAnimT / this.attackAnimDur : -1;
    this.model.update(dt, time, {
      moving,
      speedNorm,
      attackP,
      channeling: this.channeling,
      dashing: !!(this.dash && this.dash.active),
    });
    this.formLight.intensity = 0.65 + 0.15 * Math.sin(time * 2.3);
  }

  // Called by game while on the title screen
  updateIdle(dt, time) {
    this.model.update(dt, time, {});
  }
}
