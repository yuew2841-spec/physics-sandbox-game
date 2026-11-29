// Canvas rendering: sky, ground, platforms and every part, drawn from the
// physics particles only. No images, no fonts from the network: the only
// text is the HUD, drawn by the page's DOM, not by this file.

const WOOD = '#b07d3f';
const WOOD_DARK = '#8a5f2c';
const WOOD_LIGHT = '#d9a55f';
const CRATE = '#c98f4a';
const STEEL = '#7f8ea3';
const ROPE_C = '#e8d9a8';
const BOMB_C = '#2e3138';
const THRUST_C = '#c94f3d';

function sky(ctx, w, h, groundY) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#a8c8e0');
  g.addColorStop(0.55, '#cfe0ea');
  g.addColorStop(1, '#e8dfc8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Sun.
  ctx.fillStyle = '#f7e3a1';
  ctx.beginPath();
  ctx.arc(w - 130, 90, 42, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(247, 227, 161, 0.35)';
  ctx.beginPath();
  ctx.arc(w - 130, 90, 62, 0, Math.PI * 2);
  ctx.fill();
  // Soft clouds.
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const [cx, cy, s] of [[180, 90, 1], [520, 60, 0.8], [880, 130, 1.1]]) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, 70 * s, 20 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 40 * s, cy + 8, 46 * s, 16 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Distant hills.
  ctx.fillStyle = '#9db98a';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.quadraticCurveTo(w * 0.25, groundY - 110, w * 0.5, groundY - 20);
  ctx.quadraticCurveTo(w * 0.75, groundY - 130, w, groundY - 30);
  ctx.lineTo(w, groundY);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#87a878';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.quadraticCurveTo(w * 0.3, groundY - 60, w * 0.65, groundY - 10);
  ctx.quadraticCurveTo(w * 0.85, groundY - 70, w, groundY - 8);
  ctx.lineTo(w, groundY);
  ctx.closePath();
  ctx.fill();
}

function ground(ctx, w, h, groundY) {
  ctx.fillStyle = '#7d9b6a';
  ctx.fillRect(0, groundY, w, h - groundY);
  ctx.fillStyle = '#6b8a58';
  ctx.fillRect(0, groundY, w, 6);
  // Grass tufts.
  ctx.strokeStyle = '#5d7d4c';
  ctx.lineWidth = 2;
  for (let x = 14; x < w; x += 46) {
    ctx.beginPath();
    ctx.moveTo(x, groundY + 2);
    ctx.lineTo(x - 4, groundY - 8);
    ctx.moveTo(x + 6, groundY + 2);
    ctx.lineTo(x + 10, groundY - 7);
    ctx.stroke();
  }
}

function drawStatic(ctx, s) {
  ctx.strokeStyle = '#5c6b52';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(s.x2, s.y2);
  ctx.stroke();
  ctx.strokeStyle = '#7d9b6a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(s.x1, s.y1);
  ctx.lineTo(s.x2, s.y2);
  ctx.stroke();
}

