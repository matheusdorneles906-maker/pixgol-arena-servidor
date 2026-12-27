import express from 'express';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ChatMessage,
  ControlInput,
  GuildInfo,
  LeaderboardEntry,
  LiveMatchSnapshot,
  PlayerAvatar,
  PublicRoomSummary,
  RoomMemberInfo,
} from './src/types/game.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '256kb' }));

// CORS: o APK roda em file:// e chama a API neste servidor (outra origem).
// Sem isto o WebView bloqueia ranking/guildas. Nenhum dado sensível trafega
// (sem cookies/credenciais), então liberar geral é seguro aqui.
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// Field constants (logical coordinates matching client canvas)
const FIELD_W = 800;
const FIELD_H = 500;
const GOAL_TOP = 195;
const GOAL_BOTTOM = 305;
const MATCH_DURATION_SEC = 120;

const sanitizeText = (value: unknown, maxLen = 60): string => {
  if (typeof value !== 'string') return '';
  return value.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, maxLen);
};

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

const defaultAvatar = (primary: string, secondary: string, num: number): PlayerAvatar => ({
  skin: '#d99e73',
  hairStyle: 'short',
  hairColor: '#231815',
  jerseyPrimary: primary,
  jerseySecondary: secondary,
  jerseyPattern: 'stripes',
  shortsColor: '#1e293b',
  bootsColor: '#f59e0b',
  number: num,
  accessory: 'none',
});

// Seeded global leaderboard (updated live when players finish matches)
const leaderboardMap = new Map<string, LeaderboardEntry>([
  ['seed-1', { id: 'seed-1', name: 'RafaCamisa10', guildTag: 'BRZ', elo: 1840, wins: 42, goals: 118, level: 16 }],
  ['seed-2', { id: 'seed-2', name: 'DaviPixel', guildTag: 'PXL', elo: 1765, wins: 37, goals: 96, level: 14 }],
  ['seed-3', { id: 'seed-3', name: 'BiaGoleadora', guildTag: 'FUT', elo: 1710, wins: 33, goals: 109, level: 13 }],
  ['seed-4', { id: 'seed-4', name: 'ThiagoFF', guildTag: 'BRZ', elo: 1645, wins: 29, goals: 82, level: 12 }],
  ['seed-5', { id: 'seed-5', name: 'LucasCanhotinha', guildTag: 'ARQ', elo: 1590, wins: 26, goals: 77, level: 11 }],
  ['seed-6', { id: 'seed-6', name: 'JujuDribladora', guildTag: 'PXL', elo: 1530, wins: 24, goals: 68, level: 10 }],
  ['seed-7', { id: 'seed-7', name: 'CaioRelampago', guildTag: 'GOL', elo: 1485, wins: 21, goals: 59, level: 9 }],
  ['seed-8', { id: 'seed-8', name: 'MateusVolante', guildTag: 'FUT', elo: 1420, wins: 18, goals: 41, level: 8 }],
]);

// Seeded guilds
const guildsMap = new Map<string, GuildInfo>([
  [
    'guild-brz',
    {
      id: 'guild-brz',
      name: 'Seleção Pixel BR',
      tag: 'BRZ',
      color: '#16a34a',
      description: 'Clube aberto para quem joga no contra-ataque rápido e chama os amigos para salas 2v2.',
      level: 8,
      points: 4820,
      memberCount: 24,
      members: [
        { name: 'RafaCamisa10', role: 'Líder', goals: 118 },
        { name: 'ThiagoFF', role: 'Vice', goals: 82 },
        { name: 'PedroZaga', role: 'Craque', goals: 34 },
      ],
    },
  ],
  [
    'guild-pxl',
    {
      id: 'guild-pxl',
      name: 'Pixel Strikers',
      tag: 'PXL',
      color: '#2563eb',
      description: 'Time focado na Copa Pixel semanal e torneios entre amigos 2v2.',
      level: 7,
      points: 4190,
      memberCount: 19,
      members: [
        { name: 'DaviPixel', role: 'Líder', goals: 96 },
        { name: 'JujuDribladora', role: 'Craque', goals: 68 },
      ],
    },
  ],
  [
    'guild-fut',
    {
      id: 'guild-fut',
      name: 'Fúria do Terrão',
      tag: 'FUT',
      color: '#dc2626',
      description: 'Futebol raiz em pixel art. Chute carregado e carrinho limpo.',
      level: 6,
      points: 3560,
      memberCount: 16,
      members: [
        { name: 'BiaGoleadora', role: 'Líder', goals: 109 },
        { name: 'MateusVolante', role: 'Membro', goals: 41 },
      ],
    },
  ],
]);

// --- Multiplayer Room State ---
interface SimPlayer {
  id: string;
  name: string;
  team: 'home' | 'away';
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  stamina: number;
  special: number;
  sliding: number;
  kickAnim: number;
  kickCooldown: number;
  isBot?: boolean;
  isGk?: boolean;
  avatar: PlayerAvatar;
  input: ControlInput;
  charge: number;
}

interface RoomClient {
  id: string;
  ws: WebSocket;
  name: string;
  team: 'home' | 'away';
  ready: boolean;
  muted: boolean;
  avatar: PlayerAvatar;
  guildId: string | null;
}

interface RoomState {
  code: string;
  name: string;
  hostId: string;
  stadiumId: string;
  status: 'lobby' | 'playing' | 'ended';
  clients: Map<string, RoomClient>;
  players: Map<string, SimPlayer>;
  ballX: number;
  ballY: number;
  ballZ: number;
  ballVx: number;
  ballVy: number;
  ballVz: number;
  lastTouchHome?: string;
  lastTouchAway?: string;
  scoreHome: number;
  scoreAway: number;
  timeRemaining: number;
  goalPauseTimer: number;
  eventSeq: number;
  lastEvent: LiveMatchSnapshot['lastEvent'];
  chat: ChatMessage[];
  createdAt: number;
}

