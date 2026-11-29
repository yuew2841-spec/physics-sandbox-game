// A small hand-written 2D physics engine: verlet particles joined by
// distance constraints, with circle collision and a flat ground plus two
// raised platforms. No library, no canvas dependency: the engine only
// moves numbers, the renderer draws them.
//
// A "part" is a group of particles + constraints owned together (a plank,
// a crate, a ball, a rope, ...). Parts are what the player builds, selects
// and deletes; the engine only sees the particles and constraints.

export const GRAVITY_DEFAULT = 1400; // px / s^2
export const STEP = 1 / 60;

export function createWorld(width, height) {
  return {
    width,
    height,
    groundY: height - 90,
    gravity: GRAVITY_DEFAULT,
    timeScale: 1,
    running: true,
    particles: [],
    constraints: [],
    // Static line segments the particles rest on: [x1, y1, x2, y2].
    statics: [],
  };
}

/** Add a static ground segment (a platform or a ramp). */
export function addStatic(world, x1, y1, x2, y2) {
  world.statics.push({ x1, y1, x2, y2 });
}

export function addParticle(world, x, y, opts = {}) {
  const p = {
    x,
    y,
    px: x - (opts.vx || 0) * STEP,
    py: y - (opts.vy || 0) * STEP,
    r: opts.r ?? 4,
    pinned: !!opts.pinned,
    invMass: opts.pinned ? 0 : 1 / (opts.mass ?? 1),
    // Radius used against rod segments: a ball collides with its whole
    // body, but a crate corner or a plank end is just a point of a shape.
    rSeg: opts.rSeg ?? 2,
    // Extra push applied by thrusters / explosions this step.
    fx: 0,
    fy: 0,
    // Scratch for the renderer: how hard this particle hit something.
    impact: 0,
  };
  world.particles.push(p);
  return p;
}

/**
 * A distance constraint. kind:
 * - 'rod': both ways, stiff (wood, crate edges).
 * - 'rope': only pulls when stretched (a rope goes slack, never pushes).
 * - 'spring': elastic, pulls and pushes toward its rest length.
 * `thick` is the rod's half-thickness for collision: a plank is a solid
 * beam other particles rest on, not a 1D line things fall through.
 */
export function addConstraint(world, a, b, kind = 'rod', stiffness = 1, thick = 0) {
  const c = {
    a,
    b,
    kind,
    rest: Math.hypot(b.x - a.x, b.y - a.y),
    stiffness,
    thick,
  };
  world.constraints.push(c);
  return c;
}

function integrate(world, dt) {
  const g = world.gravity * dt * dt;
  for (const p of world.particles) {
    if (p.invMass === 0) continue;
    const vx = (p.x - p.px) * 0.999;
    const vy = (p.y - p.py) * 0.999;
    p.px = p.x;
    p.py = p.y;
    p.x += vx + p.fx * dt * dt;
    p.y += vy + (g + p.fy * dt * dt);
    p.fx = 0;
    p.fy = 0;
  }
}

function solveConstraints(world, iterations) {
  for (let i = 0; i < iterations; i += 1) {
    for (const c of world.constraints) {
      const { a, b } = c;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = dist - c.rest;
      if (c.kind === 'rope' && diff <= 0) continue; // slack rope does nothing
      const k = c.kind === 'spring' ? 0.12 * c.stiffness : 0.5 * c.stiffness;
      const w = a.invMass + b.invMass;
      if (w === 0) continue;
      const off = (diff / dist) * k;
      dx *= off;
      dy *= off;
      a.x += dx * (a.invMass / w);
      a.y += dy * (a.invMass / w);
      b.x -= dx * (b.invMass / w);
      b.y -= dy * (b.invMass / w);
    }
  }
}

function collideParticles(world) {
  const ps = world.particles;
  for (let i = 0; i < ps.length; i += 1) {
    const a = ps[i];
    for (let j = i + 1; j < ps.length; j += 1) {
      const b = ps[j];
      if (a.invMass === 0 && b.invMass === 0) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = (min - d) / d;
      const w = a.invMass + b.invMass;
      const ax = dx * push * (a.invMass / w);
      const ay = dy * push * (a.invMass / w);
      const bx = dx * push * (b.invMass / w);
      const by = dy * push * (b.invMass / w);
      a.x -= ax;
      a.y -= ay;
      b.x += bx;
      b.y += by;
      const hard = Math.abs(push) > 0.25;
      if (hard) {
        a.impact = Math.max(a.impact, push);
        b.impact = Math.max(b.impact, push);
      }
    }
  }
}

