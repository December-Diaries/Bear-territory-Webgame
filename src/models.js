import * as THREE from 'three';
import { FORMS } from './config.js';
import { clamp, lerp, damp, easeInOutQuad } from './utils.js';

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

const UNIT_SPHERE = new THREE.SphereGeometry(1, 10, 8);
const UNIT_SPHERE_HI = new THREE.SphereGeometry(1, 14, 10);
// Shared across every creature — never dispose these when an entity dies.
UNIT_SPHERE.userData.shared = true;
UNIT_SPHERE_HI.userData.shared = true;

function stdMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.9,
    metalness: 0,
    flatShading: true,
    ...opts,
  });
}

function addShadow(obj) {
  obj.traverse((o) => {
    if (!o.isMesh) return;
    o.receiveShadow = false;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const bs = o.geometry.boundingSphere;
    const sc = Math.max(Math.abs(o.scale.x), Math.abs(o.scale.y), Math.abs(o.scale.z));
    const radius = (bs ? bs.radius : 1) * sc;
    // Only substantial pieces cast shadows — eyes, claws and teeth skip the
    // shadow pass, which keeps the frame cheap with a dozen animals on screen.
    o.castShadow = radius > 0.17;
  });
  return obj;
}

function formColors(form) {
  const c = form.colors;
  return {
    body: new THREE.Color(c.body),
    bodyDark: new THREE.Color(c.bodyDark),
    belly: new THREE.Color(c.belly),
    muzzle: new THREE.Color(c.muzzle),
    earInner: new THREE.Color(c.earInner),
    eye: new THREE.Color(c.eye),
  };
}

function formShape(form) {
  return {
    scale: form.scale,
    hump: form.hump,
    legThick: form.legThick,
  };
}

// ===========================================================================
// BEAR RIG — shared skeleton with three morphing coats
// ===========================================================================

export class BearModel {
  constructor() {
    const c = FORMS.grizzly.colors;
    this.mats = {
      body: stdMat(c.body),
      bodyDark: stdMat(c.bodyDark),
      belly: stdMat(c.belly),
      muzzle: stdMat(c.muzzle),
      earInner: stdMat(c.earInner),
      eye: new THREE.MeshBasicMaterial({ color: c.eye, toneMapped: false }),
      nose: stdMat(0x1a120e, { roughness: 0.35 }),
      claw: stdMat(0xe8dcc4, { roughness: 0.6 }),
    };

    const m = this.mats;
    this.group = new THREE.Group();
    this.group.name = 'bear';

    const bodyGroup = new THREE.Group();
    this.group.add(bodyGroup);

    // torso — chunky and a little pear-shaped
    const torso = new THREE.Mesh(UNIT_SPHERE_HI, m.body);
    torso.scale.set(1.04 * 0.78, 0.9 * 0.78, 1.42 * 0.78);
    torso.position.set(0, 1.06, 0);
    bodyGroup.add(torso);

    // pale chest / belly patch
    const belly = new THREE.Mesh(UNIT_SPHERE, m.belly);
    belly.scale.set(0.62 * 0.78, 0.55 * 0.78, 0.9 * 0.78);
    belly.position.set(0, 0.9, 0.42);
    bodyGroup.add(belly);

    // shoulder hump (grizzly's signature)
    const hump = new THREE.Mesh(UNIT_SPHERE, m.body);
    hump.position.set(0, 1.62, 0.38);
    bodyGroup.add(hump);

    // stubby tail
    const tail = new THREE.Mesh(UNIT_SPHERE, m.bodyDark);
    tail.scale.set(0.2, 0.19, 0.17);
    tail.position.set(0, 1.16, -1.08);
    bodyGroup.add(tail);

    // head
    const head = new THREE.Group();
    head.position.set(0, 1.56, 1.04);
    bodyGroup.add(head);

    const skull = new THREE.Mesh(UNIT_SPHERE_HI, m.body);
    skull.scale.set(0.46 * 1.02, 0.46 * 0.92, 0.46);
    head.add(skull);

    const snout = new THREE.Mesh(UNIT_SPHERE, m.muzzle);
    snout.scale.set(0.26 * 0.95, 0.26 * 0.72, 0.26 * 1.08);
    snout.position.set(0, -0.09, 0.37);
    head.add(snout);

    const nose = new THREE.Mesh(UNIT_SPHERE, m.nose);
    nose.scale.set(0.095 * 1.15, 0.095 * 0.85, 0.095 * 0.9);
    nose.position.set(0, -0.03, 0.64);
    head.add(nose);

    // lower jaw (opens on attacks)
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.19, 0.36);
    const jawMesh = new THREE.Mesh(UNIT_SPHERE, m.muzzle);
    jawMesh.scale.set(0.17 * 0.85, 0.17 * 0.42, 0.17 * 1.05);
    jawMesh.position.set(0, -0.03, 0.1);
    jaw.add(jawMesh);
    head.add(jaw);

    // ears
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(UNIT_SPHERE, m.body);
      ear.scale.set(0.17, 0.17, 0.17 * 0.62);
      ear.position.set(s * 0.34, 0.34, -0.02);
      head.add(ear);
      const inner = new THREE.Mesh(UNIT_SPHERE, m.earInner);
      inner.scale.set(0.1, 0.1, 0.1 * 0.45);
      inner.position.set(s * 0.34, 0.35, 0.085);
      head.add(inner);

      // eye socket + glowing iris
      const socket = new THREE.Mesh(UNIT_SPHERE, m.nose);
      socket.scale.set(0.075, 0.075, 0.06);
      socket.position.set(s * 0.225, 0.08, 0.365);
      head.add(socket);
      const iris = new THREE.Mesh(UNIT_SPHERE, m.eye);
      iris.scale.setScalar(0.03);
      iris.position.set(s * 0.23, 0.09, 0.432);
      head.add(iris);

