// Tumbleworks: game loop, mouse + keyboard input, toolbar, presets, stats,
// undo, explosions and the title / help / pause screens. The physics lives
// in physics.js, the drawing in render.js, the sounds in audio.js.
import { STEP, addStatic, createWorld, removePart, stepWorld } from './physics.js';
import { clonePart, makePart } from './parts.js';
import { presetBridge, presetCart, presetCatapult, presetHouse, presetTower, makePivotArm } from './presets.js';
import { render } from './render.js';
import { playBoom, playClick, playPop, playThud, playWhoosh, setMuted } from './audio.js';
import { runShot } from './shots.js';

const $ = (id) => document.getElementById(id);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const PRESET_BUILDERS = {
  tower: (world, x) => presetTower(world, x, world.groundY),
  bridge: (world, x) => presetBridge(world, x - 190, x + 190, world.groundY),
  catapult: (world, x) => presetCatapult(world, x, world.groundY),
  cart: (world, x) => presetCart(world, x, world.groundY),
  house: (world, x) => presetHouse(world, x, world.groundY),
};

const TOOL_NAMES = {
  select: 'Select / drag', plank: 'Plank', crate: 'Crate', ball: 'Ball',
  wheel: 'Wheel', rope: 'Rope', spring: 'Spring', bomb: 'Bomb', thruster: 'Thruster',
};