function plankShape(ctx, a, b, width) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  ctx.save();
  ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
  ctx.rotate(angle);
  ctx.fillStyle = WOOD;
  ctx.fillRect(-len / 2, -width / 2, len, width);
  ctx.fillStyle = WOOD_LIGHT;
  ctx.fillRect(-len / 2, -width / 2, len, 3);
  ctx.strokeStyle = WOOD_DARK;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-len / 2 + 6, 0);
  ctx.lineTo(len / 2 - 6, 0);
  ctx.stroke();
  ctx.fillStyle = WOOD_DARK;
  ctx.beginPath();
  ctx.arc(-len / 2 + 8, 0, 2.5, 0, Math.PI * 2);
  ctx.arc(len / 2 - 8, 0, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function crateShape(ctx, pts) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fillStyle = CRATE;
  ctx.fill();
  ctx.strokeStyle = WOOD_DARK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.strokeStyle = 'rgba(138, 95, 44, 0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function ballShape(ctx, p, r, fill) {
  ctx.save();
  const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, fill);
  g.addColorStop(1, '#5a6675');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(60, 70, 84, 0.6)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function wheelShape(ctx, p, r) {
  ctx.save();
  ctx.fillStyle = '#3f4750';
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#23282e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = '#c8ccd2';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i += 1) {
    const a = (i * Math.PI) / 2 + (p.x * 0.01 + p.y * 0.01);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + Math.cos(a) * (r - 4), p.y + Math.sin(a) * (r - 4));
    ctx.stroke();
  }
  ctx.fillStyle = '#9aa2ad';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function ropeShape(ctx, pts) {
  ctx.save();
  ctx.strokeStyle = ROPE_C;
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
  ctx.fillStyle = '#8a7a4a';
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function springShape(ctx, a, b) {
  ctx.save();
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  const nx = -dy / len;
  const ny = dx / len;
  ctx.translate(a.x, a.y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#8b93a1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  const coils = 6;
  for (let i = 1; i <= coils; i += 1) {
    const x = (len * i) / (coils + 1);
    const y = (i % 2 === 1 ? -10 : 10);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(len, 0);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#5a6675';
  for (const p of [a, b]) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function bombShape(ctx, p, r, fuse) {
  ctx.save();
  ctx.fillStyle = BOMB_C;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.arc(p.x - r * 0.3, p.y - r * 0.35, r * 0.28, 0, Math.PI * 2);
  ctx.fill();
  // Fuse.
  ctx.strokeStyle = '#6b4a1f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p.x, p.y - r);
  ctx.quadraticCurveTo(p.x + 8, p.y - r - 12, p.x + 4, p.y - r - 18);
  ctx.stroke();
  if (fuse > 0) {
    const spark = 3 + Math.random() * 4;
    ctx.fillStyle = '#ffb02e';
    ctx.beginPath();
    ctx.arc(p.x + 4, p.y - r - 18, spark, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function thrusterShape(ctx, p, r, thrusting) {
  ctx.save();
  if (thrusting) {
    const flick = 18 + Math.random() * 14;
    const g = ctx.createLinearGradient(p.x, p.y + r, p.x, p.y + r + flick + 18);
    g.addColorStop(0, '#ffd23e');
    g.addColorStop(0.5, '#ff7a2e');
    g.addColorStop(1, 'rgba(255, 80, 30, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y + r - 2);
    ctx.lineTo(p.x, p.y + r + flick + 16);
    ctx.lineTo(p.x + 8, p.y + r - 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = THRUST_C;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7e2f22';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffe9c9';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 3, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPart(ctx, part) {
  const ps = part.particles;
  switch (part.kind) {
    case 'plank': plankShape(ctx, ps[0], ps[ps.length - 1], part.data.w ?? 14); break;
    case 'crate': crateShape(ctx, ps); break;
    case 'ball': ballShape(ctx, ps[0], part.data.r, '#a8b6c6'); break;
    case 'wheel': wheelShape(ctx, ps[0], part.data.r); break;
    case 'rope': ropeShape(ctx, ps); break;
    case 'spring': springShape(ctx, ps[0], ps[1]); break;
    case 'bomb': bombShape(ctx, ps[0], part.data.r, part.fuse); break;
    case 'thruster': thrusterShape(ctx, ps[0], part.data.r, part.thrusting); break;
    default: break;
  }
}

function drawGhost(ctx, ghost) {
  if (!ghost) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  if (ghost.kind === 'plank') {
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    if (ghost.from) {
      ctx.moveTo(ghost.from.x, ghost.from.y);
      ctx.lineTo(ghost.x, ghost.y);
    } else {
      ctx.moveTo(ghost.x - 60, ghost.y);
      ctx.lineTo(ghost.x + 60, ghost.y);
    }
    ctx.stroke();
  } else if (ghost.kind === 'crate') {
    ctx.strokeRect(ghost.x - 28, ghost.y - 28, 56, 56);
  } else if (ghost.kind === 'rope') {
    ctx.beginPath();
    ctx.moveTo(ghost.x, ghost.y);
    ctx.lineTo(ghost.x, ghost.y + 150);
    ctx.stroke();
  } else if (ghost.kind === 'spring') {
    ctx.beginPath();
    ctx.moveTo(ghost.x - 55, ghost.y);
    ctx.lineTo(ghost.x + 55, ghost.y);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(ghost.x, ghost.y, ghost.kind === 'wheel' ? 24 : 18, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawEffects(ctx, effects) {
  for (const e of effects) {
    if (e.kind === 'boom') {
      const t = 1 - e.age / e.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t);
      const g = ctx.createRadialGradient(e.x, e.y, 4, e.x, e.y, e.r * (1.6 - t * 0.6));
      g.addColorStop(0, '#fff3c4');
      g.addColorStop(0.4, '#ffb02e');
      g.addColorStop(1, 'rgba(255, 90, 30, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * (1.6 - t * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (e.kind === 'dust') {
      const t = 1 - e.age / e.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, t * 0.5);
      ctx.fillStyle = '#d8cbb0';
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r * (1 + (1 - t)), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

/** Draw the whole scene. `ui` carries selection, ghost preview and effects. */
export function render(ctx, world, parts, ui) {
  const w = world.width;
  const h = world.height;
  sky(ctx, w, h, world.groundY);
  for (const s of world.statics) drawStatic(ctx, s);
  ground(ctx, w, h, world.groundY);
  for (const part of parts) drawPart(ctx, part);
  // Selection ring around the selected part.
  if (ui.selected) {
    ctx.save();
    ctx.strokeStyle = '#2f7de1';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 5]);
    const xs = ui.selected.particles.map((p) => p.x);
    const ys = ui.selected.particles.map((p) => p.y);
    const x0 = Math.min(...xs) - 14;
    const x1 = Math.max(...xs) + 14;
    const y0 = Math.min(...ys) - 14;
    const y1 = Math.max(...ys) + 14;
    ctx.strokeRect(x0, y0, x1 - x0, y1 - y0);
    ctx.restore();
  }
  drawGhost(ctx, ui.ghost);
  drawEffects(ctx, ui.effects);
  if (!world.running) {
    ctx.save();
    ctx.fillStyle = 'rgba(20, 30, 44, 0.25)';
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }
}
