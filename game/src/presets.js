// One-click preset structures: a tower, a bridge, a catapult and a little
// wheeled cart. Each one is just a list of parts placed by the factories in
// parts.js, so a player can build the same things by hand.
import { addConstraint, addParticle } from './physics.js';
import { makePart, makeRopeBetween } from './parts.js';

/** A tall stack of crates and planks, ready to be knocked down. Floors are
 * spaced 74 apart, so the plank sits with a 9px gap to the crates above
 * and below: more than the 7px contact distance, so a resting stack
 * touches without overlapping and nothing ratchets it apart. */
export function presetTower(world, x, groundY) {
  const parts = [];
  const floors = 5;
  for (let f = 0; f < floors; f += 1) {
    // Crates sit 3px up, so their corner particles (r 3) rest exactly on
    // the ground instead of being shoved up into the plank above.
    const y = groundY - 31 - f * 74;
    parts.push(makePart(world, 'crate', x - 32, y));
    parts.push(makePart(world, 'crate', x + 32, y));
    // Short enough that the plank's ends sit over the crates below, so the
    // beam rests on two points instead of balancing on nothing.
    parts.push(makePart(world, 'plank', x, y - 37, { len: 120 }));
    if (f === floors - 1) {
      parts.push(makePart(world, 'ball', x, y - 37 - 5 - 16, { r: 16 }));
    }
  }
  return parts;
}

/** A bridge of planks over a gap, held up by ropes from two posts. */
export function presetBridge(world, x0, x1, groundY) {
  const parts = [];
  const deckY = groundY - 150;
  const n = 7;
  // Two posts, pinned so they cannot fall.
  const left = makePart(world, 'plank', x0, deckY - 60, { angle: Math.PI / 2, len: 130 });
  const right = makePart(world, 'plank', x1, deckY - 60, { angle: Math.PI / 2, len: 130 });
  for (const post of [left, right]) {
    for (const p of post.particles) {
      p.invMass = 0;
      p.pinned = true;
    }
  }
  parts.push(left, right);
  // Deck planks, exactly end to end so they neither overlap nor gap.
  const span = (x1 - x0) / n;
  const deck = [];
  for (let i = 0; i < n; i += 1) {
    deck.push(makePart(world, 'plank', x0 + span * (i + 0.5), deckY, { len: span }));
  }
  parts.push(...deck);
  // Weld each joint, so the deck is one beam that can sag a little but
  // cannot fall apart plank by plank.
  for (let i = 0; i < deck.length - 1; i += 1) {
    addConstraint(world, deck[i].particles[2], deck[i + 1].particles[0], 'rod', 1, 0);
  }
  // Nail the deck's outer ends to the posts, so the bridge holds its shape.
  deck[0].particles[0].invMass = 0;
  deck[0].particles[0].pinned = true;
  deck[deck.length - 1].particles[2].invMass = 0;
  deck[deck.length - 1].particles[2].pinned = true;
  // Rope stays from the post tops down to the deck, pinned at the top and
  // tied to a deck joint at the bottom, so they really hold the deck up.
  for (const [px, joint] of [[x0, deck[1]], [x1, deck[4]]]) {
    const rope = makeRopeBetween(world, px, deckY - 122, joint.particles[2].x, deckY - 6, 5, true);
    addConstraint(world, rope.particles[rope.particles.length - 1], joint.particles[2], 'rope', 1);
    parts.push(rope);
  }
  // A crate waiting to cross.
  parts.push(makePart(world, 'crate', x0 + span * 0.5, deckY - 60, { size: 44 }));
  return parts;
}

/** The catapult's lever arm: two end particles joined to a pinned centre
 * particle, so the arm seesaws around a real pivot. */