      // brow ridge for a permanent determined scowl
      const brow = new THREE.Mesh(UNIT_SPHERE, m.bodyDark);
      brow.scale.set(0.11 * 1.25, 0.11 * 0.28, 0.11 * 0.5);
      brow.position.set(s * 0.22, 0.205, 0.37);
      brow.rotation.z = -s * 0.28;
      head.add(brow);
    }

    // little fur tuft
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 5), m.body);
    tuft.position.set(0, 0.48, 0.02);
    tuft.rotation.x = -0.25;
    head.add(tuft);

    // legs
    const legDefs = [
      { x: -0.47, z: 0.66, front: true },
      { x: 0.47, z: 0.66, front: true },
      { x: -0.47, z: -0.68, front: false },
      { x: 0.47, z: -0.68, front: false },
    ];
    const legs = [];
    for (const def of legDefs) {
      const leg = new THREE.Group();
      leg.position.set(def.x, 0.86, def.z);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.195, 0.58, 7), m.body);
      upper.position.y = -0.27;
      leg.add(upper);

      const paw = new THREE.Mesh(UNIT_SPHERE, m.bodyDark);
      paw.scale.set(1.02 * 0.23, 0.78 * 0.23, 1.26 * 0.23);
      paw.position.set(0, -0.63, 0.07);
      leg.add(paw);

      if (def.front) {
        for (const cx of [-0.11, 0, 0.11]) {
          const claw = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 4), m.claw);
          claw.position.set(cx, -0.69, 0.32);
          claw.rotation.x = 1.25;
          leg.add(claw);
        }
      }
      this.group.add(leg);
      legs.push({ group: leg, upper, paw, front: def.front });
    }

    addShadow(this.group);

    this.parts = { bodyGroup, torso, belly, hump, tail, head, jaw, legs };
    this.form = FORMS.grizzly;
    this.shape = formShape(FORMS.grizzly);
    this.fromShape = { ...this.shape };
    this.toShape = { ...this.shape };
    this.colors = formColors(FORMS.grizzly);
    this.fromColors = this.colors;
    this.toColors = this.colors;
    this.morphing = false;
    this.morphT = 1;
    this.morphDur = 0.5;
    this.morphSquash = 0;
    this.morphGlow = 0;
    this.hurtFlash = 0;
    this.glowColor = new THREE.Color(FORMS.grizzly.glow);
    this.phase = 0;
    this.tmpColor = new THREE.Color();

    this._applyColors(this.colors);
    this._applyShape(this.shape);
  }

  _applyColors(c) {
    this.mats.body.color.copy(c.body);
    this.mats.bodyDark.color.copy(c.bodyDark);
    this.mats.belly.color.copy(c.belly);
    this.mats.muzzle.color.copy(c.muzzle);
    this.mats.earInner.color.copy(c.earInner);
    this.mats.eye.color.copy(c.eye);
  }

  _applyShape(shape) {
    const p = this.parts;
    p.hump.scale.set(0.95, 0.78 * Math.max(0.06, shape.hump), 0.95);
    for (const leg of p.legs) {
      leg.upper.scale.set(shape.legThick, 1, shape.legThick);
      leg.paw.scale.set(1.02 * 0.23 * shape.legThick, 0.78 * 0.23, 1.26 * 0.23 * shape.legThick);
    }
  }

  setForm(form) {
    this.form = form;
    this.colors = formColors(form);
    this.shape = formShape(form);
    this._applyColors(this.colors);
    this._applyShape(this.shape);
    this.group.scale.setScalar(this.shape.scale);
    this.morphing = false;
    this.morphT = 1;
    this.morphSquash = 0;
    this.morphGlow = 0;
  }

  morphTo(form) {
    this.fromColors = {
      body: this.mats.body.color.clone(),
      bodyDark: this.mats.bodyDark.color.clone(),
      belly: this.mats.belly.color.clone(),
      muzzle: this.mats.muzzle.color.clone(),
      earInner: this.mats.earInner.color.clone(),
      eye: this.mats.eye.color.clone(),
    };
    this.toColors = formColors(form);
    this.fromShape = { ...this.shape };
    this.toShape = formShape(form);
    this.colors = formColors(form);
    this.form = form;
    this.morphT = 0;
    this.morphDur = form.morphDuration;
    this.morphing = true;
    this.glowColor.set(form.glow);
  }

  flashHurt() {
    this.hurtFlash = 1;
  }

  update(dt, time, anim = {}) {
    const {
      moving = false,
      speedNorm = 0,
      attackP = -1,
      channeling = false,
      dashing = false,
    } = anim;

    const p = this.parts;

    // ---- coat morphing
    if (this.morphing) {
      this.morphT = Math.min(1, this.morphT + dt / this.morphDur);
      const e = easeInOutQuad(this.morphT);
      this.mats.body.color.lerpColors(this.fromColors.body, this.toColors.body, e);
      this.mats.bodyDark.color.lerpColors(this.fromColors.bodyDark, this.toColors.bodyDark, e);
      this.mats.belly.color.lerpColors(this.fromColors.belly, this.toColors.belly, e);
      this.mats.muzzle.color.lerpColors(this.fromColors.muzzle, this.toColors.muzzle, e);
      this.mats.earInner.color.lerpColors(this.fromColors.earInner, this.toColors.earInner, e);
      this.mats.eye.color.lerpColors(this.fromColors.eye, this.toColors.eye, e);
      this.shape.scale = lerp(this.fromShape.scale, this.toShape.scale, e);
      this.shape.hump = lerp(this.fromShape.hump, this.toShape.hump, e);
      this.shape.legThick = lerp(this.fromShape.legThick, this.toShape.legThick, e);
      this._applyShape(this.shape);
      this.morphSquash = Math.sin(Math.PI * this.morphT);
      this.morphGlow = this.morphSquash;
      if (this.morphT >= 1) {
        this.morphing = false;
        this.morphSquash = 0;
        this.morphGlow = 0;
      }
    } else {
      this.morphSquash = 0;
      this.morphGlow = 0;
    }

    // ---- emissive glow: morph flash or hurt flash
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3.5);
    let emissiveIntensity = 0;
    if (this.hurtFlash > 0.01) {
      this.tmpColor.set(0xff3a25);
      emissiveIntensity = this.hurtFlash * 0.8;
    } else if (this.morphGlow > 0.01) {
      this.tmpColor.copy(this.glowColor);
      emissiveIntensity = this.morphGlow * 0.85;
    }
    for (const key of ['body', 'bodyDark', 'belly', 'muzzle', 'earInner']) {
      const mat = this.mats[key];
      if (emissiveIntensity > 0.01) {
        mat.emissive.copy(this.tmpColor);
        mat.emissiveIntensity = emissiveIntensity;
      } else {
        mat.emissiveIntensity = 0;
      }
    }

    // ---- root scale (coat size + morph squash + dash stretch)
    const sh = this.shape;
    let sx = sh.scale * (1 - 0.16 * this.morphSquash);
    let sy = sh.scale * (1 + 0.13 * this.morphSquash);
    let sz = sh.scale * (1 - 0.16 * this.morphSquash);
    if (dashing) {
      sx *= 0.93;
      sy *= 0.93;
      sz *= 1.17;
    }
    this.group.scale.set(sx, sy, sz);

    // ---- gait / idle animation
    if (moving) this.phase += dt * (5.4 + speedNorm * 9.5);
    const bob = moving ? Math.sin(this.phase * 2) * 0.05 : Math.sin(time * 1.6) * 0.018;
    let rotX = moving ? 0.025 + Math.sin(this.phase * 2) * 0.012 : 0;
    let rotZ = moving ? Math.sin(this.phase) * 0.035 : 0;
    let posZ = 0;
    let posY = bob;
    let headX = Math.sin(time * 1.3) * 0.03;
    let headY = Math.sin(time * 0.7) * 0.08;
    let jawTarget = 0;

    const legTargets = moving
      ? [Math.sin(this.phase) * 0.58, -Math.sin(this.phase) * 0.58, -Math.sin(this.phase) * 0.58, Math.sin(this.phase) * 0.58]
      : [0, 0, 0, 0];

    if (attackP >= 0) {
      const sw = Math.sin(clamp(attackP, 0, 1) * Math.PI);
      posZ += sw * 0.42;
      rotX += sw * 0.1;
      legTargets[1] += -1.35 * sw;
      legTargets[0] += -0.55 * sw;
      legTargets[2] += 0.25 * sw;
      headX += 0.22 * sw;
      jawTarget = 0.38 * sw;
    }

    if (channeling) {
      rotX += 0.12;
      headX += 0.32;
      posY -= 0.05;
      rotZ += Math.sin(time * 3) * 0.015;
    }

    if (dashing) {
      rotX += 0.24;
      posZ += 0.05;
    }

    p.bodyGroup.position.set(0, posY, posZ);
    p.bodyGroup.rotation.x = damp(p.bodyGroup.rotation.x, rotX, 16, dt);
    p.bodyGroup.rotation.z = damp(p.bodyGroup.rotation.z, rotZ, 14, dt);

    p.head.rotation.x = damp(p.head.rotation.x, headX, 10, dt);
    p.head.rotation.y = damp(p.head.rotation.y, headY, 6, dt);
    p.jaw.rotation.x = damp(p.jaw.rotation.x, jawTarget, 22, dt);

    for (let i = 0; i < p.legs.length; i++) {
      const leg = p.legs[i];
      leg.group.rotation.x = damp(leg.group.rotation.x, legTargets[i], 18, dt);
    }

    p.tail.rotation.y = Math.sin(time * 2.1 + this.phase * 0.4) * 0.22;
  }
}

