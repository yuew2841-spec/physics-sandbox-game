// Deterministic screenshot scenes behind ?shot=build|collapse|fly|toolbar.
// Each one rebuilds the world from a fixed seed, plays the real simulation
// forward a fixed number of steps, and renders one frame: the picture is
// what a short game really looks like, and the same seed always gives the
// same frame. The page sets window.__shotReady when the frame is drawn.
import { makeRng } from './rng.js';
import { addConstraint } from './physics.js';
import { presetBridge, presetCart, presetCatapult, presetHouse, presetTower } from './presets.js';
import { makePart } from './parts.js';

const STEPS = 60; // fixed steps per second of simulated play

/** Give a particle an instant velocity (verlet stores it as last position). */
function fling(p, vx, vy) {
  p.px = p.x - vx / STEPS;
  p.py = p.y - vy / STEPS;
}

/** A tower, a bridge and a cart, with balls raining down mid-scene. */
function shotBuild(game) {
  const { world } = game;
  const rng = makeRng(11);
  game.addPreset('tower', 400);
  game.addPreset('bridge', 830);
  game.addPreset('cart', 180);
  // Balls dropped from above, caught mid-fall.
  for (let i = 0; i < 3; i += 1) {
    const b = makePart(world, 'ball', 300 + i * 90, 120 + i * 40, { r: 16 });
    game.parts.push(b);
    fling(b.particles[0], (rng() - 0.5) * 120, 40);
  }
  game.stepFixed(55);
  game.select(game.parts[game.parts.length - 1]);
}

/** A tower with a bomb at its foot, caught halfway through falling apart. */
function shotCollapse(game) {
  const { world } = game;
  game.addPreset('tower', 640);
  game.addPreset('house', 240);
  const bomb = makePart(world, 'bomb', 640, world.groundY - 18);
  game.parts.push(bomb);
  game.stepFixed(24);
  game.detonatePart(bomb);
  game.stepFixed(58);
}

/** A catapult ball sailing through the air while a thruster cart rolls. */
function shotFly(game) {
  const { world } = game;
  game.addPreset('catapult', 300);
  const cart = game.addPreset('cart', 760);
  const thruster = cart.find((p) => p.kind === 'thruster');
  if (thruster) thruster.thrusting = true;
  const ball = makePart(world, 'ball', 420, 320, { r: 15 });
  game.parts.push(ball);
  fling(ball.particles[0], 620, -760);
  const ball2 = makePart(world, 'ball', 500, 200, { r: 18 });
  game.parts.push(ball2);
  fling(ball2.particles[0], 480, -520);
  game.stepFixed(30);
}

/** A finished little house and crane, toolbar in view, one part selected. */
function shotToolbar(game) {
  const { world } = game;
  game.addPreset('house', 480);
  game.addPreset('tower', 950);
  const rope = makePart(world, 'rope', 700, 180, { len: 200, links: 7 });
  game.parts.push(rope);
  // Nail the rope's top so it hangs like a crane cable, and tie the crate
  // to its end so it dangles instead of dropping.
  rope.particles[0].invMass = 0;
  rope.particles[0].pinned = true;
  const hook = makePart(world, 'crate', 700, 400, { size: 40 });
  game.parts.push(hook);
  addConstraint(world, rope.particles[rope.particles.length - 1], hook.particles[0], 'rope', 1);
  const roof = game.parts.find((p) => p.kind === 'plank' && p.data.angle === -0.71);
  if (roof) game.select(roof);
  game.setGhost({ kind: 'plank', x: 300, y: 240 });
  game.stepFixed(50);
}

const SHOTS = { build: shotBuild, collapse: shotCollapse, fly: shotFly, toolbar: shotToolbar };

/** Run the named shot, or return false when there is none. */
export function runShot(game, name) {
  const fn = SHOTS[name];
  if (!fn) return false;
  game.reset();
  fn(game);
  game.renderOnce();
  game.refreshStats();
  window.__shotReady = true;
  return true;
}