export function makePivotArm(world, x, pivotY) {
  const left = addParticle(world, x - 105, pivotY + 16, { r: 3, mass: 2 });
  const pivot = addParticle(world, x, pivotY, { r: 3, mass: 2, pinned: true });
  const right = addParticle(world, x + 105, pivotY - 16, { r: 3, mass: 2 });
  addConstraint(world, left, pivot, 'rod', 1, 5);
  addConstraint(world, pivot, right, 'rod', 1, 5);
  return {
    id: 0, kind: 'plank', particles: [left, pivot, right],
    constraints: [], cx: x, cy: pivotY, fallen: false, fuse: 0,
    thrusting: false, data: { len: 210, angle: -0.15, w: 14, pivot: true },
  };
}

/** A catapult: a lever arm pivoted on a pinned fulcrum crate, with a ball
 * to fling. The arm's centre particle is pinned at the fulcrum top, so the
 * arm seesaws around a real pivot instead of sliding off. */
export function presetCatapult(world, x, groundY) {
  const parts = [];
  const fulcrum = makePart(world, 'crate', x, groundY - 28, { size: 56 });
  for (const p of fulcrum.particles) {
    p.invMass = 0;
    p.pinned = true;
  }
  parts.push(fulcrum);
  const pivotY = groundY - 56;
  const arm = makePivotArm(world, x, pivotY);
  parts.push(arm);
  // Counterweight on the short end, ball on the long end.
  parts.push(makePart(world, 'ball', x - 88, pivotY - 8, { r: 20 }));
  parts.push(makePart(world, 'ball', x + 96, pivotY - 44, { r: 15 }));
  return parts;
}

/** A little cart: a plank chassis on two wheels, with a thruster on top.
 * The wheels sit directly under the chassis ends, so the axles are
 * vertical and the chassis cannot sag between them and push them apart.
 * Rigid axles tie each wheel to the chassis, and the thruster is bolted
 * to the chassis, so the cart holds together and rolls (or flies) as one. */
export function presetCart(world, x, groundY) {
  const parts = [];
  const chassis = makePart(world, 'plank', x, groundY - 52, { len: 150 });
  const wheelL = makePart(world, 'wheel', x - 75, groundY - 24, { r: 24 });
  const wheelR = makePart(world, 'wheel', x + 75, groundY - 24, { r: 24 });
  const thruster = makePart(world, 'thruster', x + 30, groundY - 92);
  // A truss, not a hammock: each wheel is tied to the chassis middle and
  // to its own end, so the two triangles hold the chassis up rigidly.
  addConstraint(world, chassis.particles[0], wheelL.particles[0], 'rod', 1, 0);
  addConstraint(world, chassis.particles[2], wheelR.particles[0], 'rod', 1, 0);
  addConstraint(world, chassis.particles[1], wheelL.particles[0], 'rod', 1, 0);
  addConstraint(world, chassis.particles[1], wheelR.particles[0], 'rod', 1, 0);
  addConstraint(world, thruster.particles[0], chassis.particles[1], 'rod', 1, 0);
  parts.push(chassis, wheelL, wheelR, thruster);
  return parts;
}

/** A small house, the way a player might build one by hand. The wall
 * bottoms are nailed down, and each roof plank's low end is welded to the
 * wall top it sits on, so the house stands on its own until something
 * knocks it over. */
/** A small house, the way a player might build one by hand: two walls of
 * stacked crates, and an A-frame roof resting on top of them. Nothing is
 * pinned or welded, so a bomb can still knock it down. */
export function presetHouse(world, x, groundY) {
  const parts = [];
  for (const wx of [x - 70, x + 70]) {
    parts.push(makePart(world, 'crate', wx, groundY - 31, { size: 56 }));
    parts.push(makePart(world, 'crate', wx, groundY - 93, { size: 56 }));
  }
  // Roof planks lean on the wall tops and meet at the ridge.
  const roofL = makePart(world, 'plank', x - 35, groundY - 159, { angle: -0.71, len: 92 });
  const roofR = makePart(world, 'plank', x + 35, groundY - 159, { angle: 0.71, len: 92 });
  const door = makePart(world, 'crate', x, groundY - 31, { size: 48 });
  parts.push(roofL, roofR, door);
  return parts;
}