// ===========================================================================
// QUADRUPEDS — wolf, boar, elk, rabbit (+ infected variants)
// ===========================================================================

const INFECTED_COLORS = {
  wolf: { body: 0x56604f, dark: 0x383f35, belly: 0x707960, leg: 0x454d3e, eye: 0xff5b3d },
  boar: { body: 0x4d4636, dark: 0x2f2b20, belly: 0x5f5945, leg: 0x3a3529, eye: 0xff7442 },
  elk: { body: 0x5a5746, dark: 0x37342b, belly: 0x6d6954, leg: 0x47443a, eye: 0xff4f35 },
  rabbit: { body: 0x5f6453, dark: 0x404539, belly: 0x747963, leg: 0x474c3e, eye: 0xff4a36 },
};

const QUAD_SPECS = {
  wolf: {
    colors: { body: 0x7b8494, dark: 0x4f5765, belly: 0xb9c1cc, leg: 0x626b79 },
    body: { rx: 0.36, ry: 0.42, rz: 0.82, y: 0.9 },
    legs: { topY: 0.72, len: 0.68, rad: 0.095, x: 0.24, z: 0.48 },
    head: { y: 1.16, z: 0.86, r: 0.29, sx: 1.0, sy: 0.95, sz: 1.02 },
    snout: { r: 0.14, sx: 0.9, sy: 0.75, sz: 1.75, y: -0.07, z: 0.28 },
    eyeSize: 0.048,
    height: 1.55,
  },
  boar: {
    colors: { body: 0xa9764b, dark: 0x6f4a2c, belly: 0xc7986a, leg: 0x5a3c24 },
    body: { rx: 0.47, ry: 0.43, rz: 0.68, y: 0.72 },
    legs: { topY: 0.5, len: 0.47, rad: 0.115, x: 0.27, z: 0.4 },
    head: { y: 0.72, z: 0.79, r: 0.3, sx: 1.05, sy: 0.92, sz: 0.95 },
    snout: { r: 0.16, sx: 1.0, sy: 0.75, sz: 0.95, y: -0.09, z: 0.3 },
    eyeSize: 0.052,
    height: 1.2,
  },
  elk: {
    colors: { body: 0xb98b58, dark: 0x6e5233, belly: 0xdfc193, leg: 0x7c5d3c, antler: 0xdcc7a2 },
    body: { rx: 0.48, ry: 0.5, rz: 0.78, y: 1.26 },
    legs: { topY: 1.0, len: 0.96, rad: 0.09, x: 0.28, z: 0.52 },
    head: { y: 1.5, z: 0.5, r: 0.26, sx: 0.92, sy: 0.95, sz: 1.05, pivotY: 1.56, pivotZ: 0.52, neckLen: 0.62 },
    snout: { r: 0.14, sx: 0.88, sy: 0.76, sz: 1.45, y: -0.05, z: 0.26 },
    eyeSize: 0.05,
    height: 2.5,
  },
  rabbit: {
    colors: { body: 0xcbb99f, dark: 0x9c8a70, belly: 0xf0e7d6, leg: 0xa8967c },
    body: { rx: 0.17, ry: 0.18, rz: 0.24, y: 0.27 },
    legs: null,
    head: { y: 0.4, z: 0.19, r: 0.125, sx: 0.95, sy: 0.95, sz: 1.0 },
    snout: { r: 0.07, sx: 0.85, sy: 0.75, sz: 1.2, y: -0.03, z: 0.1 },
    eyeSize: 0.032,
    height: 0.62,
  },
};

