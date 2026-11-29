// Part factories: every buildable piece of the sandbox. A part is a small
// bundle of verlet particles + constraints plus a draw description; the
// physics engine (physics.js) never knows what a part is, it only moves
// the particles. Kinds: plank, crate, ball, wheel, rope, spring, bomb,
// thruster.
import { addConstraint, addParticle } from './physics.js';

let nextPartId = 1;

function basePart(kind, particles, constraints) {
  return {
    id: nextPartId += 1,
    kind,
    particles,
    constraints,
    // The part's centre, recomputed by callers that need it.
    cx: 0,
    cy: 0,
    // Set when the part has fallen over / dropped: used for the stats.
    fallen: false,
    // Bombs and thrusters carry their own countdown / state.
    fuse: 0,
    thrusting: false,
    // Extra draw data, filled by each factory below.
    data: {},
  };
}

function centre(part) {
  let x = 0;
  let y = 0;
  for (const p of part.particles) {
    x += p.x;
    y += p.y;
  }
  part.cx = x / part.particles.length;
  part.cy = y / part.particles.length;
  return part;
}

/** A wooden plank: three particles (both ends and the middle) joined by two
 * stiff rods. The middle particle is what lets a plank rest on the crates
 * below it: without it the beam would fall between them. */
export function makePlank(world, x, y, angle = 0, len = 120) {
  const dx = (Math.cos(angle) * len) / 2;
  const dy = (Math.sin(angle) * len) / 2;
  // Small radii: these particles are points of a beam, not balls; a big
  // radius would overlap the crate corners they rest on and shove the stack.
  // The middle particle takes no rod collision: it hangs between the two
  // crates below, and wedging it into that gap would pump energy into the
  // tower. The two ends carry the beam.
  const a = addParticle(world, x - dx, y - dy, { r: 3, mass: 2 });
  const m = addParticle(world, x, y, { r: 3, mass: 2, rSeg: 0 });
  const b = addParticle(world, x + dx, y + dy, { r: 3, mass: 2 });
  // Rod thickness 5: the beam's faces sit exactly on the crates below and
  // under the crates above (7px gaps), so resting contact pushes nothing.
  const c1 = addConstraint(world, a, m, 'rod', 1, 5);
  const c2 = addConstraint(world, m, b, 'rod', 1, 5);
  const part = basePart('plank', [a, m, b], [c1, c2]);
  part.data = { len, angle, w: 14 };
  return centre(part);
}

/** A wooden crate: four corner particles, rods round the edge, diagonals. */
export function makeCrate(world, x, y, size = 56) {
  const h = size / 2;
  // Small radii, as with planks: corners are points of a square, not balls.
  const tl = addParticle(world, x - h, y - h, { r: 3, mass: 2 });
  const tr = addParticle(world, x + h, y - h, { r: 3, mass: 2 });
  const br = addParticle(world, x + h, y + h, { r: 3, mass: 2 });
  const bl = addParticle(world, x - h, y + h, { r: 3, mass: 2 });
  const cs = [
    addConstraint(world, tl, tr, 'rod', 1, 4),
    addConstraint(world, tr, br, 'rod', 1, 4),
    addConstraint(world, br, bl, 'rod', 1, 4),
    addConstraint(world, bl, tl, 'rod', 1, 4),
    addConstraint(world, tl, br, 'rod', 0.9),
    addConstraint(world, tr, bl, 'rod', 0.9),
  ];
  const part = basePart('crate', [tl, tr, br, bl], cs);
  part.data = { size };
  return centre(part);
}

/** A bouncy steel ball. */
export function makeBall(world, x, y, r = 18) {
  const p = addParticle(world, x, y, { r, mass: 1.6, rSeg: r });
  const part = basePart('ball', [p], []);
  part.data = { r };
  return centre(part);
}

/** A wheel: a ball with a hub, rolls easily. */
export function makeWheel(world, x, y, r = 24) {
  const p = addParticle(world, x, y, { r, mass: 2.2, rSeg: r });
  const part = basePart('wheel', [p], []);
  part.data = { r };
  return centre(part);
}

