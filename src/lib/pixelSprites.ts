import { FIELD_H, FIELD_W, GOAL_BOTTOM, GOAL_TOP, getStadiumById } from '../data/gameCatalog.ts';
import type { MatchReplay, PlayerAvatar, StadiumId, TeamKitDef } from '../types/game.ts';
import stadiumHeroUrl from '../assets/images/pixel_stadium_hero_1798065103520.jpg';

// Supersampled offscreen resolution for razor-sharp turf & concrete textures
const PITCH_SCALE = 1.5;

export function drawTeamFlagSvgBars(team: TeamKitDef): [string, string, string] {
  return team.flagColors;
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const grassCache = new Map<StadiumId, HTMLCanvasElement>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number) {
  const r = Math.round(a[0] + (b[0] - a[0]) * t);
  const g = Math.round(a[1] + (b[1] - a[1]) * t);
  const bl = Math.round(a[2] + (b[2] - a[2]) * t);
  return `rgb(${r},${g},${bl})`;
}

function shadeHex(hex: string, factor: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clamp(r * factor)},${clamp(g * factor)},${clamp(b * factor)})`;
}

function isLightColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  return r * 0.299 + g * 0.587 + b * 0.114 > 175;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

/**
 * Generates a supersampled photorealistic 360° stadium bowl & real mowed grass pitch
 * once per arena and caches it for locked 60fps gameplay.
 */
function getRealGrassPitchCanvas(stadiumId: StadiumId): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const cached = grassCache.get(stadiumId);
  if (cached) return cached;

  try {
    const stadium = getStadiumById(stadiumId);
    const nightMode = stadium.weather === 'night';
    const rainMode = stadium.weather === 'rain';
    const sunMode = stadiumId === 'sol';

    const off = document.createElement('canvas');
    off.width = Math.round(FIELD_W * PITCH_SCALE);
    off.height = Math.round(FIELD_H * PITCH_SCALE);
    const c = off.getContext('2d');
    if (!c) return null;

    c.scale(PITCH_SCALE, PITCH_SCALE);

    const seed =
      stadiumId === 'maracana' ? 1041 : stadiumId === 'noturna' ? 2089 : stadiumId === 'sol' ? 3191 : 4217;
    const rnd = mulberry32(seed);

    // 1) Deep concrete 360° stadium bowl surrounding all 4 sides
    c.fillStyle = nightMode ? '#050b13' : rainMode ? '#081217' : '#0b1510';
    c.fillRect(0, 0, FIELD_W, FIELD_H);

    // Subtle concrete seating tier risers around entire bowl (top, bottom, left & right ends!)
    const bowlGradTop = c.createLinearGradient(0, 0, 0, 26);
    bowlGradTop.addColorStop(0, nightMode ? '#070e18' : '#0b1511');
    bowlGradTop.addColorStop(0.5, nightMode ? '#111e2e' : '#1b2c23');
    bowlGradTop.addColorStop(1, nightMode ? '#1e3044' : '#2a4135');
    c.fillStyle = bowlGradTop;
    c.fillRect(0, 0, FIELD_W, 25);

    const bowlGradBot = c.createLinearGradient(0, FIELD_H - 25, 0, FIELD_H);
    bowlGradBot.addColorStop(0, nightMode ? '#1e3044' : '#2a4135');
    bowlGradBot.addColorStop(0.5, nightMode ? '#111e2e' : '#1b2c23');
    bowlGradBot.addColorStop(1, nightMode ? '#070e18' : '#0b1511');
    c.fillStyle = bowlGradBot;
    c.fillRect(0, FIELD_H - 25, FIELD_W, 25);

    // Left & right end-zone stands (behind both goals!)
    const bowlGradLeft = c.createLinearGradient(0, 0, 24, 0);
    bowlGradLeft.addColorStop(0, nightMode ? '#060c15' : '#0a1410');
    bowlGradLeft.addColorStop(0.6, nightMode ? '#142234' : '#1d3026');
    bowlGradLeft.addColorStop(1, nightMode ? '#21354a' : '#2c4236');
    c.fillStyle = bowlGradLeft;
    c.fillRect(0, 0, 22, FIELD_H);

    const bowlGradRight = c.createLinearGradient(FIELD_W - 22, 0, FIELD_W, 0);
    bowlGradRight.addColorStop(0, nightMode ? '#21354a' : '#2c4236');
    bowlGradRight.addColorStop(0.4, nightMode ? '#142234' : '#1d3026');
    bowlGradRight.addColorStop(1, nightMode ? '#060c15' : '#0a1410');
    c.fillStyle = bowlGradRight;
    c.fillRect(FIELD_W - 22, 0, 22, FIELD_H);

    // Architectural concrete terrace step lines
    c.fillStyle = 'rgba(255,255,255,0.055)';
    for (let y = 3; y < 22; y += 4.8) {
      c.fillRect(0, y, FIELD_W, 0.9);
      c.fillRect(0, FIELD_H - y - 1, FIELD_W, 0.9);
    }
    for (let x = 4; x < 20; x += 5.2) {
      c.fillRect(x, 22, 0.9, FIELD_H - 44);
      c.fillRect(FIELD_W - x - 1, 22, 0.9, FIELD_H - 44);
    }

    // Yellow-striped safety stair aisles
    for (let x = 86; x < FIELD_W - 50; x += 128) {
      c.fillStyle = 'rgba(250, 204, 21, 0.14)';
      c.fillRect(x, 0, 6, 20);
      c.fillRect(x, FIELD_H - 20, 6, 20);
      c.fillStyle = 'rgba(0,0,0,0.42)';
      c.fillRect(x + 1, 0, 4, 20);
      c.fillRect(x + 1, FIELD_H - 20, 4, 20);
    }
    // End-zone stair aisles
    [118, FIELD_H - 124].forEach((sy) => {
      c.fillStyle = 'rgba(250, 204, 21, 0.14)';
      c.fillRect(0, sy, 18, 6);
      c.fillRect(FIELD_W - 18, sy, 18, 6);
    });

    // Subtle dark-slate synthetic running track surround apron
    const apronColor = nightMode ? '#101d2b' : rainMode ? '#13222a' : sunMode ? '#3f2c24' : '#302522';
    c.fillStyle = apronColor;
    c.fillRect(19, 21, FIELD_W - 38, FIELD_H - 42);
    // Fine track texture grain
    c.fillStyle = 'rgba(255,255,255,0.03)';
    for (let i = 0; i < 420; i++) {
      c.fillRect(20 + rnd() * (FIELD_W - 40), 22 + rnd() * (FIELD_H - 44), 1.4, 0.9);
    }

    // Pitch perimeter grass turf border + recessed curb shadow
    const playX = 28;
    const playY = 28;
    const playW = FIELD_W - 56;
    const playH = FIELD_H - 56;

    c.fillStyle = 'rgba(0,0,0,0.46)';
    drawRoundedRectPath(c, playX - 8, playY - 8, playW + 16, playH + 16, 4);
    c.fill();

    const surroundGrad = c.createLinearGradient(0, playY - 6, 0, playY + playH + 6);
    surroundGrad.addColorStop(0, nightMode ? '#092217' : sunMode ? '#1b4719' : '#0f301d');
    surroundGrad.addColorStop(0.5, nightMode ? '#0e2d1f' : sunMode ? '#225820' : '#143d23');
    surroundGrad.addColorStop(1, nightMode ? '#092217' : sunMode ? '#1b4719' : '#0f301d');
    c.fillStyle = surroundGrad;
    c.fillRect(playX - 6, playY - 6, playW + 12, playH + 12);

    // 2) Authentic multi-tone European broadcast turf stripes
    const darkBase: [number, number, number] = nightMode
      ? [15, 64, 42]
      : sunMode
        ? [36, 108, 34]
        : rainMode
          ? [17, 72, 48]
          : [25, 99, 44];
    const lightBase: [number, number, number] = nightMode
      ? [26, 94, 59]
      : sunMode
        ? [60, 144, 48]
        : rainMode
          ? [29, 98, 66]
          : [41, 134, 59];
    const dryTip: [number, number, number] = sunMode
      ? [164, 198, 86]
      : nightMode
        ? [82, 162, 106]
        : rainMode
          ? [78, 148, 114]
          : [122, 186, 82];
    const deepShadow: [number, number, number] = nightMode ? [7, 30, 20] : [11, 46, 20];

    const stripes = 18;
    const sw = playW / stripes;
    for (let i = 0; i < stripes; i++) {
      const isLight = i % 2 === 0;
      const base = isLight ? lightBase : darkBase;
      const sg = c.createLinearGradient(playX + i * sw, playY, playX + i * sw, playY + playH);
      sg.addColorStop(0, mixRgb(base, deepShadow, 0.2));
      sg.addColorStop(0.24, mixRgb(base, dryTip, isLight ? 0.05 : 0.01));
      sg.addColorStop(0.5, mixRgb(base, dryTip, isLight ? 0.14 : 0.045));
      sg.addColorStop(0.76, mixRgb(base, dryTip, isLight ? 0.04 : 0.01));
      sg.addColorStop(1, mixRgb(base, deepShadow, 0.24));
      c.fillStyle = sg;
      c.fillRect(playX + i * sw, playY, sw + 0.7, playH);

      // Subtle mower roller edge line
      c.fillStyle = isLight ? 'rgba(255,255,255,0.038)' : 'rgba(0,0,0,0.06)';
      c.fillRect(playX + i * sw, playY, 1.0, playH);
    }

    // Subtle cross-mow diamond sheen (like Premier League / Champions League)
    const hStripes = 10;
    const sh = playH / hStripes;
    for (let j = 0; j < hStripes; j++) {
      c.fillStyle =
        j % 2 === 0
          ? sunMode
            ? 'rgba(255, 250, 206, 0.055)'
            : 'rgba(215, 255, 224, 0.045)'
          : 'rgba(0, 18, 8, 0.05)';
      c.fillRect(playX, playY + j * sh, playW, sh);
    }

    // Per-pixel natural organic soil/grass micro-grain
    const pxX = Math.round(playX * PITCH_SCALE);
    const pxY = Math.round(playY * PITCH_SCALE);
    const pxW = Math.round(playW * PITCH_SCALE);
    const pxH = Math.round(playH * PITCH_SCALE);
    const img = c.getImageData(pxX, pxY, pxW, pxH);
    const d = img.data;
    for (let y = 0; y < pxH; y++) {
      const streak = ((rnd() - 0.5) * 5) | 0;
      const rowOffset = y * pxW * 4;
      for (let x = 0; x < pxW; x++) {
        const idx = rowOffset + x * 4;
        const delta = (((rnd() - 0.5) * 26) | 0) + (streak >> 1);
        d[idx] = Math.max(0, Math.min(255, d[idx] + (delta >> 1)));
        d[idx + 1] = Math.max(0, Math.min(255, d[idx + 1] + delta));
        d[idx + 2] = Math.max(0, Math.min(255, d[idx + 2] + (delta >> 1)));
      }
    }
    c.putImageData(img, pxX, pxY);

    // Subtle organic moisture & sunlit patches
    for (let p = 0; p < 52; p++) {
      const px0 = playX + rnd() * playW;
      const py0 = playY + rnd() * playH;
      const rx = 24 + rnd() * 54;
      const ry = 16 + rnd() * 34;
      const g = c.createRadialGradient(px0, py0, 2, px0, py0, rx);
      if (p % 3 === 0) {
        g.addColorStop(0, sunMode ? 'rgba(195, 224, 92, 0.1)' : 'rgba(108, 208, 98, 0.08)');
      } else if (p % 3 === 1) {
        g.addColorStop(0, 'rgba(6, 32, 12, 0.11)');
      } else {
        g.addColorStop(0, rainMode ? 'rgba(14, 116, 144, 0.085)' : 'rgba(136, 122, 54, 0.05)');
      }
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.save();
      c.translate(px0, py0);
      c.scale(1, ry / rx);
      c.fillStyle = g;
      c.beginPath();
      c.arc(0, 0, rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Crisp individual grass blades & dense V-tufts
    const bladePalettes = [
      mixRgb(darkBase, deepShadow, 0.52),
      mixRgb(lightBase, dryTip, 0.36),
      mixRgb(darkBase, hexToRgb(stadium.grassA), 0.55),
      sunMode ? 'rgba(238, 244, 152, 0.42)' : 'rgba(192, 246, 154, 0.32)',
    ];
    for (let bi = 0; bi < bladePalettes.length; bi++) {
      c.fillStyle = bladePalettes[bi];
      const count = bi === 3 ? 1300 : 2400;
      for (let i = 0; i < count; i++) {
        const gx = playX - 5 + rnd() * (playW + 10);
        const gy = playY - 5 + rnd() * (playH + 10);
        c.fillRect(gx, gy, rnd() < 0.72 ? 0.78 : 1.35, 1.5 + rnd() * 2.5);
      }
    }

    c.lineWidth = 0.65;
    for (let t = 0; t < 480; t++) {
      const tx = playX + rnd() * playW;
      const ty = playY + rnd() * playH;
      c.strokeStyle = t % 2 === 0 ? 'rgba(10, 48, 20, 0.3)' : 'rgba(196, 246, 146, 0.24)';
      c.beginPath();
      c.moveTo(tx - 1.3, ty + 1.4);
      c.lineTo(tx - 2.2, ty - 1.2);
      c.moveTo(tx, ty + 1.5);
      c.lineTo(tx + 0.3, ty - 1.7);
      c.moveTo(tx + 1.2, ty + 1.3);
      c.lineTo(tx + 2.0, ty - 1.0);
      c.stroke();
    }

    // Rain puddles reflecting overcast broadcast sky
    if (rainMode) {
      const puddles = [
        [195, 118, 46, 19],
        [585, 382, 54, 21],
        [365, 318, 36, 15],
        [612, 148, 38, 15],
        [152, 342, 40, 16],
        [435, 112, 34, 14],
      ];
      puddles.forEach(([px0, py0, rx, ry]) => {
        const pg = c.createRadialGradient(px0 - 6, py0 - 3, 2, px0, py0, rx);
        pg.addColorStop(0, 'rgba(186, 230, 253, 0.24)');
        pg.addColorStop(0.55, 'rgba(14, 116, 144, 0.16)');
        pg.addColorStop(1, 'rgba(14, 116, 144, 0)');
        c.save();
        c.translate(px0, py0);
        c.scale(1, ry / rx);
        c.fillStyle = pg;
        c.beginPath();
        c.arc(0, 0, rx, 0, Math.PI * 2);
        c.fill();
        c.restore();
      });
    }

    // Authentic worn soil inside 6-yard goalmouths, penalty spots & kickoff circle
    const drawWearPatch = (wx: number, wy: number, rx: number, ry: number, strength: number) => {
      const grad = c.createRadialGradient(wx, wy, 2, wx, wy, rx);
      grad.addColorStop(0, `rgba(122, 86, 44, ${strength})`);
      grad.addColorStop(0.45, `rgba(92, 76, 38, ${strength * 0.56})`);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      c.save();
      c.translate(wx, wy);
      c.scale(1, ry / rx);
      c.fillStyle = grad;
      c.beginPath();
      c.arc(0, 0, rx, 0, Math.PI * 2);
      c.fill();
      c.restore();
      for (let s = 0; s < 170; s++) {
        const ang = rnd() * Math.PI * 2;
        const dist = Math.sqrt(rnd());
        const sx = wx + Math.cos(ang) * rx * dist * 0.9;
        const sy = wy + Math.sin(ang) * ry * dist * 0.9;
        c.fillStyle =
          s % 3 === 0 ? `rgba(156, 118, 68, ${strength * 0.9})` : `rgba(68, 48, 24, ${strength * 0.72})`;
        c.fillRect(sx, sy, 1.1, 1.2);
      }
    };
    drawWearPatch(playX + 18, FIELD_H / 2, 30, 58, 0.38);
    drawWearPatch(FIELD_W - playX - 18, FIELD_H / 2, 30, 58, 0.38);
    drawWearPatch(playX + 81, FIELD_H / 2, 13, 13, 0.3);
    drawWearPatch(FIELD_W - playX - 81, FIELD_H / 2, 13, 13, 0.3);
    drawWearPatch(FIELD_W / 2, FIELD_H / 2, 24, 24, 0.16);

    if (rainMode) {
      const wet = c.createLinearGradient(playX, playY, playX + playW, playY + playH);
      wet.addColorStop(0, 'rgba(186, 230, 253, 0.08)');
      wet.addColorStop(0.5, 'rgba(255, 255, 255, 0.02)');
      wet.addColorStop(1, 'rgba(186, 230, 253, 0.13)');
      c.fillStyle = wet;
      c.fillRect(playX, playY, playW, playH);
    }

    // 3) Crisp sprayed white pitch chalk markings with realistic softness
    const drawChalk = (fn: () => void) => {
      c.save();
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      c.lineWidth = 4.4;
      fn();
      c.strokeStyle = 'rgba(248, 250, 252, 0.92)';
      c.lineWidth = 2.05;
      fn();
      c.restore();
    };

    drawChalk(() => c.strokeRect(playX + 2, playY + 2, playW - 4, playH - 4));
    drawChalk(() => {
      c.beginPath();
      c.moveTo(FIELD_W / 2, playY + 2);
      c.lineTo(FIELD_W / 2, playY + playH - 2);
      c.stroke();
    });
    drawChalk(() => {
      c.beginPath();
      c.arc(FIELD_W / 2, FIELD_H / 2, 56, 0, Math.PI * 2);
      c.stroke();
    });
    drawChalk(() => {
      c.strokeRect(playX + 2, FIELD_H / 2 - 116, 110, 232);
      c.strokeRect(FIELD_W - playX - 112, FIELD_H / 2 - 116, 110, 232);
      c.strokeRect(playX + 2, FIELD_H / 2 - 60, 44, 120);
      c.strokeRect(FIELD_W - playX - 46, FIELD_H / 2 - 60, 44, 120);
    });
    drawChalk(() => {
      c.beginPath();
      c.arc(playX + 80, FIELD_H / 2, 38, -0.78, 0.78);
      c.stroke();
      c.beginPath();
      c.arc(FIELD_W - playX - 80, FIELD_H / 2, 38, Math.PI - 0.78, Math.PI + 0.78);
      c.stroke();
    });
    drawChalk(() => {
      const corners: Array<[number, number, number, number]> = [
        [playX + 2, playY + 2, 0, Math.PI / 2],
        [FIELD_W - playX - 2, playY + 2, Math.PI / 2, Math.PI],
        [playX + 2, FIELD_H - playY - 2, -Math.PI / 2, 0],
        [FIELD_W - playX - 2, FIELD_H - playY - 2, Math.PI, Math.PI * 1.5],
      ];
      corners.forEach(([x, y, a1, a2]) => {
        c.beginPath();
        c.arc(x, y, 13, a1, a2);
        c.stroke();
      });
    });

    // Subtle coaching technical area boxes on top touchline
    c.save();
    c.strokeStyle = 'rgba(248, 250, 252, 0.45)';
    c.lineWidth = 1;
    c.setLineDash([4, 3]);
    c.strokeRect(FIELD_W / 2 - 112, playY - 4.5, 68, 6.5);
    c.strokeRect(FIELD_W / 2 + 44, playY - 4.5, 68, 6.5);
    c.restore();

    const drawSpot = (sx: number, sy: number, r: number) => {
      c.fillStyle = 'rgba(255,255,255,0.28)';
      c.beginPath();
      c.arc(sx, sy, r + 1.8, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(248,250,252,0.96)';
      c.beginPath();
      c.arc(sx, sy, r, 0, Math.PI * 2);
      c.fill();
    };
    drawSpot(FIELD_W / 2, FIELD_H / 2, 3.6);
    drawSpot(playX + 81, FIELD_H / 2, 3.0);
    drawSpot(FIELD_W - playX - 81, FIELD_H / 2, 3.0);

    // Grass blades gently poking over painted chalk
    c.fillStyle = mixRgb(darkBase, deepShadow, 0.25);
    for (let i = 0; i < 650; i++) {
      const onH = i % 2 === 0;
      const bx = onH
        ? playX + rnd() * playW
        : (i % 4 === 1 ? playX + 2 : FIELD_W - playX - 2) + (rnd() - 0.5) * 3.6;
      const by = onH
        ? (i % 4 === 0 ? playY + 2 : FIELD_H - playY - 2) + (rnd() - 0.5) * 3.6
        : playY + rnd() * playH;
      c.fillRect(bx, by, 1.0, 1.4);
    }

    // 4) Team dugouts with glass canopies & reserve bench dots
    const drawDugout = (dx: number, dy: number, teamTint: string) => {
      c.fillStyle = 'rgba(0,0,0,0.48)';
      drawRoundedRectPath(c, dx + 2, dy + 2, 62, 7.5, 2.5);
      c.fill();
      const glass = c.createLinearGradient(dx, dy, dx, dy + 7);
      glass.addColorStop(0, 'rgba(226,232,240,0.58)');
      glass.addColorStop(0.5, teamTint);
      glass.addColorStop(1, 'rgba(15,23,42,0.82)');
      c.fillStyle = glass;
      drawRoundedRectPath(c, dx, dy, 62, 7, 2.2);
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.42)';
      c.lineWidth = 0.7;
      c.stroke();
    };
    drawDugout(FIELD_W / 2 - 109, 17, 'rgba(250, 204, 21, 0.35)');
    drawDugout(FIELD_W / 2 + 47, 17, 'rgba(56, 189, 248, 0.35)');

    // Broadcast camera photographers seated behind both endlines
    const drawPhotographer = (px0: number, py0: number) => {
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.beginPath();
      c.ellipse(px0, py0 + 2, 3.2, 2.2, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#f97316'; // press bib
      c.beginPath();
      c.arc(px0, py0, 2.2, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#0f172a';
      c.fillRect(px0 < FIELD_W / 2 ? px0 + 1.5 : px0 - 4.2, py0 - 0.8, 2.8, 1.6);
    };
    [136, 162, 336, 364].forEach((py0) => {
      drawPhotographer(22.5, py0);
      drawPhotographer(FIELD_W - 22.5, py0);
    });

    // 5) Realistic stadium roof overhang shadows
    const edgeTop = c.createLinearGradient(0, playY, 0, playY + 52);
    edgeTop.addColorStop(0, nightMode ? 'rgba(0,0,0,0.36)' : 'rgba(0,0,0,0.3)');
    edgeTop.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = edgeTop;
    c.fillRect(playX, playY, playW, 52);

    const edgeBot = c.createLinearGradient(0, playY + playH, 0, playY + playH - 52);
    edgeBot.addColorStop(0, nightMode ? 'rgba(0,0,0,0.38)' : 'rgba(0,0,0,0.34)');
    edgeBot.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = edgeBot;
    c.fillRect(playX, playY + playH - 52, playW, 52);

    // Subtle sunlit diagonal atmospheric wash on clear daytime arenas
    if (sunMode || stadiumId === 'maracana') {
      const diag = c.createLinearGradient(0, 0, FIELD_W, FIELD_H);
      diag.addColorStop(0, sunMode ? 'rgba(255, 250, 204, 0.14)' : 'rgba(255, 198, 118, 0.14)');
      diag.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      diag.addColorStop(1, 'rgba(0, 18, 10, 0.18)');
      c.fillStyle = diag;
      c.fillRect(playX, playY, playW, playH);
    }

    // Recessed 3D shadows inside both goal mouths
    const goalH = GOAL_BOTTOM - GOAL_TOP;
    const gL = c.createLinearGradient(4, 0, 30, 0);
    gL.addColorStop(0, 'rgba(0,0,0,0.58)');
    gL.addColorStop(1, 'rgba(0,0,0,0.16)');
    c.fillStyle = gL;
    c.fillRect(4, GOAL_TOP, 26, goalH);

    const gR = c.createLinearGradient(FIELD_W - 4, 0, FIELD_W - 30, 0);
    gR.addColorStop(0, 'rgba(0,0,0,0.58)');
    gR.addColorStop(1, 'rgba(0,0,0,0.16)');
    c.fillStyle = gR;
    c.fillRect(FIELD_W - 30, GOAL_TOP, 26, goalH);

    // Soft broadcast lens vignette
    const vig = c.createRadialGradient(FIELD_W / 2, FIELD_H / 2, 235, FIELD_W / 2, FIELD_H / 2, 475);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, nightMode ? 'rgba(2, 6, 16, 0.44)' : 'rgba(4, 14, 8, 0.28)');
    c.fillStyle = vig;
    c.fillRect(0, 0, FIELD_W, FIELD_H);

    grassCache.set(stadiumId, off);
    return off;
  } catch (err) {
    console.warn('Grass canvas fallback:', err);
    return null;
  }
}

export function drawStadiumField(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  stadiumIdOrNight: StadiumId | boolean = 'maracana',
  goalRipple = { side: '' as '' | 'home' | 'away', amount: 0 },
  goalCelebrateTimer = 0
) {
  const stadiumId: StadiumId =
    typeof stadiumIdOrNight === 'boolean'
      ? stadiumIdOrNight
        ? 'noturna'
        : 'maracana'
      : stadiumIdOrNight;
  const stadium = getStadiumById(stadiumId);
  const nightMode = stadium.weather === 'night';
  const rainMode = stadium.weather === 'rain';
  const sunMode = stadiumId === 'sol';

  // 1) Blit supersampled 360° stadium & realistic grass pitch
  const cached = getRealGrassPitchCanvas(stadiumId);
  if (cached) {
    ctx.drawImage(cached, 0, 0, FIELD_W, FIELD_H);
  } else {
    ctx.fillStyle = stadium.grassA;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);
  }

  // 2) Dense 360° realistic animated crowd (top, bottom, AND left/right behind goals!)
  const crowdColors = stadium.crowdColors;
  const skinTones = ['#f1c7a5', '#e6b18a', '#d99e73', '#a66b46', '#6b4226'];
  const hairTones = ['#1e1612', '#3b2416', '#5c3a21', '#d4a359', '#0f172a'];
  const hype = goalCelebrateTimer > 0 ? 12.5 : 3.8;
  const baseAmp = goalCelebrateTimer > 0 ? 2.5 : 0.55;

  const drawFan = (
    fx: number,
    fy: number,
    idx: number,
    row: number,
    isBottom: boolean,
    waveBoost: number,
    skipAisleCheck = false
  ) => {
    if (!skipAisleCheck && (fx + 4) % 128 < 9) return;
    const bounce = Math.sin(timeSec * hype + idx * 0.9 + row * 1.4) * baseAmp - waveBoost * 2.8;
    const cheering = goalCelebrateTimer > 0 || waveBoost > 0.48 || (idx + row) % 10 === 0;
    const jersey =
      idx < 38
        ? crowdColors[(idx + row) % Math.max(1, Math.min(3, crowdColors.length))]
        : crowdColors[(idx + row + 2) % crowdColors.length];
    const skin = skinTones[(idx * 3 + row * 7) % skinTones.length];
    const hair = hairTones[(idx * 5 + row * 3) % hairTones.length];
    const capColor = idx % 9 === 0 ? '#facc15' : idx % 13 === 0 ? '#dc2626' : null;
    const dy = fy + (isBottom ? -bounce : bounce);

    ctx.fillStyle = 'rgba(0,0,0,0.36)';
    ctx.beginPath();
    ctx.ellipse(fx, dy + 3.6, 4.3, 2.1, 0, 0, Math.PI * 2);
    ctx.fill();

    if (cheering) {
      const armWave = Math.sin(timeSec * (goalCelebrateTimer > 0 ? 14 : 6.2) + idx) * 1.2;
      ctx.strokeStyle = skin;
      ctx.lineWidth = 1.3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(fx - 3.3, dy + 1.2);
      ctx.lineTo(fx - 4.8, dy - 3.1 + armWave);
      ctx.moveTo(fx + 3.3, dy + 1.2);
      ctx.lineTo(fx + 4.8, dy - 3.1 - armWave);
      ctx.stroke();
    }

    ctx.fillStyle = row === 0 ? shadeHex(jersey, 0.7) : jersey;
    drawRoundedRectPath(ctx, fx - 3.8, dy - 0.2, 7.6, 5.6, 2.4);
    ctx.fill();

    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.arc(fx, dy - 2.1, 2.25, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = capColor || hair;
    ctx.beginPath();
    ctx.ellipse(fx, dy - 3.35, 2.35, 1.35, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    if (goalCelebrateTimer > 0 && idx % 6 === 0) {
      const sw = Math.sin(timeSec * 12 + idx) * 0.9;
      ctx.fillStyle = idx % 12 === 0 ? '#facc15' : jersey;
      ctx.fillRect(fx - 5, dy - 7.4 + sw, 10, 1.9);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx - 2.2, dy - 7.4 + sw, 4.4, 1.9);
    }

    if (row === 0 && !skipAisleCheck && (idx % 10 === 0 || (goalCelebrateTimer > 0 && idx % 4 === 0))) {
      const px = fx + 4.2;
      const py = dy - 9.5;
      ctx.strokeStyle = 'rgba(226,232,240,0.8)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(px, dy + 2.8);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.fillStyle = idx % 20 === 0 ? '#facc15' : idx % 2 === 0 ? '#dc2626' : '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + 7.2, py + 1.3 + Math.sin(timeSec * 9.5 + idx) * 1.4);
      ctx.lineTo(px, py + 4.5);
      ctx.closePath();
      ctx.fill();
    }
  };

  // Sweeping stadium wave across top & bottom bowls
  const wavePosTop = ((timeSec * 13) % 98) - 10;
  const wavePosBot = ((timeSec * 13 + 46) % 98) - 10;
  for (let i = 0; i < 76; i++) {
    const cx = 12 + i * 10.3;
    const wTop = Math.max(0, 1 - Math.abs(i - wavePosTop) / 5.5);
    const wBot = Math.max(0, 1 - Math.abs(i - wavePosBot) / 5.5);
    drawFan(cx, 5.4, i, 0, false, wTop);
    drawFan(cx, FIELD_H - 17.5, i, 0, true, wBot);
    drawFan(cx + 4.6, 12.2, i + 76, 1, false, wTop * 0.85);
    drawFan(cx + 4.6, FIELD_H - 10.5, i + 76, 1, true, wBot * 0.85);
  }

  // Left & Right End-Zone stands behind the goal areas (skip behind goal mouth depth so nets stay razor crisp)
  for (let j = 0; j < 39; j++) {
    const fy = 32 + j * 11.4;
    if (fy > GOAL_TOP - 8 && fy < GOAL_BOTTOM + 8) continue;
    if (Math.abs(fy - 121) < 7 || Math.abs(fy - (FIELD_H - 121)) < 7) continue;
    drawFan(7.5, fy, j + 160, 0, false, 0, true);
    drawFan(14.5, fy + 4.5, j + 200, 1, false, 0, true);
    drawFan(FIELD_W - 14.5, fy + 4.5, j + 240, 1, true, 0, true);
    drawFan(FIELD_W - 7.5, fy, j + 280, 0, true, 0, true);
  }

  // Subtle camera flashes across all stands
  const flashSeed = Math.floor(timeSec * 5.5);
  const flashCount = goalCelebrateTimer > 0 ? 9 : nightMode ? 4 : 2;
  for (let f = 0; f < flashCount; f++) {
    const h = Math.sin((flashSeed + f * 17.3) * 12.9898) * 43758.5453;
    const frac = h - Math.floor(h);
    const fx = 28 + frac * (FIELD_W - 56);
    const fy = (flashSeed + f) % 2 === 0 ? 5 + ((frac * 12) % 10) : FIELD_H - 18 + ((frac * 11) % 10);
    const fg = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, 11);
    fg.addColorStop(0, 'rgba(255,255,255,0.92)');
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, fy, 11, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3) Modern glossy broadcast LED perimeter advertising ribbon
  const drawBoardBar = (y: number, flip: boolean) => {
    ctx.fillStyle = '#060c14';
    ctx.fillRect(26, y, FIELD_W - 52, 7.2);
    if (goalCelebrateTimer > 0) {
      const flash = Math.floor(timeSec * 10) % 2 === 0;
      const g = ctx.createLinearGradient(26, y, FIELD_W - 26, y);
      g.addColorStop(0, flash ? '#facc15' : '#10b981');
      g.addColorStop(0.5, flash ? '#fef08a' : '#38bdf8');
      g.addColorStop(1, flash ? '#f97316' : '#facc15');
      ctx.fillStyle = g;
      ctx.fillRect(28, y + 1, FIELD_W - 56, 5.2);
      ctx.font = '800 5.6px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#05110a';
      for (let gx = 90; gx < FIELD_W - 60; gx += 120) {
        ctx.fillText('GOL!', gx, y + 5.2);
      }
      return;
    }
    const labels = ['PIXGOL', 'LIVE ARENA', 'FUTEBOL 2D', 'FINAL'];
    const scroll = Math.floor(timeSec * 1.4) % labels.length;
    for (let i = 0; i < 12; i++) {
      const x = 30 + i * 62;
      const on = (i + scroll) % 2 === 0;
      const col = flip
        ? on
          ? '#0f172a'
          : nightMode
            ? '#0284c7'
            : '#047857'
        : on
          ? nightMode
            ? '#0f172a'
            : '#1e293b'
          : '#b45309';
      const lg = ctx.createLinearGradient(x, y, x, y + 6.5);
      lg.addColorStop(0, col);
      lg.addColorStop(1, shadeHex(col, 0.55));
      ctx.fillStyle = lg;
      ctx.fillRect(x, y + 1, 56, 5);
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = '700 4.3px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(labels[(i + scroll) % labels.length], x + 28, y + 5);
    }
  };
  drawBoardBar(20.2, false);
  drawBoardBar(FIELD_H - 27.4, true);

  // 4) Fluttering corner flags with grounded shadows
  const playX = 28;
  const playY = 28;
  const cornerPts: Array<[number, number]> = [
    [playX + 2, playY + 2],
    [FIELD_W - playX - 2, playY + 2],
    [playX + 2, FIELD_H - playY - 2],
    [FIELD_W - playX - 2, FIELD_H - playY - 2],
  ];
  cornerPts.forEach(([x, y], idx) => {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(x + 3.5, y + 1.2, 5.2, 2.0, 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y + 1);
    ctx.lineTo(x, y - 10);
    ctx.stroke();
    const wave = Math.sin(timeSec * 6.5 + idx) * 2.1;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.moveTo(x, y - 10);
    ctx.lineTo(x + 7.5, y - 8 + wave * 0.45);
    ctx.lineTo(x, y - 4.8);
    ctx.closePath();
    ctx.fill();
  });

  // 5) 3D realistic goals with angled rear stanchions & diamond mesh netting
  const goalH = GOAL_BOTTOM - GOAL_TOP;
  const rippleLeft = goalRipple.side === 'away' ? Math.sin(timeSec * 36) * goalRipple.amount * 6.5 : 0;
  const rippleRight = goalRipple.side === 'home' ? Math.sin(timeSec * 36) * goalRipple.amount * 6.5 : 0;

  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(4 + rippleLeft * 0.45, GOAL_TOP, 26, goalH);
  ctx.fillRect(FIELD_W - 30 + rippleRight * 0.45, GOAL_TOP, 26, goalH);

  // Subtle diagonal diamond mesh inside nets
  ctx.save();
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.52)';
  ctx.lineWidth = 0.72;
  for (let y = GOAL_TOP; y <= GOAL_BOTTOM; y += 6) {
    const wy = (y - FIELD_H / 2) / 55;
    const waveL = rippleLeft * (1 - Math.abs(wy));
    const waveR = rippleRight * (1 - Math.abs(wy));
    ctx.beginPath();
    ctx.moveTo(4 + waveL, y);
    ctx.lineTo(30, y);
    ctx.moveTo(FIELD_W - 30, y);
    ctx.lineTo(FIELD_W - 4 + waveR, y);
    ctx.stroke();
  }
  for (let x = 4; x <= 28; x += 5) {
    ctx.beginPath();
    ctx.moveTo(x + rippleLeft * (1 - x / 30), GOAL_TOP);
    ctx.lineTo(x + rippleLeft * (1 - x / 30), GOAL_BOTTOM);
    ctx.moveTo(FIELD_W - x + rippleRight * (1 - x / 30), GOAL_TOP);
    ctx.lineTo(FIELD_W - x + rippleRight * (1 - x / 30), GOAL_BOTTOM);
    ctx.stroke();
  }
  ctx.restore();

  // Grounded crossbar shadow & tubular aluminum posts
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(4, GOAL_BOTTOM, 26, 7);
  ctx.fillRect(FIELD_W - 30, GOAL_BOTTOM, 26, 7);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3.2;
  ctx.strokeRect(4, GOAL_TOP, 26, goalH);
  ctx.strokeRect(FIELD_W - 30, GOAL_TOP, 26, goalH);

  const drawPostHighlight = (px0: number) => {
    const pg = ctx.createLinearGradient(px0, 0, px0 + 4.2, 0);
    pg.addColorStop(0, '#94a3b8');
    pg.addColorStop(0.5, '#ffffff');
    pg.addColorStop(1, '#cbd5e1');
    ctx.fillStyle = pg;
    ctx.fillRect(px0, GOAL_TOP - 2, 4.2, goalH + 4);
  };
  drawPostHighlight(27.5);
  drawPostHighlight(FIELD_W - 31.7);

  // 6) Volumetric stadium floodlight cones & sweeping goal searchlights
  const lights: Array<[number, number]> = [
    [48, 22],
    [FIELD_W - 48, 22],
    [48, FIELD_H - 22],
    [FIELD_W - 48, FIELD_H - 22],
  ];
  lights.forEach(([lx, ly], idx) => {
    const radius = nightMode ? 310 : sunMode ? 245 : 220;
    const grad = ctx.createRadialGradient(lx, ly, 4, lx, ly, radius);
    const col = nightMode
      ? 'rgba(220, 244, 255, 0.25)'
      : sunMode
        ? 'rgba(255, 252, 206, 0.14)'
        : stadium.lightingTint;
    grad.addColorStop(0, col);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, FIELD_W, FIELD_H);

    const flare = ctx.createRadialGradient(lx, ly, 1, lx, ly, nightMode ? 20 : 10);
    flare.addColorStop(0, nightMode ? 'rgba(255,255,255,0.92)' : 'rgba(255,248,210,0.4)');
    flare.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(lx, ly, nightMode ? 20 : 10, 0, Math.PI * 2);
    ctx.fill();

    if (nightMode && (goalCelebrateTimer > 0 || idx % 2 === 0)) {
      ctx.save();
      ctx.translate(lx, ly);
      const baseAng = ly < FIELD_H / 2 ? Math.PI * 0.35 : -Math.PI * 0.35;
      ctx.rotate(baseAng + Math.sin(timeSec * 0.9 + idx * 1.7) * 0.24);
      const beam = ctx.createLinearGradient(0, 0, 280, 0);
      beam.addColorStop(0, goalCelebrateTimer > 0 ? 'rgba(250, 204, 21, 0.14)' : 'rgba(186, 230, 253, 0.055)');
      beam.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(0, -4);
      ctx.lineTo(280, -48);
      ctx.lineTo(280, 48);
      ctx.lineTo(0, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  });

  // 7) Realistic rain & golden dust motes
  if (rainMode) {
    ctx.strokeStyle = 'rgba(205, 236, 255, 0.42)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 68; i++) {
      const rx = ((i * 97 + timeSec * 360) % (FIELD_W + 60)) - 30;
      const ry = ((i * 53 + timeSec * 490) % (FIELD_H + 40)) - 20;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6.2, ry + 15);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.36)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 16; i++) {
      const life = (timeSec * 2.4 + i * 0.37) % 1;
      const sx = 60 + ((i * 173) % (FIELD_W - 120));
      const sy = 50 + ((i * 119) % (FIELD_H - 100));
      ctx.beginPath();
      ctx.ellipse(sx, sy, 2 + life * 7.5, 1 + life * 3.8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else if (sunMode || stadiumId === 'maracana') {
    for (let i = 0; i < 14; i++) {
      const mx = ((i * 83 + timeSec * (9 + (i % 4) * 3)) % (FIELD_W - 80)) + 40;
      const my = ((i * 59 + Math.sin(timeSec + i) * 16) % (FIELD_H - 80)) + 40;
      const alpha = 0.14 + Math.sin(timeSec * 1.8 + i * 1.4) * 0.08;
      ctx.fillStyle = `rgba(254, 249, 195, ${alpha})`;
      ctx.beginPath();
      ctx.arc(mx, my, 1.2 + (i % 2) * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Vista de DENTRO do campo do lobby (correção v1.2.0).
 *
 * A partida acontece na mesma vista do fundo do lobby: arquibancada pixel
 * com torcida/bandeiras/refletores ao fundo (topo da tela), placas de
 * publicidade e o gramado em perspectiva (trapézio) ocupando o resto da
 * tela até as bordas. Nada de campo emoldurado dentro do estádio.
 *
 * A lógica do jogo não muda: coordenadas lógicas (x = comprimento,
 * y = profundidade, campo FIELD_W x FIELD_H) são só PROJETADAS na tela.
 * Quem está longe (y pequeno, topo do gramado) aparece menor e mais pra
 * cima; quem está perto (y grande) aparece maior. O cenário inteiro é
 * pré-renderizado uma vez por estádio/largura e cacheado.
 */

// Tinta de cor por estádio sobre a mesma arte pixel do lobby (clima de
// cada arena). Fonte única: lobby, login e partida usam os mesmos valores.
export const STADIUM_TINT: Record<StadiumId, string> = {
  maracana: 'rgba(16, 80, 40, 0.10)',
  noturna: 'rgba(10, 16, 64, 0.42)',
  sol: 'rgba(255, 166, 0, 0.14)',
  chuva: 'rgba(30, 58, 95, 0.38)',
  fechada: 'rgba(88, 28, 135, 0.30)',
};

// Largura interna do canvas da partida (altura fixa FIELD_H). Em telas
// mais largas que 8:5 a vista abre horizontalmente em vez de distorcer
// ou deixar faixas laterais: o gramado continua até as bordas.
let pitchViewW = FIELD_W;
const perspectiveCache = new Map<string, HTMLCanvasElement>();

export function setPitchViewWidth(w: number): number {
  const bucket = Math.max(680, Math.min(1120, Math.round(w / 20) * 20));
  if (bucket !== pitchViewW) {
    pitchViewW = bucket;
    perspectiveCache.clear();
  }
  return pitchViewW;
}

export function getPitchViewWidth(): number {
  return pitchViewW;
}

const PITCH_TOP_Y = 158; // linha de fundo distante, logo abaixo das placas
const PITCH_BOTTOM_Y = 514; // gramado sai por baixo da tela (tela cheia)

export interface PitchProjection {
  x: number;
  y: number;
  scale: number;
}

/** Projeta um ponto lógico do campo para a vista de dentro do campo. */
export function projectPitchPoint(x: number, y: number): PitchProjection {
  const t = Math.max(0, Math.min(1, y / FIELD_H));
  const tp = Math.pow(t, 1.22); // comprime o fundo, abre a frente
  const sy = PITCH_TOP_Y + (PITCH_BOTTOM_Y - PITCH_TOP_Y) * tp;
  const xFactor = 0.98 * (0.78 + 0.24 * tp) * (pitchViewW / FIELD_W);
  const sx = pitchViewW / 2 + (x - FIELD_W / 2) * xFactor;
  return { x: sx, y: sy, scale: 0.6 + 0.58 * tp };
}

// Mesma arte pixel do lobby, carregada uma vez para recortar a
// arquibancada no topo da partida.
let heroImg: HTMLImageElement | null = null;
let heroReady = false;
let heroLoading = false;

function ensureHeroImage() {
  if (heroReady || heroLoading || typeof Image === 'undefined') return;
  heroLoading = true;
  const img = new Image();
  img.onload = () => {
    heroImg = img;
    heroReady = true;
    perspectiveCache.clear(); // troca o fundo provisório pela arte real
  };
  img.onerror = () => {
    heroLoading = false;
  };
  img.src = stadiumHeroUrl;
}

function getPerspectivePitchCanvas(stadiumId: StadiumId): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  ensureHeroImage();
  const key = `${stadiumId}:${pitchViewW}`;
  const cached = perspectiveCache.get(key);
  if (cached) return cached;

  try {
    const stadium = getStadiumById(stadiumId);
    const nightMode = stadium.weather === 'night';
    const SS = 1.5;
    const off = document.createElement('canvas');
    off.width = Math.round(pitchViewW * SS);
    off.height = Math.round(FIELD_H * SS);
    const c = off.getContext('2d');
    if (!c) return null;
    c.scale(SS, SS);
    const rnd = mulberry32(stadiumId === 'maracana' ? 1041 : stadiumId === 'noturna' ? 2089 : stadiumId === 'sol' ? 3191 : 4217);

    // 1) Arquibancada do lobby ao fundo: recorte do topo da mesma arte
    //    pixel (céu, refletores, bandeiras e torcida), tela cheia.
    const STANDS_H = 150;
    if (heroReady && heroImg) {
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(
        heroImg,
        0,
        0,
        heroImg.naturalWidth,
        heroImg.naturalHeight * 0.305,
        0,
        0,
        pitchViewW,
        STANDS_H
      );
    } else {
      // Fundo provisório enquanto a arte carrega (some no onload).
      const sky = c.createLinearGradient(0, 0, 0, STANDS_H);
      sky.addColorStop(0, nightMode ? '#0b1026' : '#7c3a5e');
      sky.addColorStop(0.45, nightMode ? '#14213d' : '#c96f4a');
      sky.addColorStop(1, '#1c2b22');
      c.fillStyle = sky;
      c.fillRect(0, 0, pitchViewW, STANDS_H);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = stadium.crowdColors[i % stadium.crowdColors.length];
        c.fillRect(rnd() * pitchViewW, 52 + rnd() * (STANDS_H - 56), 3.2, 3.2);
      }
    }
    c.fillStyle = STADIUM_TINT[stadiumId] ?? STADIUM_TINT.maracana;
    c.fillRect(0, 0, pitchViewW, STANDS_H);
    const standsShade = c.createLinearGradient(0, STANDS_H - 34, 0, STANDS_H);
    standsShade.addColorStop(0, 'rgba(0,0,0,0)');
    standsShade.addColorStop(1, 'rgba(0,0,0,0.42)');
    c.fillStyle = standsShade;
    c.fillRect(0, STANDS_H - 34, pitchViewW, 34);
    // Profundidade da arquibancada: sombra entre fileiras + brilho dos refletores
    for (let row = 0; row < 7; row++) {
      const ry = 46 + row * 14.5;
      const rg = c.createLinearGradient(0, ry, 0, ry + 14.5);
      rg.addColorStop(0, 'rgba(255,255,255,0.055)');
      rg.addColorStop(0.55, 'rgba(0,0,0,0)');
      rg.addColorStop(1, 'rgba(0,0,0,0.20)');
      c.fillStyle = rg;
      c.fillRect(0, ry, pitchViewW, 14.5);
    }
    const glowAlpha = nightMode ? 0.34 : stadiumId === 'sol' ? 0.20 : 0.24;
    [0.10, 0.38, 0.64, 0.91].forEach((fx) => {
      const gx = pitchViewW * fx;
      const glow = c.createRadialGradient(gx, 26, 2, gx, 26, 120);
      glow.addColorStop(0, `rgba(255,246,214,${glowAlpha})`);
      glow.addColorStop(1, 'rgba(255,246,214,0)');
      c.fillStyle = glow;
      c.fillRect(gx - 120, 0, 240, STANDS_H);
    });
    // Céu com degradê natural sobre o topo da arte
    const skyWash = c.createLinearGradient(0, 0, 0, 58);
    skyWash.addColorStop(0, nightMode ? 'rgba(8,14,38,0.34)' : stadiumId === 'sol' ? 'rgba(255,190,90,0.16)' : 'rgba(70,40,90,0.14)');
    skyWash.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = skyWash;
    c.fillRect(0, 0, pitchViewW, 58);

    // 2) Gramado até as bordas: faixa de escape + trapézio do campo com
    //    faixas de corte convergindo para o fundo.
    c.fillStyle = shadeHex(stadium.grassB, 0.8);
    c.fillRect(0, STANDS_H, pitchViewW, FIELD_H - STANDS_H);

    const bands = 12;
    for (let i = 0; i < bands; i++) {
      const x0 = (i * FIELD_W) / bands;
      const x1 = ((i + 1) * FIELD_W) / bands;
      const p0 = projectPitchPoint(x0, 0);
      const p1 = projectPitchPoint(x1, 0);
      const p2 = projectPitchPoint(x1, FIELD_H);
      const p3 = projectPitchPoint(x0, FIELD_H);
      const bandGrad = c.createLinearGradient(0, PITCH_TOP_Y, 0, FIELD_H);
      const baseCol = i % 2 === 0 ? stadium.grassA : stadium.grassB;
      bandGrad.addColorStop(0, shadeHex(baseCol, 0.82));
      bandGrad.addColorStop(0.5, baseCol);
      bandGrad.addColorStop(1, shadeHex(baseCol, 1.13));
      c.fillStyle = bandGrad;
      c.beginPath();
      c.moveTo(p0.x, p0.y);
      c.lineTo(p1.x, p1.y);
      c.lineTo(p2.x, p2.y);
      c.lineTo(p3.x, p3.y);
      c.closePath();
      c.fill();
    }

    // Textura realista do gramado: milhares de fios projetados
    // (pré-renderizado no cache, custo zero por frame)
    c.lineCap = 'round';
    for (let i = 0; i < 5200; i++) {
      const p = projectPitchPoint(rnd() * FIELD_W, rnd() * FIELD_H);
      const tone = rnd();
      c.strokeStyle =
        tone > 0.72
          ? 'rgba(190,242,170,0.16)'
          : tone > 0.38
            ? 'rgba(0,0,0,0.13)'
            : 'rgba(255,255,255,0.05)';
      c.lineWidth = Math.max(0.55, 0.85 * p.scale);
      const h = (2.1 + rnd() * 2.4) * p.scale;
      const lean = (rnd() - 0.5) * 1.7 * p.scale;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x + lean, p.y - h);
      c.stroke();
    }
    // Desgaste leve: centro, áreas e marcas de pênalti
    const wear = (lx: number, ly: number, r: number, alpha: number) => {
      const p = projectPitchPoint(lx, ly);
      const wg = c.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * p.scale);
      wg.addColorStop(0, `rgba(196,178,110,${alpha})`);
      wg.addColorStop(1, 'rgba(196,178,110,0)');
      c.fillStyle = wg;
      c.beginPath();
      c.ellipse(p.x, p.y, r * p.scale, r * 0.42 * p.scale, 0, 0, Math.PI * 2);
      c.fill();
    };
    wear(400, 250, 58, 0.13);
    wear(96, 250, 62, 0.15);
    wear(704, 250, 62, 0.15);
    wear(400, 70, 90, 0.06);
    wear(400, 430, 90, 0.06);
    // Poças de luz dos refletores sobre o gramado
    [0.16, 0.5, 0.84].forEach((fx) => {
      const lx = pitchViewW * fx;
      const pool = c.createRadialGradient(lx, 330, 10, lx, 330, 230);
      pool.addColorStop(0, nightMode ? 'rgba(220,238,255,0.13)' : 'rgba(255,244,200,0.09)');
      pool.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = pool;
      c.fillRect(lx - 230, 150, 460, FIELD_H - 150);
    });

    // Luz: fundo mais escuro, frente mais viva (clima do estádio)
    const trap = [
      projectPitchPoint(0, 0),
      projectPitchPoint(FIELD_W, 0),
      projectPitchPoint(FIELD_W, FIELD_H),
      projectPitchPoint(0, FIELD_H),
    ];
    c.save();
    c.beginPath();
    c.moveTo(trap[0].x, trap[0].y);
    trap.slice(1).forEach((p) => c.lineTo(p.x, p.y));
    c.closePath();
    c.clip();
    const light = c.createLinearGradient(0, PITCH_TOP_Y, 0, FIELD_H);
    light.addColorStop(0, nightMode ? 'rgba(4,10,24,0.34)' : 'rgba(0,0,0,0.20)');
    light.addColorStop(0.45, 'rgba(0,0,0,0)');
    light.addColorStop(1, 'rgba(255,255,190,0.07)');
    c.fillStyle = light;
    c.fillRect(0, PITCH_TOP_Y, pitchViewW, FIELD_H - PITCH_TOP_Y);
    c.fillStyle = stadium.lightingTint;
    c.fillRect(0, PITCH_TOP_Y, pitchViewW, FIELD_H - PITCH_TOP_Y);
    c.restore();

    // 3) Placas de publicidade separando a arquibancada do gramado
    const boardY = 146;
    const boardH = 15;
    const labels = ['PIXGOL', 'LIVE ARENA', 'FUTEBOL 2D', 'FINAL', 'PIXGOL', 'ARENA 2D'];
    const segW = 104;
    c.fillStyle = '#060c14';
    c.fillRect(0, boardY, pitchViewW, boardH);
    for (let x = 0, i = 0; x < pitchViewW; x += segW, i++) {
      const col = i % 3 === 0 ? '#0f172a' : i % 3 === 1 ? (nightMode ? '#0284c7' : '#047857') : '#b45309';
      const lg = c.createLinearGradient(x, boardY, x, boardY + boardH);
      lg.addColorStop(0, col);
      lg.addColorStop(1, shadeHex(col, 0.55));
      c.fillStyle = lg;
      c.fillRect(x + 1.5, boardY + 1.5, segW - 3, boardH - 3);
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.font = '800 9px "Barlow Condensed", sans-serif';
      c.textAlign = 'center';
      c.fillText(labels[i % labels.length], x + segW / 2, boardY + 11);
    }
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.fillRect(0, boardY, pitchViewW, 1.4);
    const boardGloss = c.createLinearGradient(0, boardY, 0, boardY + boardH);
    boardGloss.addColorStop(0, 'rgba(255,255,255,0.20)');
    boardGloss.addColorStop(0.45, 'rgba(255,255,255,0.02)');
    boardGloss.addColorStop(1, 'rgba(0,0,0,0.22)');
    c.fillStyle = boardGloss;
    c.fillRect(0, boardY, pitchViewW, boardH);

    // 4) Linhas do campo em perspectiva (mesmas medidas lógicas de antes)
    const P = (x: number, y: number) => projectPitchPoint(x, y);
    const poly = (pts: Array<[number, number]>, close = false) => {
      c.beginPath();
      pts.forEach(([x, y], i) => {
        const p = P(x, y);
        if (i === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      });
      if (close) c.closePath();
      c.stroke();
    };
    const arcPts = (cx: number, cy: number, r: number, a0: number, a1: number): Array<[number, number]> => {
      const pts: Array<[number, number]> = [];
      const steps = 40;
      for (let i = 0; i <= steps; i++) {
        const a = a0 + ((a1 - a0) * i) / steps;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      return pts;
    };
    c.strokeStyle = 'rgba(255,255,255,0.92)';
    c.lineWidth = 2.2;
    c.lineJoin = 'round';
    c.shadowColor = 'rgba(0,0,0,0.35)';
    c.shadowBlur = 2;
    c.shadowOffsetY = 1;
    poly([[30, 30], [770, 30], [770, 470], [30, 470]], true); // contorno
    poly([[400, 30], [400, 470]]); // meio de campo
    poly(arcPts(400, 250, 56, 0, Math.PI * 2), true); // círculo vira elipse
    poly([[30, 134], [140, 134], [140, 366], [30, 366]]); // área esquerda
    poly([[770, 134], [660, 134], [660, 366], [770, 366]]); // área direita
    poly([[30, 190], [74, 190], [74, 310], [30, 310]]); // pequena área esq.
    poly([[770, 190], [726, 190], [726, 310], [770, 310]]); // pequena área dir.
    poly(arcPts(109, 250, 38, -0.78, 0.78)); // meia-lua esquerda
    poly(arcPts(691, 250, 38, Math.PI - 0.78, Math.PI + 0.78)); // direita
    poly(arcPts(30, 30, 13, 0, Math.PI / 2));
    poly(arcPts(770, 30, 13, Math.PI / 2, Math.PI));
    poly(arcPts(770, 470, 13, Math.PI, Math.PI * 1.5));
    poly(arcPts(30, 470, 13, Math.PI * 1.5, Math.PI * 2));
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    c.fillStyle = 'rgba(255,255,255,0.92)';
    [[400, 250], [109, 250], [691, 250]].forEach(([x, y]) => {
      const p = P(x, y);
      c.beginPath();
      c.ellipse(p.x, p.y, 3.2 * p.scale, 2.1 * p.scale, 0, 0, Math.PI * 2);
      c.fill();
    });

    // 5) Gols integrados nas extremidades do gramado (um de cada lado)
    const drawGoal = (side: -1 | 1) => {
      const gx = side < 0 ? 30 : 770;
      const p1 = P(gx, GOAL_TOP);
      const p2 = P(gx, GOAL_BOTTOM);
      const h1 = 30 * p1.scale + 6;
      const h2 = 30 * p2.scale + 6;
      const t1 = { x: p1.x, y: p1.y - h1 };
      const t2 = { x: p2.x, y: p2.y - h2 };
      const avg = (p1.scale + p2.scale) / 2;
      const bx = side * 22 * avg;
      const by = -7 * avg;
      const b1 = { x: p1.x + bx, y: p1.y + by };
      const b2 = { x: p2.x + bx, y: p2.y + by };
      const bt1 = { x: t1.x + bx, y: t1.y + by };
      const bt2 = { x: t2.x + bx, y: t2.y + by };
      const face = (pts: Array<{ x: number; y: number }>) => {
        c.beginPath();
        pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
        c.closePath();
        c.fill();
        c.stroke();
      };
      c.fillStyle = 'rgba(255,255,255,0.07)';
      c.strokeStyle = 'rgba(241,245,249,0.45)';
      c.lineWidth = 0.8;
      face([t1, t2, bt2, bt1]); // teto da rede
      face([p1, t1, bt1, b1]); // lateral distante
      face([p2, t2, bt2, b2]); // lateral próxima
      face([b1, b2, bt2, bt1]); // fundo da rede
      // Malha da rede (frente)
      c.strokeStyle = 'rgba(241,245,249,0.35)';
      for (let i = 1; i < 6; i++) {
        const f = i / 6;
        c.beginPath();
        c.moveTo(p1.x + (p2.x - p1.x) * f, p1.y + (p2.y - p1.y) * f);
        c.lineTo(t1.x + (t2.x - t1.x) * f, t1.y + (t2.y - t1.y) * f);
        c.stroke();
      }
      for (let i = 1; i < 3; i++) {
        const f = i / 3;
        c.beginPath();
        c.moveTo(p1.x + (t1.x - p1.x) * f, p1.y + (t1.y - p1.y) * f);
        c.lineTo(p2.x + (t2.x - p2.x) * f, p2.y + (t2.y - p2.y) * f);
        c.stroke();
      }
      // Sombra do gol no gramado
      c.fillStyle = 'rgba(0,0,0,0.20)';
      c.beginPath();
      c.ellipse((p1.x + p2.x) / 2 + side * 9 * avg, (p1.y + p2.y) / 2 + 3, 13 * avg, Math.abs(p2.y - p1.y) / 2, 0, 0, Math.PI * 2);
      c.fill();
      // Traves e travessão com brilho cilíndrico
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 4.1;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(p1.x, p1.y);
      c.lineTo(t1.x, t1.y);
      c.lineTo(t2.x, t2.y);
      c.lineTo(p2.x, p2.y);
      c.stroke();
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.1;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(p1.x, p1.y);
      c.lineTo(t1.x, t1.y);
      c.lineTo(t2.x, t2.y);
      c.lineTo(p2.x, p2.y);
      c.stroke();
    };
    drawGoal(-1);
    drawGoal(1);

    // Bandeiras de escanteio
    ([[30, 30], [770, 30], [30, 470], [770, 470]] as Array<[number, number]>).forEach(([x, y]) => {
      const p = P(x, y);
      const dir = x < 400 ? 1 : -1;
      c.strokeStyle = '#f1f5f9';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(p.x, p.y);
      c.lineTo(p.x, p.y - 15 * p.scale);
      c.stroke();
      c.fillStyle = '#ef4444';
      c.beginPath();
      c.moveTo(p.x, p.y - 15 * p.scale);
      c.lineTo(p.x + dir * 9 * p.scale, p.y - 12 * p.scale);
      c.lineTo(p.x, p.y - 9 * p.scale);
      c.closePath();
      c.fill();
    });

    // Vinheta suave
    const vig = c.createRadialGradient(pitchViewW / 2, FIELD_H / 2, 240, pitchViewW / 2, FIELD_H / 2, pitchViewW * 0.62);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, nightMode ? 'rgba(2,6,16,0.36)' : 'rgba(4,14,8,0.24)');
    c.fillStyle = vig;
    c.fillRect(0, 0, pitchViewW, FIELD_H);

    perspectiveCache.set(key, off);
    return off;
  } catch (err) {
    console.warn('Perspective pitch fallback:', err);
    return null;
  }
}

/**
 * Desenha o cenário da partida na vista de dentro do campo do lobby:
 * arquibancada ao fundo, placas e gramado em perspectiva tela cheia.
 */
export function drawPerspectiveStadiumField(
  ctx: CanvasRenderingContext2D,
  timeSec: number,
  stadiumId: StadiumId = 'maracana',
  goalRipple = { side: '' as '' | 'home' | 'away', amount: 0 },
  goalCelebrateTimer = 0
) {
  const stadium = getStadiumById(stadiumId);
  const cached = getPerspectivePitchCanvas(stadiumId);
  if (cached) {
    ctx.drawImage(cached, 0, 0, pitchViewW, FIELD_H);
  } else {
    ctx.fillStyle = stadium.grassA;
    ctx.fillRect(0, 0, pitchViewW, FIELD_H);
  }

  // Placas piscando "GOL!" na comemoração
  if (goalCelebrateTimer > 0) {
    const flash = Math.floor(timeSec * 10) % 2 === 0;
    const g = ctx.createLinearGradient(0, 146, pitchViewW, 146);
    g.addColorStop(0, flash ? '#facc15' : '#10b981');
    g.addColorStop(0.5, flash ? '#fef08a' : '#38bdf8');
    g.addColorStop(1, flash ? '#f97316' : '#facc15');
    ctx.fillStyle = g;
    ctx.fillRect(0, 146, pitchViewW, 15);
    ctx.font = '800 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#05110a';
    for (let gx = 70; gx < pitchViewW; gx += 140) {
      ctx.fillText('GOL!', gx, 158);
    }
  }

  // Rede balançando no gol que acabou de sair
  if (goalRipple.amount > 0 && goalRipple.side) {
    const gx = goalRipple.side === 'home' ? 770 : 30;
    const dir = goalRipple.side === 'home' ? 1 : -1;
    const p1 = projectPitchPoint(gx, GOAL_TOP);
    const p2 = projectPitchPoint(gx, GOAL_BOTTOM);
    const sway = Math.sin(timeSec * 36) * goalRipple.amount * 7 * dir;
    ctx.fillStyle = `rgba(255,255,255,${0.16 * goalRipple.amount})`;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y - 30 * p1.scale);
    ctx.lineTo(p2.x, p2.y - 30 * p2.scale);
    ctx.lineTo(p2.x + sway, p2.y);
    ctx.lineTo(p1.x + sway, p1.y);
    ctx.closePath();
    ctx.fill();
  }

  // Flashes de câmera na arquibancada
  const nightMode = stadium.weather === 'night';
  const flashSeed = Math.floor(timeSec * 5.5);
  const flashCount = goalCelebrateTimer > 0 ? 9 : nightMode ? 4 : 2;
  for (let f = 0; f < flashCount; f++) {
    const h = Math.sin((flashSeed + f * 17.3) * 12.9898) * 43758.5453;
    const frac = h - Math.floor(h);
    const fx = 30 + frac * (pitchViewW - 60);
    const fy = 58 + ((frac * 977) % 78);
    const fg = ctx.createRadialGradient(fx, fy, 0.5, fx, fy, 11);
    fg.addColorStop(0, 'rgba(255,255,255,0.9)');
    fg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.arc(fx, fy, 11, 0, Math.PI * 2);
    ctx.fill();
  }

  // Chuva sobre o gramado
  if (stadium.weather === 'rain') {
    ctx.strokeStyle = 'rgba(205,236,255,0.40)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let i = 0; i < 68; i++) {
      const rx = ((i * 97 + timeSec * 360) % (pitchViewW + 60)) - 30;
      const ry = 150 + ((i * 53 + timeSec * 490) % (FIELD_H - 130));
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 6.2, ry + 15);
    }
    ctx.stroke();
  }
}

/** Jogador na vista em perspectiva: escala pela profundidade, nome legível. */
export function drawProjectedPlayer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  avatar: PlayerAvatar,
  speed: number,
  timeSec: number,
  options?: Parameters<typeof drawTopDownPlayer>[7]
) {
  const p = projectPitchPoint(x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.scale * 1.16, p.scale * 1.16);
  drawTopDownPlayer(ctx, 0, 0, facing, avatar, speed, timeSec, {
    ...options,
    label: undefined,
    charge: undefined,
    seed: x * 0.13 + y * 0.07,
  });
  ctx.restore();

  // Nome em tamanho de tela (não encolhe junto com o jogador distante)
  if (options?.label) {
    ctx.save();
    ctx.font = '700 9.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    const textW = ctx.measureText(options.label).width + 12;
    const by = p.y - 58 * p.scale - 7;
    ctx.fillStyle = 'rgba(5,13,9,0.72)';
    drawRoundedRectPath(ctx, p.x - textW / 2, by, textW, 13, 6);
    ctx.fill();
    ctx.strokeStyle = options.isControlled ? 'rgba(250,204,21,0.75)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = options.isControlled ? '#fde047' : '#f1f5f9';
    ctx.fillText(options.label, p.x, by + 10);
    ctx.restore();
  }

  // Barra de força do chute acima da cabeça
  if (options?.charge && options.charge > 0.04) {
    const bw = 30;
    const bx = p.x - bw / 2;
    const by = p.y - 58 * p.scale - 24;
    ctx.fillStyle = 'rgba(0,0,0,0.78)';
    drawRoundedRectPath(ctx, bx, by, bw, 5, 2.5);
    ctx.fill();
    const ch = options.charge;
    ctx.fillStyle = ch > 0.78 ? '#ef4444' : ch > 0.45 ? '#f59e0b' : '#22c55e';
    drawRoundedRectPath(ctx, bx + 1, by + 1, (bw - 2) * ch, 3, 1.5);
    ctx.fill();
  }
}

/** Árbitro na vista em perspectiva. */
export function drawProjectedReferee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  speed: number,
  timeSec: number
) {
  const p = projectPitchPoint(x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.scale * 1.16, p.scale * 1.16);
  drawReferee(ctx, 0, 0, facing, speed, timeSec);
  ctx.restore();
}

/** Bola na vista em perspectiva (rastro convertido junto). */
export function drawProjectedBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  z: number,
  spin: number,
  isFlame = false,
  trail?: Array<{ x: number; y: number }>
) {
  const p = projectPitchPoint(x, y);
  const localTrail = trail?.map((pt) => {
    const q = projectPitchPoint(pt.x, pt.y);
    return { x: (q.x - p.x) / p.scale, y: (q.y - p.y) / p.scale };
  });
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(p.scale, p.scale);
  drawSoccerBall(ctx, 0, 0, z, spin, isFlame, localTrail);
  ctx.restore();
}

/**
 * Jogador 2D realista DE FRENTE para a câmera (rosto e peito sempre
 * visíveis, nunca de costas): proporção adulta, rosto com olhos/
 * sobrancelhas/nariz/boca, cabelo com volume, uniforme com gola,
 * escudo e número na frente, sombreamento de tecido e pele, corrida
 * com braços/pernas balançando e sombra de contato suave.
 */
export function drawTopDownPlayer(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  avatar: PlayerAvatar,
  speed: number,
  timeSec: number,
  options?: {
    isControlled?: boolean;
    isSliding?: boolean;
    kickAnim?: number;
    charge?: number;
    label?: string;
    teamRingColor?: string;
    specialReady?: boolean;
    isGk?: boolean;
    stamina?: number;
    isPassTarget?: boolean;
    seed?: number;
  }
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const runFactor = Math.min(1, speed / 155);
  const kickPower = Math.max(0, Math.min(1.2, options?.kickAnim || 0));
  const seed = options?.seed ?? x * 0.13 + y * 0.07;
  const phase = timeSec * (speed > 190 ? 17 : 12.5) + seed;
  const swing = Math.sin(phase) * runFactor;
  const swing2 = Math.sin(phase + Math.PI) * runFactor;
  const bounce = -Math.abs(Math.cos(phase)) * runFactor * 1.7;
  const faceSide = Math.cos(facing) >= 0 ? 1 : -1;
  const leanX = Math.cos(facing) * runFactor * 1.5;
  const isGk = Boolean(options?.isGk);
  const gkReady = isGk && speed <= 115;
  const diving = isGk && speed > 115;

  // Sombra de contato suave + sombra projetada dos refletores
  const shadowGrad = ctx.createRadialGradient(5, 15.5, 1, 5, 15.5, 15);
  shadowGrad.addColorStop(0, 'rgba(0,0,0,0.38)');
  shadowGrad.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  shadowGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(5, 15.5, 14.5, 4.6, 0.08, 0, Math.PI * 2);
  ctx.fill();

  if (options?.isPassTarget && !options?.isControlled) {
    ctx.strokeStyle = 'rgba(56,189,248,0.85)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3.5, 3]);
    ctx.beginPath();
    ctx.ellipse(0, 15, 14, 5.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (options?.isControlled) {
    const pulse = 1 + Math.sin(timeSec * 6.5) * 0.035;
    const ringCol = options.specialReady ? '#fb923c' : options.teamRingColor || '#facc15';
    ctx.strokeStyle = ringCol;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.ellipse(0, 15, 15.5 * pulse, 5.8 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(0, 15, 15 * pulse, 5.5 * pulse, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (typeof options.stamina === 'number') {
      const pct = Math.max(0, Math.min(1, options.stamina / 100));
      ctx.strokeStyle = pct < 0.28 ? '#ef4444' : pct < 0.6 ? '#f59e0b' : '#34d399';
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(0, 15, 18.2, 7, 0, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * pct);
      ctx.stroke();
    }
    // Indicador de direção do chute/passe
    const charge = options.charge || 0;
    const len = 23 + charge * 30;
    const aimCol = charge > 0.72 ? '#ef4444' : charge > 0.2 ? '#f59e0b' : 'rgba(255,255,255,0.8)';
    ctx.strokeStyle = aimCol;
    ctx.lineWidth = charge > 0.1 ? 2.4 : 1.5;
    ctx.beginPath();
    ctx.moveTo(Math.cos(facing) * 15, 12 + Math.sin(facing) * 6);
    ctx.lineTo(Math.cos(facing) * len, 12 + Math.sin(facing) * len * 0.55);
    ctx.stroke();
    const ax = Math.cos(facing) * (len + 2);
    const ay = 12 + Math.sin(facing) * (len + 2) * 0.55;
    ctx.fillStyle = aimCol;
    ctx.beginPath();
    ctx.arc(ax, ay, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const boots = avatar.accessory === 'golden_boots' ? '#f5c518' : avatar.bootsColor;
  const socks = avatar.socksColor || '#f8fafc';
  const skin = avatar.skin;
  const skinDark = shadeHex(skin, 0.72);
  const skinMid = shadeHex(skin, 0.88);
  const skinLight = shadeHex(skin, 1.16);

  ctx.translate(leanX * 0.35, bounce);
  if (options?.isSliding) {
    ctx.rotate(faceSide * 0.34);
    ctx.translate(0, 3.5);
  } else if (diving) {
    ctx.rotate(faceSide * 0.22);
  } else {
    ctx.rotate(Math.cos(facing) * runFactor * 0.045);
  }

  const limb = (
    x1: number, y1: number, x2: number, y2: number, x3: number, y3: number,
    w1: number, w2: number, col1: string, col2: string
  ) => {
    ctx.strokeStyle = col1;
    ctx.lineWidth = w1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = col2;
    ctx.lineWidth = w2;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x3, y3);
    ctx.stroke();
  };

  // ---- Pernas (coxas, meiões e chuteiras) ----
  const drawLeg = (side: -1 | 1, legSwing: number, isKickLeg: boolean) => {
    const hipX = side * 3.4;
    const hipY = -3;
    let footX = hipX + legSwing * 5.2 + leanX * 0.4;
    let footY = 13.6 - Math.max(0, legSwing) * 3.4 * runFactor;
    if (gkReady) {
      footX = side * 6.4;
      footY = 13.8;
    }
    if (isKickLeg && kickPower > 0.05) {
      footX += faceSide * kickPower * 8.5;
      footY -= kickPower * 6.5;
    }
    if (options?.isSliding && isKickLeg) {
      footX += faceSide * 7;
      footY -= 1.5;
    }
    const kneeX = (hipX + footX) / 2 + side * 0.7 + legSwing * 1.2;
    const kneeY = (hipY + footY) / 2 + 1.2;
    // Coxa (pele) + canela de meião
    limb(hipX, hipY, kneeX, kneeY, footX, footY - 1.6, 4.6, 3.9, side < 0 ? skinMid : skinDark, shadeHex(socks, side < 0 ? 1 : 0.82));
    // Faixa do meião
    ctx.strokeStyle = avatar.jerseySecondary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(kneeX + (footX - kneeX) * 0.18, kneeY + (footY - 1.6 - kneeY) * 0.18);
    ctx.lineTo(kneeX + (footX - kneeX) * 0.34, kneeY + (footY - 1.6 - kneeY) * 0.34);
    ctx.stroke();
    // Chuteira de frente/lado com sola e brilho
    const bootGrad = ctx.createLinearGradient(footX - 3, footY - 2, footX + 3.4, footY + 2);
    bootGrad.addColorStop(0, shadeHex(boots, 1.35));
    bootGrad.addColorStop(0.55, boots);
    bootGrad.addColorStop(1, '#0a0f16');
    ctx.fillStyle = bootGrad;
    ctx.beginPath();
    ctx.ellipse(footX + faceSide * 0.7, footY + 0.6, 3.5, 1.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(footX - 0.7, footY - 0.3, 1.5, 0.55, -0.25, 0, Math.PI * 2);
    ctx.fill();
    if (isKickLeg && kickPower > 0.35) {
      ctx.fillStyle = `rgba(254,249,195,${kickPower * 0.5})`;
      ctx.beginPath();
      ctx.arc(footX, footY, 5 * kickPower, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const kickSide: -1 | 1 = faceSide < 0 ? -1 : 1;
  drawLeg(-1, swing2, kickSide === -1);
  drawLeg(1, swing, kickSide === 1);

  // ---- Braços atrás do tronco (mangas + antebraços + mãos/luvas) ----
  const drawArm = (side: -1 | 1, armSwing: number) => {
    const shX = side * 8.1;
    const shY = -21.5;
    let handX = side * 10.2 + armSwing * 3.4;
    let handY = -7.5 - Math.abs(armSwing) * 1.6;
    if (gkReady) {
      handX = side * 12.6;
      handY = -12.5 + Math.sin(timeSec * 3 + side) * 0.7;
    }
    if (diving) {
      handX = side * 13.5;
      handY = -19;
    }
    if (kickPower > 0.05) {
      handY += side === faceSide ? -kickPower * 3.4 : kickPower * 1.8;
    }
    const elbX = side * 10.4 + armSwing * 1.4;
    const elbY = -14.6;
    // Antebraço (pele)
    ctx.strokeStyle = side < 0 ? skinMid : skinDark;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(elbX, elbY);
    ctx.lineTo(handX, handY);
    ctx.stroke();
    // Manga da camisa
    ctx.strokeStyle = shadeHex(avatar.jerseyPrimary, side < 0 ? 1.08 : 0.8);
    ctx.lineWidth = 5.4;
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(elbX, elbY + 1.2);
    ctx.stroke();
    ctx.strokeStyle = avatar.jerseySecondary;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(elbX - side * 0.4, elbY + 0.2);
    ctx.lineTo(elbX + side * 0.4, elbY + 1.6);
    ctx.stroke();
    if (side === 1 && avatar.accessory === 'captain') {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(shX + 1.2, shY + 2.6);
      ctx.lineTo(elbX - 0.6, elbY - 0.6);
      ctx.stroke();
    }
    // Mão ou luva de goleiro
    if (isGk) {
      const gloveGrad = ctx.createRadialGradient(handX - 1, handY - 1.4, 0.6, handX, handY, 4);
      gloveGrad.addColorStop(0, '#ffffff');
      gloveGrad.addColorStop(0.7, '#e2e8f0');
      gloveGrad.addColorStop(1, '#94a3b8');
      ctx.fillStyle = gloveGrad;
      ctx.beginPath();
      ctx.ellipse(handX, handY, 3.1, 3.7, side * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#059669';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(handX - 2.4, handY + 1.4);
      ctx.lineTo(handX + 2.4, handY + 1.4);
      ctx.stroke();
    } else {
      ctx.fillStyle = side < 0 ? skin : skinMid;
      ctx.beginPath();
      ctx.ellipse(handX, handY + 0.6, 1.85, 2.25, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  drawArm(-1, swing);
  drawArm(1, swing2);

  // ---- Calção ----
  const shortGrad = ctx.createLinearGradient(-7.5, -9, 7.5, 2);
  shortGrad.addColorStop(0, shadeHex(avatar.shortsColor, 1.28));
  shortGrad.addColorStop(0.5, avatar.shortsColor);
  shortGrad.addColorStop(1, shadeHex(avatar.shortsColor, 0.62));
  ctx.fillStyle = shortGrad;
  ctx.beginPath();
  ctx.moveTo(-6.9, -8.6);
  ctx.lineTo(6.9, -8.6);
  ctx.lineTo(7.4, 0.6);
  ctx.lineTo(1.2, 1.1);
  ctx.lineTo(0, -2.4);
  ctx.lineTo(-1.2, 1.1);
  ctx.lineTo(-7.4, 0.6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.fillStyle = avatar.jerseySecondary;
  ctx.fillRect(-7.15, -8.2, 1.15, 8.2);
  ctx.fillRect(6.0, -8.2, 1.15, 8.2);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(-6.9, -8.6, 13.8, 1.1);

  // ---- Tronco / camisa de frente ----
  const traceTorso = () => {
    ctx.beginPath();
    ctx.moveTo(-8.4, -22.6);
    ctx.quadraticCurveTo(-4.5, -24.6, 0, -24.6);
    ctx.quadraticCurveTo(4.5, -24.6, 8.4, -22.6);
    ctx.quadraticCurveTo(8.9, -16, 7.1, -8.2);
    ctx.lineTo(-7.1, -8.2);
    ctx.quadraticCurveTo(-8.9, -16, -8.4, -22.6);
    ctx.closePath();
  };
  ctx.save();
  traceTorso();
  ctx.clip();
  ctx.fillStyle = avatar.jerseyPrimary;
  ctx.fillRect(-10, -26, 20, 19);
  if (avatar.jerseyPattern === 'stripes') {
    ctx.fillStyle = avatar.jerseySecondary;
    [-6.4, -2.2, 2.0, 6.2].forEach((sx) => ctx.fillRect(sx, -26, 2.7, 19));
  } else if (avatar.jerseyPattern === 'hoops') {
    ctx.fillStyle = avatar.jerseySecondary;
    [-19.5, -14.5, -9.5].forEach((sy) => ctx.fillRect(-10, sy, 20, 2.7));
  } else if (avatar.jerseyPattern === 'sash') {
    ctx.fillStyle = avatar.jerseySecondary;
    ctx.beginPath();
    ctx.moveTo(-10, -26);
    ctx.lineTo(-4.5, -26);
    ctx.lineTo(10, -7);
    ctx.lineTo(4.5, -7);
    ctx.closePath();
    ctx.fill();
  } else if (avatar.jerseyPattern === 'halved') {
    ctx.fillStyle = avatar.jerseySecondary;
    ctx.fillRect(0, -26, 10, 19);
  } else if (avatar.jerseyPattern === 'cross') {
    ctx.fillStyle = avatar.jerseySecondary;
    ctx.fillRect(-1.7, -26, 3.4, 19);
    ctx.fillRect(-10, -17.6, 20, 3);
  }
  // Volume cilíndrico + luz dos refletores + dobras do tecido
  const torsoVol = ctx.createLinearGradient(-9, -24, 9, -8);
  torsoVol.addColorStop(0, 'rgba(255,255,255,0.30)');
  torsoVol.addColorStop(0.3, 'rgba(255,255,255,0.05)');
  torsoVol.addColorStop(0.72, 'rgba(0,0,0,0.10)');
  torsoVol.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = torsoVol;
  ctx.fillRect(-10, -26, 20, 19);
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-4.6, -20);
  ctx.quadraticCurveTo(-3.8, -14, -4.8, -9);
  ctx.moveTo(4.8, -20);
  ctx.quadraticCurveTo(4.0, -14, 5.0, -9);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.moveTo(-3.4, -20.5);
  ctx.quadraticCurveTo(-2.7, -14.5, -3.6, -9.5);
  ctx.stroke();
  // Pele no decote + gola V
  ctx.fillStyle = skinMid;
  ctx.beginPath();
  ctx.moveTo(-3.1, -24.8);
  ctx.lineTo(0, -20.9);
  ctx.lineTo(3.1, -24.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = avatar.jerseySecondary;
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-3.4, -24.9);
  ctx.lineTo(0, -20.6);
  ctx.lineTo(3.4, -24.9);
  ctx.stroke();
  ctx.restore();
  traceTorso();
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // Escudo no peito (lado do coração) + número na frente
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.moveTo(4.4, -20.6);
  ctx.lineTo(6.1, -20.1);
  ctx.lineTo(6.0, -17.9);
  ctx.quadraticCurveTo(5.25, -16.9, 4.5, -17.9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 0.45;
  ctx.stroke();
  const lightJ = isLightColor(avatar.jerseyPrimary);
  ctx.font = '800 8.6px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillText(String(avatar.number), 0.45, -11.6);
  ctx.fillStyle = lightJ ? '#0f172a' : '#f8fafc';
  ctx.fillText(String(avatar.number), 0, -12.1);

  // ---- Pescoço e cabeça DE FRENTE (rosto bem visível) ----
  const headX = leanX * 0.45;
  const headY = -30.5;
  ctx.fillStyle = skinDark;
  drawRoundedRectPath(ctx, headX - 2.1, -26.6, 4.2, 3.6, 1.2);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath();
  ctx.ellipse(headX, -24.6, 2.5, 0.9, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cabelo longo atrás dos ombros (antes do rosto)
  if (avatar.hairStyle === 'long') {
    ctx.fillStyle = shadeHex(avatar.hairColor, 0.85);
    drawRoundedRectPath(ctx, headX - 6.1, headY - 4.5, 2.6, 13.5, 1.3);
    ctx.fill();
    drawRoundedRectPath(ctx, headX + 3.5, headY - 4.5, 2.6, 13.5, 1.3);
    ctx.fill();
  }

  // Orelhas
  ctx.fillStyle = skinMid;
  ctx.beginPath();
  ctx.ellipse(headX - 4.75, headY + 0.4, 1.05, 1.55, 0, 0, Math.PI * 2);
  ctx.ellipse(headX + 4.75, headY + 0.4, 1.05, 1.55, 0, 0, Math.PI * 2);
  ctx.fill();

  // Rosto com queixo/maxilar (não é bola: testa, bochechas e queixo)
  const faceGrad = ctx.createRadialGradient(headX - 1.8, headY - 2.6, 0.8, headX, headY, 6.4);
  faceGrad.addColorStop(0, skinLight);
  faceGrad.addColorStop(0.58, skin);
  faceGrad.addColorStop(1, skinDark);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(headX - 4.55, headY - 2.2);
  ctx.quadraticCurveTo(headX - 4.8, headY + 2.6, headX - 2.7, headY + 5.1);
  ctx.quadraticCurveTo(headX, headY + 6.3, headX + 2.7, headY + 5.1);
  ctx.quadraticCurveTo(headX + 4.8, headY + 2.6, headX + 4.55, headY - 2.2);
  ctx.quadraticCurveTo(headX + 4.3, headY - 5.4, headX, headY - 5.7);
  ctx.quadraticCurveTo(headX - 4.3, headY - 5.4, headX - 4.55, headY - 2.2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // Bochechas / maçãs do rosto
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  ctx.beginPath();
  ctx.ellipse(headX - 2.7, headY + 1.7, 1.35, 0.95, 0.25, 0, Math.PI * 2);
  ctx.ellipse(headX + 2.7, headY + 1.7, 1.35, 0.95, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Olhos, sobrancelhas, nariz e boca — sempre de frente pra câmera.
  // O olhar acompanha levemente a direção do movimento.
  const lookX = Math.cos(facing) * 0.55;
  const lookY = Math.sin(facing) * 0.22;
  ctx.strokeStyle = shadeHex(avatar.hairColor, 0.8);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.moveTo(headX - 3.15, headY - 1.85);
  ctx.quadraticCurveTo(headX - 1.95, headY - 2.35, headX - 0.8, headY - 1.95);
  ctx.moveTo(headX + 0.8, headY - 1.95);
  ctx.quadraticCurveTo(headX + 1.95, headY - 2.35, headX + 3.15, headY - 1.85);
  ctx.stroke();
  // Branco dos olhos + íris + brilho
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.ellipse(headX - 1.95, headY - 0.55, 1.02, 0.78, 0, 0, Math.PI * 2);
  ctx.ellipse(headX + 1.95, headY - 0.55, 1.02, 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b1a12';
  ctx.beginPath();
  ctx.arc(headX - 1.95 + lookX, headY - 0.5 + lookY, 0.52, 0, Math.PI * 2);
  ctx.arc(headX + 1.95 + lookX, headY - 0.5 + lookY, 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(headX - 2.12 + lookX, headY - 0.72 + lookY, 0.17, 0, Math.PI * 2);
  ctx.arc(headX + 1.78 + lookX, headY - 0.72 + lookY, 0.17, 0, Math.PI * 2);
  ctx.fill();
  // Nariz
  ctx.strokeStyle = 'rgba(90,45,28,0.55)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(headX + lookX * 0.6, headY + 0.35);
  ctx.quadraticCurveTo(headX + 0.55 + lookX * 0.6, headY + 1.75, headX - 0.15 + lookX * 0.6, headY + 2.15);
  ctx.stroke();
  // Boca
  ctx.strokeStyle = 'rgba(105,45,38,0.8)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  if (kickPower > 0.25 || runFactor > 0.75) {
    ctx.ellipse(headX, headY + 3.55, 0.95, 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(90,35,32,0.85)';
    ctx.fill();
  } else {
    ctx.moveTo(headX - 1.25, headY + 3.6);
    ctx.quadraticCurveTo(headX, headY + 4.05, headX + 1.25, headY + 3.6);
    ctx.stroke();
  }

  // Cabelo com volume — testa livre, rosto nunca coberto
  const hair = avatar.hairColor;
  const hairHi = shadeHex(hair, 1.55);
  const hairDark = shadeHex(hair, 0.62);
  const hairGrad = ctx.createLinearGradient(headX - 5, headY - 8, headX + 5, headY - 2);
  hairGrad.addColorStop(0, hairHi);
  hairGrad.addColorStop(0.45, hair);
  hairGrad.addColorStop(1, hairDark);
  ctx.fillStyle = hairGrad;
  if (avatar.hairStyle === 'afro') {
    // Volume ao redor, com a frente do rosto aberta
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.95 + i * 0.14);
      ctx.beginPath();
      ctx.arc(headX + Math.cos(a) * 4.7, headY - 2.4 + Math.sin(a) * 4.4, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(headX, headY - 6.4, 3.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (avatar.hairStyle === 'spiky') {
    ctx.beginPath();
    ctx.moveTo(headX - 4.7, headY - 2.6);
    ctx.lineTo(headX - 4.3, headY - 7.6);
    ctx.lineTo(headX - 2.2, headY - 5.6);
    ctx.lineTo(headX - 0.7, headY - 9.2);
    ctx.lineTo(headX + 1.1, headY - 5.9);
    ctx.lineTo(headX + 3.1, headY - 8.4);
    ctx.lineTo(headX + 4.7, headY - 2.6);
    ctx.quadraticCurveTo(headX + 2.2, headY - 4.1, headX, headY - 3.9);
    ctx.quadraticCurveTo(headX - 2.2, headY - 4.1, headX - 4.7, headY - 2.6);
    ctx.closePath();
    ctx.fill();
  } else if (avatar.hairStyle === 'mohawk') {
    drawRoundedRectPath(ctx, headX - 1.7, headY - 10.4, 3.4, 7.2, 1.7);
    ctx.fill();
    ctx.fillStyle = hairHi;
    drawRoundedRectPath(ctx, headX - 0.75, headY - 9.9, 1.35, 5.4, 0.65);
    ctx.fill();
  } else if (avatar.hairStyle === 'buzz') {
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(headX, headY - 3.4, 4.55, 2.9, 0, Math.PI, Math.PI * 2);
    ctx.quadraticCurveTo(headX, headY - 4.4, headX - 4.55, headY - 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  } else {
    // short / long: topete natural com linha da testa
    ctx.beginPath();
    ctx.moveTo(headX - 4.75, headY - 2.4);
    ctx.quadraticCurveTo(headX - 5.0, headY - 6.8, headX - 1.8, headY - 7.7);
    ctx.quadraticCurveTo(headX + 2.6, headY - 8.3, headX + 4.55, headY - 5.6);
    ctx.quadraticCurveTo(headX + 5.0, headY - 3.6, headX + 4.75, headY - 2.4);
    ctx.quadraticCurveTo(headX + 2.4, headY - 4.3, headX - 0.4, headY - 4.15);
    ctx.quadraticCurveTo(headX - 3.0, headY - 4.0, headX - 4.75, headY - 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath();
    ctx.ellipse(headX - 1.7, headY - 6.55, 2.3, 0.75, -0.28, 0, Math.PI * 2);
    ctx.fill();
    // Fios laterais curtos
    ctx.fillStyle = hairDark;
    ctx.fillRect(headX - 4.95, headY - 3.2, 0.95, 2.7);
    ctx.fillRect(headX + 4.0, headY - 3.2, 0.95, 2.7);
  }

  if (avatar.accessory === 'headband') {
    ctx.fillStyle = '#dc2626';
    drawRoundedRectPath(ctx, headX - 5.05, headY - 4.65, 10.1, 1.9, 0.9);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(headX - 5.05, headY - 4.65, 10.1, 0.55);
  } else if (avatar.accessory === 'crown') {
    const cg = ctx.createLinearGradient(headX - 4, headY - 13, headX + 4, headY - 7);
    cg.addColorStop(0, '#fef08a');
    cg.addColorStop(0.5, '#facc15');
    cg.addColorStop(1, '#ca8a04');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.moveTo(headX - 4.1, headY - 7.4);
    ctx.lineTo(headX - 4.4, headY - 12.2);
    ctx.lineTo(headX - 1.7, headY - 9.7);
    ctx.lineTo(headX, headY - 13.4);
    ctx.lineTo(headX + 1.7, headY - 9.7);
    ctx.lineTo(headX + 4.4, headY - 12.2);
    ctx.lineTo(headX + 4.1, headY - 7.4);
    ctx.closePath();
    ctx.fill();
  }

  // Nome flutuante (contextos sem projeção)
  if (options?.label) {
    ctx.font = '700 8.5px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    const textW = ctx.measureText(options.label).width + 11;
    ctx.fillStyle = 'rgba(5,13,9,0.74)';
    drawRoundedRectPath(ctx, -textW / 2, -53.5, textW, 11.5, 5.5);
    ctx.fill();
    ctx.strokeStyle = options.isControlled ? 'rgba(250,204,21,0.8)' : 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = options.isControlled ? '#fde047' : '#f1f5f9';
    ctx.fillText(options.label, 0, -44.8);
  }

  if (options?.charge && options.charge > 0.04) {
    ctx.fillStyle = 'rgba(0,0,0,0.8)';
    drawRoundedRectPath(ctx, -14, -59.5, 28, 4.4, 2.2);
    ctx.fill();
    const ch = options.charge;
    ctx.fillStyle = ch > 0.78 ? '#ef4444' : ch > 0.45 ? '#f59e0b' : '#22c55e';
    drawRoundedRectPath(ctx, -13, -58.5, 26 * ch, 2.4, 1.2);
    ctx.fill();
  }

  ctx.restore();
}
const REFEREE_AVATAR: PlayerAvatar = {
  skin: '#d99e73',
  hairStyle: 'buzz',
  hairColor: '#1e1b18',
  jerseyPrimary: '#111827',
  jerseySecondary: '#e4ff1a',
  jerseyPattern: 'solid',
  shortsColor: '#090d16',
  socksColor: '#111827',
  bootsColor: '#0f172a',
  number: 0,
  accessory: 'none',
};

export function drawReferee(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  speed: number,
  timeSec: number
) {
  ctx.save();
  ctx.globalAlpha = 0.92;
  drawTopDownPlayer(ctx, x, y, facing, REFEREE_AVATAR, speed, timeSec, { label: undefined, seed: x * 0.13 + y * 0.07 });
  ctx.fillStyle = '#facc15';
  ctx.fillRect(x - 5.6, y - 19.5, 2.2, 2.8);
  ctx.restore();
}

export function drawSoccerBall(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  z: number,
  spin: number,
  isFlame = false,
  trail?: Array<{ x: number; y: number }>
) {
  // Smooth realistic motion-blur air streak (fiery amber on Super Chute)
  if (trail && trail.length > 1) {
    for (let i = 0; i < trail.length - 1; i++) {
      const ratio = (i + 1) / trail.length;
      const alpha = ratio * (isFlame ? 0.56 : 0.22);
      ctx.fillStyle = isFlame ? `rgba(249, 115, 22, ${alpha})` : `rgba(248, 250, 252, ${alpha})`;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, 2.0 + ratio * 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Diffused slanted shadow reacting naturally to ball height z
  const sScale = Math.max(0.38, 1 - z / 96);
  ctx.fillStyle = `rgba(0,0,0,${0.34 * sScale + 0.08})`;
  ctx.beginPath();
  ctx.ellipse(x + 2.2 + z * 0.14, y + 5.0 + z * 0.06, 7.6 * sScale, 4.1 * sScale, 0.1, 0, Math.PI * 2);
  ctx.fill();

  const drawY = y - z * 0.72;
  if (isFlame) {
    const g = ctx.createRadialGradient(x, drawY, 2, x, drawY, 19);
    g.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
    g.addColorStop(0.5, 'rgba(249, 115, 22, 0.65)');
    g.addColorStop(1, 'rgba(239, 68, 68, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, drawY, 19, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.save();
  ctx.translate(x, drawY);
  const scale = 1 + Math.min(0.28, z / 155);
  ctx.scale(scale, scale);

  const r = 7.0;
  // Photorealistic leather sphere with green turf bounce illumination on lower rim
  const ballGrad = ctx.createRadialGradient(-2.6, -2.9, 0.7, 0, 0, r + 0.5);
  ballGrad.addColorStop(0, '#ffffff');
  ballGrad.addColorStop(0.55, '#eef2f6');
  ballGrad.addColorStop(0.84, '#b5c2ce');
  ballGrad.addColorStop(1, '#5e766b');
  ctx.fillStyle = ballGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.clip();
  ctx.rotate(spin);

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
    ctx.moveTo(Math.cos(a) * 2.4, Math.sin(a) * 2.4);
    ctx.lineTo(Math.cos(a) * 8, Math.sin(a) * 8);
  }
  ctx.stroke();

  const drawPent = (cx0: number, cy0: number, pr: number) => {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
      const rx = cx0 + Math.cos(a) * pr;
      const ry = cy0 + Math.sin(a) * pr;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
  };
  drawPent(0, 0, 2.55);
  drawPent(0, -7.1, 2.45);
  drawPent(6.7, -2.2, 2.45);
  drawPent(4.1, 5.7, 2.45);
  drawPent(-4.1, 5.7, 2.45);
  drawPent(-6.7, -2.2, 2.45);
  ctx.restore();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.beginPath();
  ctx.ellipse(-2.3, -2.9, 1.85, 1.15, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function drawAvatarPortrait(canvas: HTMLCanvasElement, avatar: PlayerAvatar, timeSec = 0) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Sleek dark broadcast studio card backdrop with stadium rim glow
  const bg = ctx.createRadialGradient(
    canvas.width * 0.5,
    canvas.height * 0.25,
    6,
    canvas.width * 0.5,
    canvas.height * 0.55,
    canvas.width * 0.78
  );
  bg.addColorStop(0, '#1f6e43');
  bg.addColorStop(0.55, '#0e3622');
  bg.addColorStop(1, '#06120c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle diagonal broadcast sheen lines
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.beginPath();
  ctx.moveTo(canvas.width * 0.15, 0);
  ctx.lineTo(canvas.width * 0.48, 0);
  ctx.lineTo(canvas.width * 0.12, canvas.height);
  ctx.lineTo(0, canvas.height);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect((canvas.width / 6) * i, canvas.height * 0.75, canvas.width / 6, canvas.height * 0.25);
  }
  ctx.fillStyle = 'rgba(250,204,21,0.3)';
  ctx.fillRect(0, canvas.height * 0.75, canvas.width, 1);

  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height * 0.82);
  const scale = Math.min(canvas.width, canvas.height) / 62;
  ctx.scale(scale, scale);
  drawTopDownPlayer(ctx, 0, 5, Math.sin(timeSec * 0.8) * 0.35, avatar, 16, timeSec);
  ctx.restore();
}

export function generateShareCardDataUrl(params: {
  playerName: string;
  title: string;
  scoreText: string;
  subtitle: string;
  avatar: PlayerAvatar;
  guildTag?: string | null;
  statsLine: string;
}): string {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 400;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const bg = ctx.createLinearGradient(0, 0, 720, 400);
  bg.addColorStop(0, '#091f14');
  bg.addColorStop(0.6, '#123e27');
  bg.addColorStop(1, '#06130d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 720, 400);

  for (let i = 0; i < 12; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
    ctx.fillRect(i * 60, 0, 60, 400);
  }
  const glow = ctx.createRadialGradient(580, 210, 20, 580, 210, 240);
  glow.addColorStop(0, 'rgba(250, 204, 21, 0.25)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 720, 400);

  ctx.strokeStyle = 'rgba(250,204,21,0.55)';
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 18, 684, 364);

  ctx.fillStyle = '#facc15';
  ctx.font = '800 30px "Barlow Condensed", sans-serif';
  ctx.fillText('PIXGOL ARENA', 46, 68);

  ctx.fillStyle = '#86efac';
  ctx.font = '700 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.title.toUpperCase(), 46, 98);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 84px "Barlow Condensed", sans-serif';
  ctx.fillText(params.scoreText, 46, 206);

  ctx.fillStyle = '#d1fae5';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(params.subtitle, 46, 250);

  const tag = params.guildTag ? `[${params.guildTag}] ` : '';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${tag}${params.playerName}`, 46, 306);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.fillText(params.statsLine, 46, 338);

  ctx.save();
  ctx.translate(576, 252);
  ctx.scale(3.55, 3.55);
  drawTopDownPlayer(ctx, 0, 6, 0, params.avatar, 0, 0);
  ctx.restore();

  return c.toDataURL('image/png');
}

export function drawReplaySummary(replay: MatchReplay): string {
  return `${replay.homeName} ${replay.scoreHome} x ${replay.scoreAway} ${replay.awayName}`;
}