export function createQuadruped(species, { infected = false } = {}) {
  const spec = QUAD_SPECS[species];
  const colors = infected ? INFECTED_COLORS[species] : spec.colors;
  const bodyMat = stdMat(colors.body);
  const darkMat = stdMat(colors.dark);
  const bellyMat = stdMat(colors.belly);
  const legMat = stdMat(colors.leg);
  const noseMat = stdMat(0x17110d, { roughness: 0.4 });
  const eyeMat = new THREE.MeshBasicMaterial({
    color: infected ? colors.eye : 0x15111a,
    toneMapped: false,
  });
  const boneMat = stdMat(species === 'elk' ? (infected ? 0x7c7565 : (colors.antler || 0xdcc7a2)) : 0xe6dcc6, { roughness: 0.6 });

  const group = new THREE.Group();
  group.name = `${infected ? 'infected-' : ''}${species}`;
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // torso
  const torso = new THREE.Mesh(UNIT_SPHERE_HI, bodyMat);
  torso.scale.set(spec.body.rx, spec.body.ry, spec.body.rz);
  torso.position.set(0, spec.body.y, 0);
  bodyGroup.add(torso);

  // lighter underside
  const belly = new THREE.Mesh(UNIT_SPHERE, bellyMat);
  belly.scale.set(spec.body.rx * 0.72, spec.body.ry * 0.62, spec.body.rz * 0.82);
  belly.position.set(0, spec.body.y - spec.body.ry * 0.32, 0.02);
  bodyGroup.add(belly);

  // legs (except rabbit, which gets tiny paws)
  const legs = [];
  if (spec.legs) {
    const lg = spec.legs;
    const legPositions = [
      { x: -lg.x, z: lg.z },
      { x: lg.x, z: lg.z },
      { x: -lg.x, z: -lg.z },
      { x: lg.x, z: -lg.z },
    ];
    for (const lp of legPositions) {
      const leg = new THREE.Group();
      leg.position.set(lp.x, lg.topY, lp.z);
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(lg.rad * 0.8, lg.rad, lg.len, 6), legMat);
      upper.position.y = -lg.len / 2;
      leg.add(upper);
      const paw = new THREE.Mesh(UNIT_SPHERE, darkMat);
      paw.scale.set(lg.rad * 1.35, lg.rad * 0.85, lg.rad * 1.7);
      paw.position.set(0, -lg.len + lg.rad * 0.2, lg.rad * 0.4);
      leg.add(paw);
      group.add(leg);
      legs.push(leg);
    }
  } else {
    for (const s of [-1, 1]) {
      const paw = new THREE.Mesh(UNIT_SPHERE, darkMat);
      paw.scale.set(0.075, 0.05, 0.14);
      paw.position.set(s * 0.1, 0.06, s > 0 ? 0.15 : -0.05);
      bodyGroup.add(paw);
    }
  }

  // head (and neck for elk)
  let headPivot;
  let headParent = bodyGroup;
  if (spec.head.neckLen) {
    const neckGroup = new THREE.Group();
    neckGroup.position.set(0, spec.head.pivotY, spec.head.pivotZ);
    neckGroup.rotation.x = 0.5;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(spec.head.r * 0.58, spec.head.r * 0.72, spec.head.neckLen, 7), bodyMat);
    neck.position.y = spec.head.neckLen / 2;
    neckGroup.add(neck);
    const mane = new THREE.Mesh(UNIT_SPHERE, darkMat);
    mane.scale.set(spec.head.r * 0.5, spec.head.neckLen * 0.42, spec.head.r * 0.42);
    mane.position.set(0, spec.head.neckLen * 0.55, -spec.head.r * 0.25);
    neckGroup.add(mane);
    bodyGroup.add(neckGroup);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, spec.head.neckLen, 0);
    neckGroup.add(headGroup);
    headPivot = neckGroup;
    headParent = headGroup;

    const skull = new THREE.Mesh(UNIT_SPHERE_HI, bodyMat);
    skull.scale.set(spec.head.r * spec.head.sx, spec.head.r * spec.head.sy, spec.head.r * spec.head.sz);
    headGroup.add(skull);

    const snout = new THREE.Mesh(UNIT_SPHERE, bellyMat);
    snout.scale.set(spec.snout.r * spec.snout.sx, spec.snout.r * spec.snout.sy, spec.snout.r * spec.snout.sz);
    snout.position.set(0, spec.snout.y, spec.snout.z);
    headGroup.add(snout);

    const nose = new THREE.Mesh(UNIT_SPHERE, noseMat);
    nose.scale.setScalar(spec.snout.r * 0.32);
    nose.position.set(0, spec.snout.y + 0.01, spec.snout.z + spec.snout.r * spec.snout.sz * 0.85);
    headGroup.add(nose);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(UNIT_SPHERE, eyeMat);
      eye.scale.setScalar(spec.eyeSize * (infected ? 1.35 : 1));
      eye.position.set(s * spec.head.r * 0.56, spec.head.r * 0.18, spec.head.r * spec.head.sz * 0.78);
      headGroup.add(eye);

      // ear
      const ear = new THREE.Mesh(UNIT_SPHERE, darkMat);
      ear.scale.set(spec.head.r * 0.28, spec.head.r * 0.6, spec.head.r * 0.16);
      ear.position.set(s * spec.head.r * 0.82, spec.head.r * 0.35, -spec.head.r * 0.05);
      ear.rotation.z = -s * 0.9;
      headGroup.add(ear);
    }

    // antlers
    for (const s of [-1, 1]) {
      const antler = new THREE.Group();
      antler.position.set(s * 0.09, spec.head.r * 0.72, -0.03);
      antler.rotation.z = -s * 0.52;
      antler.rotation.x = -0.12;
      const beamGeo = new THREE.CylinderGeometry(0.026, 0.036, 0.62, 5).translate(0, 0.31, 0);
      antler.add(new THREE.Mesh(beamGeo, boneMat));
      const tineGeo = new THREE.CylinderGeometry(0.018, 0.028, 0.3, 5).translate(0, 0.15, 0);
      const t1 = new THREE.Mesh(tineGeo, boneMat);
      t1.position.set(0, 0.2, 0);
      t1.rotation.z = s * 1.05;
      t1.rotation.x = -0.2;
      antler.add(t1);
      const t2 = new THREE.Mesh(tineGeo, boneMat);
      t2.position.set(0, 0.38, 0);
      t2.rotation.z = s * 0.85;
      t2.rotation.x = -0.35;
      t2.scale.setScalar(0.85);
      antler.add(t2);
      const t3 = new THREE.Mesh(tineGeo, boneMat);
      t3.position.set(0, 0.46, 0.02);
      t3.rotation.x = -0.95;
      t3.scale.setScalar(0.6);
      antler.add(t3);
      headGroup.add(antler);
    }
  } else {
    const headGroup = new THREE.Group();
    headGroup.position.set(0, spec.head.y, spec.head.z);
    bodyGroup.add(headGroup);
    headPivot = headGroup;
    headParent = headGroup;

    const skull = new THREE.Mesh(UNIT_SPHERE_HI, bodyMat);
    skull.scale.set(spec.head.r * spec.head.sx, spec.head.r * spec.head.sy, spec.head.r * spec.head.sz);
    headGroup.add(skull);

    const snout = new THREE.Mesh(UNIT_SPHERE, species === 'boar' ? darkMat : bellyMat);
    snout.scale.set(spec.snout.r * spec.snout.sx, spec.snout.r * spec.snout.sy, spec.snout.r * spec.snout.sz);
    snout.position.set(0, spec.snout.y, spec.snout.z);
    headGroup.add(snout);

    const nose = new THREE.Mesh(UNIT_SPHERE, noseMat);
    nose.scale.setScalar(spec.snout.r * 0.32);
    nose.position.set(0, spec.snout.y + 0.01, spec.snout.z + spec.snout.r * spec.snout.sz * 0.85);
    headGroup.add(nose);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(UNIT_SPHERE, eyeMat);
      eye.scale.setScalar(spec.eyeSize * (infected ? 1.35 : 1));
      eye.position.set(s * spec.head.r * 0.55, spec.head.r * 0.18, spec.head.r * spec.head.sz * 0.78);
      headGroup.add(eye);

      if (species === 'wolf') {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(spec.head.r * 0.34, spec.head.r * 1.05, 4), darkMat);
        ear.position.set(s * spec.head.r * 0.58, spec.head.r * 0.95, -0.02);
        ear.rotation.z = -s * 0.22;
        ear.rotation.x = -0.1;
        headGroup.add(ear);
      } else if (species === 'boar') {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(spec.head.r * 0.36, spec.head.r * 0.75, 4), darkMat);
        ear.position.set(s * spec.head.r * 0.68, spec.head.r * 0.78, -0.04);
        ear.rotation.z = -s * 0.55;
        ear.rotation.x = -0.45;
        headGroup.add(ear);

        // tusks
        const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.22, 5), boneMat);
        tusk.position.set(s * 0.125, -0.12, 0.4);
        tusk.rotation.x = -0.55;
        tusk.rotation.z = -s * 0.35;
        headGroup.add(tusk);
      } else if (species === 'rabbit') {
        // long ears
        const ear = new THREE.Mesh(UNIT_SPHERE, bodyMat);
        ear.scale.set(0.048, 0.18, 0.032);
        ear.position.set(s * 0.06, 0.56, 0.08);
        ear.rotation.x = -0.25;
        ear.rotation.z = -s * 0.14;
        headGroup.add(ear);
        const inner = new THREE.Mesh(UNIT_SPHERE, bellyMat);
        inner.scale.set(0.024, 0.13, 0.02);
        inner.position.set(s * 0.06, 0.555, 0.105);
        inner.rotation.x = -0.25;
        inner.rotation.z = -s * 0.14;
        headGroup.add(inner);
      }
    }

    if (species === 'wolf') {
      // cheek fluff
      for (const s of [-1, 1]) {
        const cheek = new THREE.Mesh(UNIT_SPHERE, bellyMat);
        cheek.scale.set(0.12, 0.16, 0.1);
        cheek.position.set(s * 0.21, -0.08, 0.13);
        headGroup.add(cheek);
      }
    }
  }

  // tails
  if (species === 'wolf') {
    const tail = new THREE.Mesh(UNIT_SPHERE, darkMat);
    tail.scale.set(0.14, 0.44, 0.13);
    tail.position.set(0, 1.02, -0.9);
    tail.rotation.x = -1.05;
    bodyGroup.add(tail);
  } else if (species === 'elk') {
    const tail = new THREE.Mesh(UNIT_SPHERE, bellyMat);
    tail.scale.set(0.085, 0.16, 0.075);
    tail.position.set(0, 1.42, -0.79);
    tail.rotation.x = 0.45;
    bodyGroup.add(tail);
  } else if (species === 'boar') {
    const tail = new THREE.Mesh(UNIT_SPHERE, darkMat);
    tail.scale.setScalar(0.065);
    tail.position.set(0, 0.86, -0.68);
    bodyGroup.add(tail);

    // bristly ridge along the spine
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.17, 4), darkMat);
      spike.position.set(0, 1.1 - Math.abs(i - 2) * 0.025, -0.34 + i * 0.16);
      spike.rotation.x = -0.25;
      bodyGroup.add(spike);
    }
  } else if (species === 'rabbit') {
    const tail = new THREE.Mesh(UNIT_SPHERE, bellyMat);
    tail.scale.setScalar(0.08);
    tail.position.set(0, 0.3, -0.25);
    bodyGroup.add(tail);
  }

  // infected boils / glowing growths
  if (infected) {
    const pusMat = new THREE.MeshBasicMaterial({ color: species === 'rabbit' ? 0xff6a4a : 0xcf6dff, toneMapped: false });
    const spots = [
      [-0.14, 0.8, 0.1], [0.16, 0.82, -0.14], [0.02, 0.86, 0.24],
    ];
    for (const sp of spots) {
      const pus = new THREE.Mesh(UNIT_SPHERE, pusMat);
      const s = 0.055 + Math.random() * 0.035;
      pus.scale.setScalar(s);
      pus.position.set(sp[0] * spec.body.rx * 2.2, spec.body.y + spec.body.ry * 0.72 + sp[1] * 0.12, sp[2] * spec.body.rz * 2);
      bodyGroup.add(pus);
    }
  }

  addShadow(group);

  let phase = 0;
  const baseHeadX = species === 'elk' ? 0.05 : 0;

  const model = {
    group,
    height: spec.height,
    update(dt, time, anim = {}) {
      const { moving = false, attackP = -1 } = anim;
      if (species === 'rabbit') {
        if (moving) phase += dt * 14;
        const hop = moving ? Math.abs(Math.sin(phase)) * 0.17 : 0;
        bodyGroup.position.y = hop;
        bodyGroup.rotation.x = moving ? Math.sin(phase * 2) * 0.06 : 0;
        if (attackP >= 0) {
          const sw = Math.sin(clamp(attackP, 0, 1) * Math.PI);
          bodyGroup.position.z = sw * 0.16;
          headPivot.rotation.x = sw * 0.3;
        } else {
          bodyGroup.position.z = 0;
          headPivot.rotation.x = damp(headPivot.rotation.x, 0, 12, dt);
        }
        return;
      }

      if (moving) phase += dt * (species === 'elk' ? 6.4 : species === 'boar' ? 7.6 : 9.2);
      const bob = moving ? Math.sin(phase * 2) * 0.025 : Math.sin(time * 1.5) * 0.012;
      bodyGroup.position.y = damp(bodyGroup.position.y, bob, 12, dt);
      bodyGroup.rotation.z = moving ? Math.sin(phase) * 0.028 : 0;
      bodyGroup.rotation.x = moving ? Math.sin(phase * 2) * 0.018 : 0;

      for (let i = 0; i < legs.length; i++) {
        const sign = i === 0 || i === 3 ? 1 : -1;
        const target = moving ? Math.sin(phase) * 0.52 * sign : 0;
        legs[i].rotation.x = damp(legs[i].rotation.x, target, 14, dt);
      }

      headPivot.rotation.x = damp(
        headPivot.rotation.x,
        baseHeadX + Math.sin(time * 1.3 + phase * 0.15) * 0.035,
        8,
        dt,
      );
      headPivot.rotation.y = Math.sin(time * 0.65 + (species === 'wolf' ? 1 : 2)) * 0.07;

      if (attackP >= 0) {
        const sw = Math.sin(clamp(attackP, 0, 1) * Math.PI);
        bodyGroup.position.z = sw * 0.28;
        headPivot.rotation.x += sw * 0.32;
      } else {
        bodyGroup.position.z = damp(bodyGroup.position.z, 0, 20, dt);
      }
    },
  };
  return model;
}

