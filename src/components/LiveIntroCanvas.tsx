import React, { useEffect, useRef } from 'react';
import {
  DEFAULT_AVATAR,
  FIELD_H,
  FIELD_W,
  GOAL_BOTTOM,
  GOAL_TOP,
  applyTeamKitToAvatar,
  getTeamById,
} from '../data/gameCatalog.ts';
import {
  drawSoccerBall,
  drawStadiumField,
  drawTopDownPlayer,
} from '../lib/pixelSprites.ts';
import type { PlayerAvatar, StadiumId } from '../types/game.ts';

interface DemoActor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  team: 'home' | 'away';
  isGk?: boolean;
  facing: number;
  cd: number;
  avatar: PlayerAvatar;
}

interface LiveIntroCanvasProps {
  stadiumId?: StadiumId;
  opacityClass?: string;
}

export const LiveIntroCanvas: React.FC<LiveIntroCanvasProps> = ({
  stadiumId = 'maracana',
  opacityClass = 'opacity-80',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stadiumRef = useRef<StadiumId>(stadiumId);
  useEffect(() => {
    stadiumRef.current = stadiumId;
  }, [stadiumId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bra = getTeamById('bra');
    const arg = getTeamById('arg');

    const actors: DemoActor[] = [
      { x: 54, y: 250, vx: 0, vy: 0, team: 'home', isGk: true, facing: 0, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#8d5524', hairStyle: 'buzz' }, { ...bra, jerseyPrimary: bra.gkPrimary, jerseySecondary: bra.gkSecondary }, 1) },
      { x: 230, y: 170, vx: 0, vy: 0, team: 'home', facing: 0, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#d99e73', hairStyle: 'afro' }, bra, 8) },
      { x: 310, y: 280, vx: 0, vy: 0, team: 'home', facing: 0, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#b87a52', hairStyle: 'spiky' }, bra, 10) },
      { x: FIELD_W - 54, y: 250, vx: 0, vy: 0, team: 'away', isGk: true, facing: Math.PI, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#e6b18a', hairStyle: 'short' }, { ...arg, jerseyPrimary: arg.gkPrimary, jerseySecondary: arg.gkSecondary }, 1) },
      { x: 560, y: 310, vx: 0, vy: 0, team: 'away', facing: Math.PI, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#f7d3b5', hairStyle: 'long' }, arg, 7) },
      { x: 490, y: 210, vx: 0, vy: 0, team: 'away', facing: Math.PI, cd: 0, avatar: applyTeamKitToAvatar({ ...DEFAULT_AVATAR, skin: '#e6b18a', hairStyle: 'short' }, arg, 10) },
    ];

    const ball = { x: FIELD_W / 2, y: FIELD_H / 2, z: 0, vx: 130, vy: -80, vz: 0, spin: 0, flame: 0 };
    const trail: Array<{ x: number; y: number }> = [];
    const confetti: Array<{ x: number; y: number; vx: number; vy: number; life: number; color: string }> = [];
    let goalTimer = 0;
    let rippleSide: '' | 'home' | 'away' = '';
    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const t = now / 1000;

      if (goalTimer > 0) goalTimer -= dt;
      if (ball.flame > 0) ball.flame -= dt;

      // Update actors with lively exhibition play
      actors.forEach((a, idx) => {
        if (a.cd > 0) a.cd -= dt;
        if (a.isGk) {
          const ty = Math.max(GOAL_TOP + 14, Math.min(GOAL_BOTTOM - 14, ball.y));
          a.vy = (ty - a.y) * 4.5;
          a.y += a.vy * dt;
          a.facing = a.team === 'home' ? 0 : Math.PI;
        } else {
          const offsetY = idx % 2 === 0 ? -45 : 45;
          const dist = Math.hypot(ball.x - a.x, ball.y - a.y);
          const chase = dist < 210 || idx === 2 || idx === 5;
          const tx = chase ? ball.x : a.team === 'home' ? 250 + Math.sin(t + idx) * 60 : 540 + Math.cos(t + idx) * 60;
          const ty = chase ? ball.y : FIELD_H / 2 + offsetY + Math.sin(t * 1.4 + idx) * 70;
          const ang = Math.atan2(ty - a.y, tx - a.x);
          const spd = chase ? 132 : 95;
          a.vx = Math.cos(ang) * spd;
          a.vy = Math.sin(ang) * spd;
          a.x = Math.max(44, Math.min(FIELD_W - 44, a.x + a.vx * dt));
          a.y = Math.max(44, Math.min(FIELD_H - 44, a.y + a.vy * dt));
          a.facing = ang;
        }

        const bd = Math.hypot(ball.x - a.x, ball.y - a.y);
        if (bd < 22 && a.cd <= 0 && ball.z < 28) {
          const gx = a.team === 'home' ? FIELD_W - 22 : 22;
          const gy = FIELD_H / 2 + (Math.random() - 0.5) * 90;
          const ka = Math.atan2(gy - ball.y, gx - ball.x);
          const pwr = a.isGk ? 320 : 240 + Math.random() * 210;
          ball.vx = Math.cos(ka) * pwr;
          ball.vy = Math.sin(ka) * pwr;
          ball.vz = 75 + Math.random() * 90;
          if (pwr > 400) ball.flame = 0.7;
          a.cd = 0.48;
        }
      });

      // Ball physics
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.z += ball.vz * dt;
      ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.04;
      if (ball.z > 0) ball.vz -= 480 * dt;
      else {
        ball.z = 0;
        if (Math.abs(ball.vz) > 30) ball.vz = -ball.vz * 0.5;
        else ball.vz = 0;
      }
      ball.vx *= Math.pow(0.975, dt * 60);
      ball.vy *= Math.pow(0.975, dt * 60);

      trail.push({ x: ball.x, y: ball.y - ball.z * 0.7 });
      if (trail.length > 9) trail.shift();

      if (ball.y < 30) {
        ball.y = 30;
        ball.vy = Math.abs(ball.vy) * 0.85;
      } else if (ball.y > FIELD_H - 30) {
        ball.y = FIELD_H - 30;
        ball.vy = -Math.abs(ball.vy) * 0.85;
      }

      const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM;
      if (ball.x < 28) {
        if (inMouth) {
          goalTimer = 2.0;
          rippleSide = 'away';
          for (let i = 0; i < 24; i++) {
            confetti.push({ x: 32, y: ball.y, vx: 60 + Math.random() * 140, vy: (Math.random() - 0.5) * 200, life: 1.2, color: i % 2 === 0 ? '#38bdf8' : '#f8fafc' });
          }
          ball.x = FIELD_W / 2;
          ball.y = FIELD_H / 2;
          ball.vx = 140;
          ball.vy = (Math.random() - 0.5) * 120;
        } else {
          ball.x = 28;
          ball.vx = Math.abs(ball.vx) * 0.85;
        }
      } else if (ball.x > FIELD_W - 28) {
        if (inMouth) {
          goalTimer = 2.0;
          rippleSide = 'home';
          for (let i = 0; i < 24; i++) {
            confetti.push({ x: FIELD_W - 32, y: ball.y, vx: -60 - Math.random() * 140, vy: (Math.random() - 0.5) * 200, life: 1.2, color: i % 2 === 0 ? '#facc15' : '#16a34a' });
          }
          ball.x = FIELD_W / 2;
          ball.y = FIELD_H / 2;
          ball.vx = -140;
          ball.vy = (Math.random() - 0.5) * 120;
        } else {
          ball.x = FIELD_W - 28;
          ball.vx = -Math.abs(ball.vx) * 0.85;
        }
      }

      // Draw animated match with real procedural grass
      try {
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        drawStadiumField(ctx, t, stadiumRef.current, { side: rippleSide, amount: Math.max(0, goalTimer / 2) }, goalTimer);

        const sorted = [...actors].sort((a, b) => a.y - b.y);
        sorted.forEach((a) => {
          drawTopDownPlayer(ctx, a.x, a.y, a.facing, a.avatar, Math.hypot(a.vx, a.vy), t, { isGk: a.isGk });
        });

        drawSoccerBall(ctx, ball.x, ball.y, ball.z, ball.spin, ball.flame > 0, trail);

        for (let i = confetti.length - 1; i >= 0; i--) {
          const c = confetti[i];
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.life -= dt;
          if (c.life <= 0) confetti.splice(i, 1);
          else {
            ctx.fillStyle = c.color;
            ctx.fillRect(c.x, c.y, 4, 4);
          }
        }
      } catch (err) {
        console.warn('Intro canvas frame skipped:', err);
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={FIELD_W}
      height={FIELD_H}
      className={`block h-full w-full object-cover ${opacityClass}`}
    />
  );
};