interface QueueEntry {
  clientId: string;
  ws: WebSocket;
  name: string;
  avatar: PlayerAvatar;
  stadiumId: string;
  joinedAt: number;
}

const rooms = new Map<string, RoomState>();
const guildChatHistory = new Map<string, ChatMessage[]>();
const allSockets = new Set<WebSocket>();
const wsMeta = new Map<WebSocket, { clientId: string; roomCode: string | null; guildId: string | null; name: string }>();
const matchmakingQueue: QueueEntry[] = [];

const removeFromQueue = (clientId: string): boolean => {
  const idx = matchmakingQueue.findIndex((q) => q.clientId === clientId);
  if (idx === -1) return false;
  matchmakingQueue.splice(idx, 1);
  return true;
};

const broadcastQueueStatus = () => {
  for (const entry of matchmakingQueue) {
    sendJson(entry.ws, {
      type: 'matchmaking:status',
      inQueue: true,
      queueSize: matchmakingQueue.length,
    });
  }
};

const makeRoomCode = (): string => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
};

const sendJson = (ws: WebSocket, payload: unknown) => {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
};

const broadcastRoom = (room: RoomState, payload: unknown, exceptId?: string) => {
  for (const [id, client] of room.clients) {
    if (exceptId && id === exceptId) continue;
    sendJson(client.ws, payload);
  }
};

const getRoomSummaries = (): PublicRoomSummary[] => {
  const list: PublicRoomSummary[] = [];
  for (const room of rooms.values()) {
    list.push({
      code: room.code,
      name: room.name,
      status: room.status,
      playerCount: room.clients.size,
      maxPlayers: 4,
      scoreHome: room.scoreHome,
      scoreAway: room.scoreAway,
      timeRemaining: Math.ceil(room.timeRemaining),
    });
  }
  return list.slice(0, 20);
};

const serializeLobbyMembers = (room: RoomState): RoomMemberInfo[] => {
  const out: RoomMemberInfo[] = [];
  for (const client of room.clients.values()) {
    out.push({
      id: client.id,
      name: client.name,
      team: client.team,
      ready: client.ready,
      muted: client.muted,
      isHost: client.id === room.hostId,
      avatar: client.avatar,
    });
  }
  return out;
};

const resetKickoff = (room: RoomState) => {
  room.ballX = FIELD_W / 2;
  room.ballY = FIELD_H / 2;
  room.ballZ = 0;
  room.ballVx = 0;
  room.ballVy = 0;
  room.ballVz = 0;

  let homeIdx = 0;
  let awayIdx = 0;
  for (const p of room.players.values()) {
    p.vx = 0;
    p.vy = 0;
    p.sliding = 0;
    p.charge = 0;
    if (p.isGk) {
      p.x = p.team === 'home' ? 54 : FIELD_W - 54;
      p.y = FIELD_H / 2;
      p.facing = p.team === 'home' ? 0 : Math.PI;
    } else if (p.team === 'home') {
      p.x = homeIdx === 0 ? FIELD_W * 0.36 : FIELD_W * 0.25;
      p.y = homeIdx === 0 ? FIELD_H / 2 : FIELD_H * (homeIdx % 2 === 1 ? 0.34 : 0.66);
      p.facing = 0;
      homeIdx++;
    } else {
      p.x = awayIdx === 0 ? FIELD_W * 0.64 : FIELD_W * 0.75;
      p.y = awayIdx === 0 ? FIELD_H / 2 : FIELD_H * (awayIdx % 2 === 1 ? 0.34 : 0.66);
      p.facing = Math.PI;
      awayIdx++;
    }
  }
};