// ===========================================================================
// HUMANOID ZOMBIES — walkers, runners, brutes
// ===========================================================================

const HUMANOID_PALETTES = {
  walker: { skin: 0x62795a, skinDark: 0x485c42, cloth: 0x4a3d34, pants: 0x333a39, eye: 0xffd34a, scale: 1.0, lean: 0.14, bulk: 1.0 },
  runner: { skin: 0x7c6656, skinDark: 0x5d4a3d, cloth: 0x5a2c28, pants: 0x2b2b30, eye: 0xff7043, scale: 0.92, lean: 0.28, bulk: 0.82 },
  brute: { skin: 0x57516d, skinDark: 0x403b52, cloth: 0x382b46, pants: 0x272331, eye: 0xff3b2f, scale: 1.42, lean: 0.16, bulk: 1.36 },
};

export function createHumanoidZombie(kind) {
  const pal = HUMANOID_PALETTES[kind] || HUMANOID_PALETTES.walker;
  const skinMat = stdMat(pal.skin);
  const skinDarkMat = stdMat(pal.skinDark);
  const clothMat = stdMat(pal.cloth);
  const pantsMat = stdMat(pal.pants);
  const eyeMat = new THREE.MeshBasicMaterial({ color: pal.eye, toneMapped: false });
  const mouthMat = stdMat(0x1b1113);
  const boneMat = stdMat(0xd9cfb4, { roughness: 0.6 });

  const group = new THREE.Group();
  group.name = `zombie-${kind}`;

  const bulk = pal.bulk;

  // legs
  const legGroups = [];
  for (const s of [-1, 1]) {
    const leg = new THREE.Group();
    leg.position.set(s * 0.2, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.11, 0.74, 6), pantsMat);
    thigh.position.y = -0.37;
    leg.add(thigh);
    const foot = new THREE.Mesh(UNIT_SPHERE, skinDarkMat);
    foot.scale.set(0.15, 0.075, 0.22);
    foot.position.set(0, -0.78, 0.06);
    leg.add(foot);
    group.add(leg);
    legGroups.push(leg);
  }

  // torso group
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.22, 0);
  group.add(torsoGroup);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.5, 4, 8), clothMat);
  torso.scale.set(1.05 * bulk, 1, 0.82 * bulk);
  torsoGroup.add(torso);

  // torn tunic skirt
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.3 * bulk, 0.4 * bulk, 0.32, 7), clothMat);
  skirt.position.y = -0.46;
  torsoGroup.add(skirt);

  // exposed chest rip
  const rip = new THREE.Mesh(UNIT_SPHERE, skinDarkMat);
  rip.scale.set(0.2 * bulk, 0.22, 0.1);
  rip.position.set(0.03, 0.06, 0.22 * bulk);
  torsoGroup.add(rip);

  // shoulders
  for (const s of [-1, 1]) {
    const shoulder = new THREE.Mesh(UNIT_SPHERE, clothMat);
    shoulder.scale.setScalar(0.17 * bulk);
    shoulder.position.set(s * 0.34 * bulk, 0.34, 0);
    torsoGroup.add(shoulder);
  }

  // head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.66, 0.08);
  torsoGroup.add(headGroup);
  const skull = new THREE.Mesh(UNIT_SPHERE_HI, skinMat);
  skull.scale.set(0.26, 0.27, 0.245);
  headGroup.add(skull);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(UNIT_SPHERE, eyeMat);
    eye.scale.setScalar(pal.scale === 1.42 ? 0.062 : 0.05);
    eye.position.set(s * 0.1, 0.055, 0.215);
    headGroup.add(eye);
  }
  const mouth = new THREE.Mesh(UNIT_SPHERE, mouthMat);
  mouth.scale.set(0.09, 0.05, 0.045);
  mouth.position.set(0, -0.09, 0.22);
  headGroup.add(mouth);

  // arms raised forward
  const armGroups = [];
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(s * 0.38 * bulk, 0.26, 0.04);
    arm.rotation.x = -1.2;
    arm.rotation.z = -s * 0.1;

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * bulk, 0.09 * bulk, 0.28, 6), clothMat);
    sleeve.position.y = -0.12;
    arm.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.075 * bulk, 0.065 * bulk, 0.42, 6), skinMat);
    forearm.position.y = -0.44;
    arm.add(forearm);

    const hand = new THREE.Mesh(UNIT_SPHERE, skinDarkMat);
    hand.scale.set(0.1 * bulk, 0.09 * bulk, 0.13 * bulk);
    hand.position.y = -0.68;
    arm.add(hand);

    torsoGroup.add(arm);
    armGroups.push(arm);
  }

  // brute bone spikes
  if (kind === 'brute') {
    for (const [x, y, z, rz] of [[-0.36, 0.5, -0.1, 0.5], [0.36, 0.5, -0.1, -0.5], [0, 0.34, -0.3, 0]]) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.26, 5), boneMat);
      spike.position.set(x, y, z);
      spike.rotation.z = rz;
      spike.rotation.x = z < 0 ? 0.5 : 0;
      torsoGroup.add(spike);
    }
  }

  addShadow(group);
  group.scale.setScalar(pal.scale);

  let phase = Math.random() * Math.PI * 2;
  const baseArmX = -1.2;

  return {
    group,
    height: 2.0 * pal.scale,
    update(dt, time, anim = {}) {
      const { moving = false, attackP = -1 } = anim;
      if (moving) phase += dt * (kind === 'runner' ? 11 : kind === 'brute' ? 5.2 : 6.4);

      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const target = moving ? Math.sin(phase) * 0.55 * s : 0;
        legGroups[i].rotation.x = damp(legGroups[i].rotation.x, target, 13, dt);
      }

      torsoGroup.rotation.x = damp(
        torsoGroup.rotation.x,
        pal.lean + (moving ? Math.sin(phase * 2 + 0.5) * 0.04 : 0),
        10,
        dt,
      );
      torsoGroup.rotation.z = moving ? Math.sin(phase) * 0.06 : Math.sin(time * 1.1) * 0.018;
      torsoGroup.position.y = 1.22 + (moving ? Math.abs(Math.sin(phase)) * 0.035 : Math.sin(time * 1.5) * 0.012);
      torsoGroup.position.z = 0;

      for (let i = 0; i < 2; i++) {
        const s = i === 0 ? -1 : 1;
        const arm = armGroups[i];
        const swing = Math.sin(time * 2.1 + phase * 0.7 + s) * 0.11;
        let target = baseArmX + swing;
        let rz = -s * 0.1;
        if (attackP >= 0) {
          const sw = Math.sin(clamp(attackP, 0, 1) * Math.PI);
          target += sw * 0.5;
          rz += s * 0.25 * sw;
        }
        arm.rotation.x = damp(arm.rotation.x, target, 12, dt);
        arm.rotation.z = damp(arm.rotation.z, rz, 10, dt);
      }

      headGroup.rotation.x = -pal.lean * 0.35 + Math.sin(time * 1.7 + phase * 0.1) * 0.06;
      headGroup.rotation.z = Math.sin(time * 1.1 + phase * 0.5) * 0.09;

      if (attackP >= 0) {
        const sw = Math.sin(clamp(attackP, 0, 1) * Math.PI);
        torsoGroup.position.z = sw * 0.24;
        torsoGroup.rotation.x += sw * 0.12;
        headGroup.rotation.x += sw * 0.2;
      }
    },
  };
}