/** A rope: a chain of small particles, slack until pulled taut. */
export function makeRope(world, x, y, len = 150, links = 6) {
  const particles = [];
  const constraints = [];
  const step = len / links;
  let prev = null;
  for (let i = 0; i <= links; i += 1) {
    const p = addParticle(world, x, y + i * step, { r: 3, mass: 0.5 });
    particles.push(p);
    if (prev) constraints.push(addConstraint(world, prev, p, 'rope', 1));
    prev = p;
  }
  const part = basePart('rope', particles, constraints);
  part.data = { len, links };
  return centre(part);
}

/** A rope stretched between two points, its links laid out along the line. */
export function makeRopeBetween(world, x1, y1, x2, y2, links = 6, pinTop = false) {
  const particles = [];
  const constraints = [];
  let prev = null;
  for (let i = 0; i <= links; i += 1) {
    const t = i / links;
    const p = addParticle(world, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, { r: 3, mass: 0.5 });
    particles.push(p);
    if (prev) constraints.push(addConstraint(world, prev, p, 'rope', 1));
    prev = p;
  }
  if (pinTop) {
    particles[0].invMass = 0;
    particles[0].pinned = true;
  }
  const part = basePart('rope', particles, constraints);
  part.data = { len: Math.hypot(x2 - x1, y2 - y1), links };
  return centre(part);
}

/** A spring: two ends joined by an elastic constraint. */
export function makeSpring(world, x, y, len = 110) {
  const a = addParticle(world, x - len / 2, y, { r: 6, mass: 1 });
  const b = addParticle(world, x + len / 2, y, { r: 6, mass: 1 });
  const c = addConstraint(world, a, b, 'spring', 1);
  const part = basePart('spring', [a, b], [c]);
  part.data = { len };
  return centre(part);
}

/** A bomb: a heavy ball with a fuse. Detonate it to blow everything near. */
export function makeBomb(world, x, y) {
  const p = addParticle(world, x, y, { r: 15, mass: 2.5, rSeg: 15 });
  const part = basePart('bomb', [p], []);
  part.data = { r: 15 };
  part.fuse = 0;
  return centre(part);
}

/** A thruster: pushes itself (and whatever it is tied to) upward. */
export function makeThruster(world, x, y) {
  const p = addParticle(world, x, y, { r: 13, mass: 1.4, rSeg: 13 });
  const part = basePart('thruster', [p], []);
  part.data = { r: 13 };
  part.thrusting = false;
  return centre(part);
}

/** Build one part by kind name, for the toolbar and the presets. */
export function makePart(world, kind, x, y, opts = {}) {
  switch (kind) {
    case 'plank': return makePlank(world, x, y, opts.angle ?? 0, opts.len ?? 120);
    case 'crate': return makeCrate(world, x, y, opts.size ?? 56);
    case 'ball': return makeBall(world, x, y, opts.r ?? 18);
    case 'wheel': return makeWheel(world, x, y, opts.r ?? 24);
    case 'rope': return makeRope(world, x, y, opts.len ?? 150, opts.links ?? 6);
    case 'spring': return makeSpring(world, x, y, opts.len ?? 110);
    case 'bomb': return makeBomb(world, x, y);
    case 'thruster': return makeThruster(world, x, y);
    default: throw new Error(`unknown part kind: ${kind}`);
  }
}

/** Clone a part a little to the side (the Duplicate action). */
export function clonePart(world, part, dx = 30, dy = -30) {
  const offset = part.particles.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  const copy = makePart(world, part.kind, offset[0].x, offset[0].y, part.data);
  for (let i = 0; i < copy.particles.length; i += 1) {
    copy.particles[i].x = offset[i].x;
    copy.particles[i].y = offset[i].y;
    copy.particles[i].px = offset[i].x;
    copy.particles[i].py = offset[i].y;
  }
  // Re-pin the copy if the original was pinned.
  const wasPinned = part.particles.some((p) => p.invMass === 0);
  if (wasPinned) {
    for (const p of copy.particles) {
      p.invMass = 0;
      p.pinned = true;
    }
  }
  return centre(copy);
}