const buildMatchPlayers = (room: RoomState) => {
  room.players.clear();
  for (const client of room.clients.values()) {
    room.players.set(client.id, {
      id: client.id,
      name: client.name,
      team: client.team,
      x: client.team === 'home' ? FIELD_W * 0.36 : FIELD_W * 0.64,
      y: FIELD_H / 2,
      vx: 0,
      vy: 0,
      facing: client.team === 'home' ? 0 : Math.PI,
      stamina: 100,
      special: 30,
      sliding: 0,
      kickAnim: 0,
      kickCooldown: 0,
      isBot: false,
      avatar: client.avatar,
      charge: 0,
      input: { dx: 0, dy: 0, sprint: false, shoot: false, charge: 0, pass: false, tackle: false, special: false },
    });
  }

  // Add AI outfielder if one side is empty (allows instant testing / PvE co-op)
  const homeCount = Array.from(room.players.values()).filter((p) => p.team === 'home').length;
  const awayCount = Array.from(room.players.values()).filter((p) => p.team === 'away').length;

  if (homeCount === 0) {
    room.players.set('bot-home', {
      id: 'bot-home',
      name: 'Bot Verde',
      team: 'home',
      x: FIELD_W * 0.35,
      y: FIELD_H / 2,
      vx: 0,
      vy: 0,
      facing: 0,
      stamina: 100,
      special: 0,
      sliding: 0,
      kickAnim: 0,
      kickCooldown: 0,
      isBot: true,
      avatar: defaultAvatar('#16a34a', '#facc15', 9),
      charge: 0,
      input: { dx: 0, dy: 0, sprint: false, shoot: false, charge: 0, pass: false, tackle: false, special: false },
    });
  }
  if (awayCount === 0) {
    room.players.set('bot-away', {
      id: 'bot-away',
      name: 'Bot Rival',
      team: 'away',
      x: FIELD_W * 0.65,
      y: FIELD_H / 2,
      vx: 0,
      vy: 0,
      facing: Math.PI,
      stamina: 100,
      special: 0,
      sliding: 0,
      kickAnim: 0,
      kickCooldown: 0,
      isBot: true,
      avatar: defaultAvatar('#dc2626', '#f8fafc', 10),
      charge: 0,
      input: { dx: 0, dy: 0, sprint: false, shoot: false, charge: 0, pass: false, tackle: false, special: false },
    });
  }

  // Always add retro goalkeepers for authentic top-down matches
  room.players.set('gk-home', {
    id: 'gk-home',
    name: 'GK Casa',
    team: 'home',
    x: 54,
    y: FIELD_H / 2,
    vx: 0,
    vy: 0,
    facing: 0,
    stamina: 100,
    special: 0,
    sliding: 0,
    kickAnim: 0,
    kickCooldown: 0,
    isBot: true,
    isGk: true,
    avatar: defaultAvatar('#f59e0b', '#1e293b', 1),
    charge: 0,
    input: { dx: 0, dy: 0, sprint: false, shoot: false, charge: 0, pass: false, tackle: false, special: false },
  });
  room.players.set('gk-away', {
    id: 'gk-away',
    name: 'GK Visitante',
    team: 'away',
    x: FIELD_W - 54,
    y: FIELD_H / 2,
    vx: 0,
    vy: 0,
    facing: Math.PI,
    stamina: 100,
    special: 0,
    sliding: 0,
    kickAnim: 0,
    kickCooldown: 0,
    isBot: true,
    isGk: true,
    avatar: defaultAvatar('#0ea5e9', '#1e293b', 1),
    charge: 0,
    input: { dx: 0, dy: 0, sprint: false, shoot: false, charge: 0, pass: false, tackle: false, special: false },
  });

  room.scoreHome = 0;
  room.scoreAway = 0;
  room.lastTouchHome = undefined;
  room.lastTouchAway = undefined;
  room.timeRemaining = MATCH_DURATION_SEC;
  room.goalPauseTimer = 0;
  room.status = 'playing';
  room.eventSeq += 1;
  room.lastEvent = { type: 'whistle', seq: room.eventSeq };
  resetKickoff(room);
};

const buildSnapshot = (room: RoomState): LiveMatchSnapshot => ({
  code: room.code,
  stadiumId: room.stadiumId as LiveMatchSnapshot['stadiumId'],
  status: room.status,
  timeRemaining: Math.max(0, room.timeRemaining),
  scoreHome: room.scoreHome,
  scoreAway: room.scoreAway,
  ballX: room.ballX,
  ballY: room.ballY,
  ballZ: room.ballZ,
  ballVx: room.ballVx,
  ballVy: room.ballVy,
  lastEvent: room.lastEvent,
  players: Array.from(room.players.values()).map((p) => ({
    id: p.id,
    name: p.name,
    team: p.team,
    x: p.x,
    y: p.y,
    vx: p.vx,
    vy: p.vy,
    facing: p.facing,
    stamina: p.stamina,
    special: p.special,
    sliding: p.sliding,
    kickAnim: p.kickAnim,
    isBot: p.isBot,
    isGk: p.isGk,
    avatar: p.avatar,
    charge: p.charge,
  })),
});