// ===========================================================================
// BIRDS
// ===========================================================================

const BIRD_PALETTES = [
  { body: 0x6b7a8a, belly: 0xd98a55 },
  { body: 0x8a6b52, belly: 0xe0b68a },
  { body: 0x4f5d6e, belly: 0xc7d4e2 },
];

export function createBird() {
  const pal = BIRD_PALETTES[Math.floor(Math.random() * BIRD_PALETTES.length)];
  const bodyMat = stdMat(pal.body);
  const bellyMat = stdMat(pal.belly);
  const wingMat = stdMat(new THREE.Color(pal.body).multiplyScalar(0.75));
  const beakMat = stdMat(0xd9a24e);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x141018 });

  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const body = new THREE.Mesh(UNIT_SPHERE, bodyMat);
  body.scale.set(0.115, 0.1, 0.17);
  bodyGroup.add(body);

  const belly = new THREE.Mesh(UNIT_SPHERE, bellyMat);
  belly.scale.set(0.085, 0.07, 0.12);
  belly.position.set(0, -0.035, 0.03);
  bodyGroup.add(belly);

  const head = new THREE.Mesh(UNIT_SPHERE, bodyMat);
  head.scale.setScalar(0.075);
  head.position.set(0, 0.065, 0.145);
  bodyGroup.add(head);

  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 4), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, 0.055, 0.24);
  bodyGroup.add(beak);

  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(UNIT_SPHERE, eyeMat);
    eye.scale.setScalar(0.016);
    eye.position.set(s * 0.045, 0.085, 0.19);
    bodyGroup.add(eye);
  }

  // tail
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 4), wingMat);
  tail.rotation.x = -Math.PI / 2 - 0.25;
  tail.position.set(0, 0.02, -0.2);
  bodyGroup.add(tail);

  // wings
  const wings = [];
  for (const s of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(s * 0.07, 0.02, 0.01);
    const feather = new THREE.Mesh(UNIT_SPHERE, wingMat);
    feather.scale.set(0.2, 0.016, 0.115);
    feather.position.x = s * 0.17;
    wing.add(feather);
    group.add(wing);
    wings.push(wing);
  }

  addShadow(group);
  const seed = Math.random() * Math.PI * 2;

  return {
    group,
    height: 0.35,
    update(dt, time, anim = {}) {
      const flap = Math.sin(time * 15 + seed);
      const lifting = anim.moving ? 1 : 0.35;
      wings[0].rotation.z = (0.15 + flap * 0.8) * lifting;
      wings[1].rotation.z = -(0.15 + flap * 0.8) * lifting;
      bodyGroup.position.y = Math.sin(time * 2.2 + seed) * 0.04;
    },
  };
}