export function createGame(canvas) {
  const ctx = canvas.getContext('2d');
  const world = createWorld(1280, 800);
  // Two raised platforms to build on.
  addStatic(world, 90, 560, 330, 560);
  addStatic(world, 950, 500, 1190, 500);

  const game = {
    world,
    parts: [],
    effects: [],
    selected: null,
    ghost: null,
    tool: 'select',
    stats: { placed: 0, fallen: 0, explosions: 0, bestFlight: 0, score: 0 },
    undoStack: [],
  };

  // ---- world helpers -------------------------------------------------
  function snapshot() {
    return game.parts.map((part) => ({
      kind: part.kind,
      data: { ...part.data },
      pts: part.particles.map((p) => ({
        x: p.x, y: p.y, px: p.px, py: p.py, r: p.r,
        pinned: p.invMass === 0,
      })),
      spawnX: part.spawnX ?? part.cx,
      spawnY: part.spawnY ?? part.cy,
    }));
  }

  function restore(snap) {
    for (const part of [...game.parts]) removePart(world, part);
    game.parts = [];
    game.selected = null;
    for (const s of snap) {
      let part;
      if (s.data.pivot) {
        // A catapult arm: rebuild its pinned pivot instead of a plain plank.
        part = makePivotArm(world, s.pts[1].x, s.pts[1].y);
      } else {
        part = makePart(world, s.kind, s.pts[0].x, s.pts[0].y, s.data);
      }
      for (let i = 0; i < part.particles.length; i += 1) {
        const p = part.particles[i];
        const q = s.pts[i];
        p.x = q.x; p.y = q.y; p.px = q.px; p.py = q.py; p.r = q.r;
        p.invMass = q.pinned ? 0 : p.invMass;
        p.pinned = q.pinned;
      }
      part.spawnX = s.spawnX;
      part.spawnY = s.spawnY;
      game.parts.push(part);
    }
  }

  function pushUndo() {
    game.undoStack.push(snapshot());
    if (game.undoStack.length > 40) game.undoStack.shift();
  }

  function undo() {
    const snap = game.undoStack.pop();
    if (!snap) return;
    restore(snap);
    playPop();
    refreshStats();
  }

  function trackSpawn(part) {
    part.spawnX = part.cx;
    part.spawnY = part.cy;
    part.maxX = part.cx;
    part.fallen = false;
  }

  function addPartObject(part) {
    trackSpawn(part);
    game.parts.push(part);
    return part;
  }

  game.addPreset = (name, x) => {
    const build = PRESET_BUILDERS[name];
    if (!build) return [];
    pushUndo();
    const made = build(world, x);
    for (const part of made) addPartObject(part);
    game.stats.placed += made.length;
    playClick();
    refreshStats();
    return made;
  };

  game.reset = () => {
    for (const part of [...game.parts]) removePart(world, part);
    game.parts = [];
    game.effects = [];
    game.selected = null;
    game.ghost = null;
    game.undoStack = [];
    game.stats = { placed: 0, fallen: 0, explosions: 0, bestFlight: 0, score: 0 };
    refreshStats();
  };

  game.select = (part) => {
    game.selected = part || null;
    updateSelectionPanel();
  };

  game.setGhost = (g) => {
    game.ghost = g;
  };

  // ---- explosions ----------------------------------------------------
  game.detonatePart = (bomb) => {
    const p = bomb.particles[0];
    const bx = p.x;
    const by = p.y;
    pushUndo();
    removePart(world, bomb);
    game.parts = game.parts.filter((q) => q !== bomb);
    if (game.selected === bomb) game.select(null);
    const R = 280;
    for (const q of world.particles) {
      if (q.invMass === 0) continue;
      const dx = q.x - bx;
      const dy = q.y - by;
      const d = Math.hypot(dx, dy);
      if (d > R || d < 1) continue;
      const power = 950 * (1 - d / R) + 250;
      const ux = dx / d;
      const uy = dy / d - 0.35;
      q.px -= ux * power * STEP;
      q.py -= uy * power * STEP;
    }
    game.effects.push({ kind: 'boom', x: bx, y: by, r: 70, age: 0, life: 0.55 });
    for (let i = 0; i < 5; i += 1) {
      game.effects.push({
        kind: 'dust', x: bx + (Math.random() - 0.5) * 120, y: by + (Math.random() - 0.5) * 80,
        r: 10 + Math.random() * 14, age: 0, life: 0.9,
      });
    }
    game.stats.explosions += 1;
    playBoom();
    refreshStats();
  };

  game.detonateAll = () => {
    const bombs = game.parts.filter((p) => p.kind === 'bomb');
    if (bombs.length === 0) return;
    // Detonate one at a time so each blast pushes the next bomb's debris.
    for (const b of bombs) {
      if (game.parts.includes(b)) game.detonatePart(b);
    }
  };

  // ---- fixed stepping ------------------------------------------------
  game.stepFixed = (n) => {
    for (let i = 0; i < n; i += 1) stepOnce(STEP);
  };

  function stepOnce(dt) {
    // Thrusters push up while they are on.
    for (const part of game.parts) {
      if (part.kind === 'thruster' && part.thrusting) {
        const p = part.particles[0];
        p.fy -= world.gravity * 2.4;
      }
      if (part.kind === 'bomb' && part.fuse > 0) {
        part.fuse -= dt;
        if (part.fuse <= 0) game.detonatePart(part);
      }
    }
    stepWorld(world, dt);
    // Impact sounds, throttled.
    const now = performance.now();
    if (now - stepOnce.lastThud > 90) {
      let hardest = 0;
      for (const p of world.particles) {
        if (p.impact > hardest) hardest = p.impact;
      }
      if (hardest > 0.35) {
        playThud(clamp(hardest, 0, 1));
        stepOnce.lastThud = now;
      }
    }
    // Stats: fallen parts and best flight.
    for (const part of game.parts) {
      part.cx = part.particles.reduce((s, p) => s + p.x, 0) / part.particles.length;
      part.cy = part.particles.reduce((s, p) => s + p.y, 0) / part.particles.length;
      if (part.cx > (part.maxX ?? part.cx)) part.maxX = part.cx;
      const flight = (part.maxX ?? part.cx) - (part.spawnX ?? part.cx);
      if (flight > game.stats.bestFlight) game.stats.bestFlight = flight;
      if (!part.fallen && part.cy - (part.spawnY ?? part.cy) > 130) {
        part.fallen = true;
        game.stats.fallen += 1;
      }
    }
    for (const e of game.effects) e.age += dt;
    game.effects = game.effects.filter((e) => e.age < e.life);
  }
  stepOnce.lastThud = 0;

  game.renderOnce = () => {
    render(ctx, world, game.parts, {
      selected: game.selected, ghost: game.ghost, effects: game.effects,
    });
  };

  // ---- picking -------------------------------------------------------
  function partAt(x, y) {
    let best = null;
    let bestD = 34;
    for (const part of game.parts) {
      for (const p of part.particles) {
        const d = Math.hypot(p.x - x, p.y - y) + p.r * 0.2;
        if (d < bestD) {
          bestD = d;
          best = { part, particle: p };
        }
      }
    }
    return best;
  }

  // ---- mouse ---------------------------------------------------------
  let drag = null; // { particle, part, startX, startY, moved }
  let placeStart = null;

  function canvasPos(e) {
    // World coordinates are CSS pixels (the context is scaled by devicePixelRatio),
    // so map the pointer straight into CSS space.
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('mousedown', (e) => {
    const { x, y } = canvasPos(e);
    if (e.button === 2) return;
    if (game.tool === 'select') {
      const hit = partAt(x, y);
      if (hit) {
        game.select(hit.part);
        if (hit.part.kind === 'bomb') {
          hit.part.fuse = 0.8; // click a bomb to light its fuse
          playClick();
        } else if (hit.part.kind === 'thruster') {
          hit.part.thrusting = !hit.part.thrusting;
          if (hit.part.thrusting) playWhoosh();
          playClick();
        }
        drag = { particle: hit.particle, part: hit.part, startX: x, startY: y, moved: false };
        hit.particle.px = hit.particle.x;
        hit.particle.py = hit.particle.y;
      } else {
        game.select(null);
      }
    } else {
      placeStart = { x, y };
      game.ghost = { kind: game.tool, x, y };
    }
  });

  canvas.addEventListener('mousemove', (e) => {
    const { x, y } = canvasPos(e);
    if (drag) {
      const dx = x - drag.particle.x;
      const dy = y - drag.particle.y;
      drag.particle.x = x;
      drag.particle.y = y;
      drag.particle.px = x - dx * 0.2;
      drag.particle.py = y - dy * 0.2;
      if (Math.hypot(x - drag.startX, y - drag.startY) > 6) drag.moved = true;
    } else if (placeStart && game.tool === 'plank') {
      game.ghost = { kind: 'plank', x, y, from: placeStart };
    } else if (placeStart) {
      game.ghost = { kind: game.tool, x, y };
    } else {
      game.ghost = game.tool === 'select' ? null : { kind: game.tool, x, y };
    }
  });

  canvas.addEventListener('mouseup', (e) => {
    const { x, y } = canvasPos(e);
    if (drag) {
      drag = null;
      return;
    }
    if (!placeStart) return;
    const tool = game.tool;
    pushUndo();
    let part = null;
    if (tool === 'plank') {
      const dx = x - placeStart.x;
      const dy = y - placeStart.y;
      const len = clamp(Math.hypot(dx, dy), 60, 220);
      const angle = Math.atan2(dy, dx);
      part = makePart(world, 'plank', (placeStart.x + x) / 2, (placeStart.y + y) / 2, { angle, len });
    } else {
      part = makePart(world, tool, x, y);
    }
    addPartObject(part);
    game.stats.placed += 1;
    playClick();
    placeStart = null;
    game.ghost = null;
    refreshStats();
  });

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const { x, y } = canvasPos(e);
    const hit = partAt(x, y);
    if (hit) {
      pushUndo();
      removePart(world, hit.part);
      game.parts = game.parts.filter((p) => p !== hit.part);
      if (game.selected === hit.part) game.select(null);
      playPop();
      refreshStats();
    }
  });

  // ---- keyboard ------------------------------------------------------
  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (k === 'delete' || k === 'backspace') {
      deleteSelected();
    } else if (k === 'p' && game.selected) {
      togglePin(game.selected);
    } else if (k === 'd' && game.selected) {
      duplicateSelected();
    } else if (k === 'b') {
      game.detonateAll();
    } else if (k === 't') {
      for (const p of game.parts) if (p.kind === 'thruster') p.thrusting = !p.thrusting;
      playWhoosh();
    } else if (k === 'h') {
      toggleHelp();
    } else if ((e.ctrlKey || e.metaKey) && k === 'z') {
      e.preventDefault();
      undo();
    } else if (k === 'escape') {
      $('help-panel').classList.add('hidden');
      $('pause-panel').classList.add('hidden');
      game.select(null);
    } else if (k >= '1' && k <= '9') {
      const tools = ['select', 'plank', 'crate', 'ball', 'wheel', 'rope', 'spring', 'bomb', 'thruster'];
      setTool(tools[Number(k) - 1]);
    }
  });

  function deleteSelected() {
    if (!game.selected) return;
    pushUndo();
    removePart(world, game.selected);
    game.parts = game.parts.filter((p) => p !== game.selected);
    game.select(null);
    playPop();
    refreshStats();
  }

  function togglePin(part) {
    const pinned = part.particles[0].invMass === 0;
    for (const p of part.particles) {
      p.invMass = pinned ? 1 : 0;
      p.pinned = !pinned;
    }
    playClick();
    updateSelectionPanel();
  }

  function duplicateSelected() {
    if (!game.selected) return;
    pushUndo();
    const copy = clonePart(world, game.selected);
    addPartObject(copy);
    game.stats.placed += 1;
    game.select(copy);
    playClick();
    refreshStats();
  }

  // ---- UI wiring -----------------------------------------------------
  function setTool(tool) {
    game.tool = tool;
    game.ghost = null;
    document.querySelectorAll('#toolbar .tool').forEach((b) => {
      b.classList.toggle('active', b.dataset.tool === tool);
    });
    $('tool-name').textContent = TOOL_NAMES[tool];
  }

  function togglePlay() {
    world.running = !world.running;
    $('play-btn').textContent = world.running ? '⏸ Pause' : '▶ Play';
    $('pause-panel').classList.toggle('hidden', world.running);
    playClick();
  }

  function toggleHelp() {
    $('help-panel').classList.toggle('hidden');
  }

  function updateSelectionPanel() {
    const panel = $('selection-panel');
    const part = game.selected;
    if (!part) {
      panel.classList.add('hidden');
      return;
    }
    panel.classList.remove('hidden');
    $('sel-kind').textContent = TOOL_NAMES[part.kind] || part.kind;
    $('sel-pin').textContent = part.particles[0].invMass === 0 ? 'Unpin' : 'Pin';
  }

  function refreshStats() {
    const s = game.stats;
    s.score = s.placed * 10 + s.fallen * 25 + Math.floor(s.bestFlight / 10) + s.explosions * 50;
    $('stat-parts').textContent = String(game.parts.length);
    $('stat-fallen').textContent = String(s.fallen);
    $('stat-flight').textContent = `${Math.round(s.bestFlight)} px`;
    $('stat-score').textContent = String(s.score);
  }
  game.refreshStats = refreshStats;

  document.querySelectorAll('#toolbar .tool').forEach((b) => {
    b.addEventListener('click', () => setTool(b.dataset.tool));
  });
  document.querySelectorAll('#presets .preset').forEach((b) => {
    b.addEventListener('click', () => {
      game.addPreset(b.dataset.preset, 300 + Math.random() * (world.width - 600));
    });
  });
  $('play-btn').addEventListener('click', togglePlay);
  $('slow-btn').addEventListener('click', () => {
    world.timeScale = world.timeScale === 1 ? 0.25 : 1;
    $('slow-btn').classList.toggle('active', world.timeScale !== 1);
    $('slow-btn').textContent = world.timeScale === 1 ? 'Slow-mo' : 'Slow-mo ×0.25';
  });
  $('gravity').addEventListener('input', (e) => {
    world.gravity = Number(e.target.value);
    $('gravity-val').textContent = `${Math.round(world.gravity / 100) / 10}×`;
  });
  $('clear-btn').addEventListener('click', () => {
    pushUndo();
    game.reset();
    playPop();
  });
  $('undo-btn').addEventListener('click', undo);
  $('boom-btn').addEventListener('click', () => game.detonateAll());
  $('help-btn').addEventListener('click', toggleHelp);
  $('help-close').addEventListener('click', toggleHelp);
  $('mute-btn').addEventListener('click', () => {
    setMuted(!document.body.classList.toggle('muted'));
    $('mute-btn').textContent = document.body.classList.contains('muted') ? '🔇 Muted' : '🔊 Sound';
  });
  $('sel-delete').addEventListener('click', deleteSelected);
  $('sel-pin').addEventListener('click', () => game.selected && togglePin(game.selected));
  $('sel-dup').addEventListener('click', duplicateSelected);
  $('start-btn').addEventListener('click', () => {
    $('title-panel').classList.add('hidden');
    playClick();
  });
  $('title-help').addEventListener('click', toggleHelp);
  $('resume-btn').addEventListener('click', togglePlay);

  // ---- sizing --------------------------------------------------------
  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    world.width = w;
    world.height = h;
    world.groundY = h - 90;
    // Keep the platforms under the new size.
    world.statics = [
      { x1: 90, y1: h - 240, x2: 330, y2: h - 240 },
      { x1: w - 330, y1: h - 300, x2: w - 90, y2: h - 300 },
    ];
  }
  window.addEventListener('resize', resize);
  resize();

  // ---- main loop -----------------------------------------------------
  let last = performance.now();
  let acc = 0;
  let frameCount = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min((now - last) / 1000, 0.1);
    last = now;
    if (world.running) {
      acc += elapsed * world.timeScale;
      let n = 0;
      while (acc >= STEP && n < 5) {
        stepOnce(STEP);
        acc -= STEP;
        n += 1;
      }
      if (n === 5) acc = 0;
    }
    game.renderOnce();
    // The stats change every step (falls, flights), so refresh the HUD
    // on a slow tick instead of only when the player places a part.
    frameCount += 1;
    if (frameCount % 20 === 0) refreshStats();
  }

  // ---- start ---------------------------------------------------------
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  setTool('select');
  refreshStats();
  if (shot) {
    $('title-panel').classList.add('hidden');
    runShot(game, shot);
  } else {
    // A friendly starting scene: a small tower and a cart to play with.
    game.addPreset('tower', world.width * 0.62);
    game.addPreset('cart', world.width * 0.22);
    game.undoStack = [];
  }
  requestAnimationFrame(frame);
  // Debug hook for play-testing: the live game object, nothing else.
  window.__game = game;
  return game;
}