const stepRoomPhysics = (room: RoomState, dt: number) => {
  if (room.status !== 'playing') return;

  if (room.goalPauseTimer > 0) {
    room.goalPauseTimer -= dt;
    if (room.goalPauseTimer <= 0) {
      resetKickoff(room);
    }
    return;
  }

  room.timeRemaining = Math.max(0, room.timeRemaining - dt);
  if (room.timeRemaining <= 0) {
    room.status = 'ended';
    room.eventSeq += 1;
    room.lastEvent = { type: 'whistle', seq: room.eventSeq };
    broadcastRoom(room, { type: 'room:state', snapshot: buildSnapshot(room) });
    broadcastRoom(room, { type: 'room:ended', snapshot: buildSnapshot(room) });
    broadcastRoom(room, { type: 'room:lobby', code: room.code, name: room.name, members: serializeLobbyMembers(room), status: room.status });
    return;
  }

  for (const p of room.players.values()) {
    if (p.kickCooldown > 0) p.kickCooldown -= dt;
    if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt * 4.5);
    if (p.sliding > 0) p.sliding -= dt;

    let moveX = 0;
    let moveY = 0;
    let speed = 158;

    if (p.isGk) {
      const targetY = clamp(room.ballY, GOAL_TOP + 12, GOAL_BOTTOM - 12);
      const targetX = p.team === 'home' ? 54 : FIELD_W - 54;
      moveX = clamp((targetX - p.x) * 0.08, -1, 1);
      moveY = clamp((targetY - p.y) * 0.06, -1, 1);
      speed = 148;
      p.facing = p.team === 'home' ? 0 : Math.PI;
    } else if (p.isBot) {
      const targetGoalX = p.team === 'home' ? FIELD_W - 20 : 20;
      const distBall = Math.hypot(room.ballX - p.x, room.ballY - p.y);
      const angleToBall = Math.atan2(room.ballY - p.y, room.ballX - p.x);
      moveX = Math.cos(angleToBall);
      moveY = Math.sin(angleToBall);
      speed = distBall > 140 ? 152 : 138;
      if (distBall < 24 && p.kickCooldown <= 0) {
        const kickAngle = Math.atan2(FIELD_H / 2 + (Math.random() - 0.5) * 90 - room.ballY, targetGoalX - room.ballX);
        const power = distBall < 200 ? 410 : 340;
        room.ballVx = Math.cos(kickAngle) * power;
        room.ballVy = Math.sin(kickAngle) * power;
        room.ballVz = 90;
        p.kickAnim = 0.8;
        p.kickCooldown = 0.45;
        if (p.team === 'home') room.lastTouchHome = p.name;
        else room.lastTouchAway = p.name;
        room.eventSeq += 1;
        room.lastEvent = { type: 'kick', team: p.team, seq: room.eventSeq };
      }
      p.facing = angleToBall;
    } else {
      moveX = clamp(p.input.dx, -1, 1);
      moveY = clamp(p.input.dy, -1, 1);
      const mag = Math.hypot(moveX, moveY);
      if (mag > 0.05) {
        moveX /= Math.max(1, mag);
        moveY /= Math.max(1, mag);
        p.facing = Math.atan2(moveY, moveX);
      }
      if (p.input.sprint && p.stamina > 5 && mag > 0.1) {
        speed = 232;
        p.stamina = Math.max(0, p.stamina - 32 * dt);
      } else {
        p.stamina = Math.min(100, p.stamina + 20 * dt);
      }
      p.special = Math.min(100, p.special + 4.5 * dt);
      p.charge = p.input.charge;

      if (p.input.tackle && p.sliding <= 0 && p.stamina >= 15) {
        p.sliding = 0.28;
        p.stamina -= 15;
        p.vx = Math.cos(p.facing) * 310;
        p.vy = Math.sin(p.facing) * 310;
        p.input.tackle = false;
        room.eventSeq += 1;
        room.lastEvent = { type: 'tackle', team: p.team, seq: room.eventSeq };
      }
    }

    if (p.sliding > 0) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    } else {
      p.vx = moveX * speed;
      p.vy = moveY * speed;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    p.x = clamp(p.x, 34, FIELD_W - 34);
    p.y = clamp(p.y, 34, FIELD_H - 34);

    // Ball interaction
    const dx = room.ballX - p.x;
    const dy = room.ballY - p.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 22 && room.ballZ < 28) {
      const nx = dist > 0.01 ? dx / dist : Math.cos(p.facing);
      const ny = dist > 0.01 ? dy / dist : Math.sin(p.facing);

      if (!p.isBot && p.kickCooldown <= 0 && (p.input.special && p.special >= 100)) {
        const angle = p.facing;
        room.ballVx = Math.cos(angle) * 640;
        room.ballVy = Math.sin(angle) * 640;
        room.ballVz = 140;
        p.special = 0;
        p.kickAnim = 1;
        p.kickCooldown = 0.35;
        p.input.special = false;
        if (p.team === 'home') room.lastTouchHome = p.name;
        else room.lastTouchAway = p.name;
        room.eventSeq += 1;
        room.lastEvent = { type: 'super_shot', team: p.team, seq: room.eventSeq };
      } else if (!p.isBot && p.kickCooldown <= 0 && p.input.shoot) {
        const pwr = 340 + clamp(p.input.charge, 0, 1) * 260;
        room.ballVx = Math.cos(p.facing) * pwr;
        room.ballVy = Math.sin(p.facing) * pwr;
        room.ballVz = 90 + clamp(p.input.charge, 0, 1) * 110;
        p.kickAnim = 0.75 + clamp(p.input.charge, 0, 1) * 0.4;
        p.kickCooldown = 0.25;
        p.input.shoot = false;
        p.input.charge = 0;
        p.charge = 0;
        if (p.team === 'home') room.lastTouchHome = p.name;
        else room.lastTouchAway = p.name;
        room.eventSeq += 1;
        room.lastEvent = { type: 'kick', team: p.team, seq: room.eventSeq };
      } else if (!p.isBot && p.kickCooldown <= 0 && p.input.pass) {
        // Pass to nearest teammate or straight ahead
        let targetAngle = p.facing;
        let bestDist = Infinity;
        for (const mate of room.players.values()) {
          if (mate.id !== p.id && mate.team === p.team && !mate.isGk) {
            const md = Math.hypot(mate.x - p.x, mate.y - p.y);
            if (md < bestDist) {
              bestDist = md;
              targetAngle = Math.atan2(mate.y - p.y, mate.x - p.x);
            }
          }
        }
        room.ballVx = Math.cos(targetAngle) * 320;
        room.ballVy = Math.sin(targetAngle) * 320;
        room.ballVz = 45;
        p.kickAnim = 0.65;
        p.kickCooldown = 0.24;
        p.input.pass = false;
        if (p.team === 'home') room.lastTouchHome = p.name;
        else room.lastTouchAway = p.name;
        room.eventSeq += 1;
        room.lastEvent = { type: 'kick', team: p.team, seq: room.eventSeq };
      } else if (p.isGk && p.kickCooldown <= 0) {
        const outAngle = p.team === 'home' ? (Math.random() - 0.5) * 0.9 : Math.PI + (Math.random() - 0.5) * 0.9;
        room.ballVx = Math.cos(outAngle) * 370;
        room.ballVy = Math.sin(outAngle) * 370;
        room.ballVz = 100;
        p.kickAnim = 0.95;
        p.kickCooldown = 0.35;
        room.eventSeq += 1;
        room.lastEvent = { type: 'kick', team: p.team, seq: room.eventSeq };
      } else {
        // Dribble touch
        if (p.team === 'home') room.lastTouchHome = p.name;
        else room.lastTouchAway = p.name;
        room.ballX = p.x + nx * 21;
        room.ballY = p.y + ny * 21;
        room.ballVx = p.vx * 1.15 + nx * 42;
        room.ballVy = p.vy * 1.15 + ny * 42;
      }
    }
  }

  // Ball physics
  room.ballX += room.ballVx * dt;
  room.ballY += room.ballVy * dt;
  room.ballZ += room.ballVz * dt;
  if (room.ballZ > 0) {
    room.ballVz -= 520 * dt;
  } else {
    room.ballZ = 0;
    if (Math.abs(room.ballVz) > 35) room.ballVz = -room.ballVz * 0.45;
    else room.ballVz = 0;
  }

  const friction = room.ballZ > 2 ? 0.99 : 0.962;
  room.ballVx *= Math.pow(friction, dt * 60);
  room.ballVy *= Math.pow(friction, dt * 60);

  // Top/bottom bounce
  if (room.ballY < 26) {
    room.ballY = 26;
    room.ballVy = Math.abs(room.ballVy) * 0.8;
  } else if (room.ballY > FIELD_H - 26) {
    room.ballY = FIELD_H - 26;
    room.ballVy = -Math.abs(room.ballVy) * 0.8;
  }

  // Goal detection or side bounce
  const inGoalMouth = room.ballY > GOAL_TOP && room.ballY < GOAL_BOTTOM;
  if (room.ballX < 28) {
    if (inGoalMouth) {
      room.scoreAway += 1;
      room.goalPauseTimer = 2.6;
      room.eventSeq += 1;
      room.lastEvent = { type: 'goal', team: 'away', scorer: room.lastTouchAway || 'Time Azul', seq: room.eventSeq };
    } else {
      room.ballX = 28;
      room.ballVx = Math.abs(room.ballVx) * 0.8;
    }
  } else if (room.ballX > FIELD_W - 28) {
    if (inGoalMouth) {
      room.scoreHome += 1;
      room.goalPauseTimer = 2.6;
      room.eventSeq += 1;
      room.lastEvent = { type: 'goal', team: 'home', scorer: room.lastTouchHome || 'Time Verde', seq: room.eventSeq };
    } else {
      room.ballX = FIELD_W - 28;
      room.ballVx = -Math.abs(room.ballVx) * 0.8;
    }
  }
};

