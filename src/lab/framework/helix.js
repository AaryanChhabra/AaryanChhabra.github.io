// Round 3: shared DNA helix geometry and the hero pose. Each mock draws the
// helix in its own style but uses the same geometry, so every helix is
// right-handed, 10.5 base pairs per turn, with the second backbone offset to
// give a minor and a major groove, and unwinds into the story strand.
import * as THREE from 'three';
import { NB, STRAND_X0, STRAND_STEP } from './story.js';

export const NBP = NB;
export const TWIST = (2 * Math.PI) / 10.5;
export const GROOVE = 2.35; // angular offset of the second backbone
export const RADIUS = 0.09;
export const WORLD_CENTER = new THREE.Vector3(0, 0.2, 0);

// Base-pair classes (0 = A–T / T–A, 1 = G–C / C–G), fixed pseudo-random.
export const PAIR_CLASS = Array.from({ length: NBP }, (_, i) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x) > 0.5 ? 1 : 0;
});

/**
 * Backbone points of base pair i, in the helix's local frame (axis = x).
 * unwind 0 = double helix, 1 = strand A lies straight on y = 0 (the story
 * strand) and strand B has dropped away.
 * Writes into a = [x,y,z], b = [x,y,z]; returns strand B's opacity.
 */
export function pairPoints(i, unwind, a, b, time = 0) {
  const x = STRAND_X0 + i * STRAND_STEP;
  const th = i * TWIST * (1 - unwind) + time;
  const u = unwind * unwind * (3 - 2 * unwind);
  a[0] = x;
  a[1] = (1 - u) * RADIUS * Math.cos(th);
  a[2] = (1 - u) * RADIUS * Math.sin(th);
  b[0] = x;
  b[1] = (1 - u) * RADIUS * Math.cos(th + GROOVE) - u * 0.3;
  b[2] = (1 - u) * RADIUS * Math.sin(th + GROOVE);
  return 1 - u;
}

// Hero pose: the helix stands nearly vertical, big, leaning toward the cursor
// and spun by dragging; it settles horizontally (identity) for the story.
export function createPose() {
  const pose = { spin: 0, spinVel: 0, tilt: 0, leanX: 0, leanY: 0, leanTX: 0, leanTY: 0, dragging: false };
  const qHero = new THREE.Quaternion();
  const qSpin = new THREE.Quaternion();
  const xAxis = new THREE.Vector3(1, 0, 0);
  const euler = new THREE.Euler();
  const ID = new THREE.Quaternion();

  pose.apply = (group, heroT, dt, { autoSpin = true, heroScale = 2.3, roll = -1.2 } = {}) => {
    if (!pose.dragging && autoSpin) pose.spin += dt * 0.28;
    pose.spin += pose.spinVel;
    pose.spinVel *= 0.92;
    pose.leanX += (pose.leanTX - pose.leanX) * 0.08;
    pose.leanY += (pose.leanTY - pose.leanY) * 0.08;
    euler.set(pose.tilt + pose.leanY * 0.25, pose.leanX * 0.35, roll);
    qHero.setFromEuler(euler);
    qSpin.setFromAxisAngle(xAxis, pose.spin);
    qHero.multiply(qSpin);
    group.quaternion.slerpQuaternions(ID, qHero, heroT);
    const s = 1 + (heroScale - 1) * heroT;
    group.scale.setScalar(s);
    // in the hero the helix centre sits on WORLD_CENTER
    group.position.set(WORLD_CENTER.x * heroT, WORLD_CENTER.y * heroT, 0);
  };
  pose.drag = (dx, dy) => {
    pose.spinVel = dx * 0.012;
    pose.tilt = Math.max(-0.6, Math.min(0.6, pose.tilt + dy * 0.004));
  };
  pose.lean = (nx, ny) => {
    pose.leanTX = nx;
    pose.leanTY = ny;
  };
  return pose;
}

// Shared camera framing: fit the story box into a region of the canvas, so
// the scene never sits under the text. layout: { centerX, centerY, regionW, regionH }
// as fractions of the canvas.
export function fitCamera(camera, width, height, layout, { boxW = 2.9, boxH = 1.35, elevation = 0.1 } = {}) {
  const aspect = width / height;
  camera.aspect = aspect;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const visW = boxW / layout.regionW;
  const visH = boxH / layout.regionH;
  const d = Math.max(visW / (2 * tan * aspect), visH / (2 * tan));
  camera.position.set(0, WORLD_CENTER.y + d * elevation, d);
  camera.lookAt(WORLD_CENTER);
  camera.setViewOffset(width, height, -(layout.centerX - 0.5) * width, -(layout.centerY - 0.5) * height, width, height);
  camera.updateProjectionMatrix();
}