// ===========================================================================
// Billboards: floating health bars and text labels
// ===========================================================================

export function makeBar({ width = 1.25, height = 0.11, color = 0x7fd16b } = {}) {
  const group = new THREE.Group();
  const bgMat = new THREE.MeshBasicMaterial({
    color: 0x05090a, transparent: true, opacity: 0.78, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.07, height + 0.07), bgMat);
  bg.renderOrder = 48;
  group.add(bg);

  const fillGeo = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
  const fillMat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity: 1, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const fill = new THREE.Mesh(fillGeo, fillMat);
  fill.scale.set(width, height, 1);
  fill.position.set(-width / 2, 0, 0.002);
  fill.renderOrder = 49;
  group.add(fill);

  return {
    group,
    width,
    height,
    setFraction(f) {
      const frac = clamp(f, 0, 1);
      fill.scale.x = Math.max(0.0001, width * frac);
      fill.visible = frac > 0.002;
    },
    setColor(c) {
      fillMat.color.set(c);
    },
    dispose() {
      bg.geometry.dispose();
      bgMat.dispose();
      fillGeo.dispose();
      fillMat.dispose();
    },
  };
}

export function makeLabel(text, { color = '#f4ead8', bg = 'rgba(7,12,14,0.78)', fontSize = 40, height = 0.46 } = {}) {
  const canvas = document.createElement('canvas');
  let ctx = canvas.getContext('2d');
  const font = `700 ${fontSize}px "Segoe UI", system-ui, sans-serif`;
  ctx.font = font;
  const textW = Math.ceil(ctx.measureText(text).width);
  const padX = 30;
  canvas.width = textW + padX * 2;
  canvas.height = fontSize + 30;
  ctx = canvas.getContext('2d');
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = bg;
  if (ctx.roundRect) {
    ctx.beginPath();
    ctx.roundRect(3, 3, canvas.width - 6, canvas.height - 6, 20);
    ctx.fill();
  } else {
    ctx.fillRect(3, 3, canvas.width - 6, canvas.height - 6);
  }
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.renderOrder = 60;
  const aspect = canvas.width / canvas.height;
  sprite.scale.set(height * aspect, height, 1);
  sprite.center.set(0.5, 0);
  return sprite;
}

export function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.isMesh && o.geometry && !o.geometry.userData.shared) {
      o.geometry.dispose?.();
    }
    if (o.isSprite || o.isMesh) {
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map && m.map.isCanvasTexture) m.map.dispose();
        m.dispose?.();
      }
    }
  });
}