// Tick all active multiplayer matches at 30Hz
setInterval(() => {
  const dt = 1 / 30;
  for (const room of rooms.values()) {
    if (room.status === 'playing') {
      stepRoomPhysics(room, dt);
      broadcastRoom(room, { type: 'room:state', snapshot: buildSnapshot(room) });
    }
  }
}, 1000 / 30);

// Broadcast room list every 3 seconds
setInterval(() => {
  const summaries = getRoomSummaries();
  const onlineCount = allSockets.size;
  const queueSize = matchmakingQueue.length;
  for (const ws of allSockets) {
    sendJson(ws, { type: 'rooms:list', rooms: summaries, onlineCount, queueSize });
  }
}, 3000);

// --- REST API ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, activeRooms: rooms.size, onlineCount: allSockets.size, queueSize: matchmakingQueue.length });
});

app.get('/api/online', (_req, res) => {
  res.json({ ok: true, onlineCount: allSockets.size, activeRooms: rooms.size, queueSize: matchmakingQueue.length });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: getRoomSummaries(), onlineCount: allSockets.size, queueSize: matchmakingQueue.length });
});

app.get('/api/leaderboard', (_req, res) => {
  const rows = Array.from(leaderboardMap.values()).sort((a, b) => b.elo - a.elo).slice(0, 30);
  res.json({ leaderboard: rows });
});

app.post('/api/leaderboard/submit', (req, res) => {
  const { id, name, guildTag, elo, wins, goals, level } = req.body ?? {};
  const cleanId = sanitizeText(id, 48);
  const cleanName = sanitizeText(name, 24);
  if (!cleanId || !cleanName) {
    res.status(400).json({ error: 'Dados inválidos.' });
    return;
  }
  const entry: LeaderboardEntry = {
    id: cleanId,
    name: cleanName,
    guildTag: guildTag ? sanitizeText(guildTag, 4).toUpperCase() : null,
    elo: clamp(Number(elo) || 1200, 100, 9999),
    wins: clamp(Math.floor(Number(wins) || 0), 0, 99999),
    goals: clamp(Math.floor(Number(goals) || 0), 0, 999999),
    level: clamp(Math.floor(Number(level) || 1), 1, 999),
  };
  leaderboardMap.set(cleanId, entry);
  const rows = Array.from(leaderboardMap.values()).sort((a, b) => b.elo - a.elo).slice(0, 30);
  res.json({ ok: true, leaderboard: rows });
});

app.get('/api/guilds', (_req, res) => {
  res.json({ guilds: Array.from(guildsMap.values()).sort((a, b) => b.points - a.points) });
});

app.post('/api/guilds', (req, res) => {
  const { name, tag, color, description, leaderName } = req.body ?? {};
  const cleanName = sanitizeText(name, 28);
  const cleanTag = sanitizeText(tag, 4).toUpperCase();
  const cleanDesc = sanitizeText(description, 120) || 'Nova guilda pronta para disputar a Copa Pixel.';
  const cleanLeader = sanitizeText(leaderName, 24) || 'Capitão';
  if (cleanName.length < 3 || cleanTag.length < 2) {
    res.status(400).json({ error: 'Informe um nome (3+ letras) e uma tag (2-4 letras).' });
    return;
  }
  const id = `guild-${crypto.randomBytes(4).toString('hex')}`;
  const guild: GuildInfo = {
    id,
    name: cleanName,
    tag: cleanTag,
    color: typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#16a34a',
    description: cleanDesc,
    level: 1,
    points: 100,
    memberCount: 1,
    members: [{ name: cleanLeader, role: 'Líder', goals: 0 }],
  };
  guildsMap.set(id, guild);
  res.status(201).json({ guild });
});

// --- Server & WebSocket ---
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });

const removeClientFromRoom = (clientId: string, roomCode: string | null) => {
  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;
  room.clients.delete(clientId);
  room.players.delete(clientId);
  if (room.clients.size === 0) {
    rooms.delete(roomCode);
    return;
  }
  if (room.hostId === clientId) {
    room.hostId = Array.from(room.clients.keys())[0];
  }
  broadcastRoom(room, {
    type: 'room:lobby',
    code: room.code,
    name: room.name,
    stadiumId: room.stadiumId,
    members: serializeLobbyMembers(room),
    status: room.status,
  });
};

wss.on('connection', (ws) => {
  const clientId = crypto.randomBytes(6).toString('hex');
  allSockets.add(ws);
  wsMeta.set(ws, { clientId, roomCode: null, guildId: null, name: 'Jogador' });

  sendJson(ws, { type: 'connected', clientId, rooms: getRoomSummaries() });

  ws.on('message', (raw) => {
    let msg: Record<string, any>;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }
    const meta = wsMeta.get(ws);
    if (!meta) return;

    switch (msg.type) {
      case 'ping': {
        sendJson(ws, {
          type: 'pong',
          ts: Number(msg.ts) || Date.now(),
          onlineCount: allSockets.size,
          queueSize: matchmakingQueue.length,
        });
        break;
      }

      case 'matchmaking:join': {
        removeClientFromRoom(meta.clientId, meta.roomCode);
        meta.roomCode = null;
        removeFromQueue(meta.clientId);

        const playerName = sanitizeText(msg.name, 22) || meta.name || 'Jogador';
        const allowedStadiums = ['maracana', 'noturna', 'sol', 'chuva', 'fechada'];
        const stadiumId = allowedStadiums.includes(msg.stadiumId) ? msg.stadiumId : 'maracana';
        const avatar: PlayerAvatar =
          msg.avatar && typeof msg.avatar === 'object' ? msg.avatar : defaultAvatar('#16a34a', '#facc15', 10);
        meta.name = playerName;

        // Clean any closed sockets from queue before matching
        for (let i = matchmakingQueue.length - 1; i >= 0; i--) {
          if (matchmakingQueue[i].ws.readyState !== WebSocket.OPEN) {
            matchmakingQueue.splice(i, 1);
          }
        }

        matchmakingQueue.push({
          clientId: meta.clientId,
          ws,
          name: playerName,
          avatar,
          stadiumId,
          joinedAt: Date.now(),
        });

        if (matchmakingQueue.length >= 2) {
          const p1 = matchmakingQueue.shift()!;
          const p2 = matchmakingQueue.shift()!;
          const p1Meta = wsMeta.get(p1.ws);
          const p2Meta = wsMeta.get(p2.ws);
          if (p1Meta && p2Meta) {
            const code = makeRoomCode();
            const roomName = `${p1.name} × ${p2.name}`;
            const room: RoomState = {
              code,
              name: roomName,
              hostId: p1.clientId,
              stadiumId: p1.stadiumId,
              status: 'lobby',
              clients: new Map(),
              players: new Map(),
              ballX: FIELD_W / 2,
              ballY: FIELD_H / 2,
              ballZ: 0,
              ballVx: 0,
              ballVy: 0,
              ballVz: 0,
              scoreHome: 0,
              scoreAway: 0,
              timeRemaining: MATCH_DURATION_SEC,
              goalPauseTimer: 0,
              eventSeq: 0,
              lastEvent: null,
              chat: [],
              createdAt: Date.now(),
            };
            p1Meta.roomCode = code;
            p2Meta.roomCode = code;
            room.clients.set(p1.clientId, {
              id: p1.clientId,
              ws: p1.ws,
              name: p1.name,
              team: 'home',
              ready: true,
              muted: true,
              avatar: p1.avatar,
              guildId: p1Meta.guildId,
            });
            room.clients.set(p2.clientId, {
              id: p2.clientId,
              ws: p2.ws,
              name: p2.name,
              team: 'away',
              ready: true,
              muted: true,
              avatar: p2.avatar,
              guildId: p2Meta.guildId,
            });
            rooms.set(code, room);
            buildMatchPlayers(room);

            const snap = buildSnapshot(room);
            const members = serializeLobbyMembers(room);
            sendJson(p1.ws, {
              type: 'matchmaking:status',
              inQueue: false,
              queueSize: matchmakingQueue.length,
            });
            sendJson(p2.ws, {
              type: 'matchmaking:status',
              inQueue: false,
              queueSize: matchmakingQueue.length,
            });
            sendJson(p1.ws, {
              type: 'room:joined',
              code,
              name: roomName,
              stadiumId: room.stadiumId,
              playerId: p1.clientId,
              members,
              chat: room.chat,
              status: room.status,
            });
            sendJson(p2.ws, {
              type: 'room:joined',
              code,
              name: roomName,
              stadiumId: room.stadiumId,
              playerId: p2.clientId,
              members,
              chat: room.chat,
              status: room.status,
            });
            broadcastRoom(room, { type: 'matchmaking:matched', code, roomName, stadiumId: room.stadiumId });
            broadcastRoom(room, { type: 'room:started', snapshot: snap });
          }
          broadcastQueueStatus();
        } else {
          broadcastQueueStatus();
        }
        break;
      }

      case 'matchmaking:leave': {
        removeFromQueue(meta.clientId);
        sendJson(ws, {
          type: 'matchmaking:status',
          inQueue: false,
          queueSize: matchmakingQueue.length,
        });
        broadcastQueueStatus();
        break;
      }

      case 'presence:set': {
        const cleanName = sanitizeText(msg.name, 24);
        if (cleanName) meta.name = cleanName;
        sendJson(ws, { type: 'presence:ok', onlineCount: allSockets.size });
        break;
      }

      case 'friends:check': {
        const requested = Array.isArray(msg.names) ? msg.names.slice(0, 60) : [];
        const onlineMap = new Map<string, { online: boolean; roomCode: string | null }>();
        for (const sock of allSockets) {
          const sm = wsMeta.get(sock);
          if (sm && sm.name) {
            const key = sm.name.trim().toLowerCase();
            const roomCode = sm.roomCode && rooms.has(sm.roomCode) ? sm.roomCode : null;
            const prev = onlineMap.get(key);
            onlineMap.set(key, { online: true, roomCode: roomCode || prev?.roomCode || null });
          }
        }
        const statuses = requested
          .map((n) => sanitizeText(n, 24))
          .filter(Boolean)
          .map((n) => {
            const info = onlineMap.get(n.toLowerCase());
            return { name: n, online: Boolean(info?.online), roomCode: info?.roomCode || null };
          });
        const onlineNames = statuses.filter((s) => s.online).map((s) => s.name);
        sendJson(ws, { type: 'friends:status', onlineNames, statuses, onlineCount: allSockets.size });
        break;
      }

      case 'friend:invite': {
        const targetName = sanitizeText(msg.targetName, 24).toLowerCase();
        const code = meta.roomCode;
        const room = code ? rooms.get(code) : undefined;
        if (!targetName || !room) return;
        for (const sock of allSockets) {
          const sm = wsMeta.get(sock);
          if (sm && sm.name.trim().toLowerCase() === targetName && sock !== ws) {
            sendJson(sock, {
              type: 'friend:invited',
              fromName: meta.name,
              roomCode: room.code,
              roomName: room.name,
            });
          }
        }
        break;
      }

      case 'voice:mute': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room) return;
        const c = room.clients.get(meta.clientId);
        if (!c) return;
        c.muted = Boolean(msg.muted);
        broadcastRoom(room, {
          type: 'room:lobby',
          code: room.code,
          name: room.name,
          stadiumId: room.stadiumId,
          members: serializeLobbyMembers(room),
          status: room.status,
        });
        break;
      }

      case 'rtc:signal': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        const targetId = sanitizeText(msg.targetId, 32);
        if (!room || !targetId || !msg.signal) return;
        const target = room.clients.get(targetId);
        if (!target) return;
        sendJson(target.ws, {
          type: 'rtc:signal',
          fromId: meta.clientId,
          signal: msg.signal,
        });
        break;
      }

      case 'rooms:get': {
        sendJson(ws, { type: 'rooms:list', rooms: getRoomSummaries(), onlineCount: allSockets.size, queueSize: matchmakingQueue.length });
        break;
      }

      case 'guild:subscribe': {
        const gid = sanitizeText(msg.guildId, 40);
        meta.guildId = gid || null;
        if (gid) {
          sendJson(ws, { type: 'guild:history', guildId: gid, messages: guildChatHistory.get(gid) ?? [] });
        }
        break;
      }

      case 'guild:chat': {
        const gid = meta.guildId || sanitizeText(msg.guildId, 40);
        const text = sanitizeText(msg.text, 220);
        const senderName = sanitizeText(msg.senderName, 24) || meta.name;
        if (!gid || !text) return;
        const chatMsg: ChatMessage = {
          id: crypto.randomBytes(4).toString('hex'),
          senderId: meta.clientId,
          senderName,
          text,
          timestamp: Date.now(),
          channel: 'guild',
        };
        const list = guildChatHistory.get(gid) ?? [];
        list.push(chatMsg);
        if (list.length > 50) list.shift();
        guildChatHistory.set(gid, list);
        for (const sock of allSockets) {
          const sm = wsMeta.get(sock);
          if (sm && sm.guildId === gid) {
            sendJson(sock, { type: 'guild:message', message: chatMsg });
          }
        }
        break;
      }

      case 'room:create': {
        removeFromQueue(meta.clientId);
        broadcastQueueStatus();
        removeClientFromRoom(meta.clientId, meta.roomCode);
        const code = makeRoomCode();
        const playerName = sanitizeText(msg.name, 22) || 'Jogador';
        const roomName = sanitizeText(msg.roomName, 32) || `Arena de ${playerName}`;
        const avatar: PlayerAvatar = msg.avatar && typeof msg.avatar === 'object' ? msg.avatar : defaultAvatar('#16a34a', '#facc15', 10);
        meta.name = playerName;
        meta.roomCode = code;

        const room: RoomState = {
          code,
          name: roomName,
          hostId: meta.clientId,
          stadiumId: 'maracana',
          status: 'lobby',
          clients: new Map(),
          players: new Map(),
          ballX: FIELD_W / 2,
          ballY: FIELD_H / 2,
          ballZ: 0,
          ballVx: 0,
          ballVy: 0,
          ballVz: 0,
          scoreHome: 0,
          scoreAway: 0,
          timeRemaining: MATCH_DURATION_SEC,
          goalPauseTimer: 0,
          eventSeq: 0,
          lastEvent: null,
          chat: [],
          createdAt: Date.now(),
        };
        room.clients.set(meta.clientId, {
          id: meta.clientId,
          ws,
          name: playerName,
          team: 'home',
          ready: true,
          muted: true,
          avatar,
          guildId: meta.guildId,
        });
        rooms.set(code, room);
        sendJson(ws, {
          type: 'room:joined',
          code,
          name: roomName,
          stadiumId: room.stadiumId,
          playerId: meta.clientId,
          members: serializeLobbyMembers(room),
          chat: room.chat,
          status: room.status,
        });
        break;
      }

      case 'room:join': {
        const code = sanitizeText(msg.code, 8).toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room:error', error: 'Sala não encontrada. Confira o código de 5 letras.' });
          return;
        }
        if (room.clients.size >= 4) {
          sendJson(ws, { type: 'room:error', error: 'Esta sala já está cheia (máximo 4 jogadores).' });
          return;
        }
        removeFromQueue(meta.clientId);
        broadcastQueueStatus();
        removeClientFromRoom(meta.clientId, meta.roomCode);
        const playerName = sanitizeText(msg.name, 22) || 'Jogador';
        const avatar: PlayerAvatar = msg.avatar && typeof msg.avatar === 'object' ? msg.avatar : defaultAvatar('#2563eb', '#f8fafc', 7);
        const homeCount = Array.from(room.clients.values()).filter((c) => c.team === 'home').length;
        const awayCount = Array.from(room.clients.values()).filter((c) => c.team === 'away').length;
        const team: 'home' | 'away' = awayCount <= homeCount ? 'away' : 'home';

        meta.name = playerName;
        meta.roomCode = code;
        room.clients.set(meta.clientId, {
          id: meta.clientId,
          ws,
          name: playerName,
          team,
          ready: false,
          muted: true,
          avatar,
          guildId: meta.guildId,
        });

        sendJson(ws, {
          type: 'room:joined',
          code,
          name: room.name,
          stadiumId: room.stadiumId,
          playerId: meta.clientId,
          members: serializeLobbyMembers(room),
          chat: room.chat,
          status: room.status,
        });
        broadcastRoom(room, {
          type: 'room:lobby',
          code: room.code,
          name: room.name,
          stadiumId: room.stadiumId,
          members: serializeLobbyMembers(room),
          status: room.status,
        });
        if (room.status === 'playing') {
          sendJson(ws, { type: 'room:started', snapshot: buildSnapshot(room) });
        }
        break;
      }

      case 'room:leave': {
        removeClientFromRoom(meta.clientId, meta.roomCode);
        meta.roomCode = null;
        sendJson(ws, { type: 'room:left' });
        break;
      }

      case 'room:switch_team': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room || room.status === 'playing') return;
        const c = room.clients.get(meta.clientId);
        if (!c) return;
        c.team = c.team === 'home' ? 'away' : 'home';
        broadcastRoom(room, { type: 'room:lobby', code: room.code, name: room.name, stadiumId: room.stadiumId, members: serializeLobbyMembers(room), status: room.status });
        break;
      }

      case 'room:ready': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room) return;
        const c = room.clients.get(meta.clientId);
        if (!c) return;
        c.ready = Boolean(msg.ready);
        broadcastRoom(room, { type: 'room:lobby', code: room.code, name: room.name, stadiumId: room.stadiumId, members: serializeLobbyMembers(room), status: room.status });
        break;
      }

      case 'room:start': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room || room.hostId !== meta.clientId) return;
        buildMatchPlayers(room);
        broadcastRoom(room, { type: 'room:started', snapshot: buildSnapshot(room) });
        broadcastRoom(room, { type: 'room:lobby', code: room.code, name: room.name, stadiumId: room.stadiumId, members: serializeLobbyMembers(room), status: room.status });
        break;
      }

      case 'room:input': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room || room.status !== 'playing') return;
        const p = room.players.get(meta.clientId);
        if (!p || !msg.input) return;
        p.input.dx = clamp(Number(msg.input.dx) || 0, -1, 1);
        p.input.dy = clamp(Number(msg.input.dy) || 0, -1, 1);
        p.input.sprint = Boolean(msg.input.sprint);
        p.input.charge = clamp(Number(msg.input.charge) || 0, 0, 1);
        if (msg.input.shoot) p.input.shoot = true;
        if (msg.input.pass) p.input.pass = true;
        if (msg.input.tackle) p.input.tackle = true;
        if (msg.input.special) p.input.special = true;
        break;
      }

      case 'room:chat': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        const text = sanitizeText(msg.text, 200);
        if (!room || !text) return;
        const chatMsg: ChatMessage = {
          id: crypto.randomBytes(4).toString('hex'),
          senderId: meta.clientId,
          senderName: meta.name,
          text,
          timestamp: Date.now(),
          channel: 'room',
        };
        room.chat.push(chatMsg);
        if (room.chat.length > 50) room.chat.shift();
        broadcastRoom(room, { type: 'room:chat_message', message: chatMsg });
        break;
      }

      case 'room:emote': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        const text = sanitizeText(msg.text, 20);
        if (!room || !text) return;
        broadcastRoom(room, {
          type: 'room:emote_event',
          playerId: meta.clientId,
          senderName: meta.name,
          text,
        });
        break;
      }

      case 'room:rematch': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room) return;
        buildMatchPlayers(room);
        broadcastRoom(room, { type: 'room:started', snapshot: buildSnapshot(room) });
        broadcastRoom(room, { type: 'room:lobby', code: room.code, name: room.name, stadiumId: room.stadiumId, members: serializeLobbyMembers(room), status: room.status });
        break;
      }

      case 'room:set_stadium': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : undefined;
        if (!room || room.hostId !== meta.clientId) return;
        const allowed = ['maracana', 'noturna', 'sol', 'chuva', 'fechada'];
        if (allowed.includes(msg.stadiumId)) {
          room.stadiumId = msg.stadiumId;
          broadcastRoom(room, { type: 'room:stadium', stadiumId: room.stadiumId });
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    const meta = wsMeta.get(ws);
    if (meta) {
      if (removeFromQueue(meta.clientId)) {
        broadcastQueueStatus();
      }
      removeClientFromRoom(meta.clientId, meta.roomCode);
      wsMeta.delete(ws);
    }
    allSockets.delete(ws);
  });
});

// Mount Vite in dev or static dist in prod
async function bootstrap() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`PixGol Arena server running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