function collideStatics(world) {
  for (const p of world.particles) {
    if (p.invMass === 0) continue;
    // Ground and side walls.
    if (p.y + p.r > world.groundY) {
      const hit = p.y - p.py;
      p.y = world.groundY - p.r;
      // Friction on the ground: damp horizontal sliding while in contact.
      p.px += (p.x - p.px) * 0.4;
      if (hit > 6) p.impact = Math.max(p.impact, hit / 40);
    }
    if (p.x - p.r < 0) p.x = p.r;
    if (p.x + p.r > world.width) p.x = world.width - p.r;
    if (p.y - p.r < 0) p.y = p.r;
    // Raised platforms: push the particle out above the segment.
    for (const s of world.statics) {
      const dx = s.x2 - s.x1;
      const dy = s.y2 - s.y1;
      const len2 = dx * dx + dy * dy;
      let t = ((p.x - s.x1) * dx + (p.y - s.y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = s.x1 + dx * t;
      const cy = s.y1 + dy * t;
      const ox = p.x - cx;
      const oy = p.y - cy;
      const d = Math.hypot(ox, oy);
      if (d < p.r && d > 0.0001) {
        const push = (p.r - d) / d;
        p.x += ox * push;
        p.y += oy * push;
        if (oy < -0.5 && p.y - p.py > 4) p.impact = Math.max(p.impact, (p.y - p.py) / 40);
      }
    }
  }
}

/** Push particles out of solid rods (planks, crate edges), so a beam is a
 * floor other parts can rest on instead of a line they fall through.
 * Two-sided: the rod's ends are pushed back by their share, so a plank
 * falling onto a crate rests on it instead of shoving the crate's
 * particles out of its way. The push moves the position only: in verlet
 * integration that is what cancels the velocity into the surface, so a
 * resting part stays put. */
function collideSegments(world) {
  for (const c of world.constraints) {
    if (c.kind !== 'rod' || !(c.thick > 0)) continue;
    const { a, b } = c;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    if (len2 === 0) continue;
    for (const p of world.particles) {
      if (p === a || p === b || p.invMass === 0 || !(p.rSeg > 0)) continue;
      let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      const ox = p.x - cx;
      const oy = p.y - cy;
      const d = Math.hypot(ox, oy);
      const min = p.rSeg + c.thick;
      if (d < min && d > 0.0001) {
        const depth = min - d;
        const nx = ox / d;
        const ny = oy / d;
        // The segment's share at the contact point, by inverse mass.
        const wSeg = a.invMass * (1 - t) + b.invMass * t;
        const wTot = p.invMass + wSeg;
        if (wTot === 0) continue;
        const pushP = depth * (p.invMass / wTot);
        const pushS = depth * (wSeg / wTot);
        p.x += nx * pushP;
        p.y += ny * pushP;
        a.x -= nx * pushS * (1 - t);
        a.y -= ny * pushS * (1 - t);
        b.x -= nx * pushS * t;
        b.y -= ny * pushS * t;
        // Friction: damp the velocity along the rod, so a crate resting on
        // a beam does not slide off at the slightest asymmetry. Without
        // it a box balances on a knife edge and any tilt grows.
        const tx = -ny;
        const ty = nx;
        const vt = (p.x - p.px) * tx + (p.y - p.py) * ty;
        p.px += vt * tx * 0.3;
        p.py += vt * ty * 0.3;
        if (Math.abs(oy) > 0.7 * d && p.y - p.py > 4) p.impact = Math.max(p.impact, (p.y - p.py) / 40);
      }
    }
  }
}

/** Advance the world one fixed step (1/60 s, scaled by timeScale).
 * Constraints and collisions are interleaved: a plank's ends rest on the
 * crates below only if the solver sees them held while it lifts the
 * middle, so each pass solves, then collides, then solves again. */
export function stepWorld(world, dt = STEP) {
  integrate(world, dt);
  for (let i = 0; i < 4; i += 1) {
    solveConstraints(world, 2);
    collideParticles(world);
    collideSegments(world);
  }
  collideStatics(world);
  for (const p of world.particles) p.impact *= 0.82;
}

/** Remove every particle and constraint that belongs to a part. */
export function removePart(world, part) {
  const pset = new Set(part.particles);
  world.particles = world.particles.filter((p) => !pset.has(p));
  world.constraints = world.constraints.filter(
    (c) => !pset.has(c.a) && !pset.has(c.b),
  );
}
