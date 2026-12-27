import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Flag,
  LogOut,
  Maximize2,
  MessageSquare,
  Move,
  Play,
  RotateCcw,
  Share2,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  DEFAULT_HUD_CONFIG,
  FIELD_H,
  FIELD_W,
  FORMATIONS_META,
  GOAL_BOTTOM,
  GOAL_TOP,
  applyTeamKitToAvatar,
  getStadiumById,
  getTeamById,
} from '../data/gameCatalog.ts';
import {
  drawPerspectiveStadiumField,
  drawProjectedBall,
  drawProjectedPlayer,
  drawProjectedReferee,
  generateShareCardDataUrl,
  projectPitchPoint,
  setPitchViewWidth,
} from '../lib/pixelSprites.ts';
import { sound } from '../lib/sound.ts';
import { GOAL_DANCES, type GoalDanceId } from '../lib/goalDances.ts';
import { FFControls } from './FFControls.tsx';
import { tryEnterNativeLandscape } from './LandscapeFrame.tsx';
import { VoiceChatBar } from './VoiceChatBar.tsx';
import type {
  CustomHudConfig,
  GameLaunchConfig,
  LiveMatchSnapshot,
  MatchReplay,
  PlayerAvatar,
  ReplayFrame,
  RoomMemberInfo,
  StadiumId,
} from '../types/game.ts';

interface SoccerCanvasProps {
  config: GameLaunchConfig;
  playerName: string;
  playerAvatar: PlayerAvatar;
  guildTag: string | null;
  hudConfig: CustomHudConfig;
  parentRotated?: boolean;
  squadNumbers?: number[];
  defaultDance?: GoalDanceId;
  onChangeDance?: (dance: GoalDanceId) => void;
  ws: WebSocket | null;
  roomMembers: RoomMemberInfo[];
  liveSnapshot: LiveMatchSnapshot | null;
  onSaveHudConfig: (cfg: CustomHudConfig) => void;
  onExit: () => void;
  onMatchComplete: (result: {
    mode: GameLaunchConfig['mode'];
    scoreHome: number;
    scoreAway: number;
    opponentName: string;
    powerShots: number;
    tackles: number;
    trainingScore?: number;
    replay: MatchReplay;
    tournamentMeta?: { matchId: string; round: 'quarter' | 'semi' | 'final' };
  }) => void;
  onToast: (msg: string) => void;
}

interface LocalEntity {
  id: string;
  name: string;
  role: 'gk' | 'def' | 'mid' | 'att';
  team: 'home' | 'away';
  homeAnchorX: number;
  homeAnchorY: number;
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
  isGk?: boolean;
  avatar: PlayerAvatar;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface SkidMark {
  x: number;
  y: number;
  angle: number;
  alpha: number;
}

interface TargetRing {
  id: number;
  y: number;
  vy: number;
  radius: number;
  points: number;
}

interface EmoteBubble {
  playerId: string;
  text: string;
  life: number;
}

interface ImpactEffect {
  kind: 'ring' | 'slash';
  x: number;
  y: number;
  angle: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

const MATCH_SECONDS = 90;
const QUICK_EMOTES = ['GOLAÇO!', 'PASSA!', 'BOA!', 'DEFESA!', 'GG!'];

export const SoccerCanvas: React.FC<SoccerCanvasProps> = ({
  config,
  playerName,
  playerAvatar,
  guildTag,
  hudConfig,
  parentRotated = false,
  squadNumbers = [1, 4, 8, 10],
  defaultDance = 'samba',
  ws,
  roomMembers,
  liveSnapshot,
  onSaveHudConfig,
  onExit,
  onMatchComplete,
  onToast,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [soundOn, setSoundOn] = useState(sound.enabled);
  const [editingHud, setEditingHud] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [draftHud, setDraftHud] = useState<CustomHudConfig>(hudConfig || DEFAULT_HUD_CONFIG);
  const [isPortraitViewport, setIsPortraitViewport] = useState(
    typeof window !== 'undefined' ? window.innerHeight > window.innerWidth : false
  );

  useEffect(() => {
    setDraftHud(hudConfig || DEFAULT_HUD_CONFIG);
  }, [hudConfig]);

  useEffect(() => {
    const onResize = () => setIsPortraitViewport(window.innerHeight > window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Attempt native landscape orientation lock on mobile (permanent landscape mode)
  useEffect(() => {
    try {
      const orient = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
        | { lock?: (m: string) => Promise<void> }
        | undefined;
      if (orient?.lock) {
        orient.lock('landscape').catch(() => {});
      }
    } catch {
      // Ignore when blocked by browser/iframe policies
    }
    return () => {
      try {
        const o = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
          | { unlock?: () => void }
          | undefined;
        o?.unlock?.();
      } catch {
        // Ignore
      }
    };
  }, []);

  // Vista de dentro do campo em tela cheia: a largura interna do canvas
  // acompanha o aspecto da tela para o gramado ir até as bordas sem
  // distorcer os jogadores nem deixar faixas laterais.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const apply = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w < 10 || h < 10) return;
      const viewW = setPitchViewWidth((FIELD_H * w) / h);
      if (canvas.width !== viewW) canvas.width = viewW;
      if (canvas.height !== FIELD_H) canvas.height = FIELD_H;
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const useCssRotate90 = !parentRotated && isPortraitViewport;
  const controlsRotated90 = parentRotated || useCssRotate90;

  const stadiumId: StadiumId =
    (config.mode !== 'multiplayer' && config.stadiumId) ||
    (config.mode === 'multiplayer' && config.stadiumId) ||
    'maracana';

  const stadium = getStadiumById(stadiumId);
  const homeTeam = getTeamById(config.mode !== 'multiplayer' ? config.homeTeamId : 'bra');
  const awayTeam = getTeamById(
    config.mode === 'quick' || config.mode === 'tournament' ? config.awayTeamId : 'arg'
  );
  const formationId =
    config.mode === 'quick' || config.mode === 'tournament' ? config.formation || 'balanced' : 'balanced';

  const [hud, setHud] = useState({
    scoreHome: 0,
    scoreAway: 0,
    timeLeft: config.mode === 'training' ? 60 : MATCH_SECONDS,
    stamina: 100,
    special: 35,
    charge: 0,
    hasBall: false,
    banner: '',
    goldenGoal: false,
    isReplayingGoal: false,
    trainingPoints: 0,
    shots: 0,
    passes: 0,
    saves: 0,
    tackles: 0,
    possHomePct: 50,
    rating: '6.5',
    ended: false,
  });

  const inputRef = useRef({
    joyDx: 0,
    joyDy: 0,
    keys: new Set<string>(),
    sprint: false,
    charging: false,
    charge: 0,
    shootPending: false,
    passPending: false,
    tacklePending: false,
    specialPending: false,
  });

  const emotesRef = useRef<EmoteBubble[]>([]);
  const framesRef = useRef<ReplayFrame[]>([]);
  const goalTimesRef = useRef<Array<{ t: number; team: 'home' | 'away'; scorer: string }>>([]);
  const goalReplayRef = useRef<{ active: boolean; idx: number; focusX: number; focusY: number } | null>(null);
  const lastSampleMsRef = useRef(0);
  const statsRef = useRef({
    powerShots: 0,
    tackles: 0,
    trainingPoints: 0,
    shots: 0,
    passes: 0,
    saves: 0,
    possHome: 0,
    possAway: 0,
  });
  const reportedEndRef = useRef(false);
  const lastServerEventSeqRef = useRef(0);
  const liveSnapshotRef = useRef<LiveMatchSnapshot | null>(liveSnapshot);
  const controlledIdRef = useRef<string>('att-h');

  useEffect(() => {
    liveSnapshotRef.current = liveSnapshot;
  }, [liveSnapshot]);

  // Listen for multiplayer emotes
  useEffect(() => {
    if (!ws || config.mode !== 'multiplayer') return;
    const onMsg = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === 'room:emote_event' && data.playerId && data.text) {
          emotesRef.current.push({ playerId: data.playerId, text: data.text, life: 2.3 });
          sound.emote();
        }
      } catch {
        // Ignore
      }
    };
    ws.addEventListener('message', onMsg);
    return () => ws.removeEventListener('message', onMsg);
  }, [ws, config.mode]);

  const sendEmote = (text: string) => {
    sound.emote();
    setShowEmotes(false);
    if (config.mode === 'multiplayer' && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'room:emote', text }));
    } else {
      emotesRef.current.push({ playerId: controlledIdRef.current, text, life: 2.3 });
    }
  };

  // Keyboard support
  useEffect(() => {
    const onDown = (e: KeyboardEvent) => {
      if (editingHud) return;
      const k = e.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
      inputRef.current.keys.add(k);
      if (k === 'shift' || k === 'l') inputRef.current.sprint = true;
      if ((k === ' ' || k === 'j') && !inputRef.current.charging) inputRef.current.charging = true;
      if (k === 'e' || k === 'k') inputRef.current.passPending = true;
      if (k === 'f') inputRef.current.tacklePending = true;
      if (k === 'q') inputRef.current.specialPending = true;
    };
    const onUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      inputRef.current.keys.delete(k);
      if (k === 'shift' || k === 'l') inputRef.current.sprint = false;
      if (k === ' ' || k === 'j') {
        if (inputRef.current.charging) {
          inputRef.current.charging = false;
          inputRef.current.shootPending = true;
        }
      }
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [editingHud]);

  const opponentLabel =
    config.mode === 'multiplayer'
      ? 'Visitante'
      : config.mode === 'training'
        ? config.drill === 'targets'
          ? 'Alvos'
          : config.drill === 'cones'
            ? 'Cones'
            : 'Treino'
        : config.opponentName || awayTeam.name;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    reportedEndRef.current = false;
    framesRef.current = [];
    goalTimesRef.current = [];
    goalReplayRef.current = null;
    emotesRef.current = [];
    statsRef.current = {
      powerShots: 0,
      tackles: 0,
      trainingPoints: 0,
      shots: 0,
      passes: 0,
      saves: 0,
      possHome: 0,
      possAway: 0,
    };
    controlledIdRef.current = 'att-h';

    sound.whistle();

    const particles: Particle[] = [];
    const skids: SkidMark[] = [];
    const impacts: ImpactEffect[] = [];
    const ballTrail: Array<{ x: number; y: number }> = [];
    const smoothPlayers = new Map<string, { x: number; y: number; facing: number }>();
    const smoothBall = { x: FIELD_W / 2, y: FIELD_H / 2, z: 0, initialized: false };
    let shakeMag = 0;
    let hitstopTimer = 0;
    let goalCelebrateTimer = 0;
    let lastCountdownSec = -1;
    let goldenGoalActive = false;
    let goalRipple: { side: '' | 'home' | 'away'; amount: number } = { side: '', amount: 0 };

    const spawnRing = (x: number, y: number, color: string, maxRadius = 46, lineWidth = 4, dur = 0.34) => {
      impacts.push({ kind: 'ring', x, y, angle: 0, radius: 6, maxRadius, life: dur, maxLife: dur, color, lineWidth });
    };

    const spawnSlash = (x: number, y: number, angle: number, color: string, maxRadius = 30, dur = 0.22) => {
      impacts.push({ kind: 'slash', x, y, angle, radius: maxRadius * 0.65, maxRadius, life: dur, maxLife: dur, color, lineWidth: 5 });
    };

    const spawnTurfDivots = (x: number, y: number, dirAngle: number, count = 8) => {
      for (let i = 0; i < count; i++) {
        const spread = (Math.random() - 0.5) * 1.3;
        const a = dirAngle + Math.PI + spread;
        const spd = 45 + Math.random() * 115;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.28 + Math.random() * 0.28,
          color: i % 3 === 0 ? '#7c5832' : i % 2 === 0 ? '#166534' : '#4ade80',
          size: 2.6 + Math.random() * 2.8,
        });
      }
    };

    const drawImpacts = (dt: number) => {
      for (let i = impacts.length - 1; i >= 0; i--) {
        const ef = impacts[i];
        ef.life -= dt;
        if (ef.life <= 0) {
          impacts.splice(i, 1);
          continue;
        }
        const t = 1 - ef.life / ef.maxLife;
        const alpha = Math.max(0, 1 - t);
        ctx.save();
        ctx.globalAlpha = alpha;
        const pp = projectPitchPoint(ef.x, ef.y);
        if (ef.kind === 'ring') {
          const r = (6 + (ef.maxRadius - 6) * (1 - Math.pow(1 - t, 3))) * pp.scale;
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = Math.max(1, ef.lineWidth * pp.scale * (1 - t * 0.7));
          ctx.beginPath();
          ctx.ellipse(pp.x, pp.y, r, r * 0.55, 0, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const r = (ef.radius + (ef.maxRadius - ef.radius) * t) * pp.scale;
          ctx.translate(pp.x, pp.y);
          ctx.rotate(ef.angle);
          ctx.strokeStyle = ef.color;
          ctx.lineWidth = Math.max(1.5, ef.lineWidth * (1 - t * 0.65));
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, r, -0.95, 0.95);
          ctx.stroke();
        }
        ctx.restore();
      }
    };

    const spawnParticles = (x: number, y: number, color: string, count = 12, speedScale = 1) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (45 + Math.random() * 145) * speedScale;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.35 + Math.random() * 0.45,
          color,
          size: 3 + Math.random() * 3.5,
        });
      }
    };

    const spawnConfetti = (x: number, y: number, colors: string[]) => {
      for (let i = 0; i < 42; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 75 + Math.random() * 230;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 45,
          life: 1.0 + Math.random() * 0.7,
          color: colors[i % colors.length],
          size: 4 + Math.random() * 3.5,
        });
      }
    };

    const difficultyMult =
      config.mode === 'quick' || config.mode === 'tournament'
        ? config.difficulty === 'easy'
          ? 0.8
          : config.difficulty === 'hard'
            ? 1.15
            : 0.96
        : 0.84;

    const ball = { x: FIELD_W / 2, y: FIELD_H / 2, z: 0, vx: 0, vy: 0, vz: 0, spin: 0, flameTimer: 0, curve: 0 };
    const refPos = { x: FIELD_W / 2, y: FIELD_H / 2 - 90, vx: 0, vy: 0, facing: Math.PI / 2 };
    const score = { home: 0, away: 0 };
    let timeLeft = config.mode === 'training' ? 60 : MATCH_SECONDS;
    let matchElapsedMs = 0;
    let bannerTimer = 0;
    let bannerText = '';
    let gameEnded = false;

    const fSlots = FORMATIONS_META[formationId].homeSlots;

    // Helper to build full 4v4 squads with real team kits & formation anchors
    const makeHomeKit = (idx: number, isGk = false) =>
      isGk
        ? applyTeamKitToAvatar(
            { ...playerAvatar, hairStyle: 'buzz', accessory: 'none' },
            { ...homeTeam, jerseyPrimary: homeTeam.gkPrimary, jerseySecondary: homeTeam.gkSecondary, jerseyPattern: 'solid' },
            squadNumbers[0] ?? 1
          )
        : applyTeamKitToAvatar(
            idx === 3
              ? playerAvatar
              : {
                  ...playerAvatar,
                  skin: idx === 1 ? '#8d5524' : '#e6b18a',
                  hairStyle: idx === 1 ? 'afro' : 'short',
                  accessory: 'none',
                },
            homeTeam,
            squadNumbers[idx] ?? (idx === 1 ? 4 : idx === 2 ? 8 : 10)
          );

    const makeAwayKit = (idx: number, isGk = false) =>
      isGk
        ? applyTeamKitToAvatar(
            { ...playerAvatar, skin: '#e6b18a', hairStyle: 'short', accessory: 'none' },
            { ...awayTeam, jerseyPrimary: awayTeam.gkPrimary, jerseySecondary: awayTeam.gkSecondary, jerseyPattern: 'solid' },
            1
          )
        : applyTeamKitToAvatar(
            {
              ...playerAvatar,
              skin: idx === 1 ? '#5c3821' : idx === 2 ? '#e6b18a' : '#d99e73',
              hairStyle: idx === 1 ? 'buzz' : idx === 2 ? 'long' : 'spiky',
              accessory: 'none',
            },
            awayTeam,
            idx === 1 ? 4 : idx === 2 ? 7 : 9
          );

    const fullHome: LocalEntity[] = [
      { id: 'gk-h', name: 'GK', role: 'gk', team: 'home', homeAnchorX: fSlots[0].x, homeAnchorY: fSlots[0].y, x: fSlots[0].x, y: fSlots[0].y, vx: 0, vy: 0, facing: 0, stamina: 100, special: 0, sliding: 0, kickAnim: 0, kickCooldown: 0, isGk: true, avatar: makeHomeKit(0, true) },
      { id: 'def-h', name: 'ZAG', role: 'def', team: 'home', homeAnchorX: fSlots[1].x, homeAnchorY: fSlots[1].y, x: fSlots[1].x, y: fSlots[1].y, vx: 0, vy: 0, facing: 0, stamina: 100, special: 35, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeHomeKit(1) },
      { id: 'mid-h', name: 'MEI', role: 'mid', team: 'home', homeAnchorX: fSlots[2].x, homeAnchorY: fSlots[2].y, x: fSlots[2].x, y: fSlots[2].y, vx: 0, vy: 0, facing: 0, stamina: 100, special: 35, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeHomeKit(2) },
      { id: 'att-h', name: playerName, role: 'att', team: 'home', homeAnchorX: fSlots[3].x, homeAnchorY: fSlots[3].y, x: config.mode === 'training' ? 210 : fSlots[3].x, y: config.mode === 'training' ? FIELD_H / 2 : fSlots[3].y, vx: 0, vy: 0, facing: 0, stamina: 100, special: 40, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeHomeKit(3) },
    ];

    const fullAway: LocalEntity[] = [
      { id: 'gk-a', name: 'GK', role: 'gk', team: 'away', homeAnchorX: FIELD_W - 54, homeAnchorY: 250, x: FIELD_W - 54, y: 250, vx: 0, vy: 0, facing: Math.PI, stamina: 100, special: 0, sliding: 0, kickAnim: 0, kickCooldown: 0, isGk: true, avatar: makeAwayKit(0, true) },
      { id: 'def-a', name: awayTeam.shortName, role: 'def', team: 'away', homeAnchorX: FIELD_W - 190, homeAnchorY: 175, x: FIELD_W - 190, y: 175, vx: 0, vy: 0, facing: Math.PI, stamina: 100, special: 0, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeAwayKit(1) },
      { id: 'mid-a', name: awayTeam.shortName, role: 'mid', team: 'away', homeAnchorX: FIELD_W - 255, homeAnchorY: 320, x: FIELD_W - 255, y: 320, vx: 0, vy: 0, facing: Math.PI, stamina: 100, special: 0, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeAwayKit(2) },
      { id: 'att-a', name: awayTeam.shortName, role: 'att', team: 'away', homeAnchorX: FIELD_W - 315, homeAnchorY: 250, x: FIELD_W - 315, y: 250, vx: 0, vy: 0, facing: Math.PI, stamina: 100, special: 0, sliding: 0, kickAnim: 0, kickCooldown: 0, avatar: makeAwayKit(3) },
    ];

    const entities: LocalEntity[] =
      config.mode === 'training' && config.drill === 'targets'
        ? [fullHome[3]]
        : config.mode === 'training' && config.drill === 'cones'
          ? [fullHome[3], fullAway[0]]
          : config.mode === 'training'
            ? [fullHome[3], fullAway[3], fullAway[0]]
            : [...fullHome, ...fullAway];

    const targets: TargetRing[] = [
      { id: 1, y: GOAL_TOP + 24, vy: 58, radius: 18, points: 100 },
      { id: 2, y: GOAL_BOTTOM - 24, vy: -48, radius: 15, points: 150 },
    ];
    const cones = [
      { x: 320, y: 180 },
      { x: 380, y: 310 },
      { x: 460, y: 200 },
      { x: 540, y: 320 },
      { x: 610, y: 245 },
    ];

    const resetKickoff = () => {
      ball.x = config.mode === 'training' ? 280 : FIELD_W / 2;
      ball.y = FIELD_H / 2;
      ball.z = 0;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.flameTimer = 0;
      ball.curve = 0;
      ballTrail.length = 0;
      refPos.x = FIELD_W / 2;
      refPos.y = FIELD_H / 2 - 90;
      refPos.vx = 0;
      refPos.vy = 0;
      refPos.facing = Math.PI / 2;
      entities.forEach((e) => {
        e.x = config.mode === 'training' && e.id === 'att-h' ? 210 : e.homeAnchorX;
        e.y = config.mode === 'training' && e.id === 'att-h' ? FIELD_H / 2 : e.homeAnchorY;
        e.vx = 0;
        e.vy = 0;
        e.sliding = 0;
        e.kickAnim = 0;
      });
      controlledIdRef.current = 'att-h';
    };

    const getMoveVec = () => {
      let dx = inputRef.current.joyDx;
      let dy = inputRef.current.joyDy;
      const ks = inputRef.current.keys;
      if (ks.has('w') || ks.has('arrowup')) dy -= 1;
      if (ks.has('s') || ks.has('arrowdown')) dy += 1;
      if (ks.has('a') || ks.has('arrowleft')) dx -= 1;
      if (ks.has('d') || ks.has('arrowright')) dx += 1;
      const m = Math.hypot(dx, dy);
      if (m > 1) {
        dx /= m;
        dy /= m;
      }
      return { dx, dy };
    };

    // Draw FIFA/Free Fire style mini top-down radar bar at bottom-center
    const drawMiniRadar = (
      list: Array<{ x: number; y: number; team: 'home' | 'away'; id: string }>,
      bx: number,
      by: number,
      meId: string
    ) => {
      const rw = 112;
      const rh = 62;
      const rx = ctx.canvas.width / 2 - rw / 2;
      const ry = FIELD_H - rh - 10;

      ctx.save();
      ctx.fillStyle = 'rgba(7, 22, 14, 0.72)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.strokeStyle = 'rgba(255,255,255,0.18)';
      ctx.beginPath();
      ctx.moveTo(rx + rw / 2, ry);
      ctx.lineTo(rx + rw / 2, ry + rh);
      ctx.stroke();

      list.forEach((e) => {
        const px = rx + (e.x / FIELD_W) * rw;
        const py = ry + (e.y / FIELD_H) * rh;
        ctx.fillStyle = e.id === meId ? '#facc15' : e.team === 'home' ? '#22c55e' : '#ef4444';
        ctx.beginPath();
        ctx.arc(px, py, e.id === meId ? 3.5 : 2.5, 0, Math.PI * 2);
        ctx.fill();
      });
      const bpx = rx + (bx / FIELD_W) * rw;
      const bpy = ry + (by / FIELD_H) * rh;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bpx, bpy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const drawEmoteBubbles = (
      list: Array<{ id: string; x: number; y: number }>,
      dt: number
    ) => {
      for (let i = emotesRef.current.length - 1; i >= 0; i--) {
        const em = emotesRef.current[i];
        em.life -= dt;
        if (em.life <= 0) {
          emotesRef.current.splice(i, 1);
          continue;
        }
        const ent = list.find((p) => p.id === em.playerId);
        if (!ent) continue;
        ctx.save();
        ctx.font = 'bold 10px "Silkscreen", monospace';
        const tw = ctx.measureText(em.text).width + 14;
        const pp = projectPitchPoint(ent.x, ent.y);
        const bx = pp.x - tw / 2;
        const by = pp.y - 62 * pp.scale - 8;
        ctx.fillStyle = '#fdf8ec';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 2;
        ctx.fillRect(bx, by, tw, 18);
        ctx.strokeRect(bx, by, tw, 18);
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        ctx.fillText(em.text, pp.x, by + 13);
        ctx.restore();
      }
    };

    const pushReplayFrame = (event?: ReplayFrame['event']) => {
      const snap = liveSnapshotRef.current;
      if (config.mode === 'multiplayer' && snap) {
        framesRef.current.push({
          t: matchElapsedMs,
          ballX: snap.ballX,
          ballY: snap.ballY,
          ballZ: snap.ballZ,
          ballVx: snap.ballVx,
          ballVy: snap.ballVy,
          ballFlame: snap.lastEvent?.type === 'super_shot',
          scoreHome: snap.scoreHome,
          scoreAway: snap.scoreAway,
          event,
          players: snap.players.map((p) => ({
            id: p.id,
            x: p.x,
            y: p.y,
            vx: p.vx,
            vy: p.vy,
            team: p.team,
            facing: p.facing,
            isGk: p.isGk,
            sliding: p.sliding,
            number: p.avatar.number,
            avatar: p.avatar,
            label: p.name,
          })),
        });
      } else {
        framesRef.current.push({
          t: matchElapsedMs,
          ballX: ball.x,
          ballY: ball.y,
          ballZ: ball.z,
          ballVx: ball.vx,
          ballVy: ball.vy,
          ballFlame: ball.flameTimer > 0,
          scoreHome: score.home,
          scoreAway: score.away,
          event,
          players: entities.map((e) => ({
            id: e.id,
            x: e.x,
            y: e.y,
            vx: e.vx,
            vy: e.vy,
            team: e.team,
            facing: e.facing,
            isGk: e.isGk,
            sliding: e.sliding,
            kickAnim: e.kickAnim,
            number: e.avatar.number,
            avatar: e.avatar,
            label: e.name,
          })),
        });
      }
      if (framesRef.current.length > 900) framesRef.current.shift();
    };

    const finishMatch = (finalHome: number, finalAway: number) => {
      if (reportedEndRef.current) return;
      reportedEndRef.current = true;
      gameEnded = true;
      sound.whistle();
      const replay: MatchReplay = {
        id: `rep-${Date.now()}`,
        createdAt: Date.now(),
        mode: config.mode,
        stadiumId,
        homeName: homeTeam.shortName + ' · ' + playerName,
        awayName: opponentLabel,
        homeTeamId: homeTeam.id,
        awayTeamId: awayTeam.id,
        scoreHome: finalHome,
        scoreAway: finalAway,
        durationMs: Math.max(1000, matchElapsedMs),
        goalTimes: [...goalTimesRef.current],
        frames: framesRef.current.slice(-520),
      };
      onMatchComplete({
        mode: config.mode,
        scoreHome: finalHome,
        scoreAway: finalAway,
        opponentName: opponentLabel,
        powerShots: statsRef.current.powerShots,
        tackles: statsRef.current.tackles,
        trainingScore: statsRef.current.trainingPoints,
        replay,
        tournamentMeta:
          config.mode === 'tournament'
            ? { matchId: config.matchId, round: config.round }
            : undefined,
      });
      const totalPoss = statsRef.current.possHome + statsRef.current.possAway;
      const possHomePct = totalPoss > 0.1 ? Math.round((statsRef.current.possHome / totalPoss) * 100) : 50;
      const ratingNum = Math.min(
        10,
        Math.max(
          5.5,
          6.2 +
            finalHome * 0.9 +
            statsRef.current.shots * 0.15 +
            statsRef.current.passes * 0.12 +
            statsRef.current.tackles * 0.18 +
            statsRef.current.saves * 0.25 -
            finalAway * 0.25
        )
      );
      setHud((h) => ({
        ...h,
        ended: true,
        scoreHome: finalHome,
        scoreAway: finalAway,
        shots: statsRef.current.shots,
        passes: statsRef.current.passes,
        saves: statsRef.current.saves,
        tackles: statsRef.current.tackles,
        possHomePct,
        rating: ratingNum.toFixed(1),
      }));
    };

    let lastTime = performance.now();
    let rafId = 0;
    let hudTimer = 0;
    let netInputTimer = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const timeSec = now / 1000;

      if (hitstopTimer > 0) {
        hitstopTimer -= dt;
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (shakeMag > 0) shakeMag = Math.max(0, shakeMag - dt * 19);
      if (goalCelebrateTimer > 0) goalCelebrateTimer = Math.max(0, goalCelebrateTimer - dt);
      if (goalRipple.amount > 0) goalRipple.amount = Math.max(0, goalRipple.amount - dt * 1.4);

      if (inputRef.current.charging) {
        inputRef.current.charge = Math.min(1, inputRef.current.charge + dt * 1.5);
      }

      // --- MULTIPLAYER MODE ---
      if (config.mode === 'multiplayer') {
        const snap = liveSnapshotRef.current;
        netInputTimer += dt;
        if (ws && ws.readyState === WebSocket.OPEN && netInputTimer >= 0.045) {
          netInputTimer = 0;
          const mv = getMoveVec();
          ws.send(
            JSON.stringify({
              type: 'room:input',
              input: {
                dx: mv.dx,
                dy: mv.dy,
                sprint: inputRef.current.sprint,
                charge: inputRef.current.charge,
                shoot: inputRef.current.shootPending,
                pass: inputRef.current.passPending,
                tackle: inputRef.current.tacklePending,
                special: inputRef.current.specialPending,
              },
            })
          );
          if (inputRef.current.shootPending) {
            statsRef.current.shots += 1;
            if (inputRef.current.charge > 0.45) statsRef.current.powerShots += 1;
            inputRef.current.shootPending = false;
            inputRef.current.charge = 0;
          }
          if (inputRef.current.tacklePending) {
            statsRef.current.tackles += 1;
            inputRef.current.tacklePending = false;
          }
          if (inputRef.current.specialPending) {
            statsRef.current.shots += 1;
            statsRef.current.powerShots += 1;
            inputRef.current.specialPending = false;
          }
          if (inputRef.current.passPending) {
            statsRef.current.passes += 1;
          }
          inputRef.current.passPending = false;
        }

        ctx.save();
        if (shakeMag > 0.3) ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
        ctx.imageSmoothingEnabled = true; // visual realista 2D: suavização de alta qualidade
        ctx.imageSmoothingQuality = 'high';
        drawPerspectiveStadiumField(ctx, timeSec, stadiumId, goalRipple, goalCelebrateTimer);

        if (snap) {
          matchElapsedMs += dt * 1000;
          // Smooth ball interpolation at 60fps
          if (!smoothBall.initialized || Math.hypot(snap.ballX - smoothBall.x, snap.ballY - smoothBall.y) > 140) {
            smoothBall.x = snap.ballX;
            smoothBall.y = snap.ballY;
            smoothBall.z = snap.ballZ;
            smoothBall.initialized = true;
          } else {
            const bLerp = Math.min(1, dt * 18);
            smoothBall.x += (snap.ballX - smoothBall.x) * bLerp;
            smoothBall.y += (snap.ballY - smoothBall.y) * bLerp;
            smoothBall.z += (snap.ballZ - smoothBall.z) * bLerp;
          }

          if (snap.lastEvent && snap.lastEvent.seq !== lastServerEventSeqRef.current) {
            lastServerEventSeqRef.current = snap.lastEvent.seq;
            if (snap.lastEvent.type === 'goal') {
              sound.goal();
              bannerText = 'GOLAÇO!';
              bannerTimer = 2.2;
              goalCelebrateTimer = 2.4;
              hitstopTimer = 0.07;
              goalRipple = { side: snap.lastEvent.team || 'home', amount: 1 };
              shakeMag = 11;
              goalTimesRef.current.push({ t: matchElapsedMs, team: snap.lastEvent.team || 'home', scorer: snap.lastEvent.scorer || 'Gol' });
              spawnRing(smoothBall.x, smoothBall.y, '#facc15', 86, 6, 0.55);
              spawnRing(smoothBall.x, smoothBall.y, '#ffffff', 54, 4, 0.38);
              spawnConfetti(snap.ballX, snap.ballY, ['#facc15', '#16a34a', '#ffffff', '#38bdf8']);
              pushReplayFrame(snap.lastEvent.team === 'home' ? 'goal_home' : 'goal_away');
            } else if (snap.lastEvent.type === 'super_shot') {
              sound.superShot();
              hitstopTimer = 0.05;
              shakeMag = 7.5;
              spawnRing(smoothBall.x, smoothBall.y, '#f97316', 58, 5, 0.36);
              spawnSlash(smoothBall.x, smoothBall.y, Math.atan2(snap.ballVy, snap.ballVx), '#fef08a', 38, 0.25);
              spawnTurfDivots(smoothBall.x, smoothBall.y, Math.atan2(snap.ballVy, snap.ballVx), 10);
              spawnParticles(snap.ballX, snap.ballY, '#f97316', 18, 1.4);
            } else if (snap.lastEvent.type === 'kick') {
              sound.kick(0.6);
              const ka = Math.atan2(snap.ballVy, snap.ballVx);
              spawnRing(smoothBall.x, smoothBall.y, '#fef08a', 26, 2.6, 0.2);
              spawnSlash(smoothBall.x, smoothBall.y, ka, '#ffffff', 24, 0.18);
              spawnTurfDivots(smoothBall.x, smoothBall.y, ka, 5);
            } else if (snap.lastEvent.type === 'tackle') {
              sound.tackle();
              spawnRing(smoothBall.x, smoothBall.y, '#4ade80', 30, 3, 0.24);
              spawnTurfDivots(smoothBall.x, smoothBall.y, 0, 9);
            }
          }

          ballTrail.push({ x: smoothBall.x, y: smoothBall.y - smoothBall.z * 0.72 });
          if (ballTrail.length > 10) ballTrail.shift();

          if (matchElapsedMs - lastSampleMsRef.current > 80) {
            lastSampleMsRef.current = matchElapsedMs;
            pushReplayFrame();
          }

          // Update match referee diagonal position near live ball
          const rTargetX = Math.max(70, Math.min(FIELD_W - 70, smoothBall.x + (smoothBall.x > FIELD_W / 2 ? -86 : 86)));
          const rTargetY = Math.max(52, Math.min(FIELD_H - 52, smoothBall.y + (smoothBall.y > FIELD_H / 2 ? -82 : 82)));
          refPos.vx = (rTargetX - refPos.x) * 2.4;
          refPos.vy = (rTargetY - refPos.y) * 2.4;
          refPos.x += refPos.vx * dt;
          refPos.y += refPos.vy * dt;
          refPos.facing = Math.atan2(smoothBall.y - refPos.y, smoothBall.x - refPos.x);
          drawProjectedReferee(ctx, refPos.x, refPos.y, refPos.facing, Math.hypot(refPos.vx, refPos.vy), timeSec);

          const pLerp = Math.min(1, dt * 16);
          const renderPlayers = snap.players.map((p) => {
            const cur = smoothPlayers.get(p.id);
            if (!cur || Math.hypot(p.x - cur.x, p.y - cur.y) > 120) {
              smoothPlayers.set(p.id, { x: p.x, y: p.y, facing: p.facing });
              return { ...p };
            }
            cur.x += (p.x - cur.x) * pLerp;
            cur.y += (p.y - cur.y) * pLerp;
            cur.facing = p.facing;
            return { ...p, x: cur.x, y: cur.y };
          });

          const sorted = [...renderPlayers].sort((a, b) => a.y - b.y);
          sorted.forEach((p) => {
            drawProjectedPlayer(ctx, p.x, p.y, p.facing, p.avatar, Math.hypot(p.vx, p.vy), timeSec, {
              isControlled: p.id === config.playerId,
              isSliding: p.sliding > 0,
              isGk: p.isGk,
              kickAnim: p.kickAnim,
              charge: p.id === config.playerId ? inputRef.current.charge : p.charge,
              label: p.isGk ? undefined : p.name,
              teamRingColor: p.team === 'home' ? '#facc15' : '#38bdf8',
              specialReady: p.special >= 100,
              stamina: p.id === config.playerId ? p.stamina : undefined,
            });
          });
          drawProjectedBall(ctx, smoothBall.x, smoothBall.y, smoothBall.z, timeSec * 8, snap.lastEvent?.type === 'super_shot', ballTrail);
          drawImpacts(dt);
          drawEmoteBubbles(renderPlayers, dt);
          drawMiniRadar(renderPlayers, smoothBall.x, smoothBall.y, config.playerId);

          if (snap.status === 'ended' && !reportedEndRef.current) {
            finishMatch(snap.scoreHome, snap.scoreAway);
          }

          const me = snap.players.find((p) => p.id === config.playerId);
          // Track possession by nearest player
          let closestTeam: 'home' | 'away' | null = null;
          let minD = Infinity;
          snap.players.forEach((pl) => {
            const d = Math.hypot(snap.ballX - pl.x, snap.ballY - pl.y);
            if (d < minD) {
              minD = d;
              closestTeam = pl.team;
            }
          });
          if (closestTeam === 'home') statsRef.current.possHome += dt;
          else if (closestTeam === 'away') statsRef.current.possAway += dt;

          hudTimer += dt;
          if (hudTimer >= 0.08) {
            hudTimer = 0;
            const totalPoss = statsRef.current.possHome + statsRef.current.possAway;
            setHud((prev) => ({
              ...prev,
              scoreHome: snap.scoreHome,
              scoreAway: snap.scoreAway,
              timeLeft: snap.timeRemaining,
              stamina: me?.stamina ?? 100,
              special: me?.special ?? 0,
              charge: inputRef.current.charge,
              hasBall: me ? Math.hypot(snap.ballX - me.x, snap.ballY - me.y) < 30 : false,
              banner: bannerTimer > 0 ? bannerText : '',
              goldenGoal: false,
              isReplayingGoal: false,
              trainingPoints: 0,
              possHomePct: totalPoss > 0.1 ? Math.round((statsRef.current.possHome / totalPoss) * 100) : 50,
              ended: snap.status === 'ended',
            }));
          }
        }
        if (bannerTimer > 0) bannerTimer -= dt;
        for (let i = particles.length - 1; i >= 0; i--) {
          const pt = particles[i];
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.life -= dt;
          if (pt.life <= 0) particles.splice(i, 1);
          else {
            const pp = projectPitchPoint(pt.x, pt.y);
            ctx.fillStyle = pt.color;
            ctx.fillRect(pp.x, pp.y, pt.size * pp.scale, pt.size * pp.scale);
          }
        }
        ctx.restore();
        rafId = requestAnimationFrame(frame);
        return;
      }

      // --- AUTOMATIC ZOOMED SLOW-MO GOAL REPLAY ---
      if (goalReplayRef.current && goalReplayRef.current.active) {
        const rep = goalReplayRef.current;
        const rf = framesRef.current[Math.floor(rep.idx)];
        ctx.save();
        ctx.imageSmoothingEnabled = true; // visual realista 2D: suavização de alta qualidade
        ctx.imageSmoothingQuality = 'high';
        if (rf) {
          const zoom = 1.28;
          const focus = projectPitchPoint(rf.ballX, rf.ballY);
          const viewW = ctx.canvas.width;
          const fx = Math.max(viewW / (2 * zoom), Math.min(viewW - viewW / (2 * zoom), focus.x));
          const fy = Math.max(FIELD_H / (2 * zoom), Math.min(FIELD_H - FIELD_H / (2 * zoom), focus.y));
          ctx.translate(viewW / 2, FIELD_H / 2);
          ctx.scale(zoom, zoom);
          ctx.translate(-fx, -fy);

          drawPerspectiveStadiumField(ctx, timeSec, stadiumId, goalRipple, 1.5);
          const sorted = [...rf.players].sort((a, b) => a.y - b.y);
          sorted.forEach((p) => {
            drawProjectedPlayer(ctx, p.x, p.y, p.facing, p.avatar, Math.hypot(p.vx, p.vy), timeSec, {
              isGk: p.isGk,
              kickAnim: p.kickAnim,
              label: p.isGk ? undefined : p.label,
            });
          });
          drawProjectedBall(ctx, rf.ballX, rf.ballY, rf.ballZ, timeSec * 5, rf.ballFlame);
        }
        ctx.restore();

        ctx.strokeStyle = 'rgba(250, 204, 21, 0.9)';
        ctx.lineWidth = 6;
        ctx.strokeRect(8, 8, ctx.canvas.width - 16, FIELD_H - 16);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(24, 24, 152, 30);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px "Silkscreen", monospace';
        ctx.fillText('● REPLAY 0.5X', 34, 44);

        rep.idx += dt * 7.2;
        if (rep.idx >= framesRef.current.length - 1) {
          goalReplayRef.current = null;
          if (goldenGoalActive) {
            finishMatch(score.home, score.away);
          } else {
            resetKickoff();
          }
          setHud((h) => ({ ...h, isReplayingGoal: false, banner: '' }));
        }
        rafId = requestAnimationFrame(frame);
        return;
      }

      // --- 4v4 OFFLINE / TRAINING / TOURNAMENT SIMULATION ---
      if (!gameEnded) {
        matchElapsedMs += dt * 1000;
        if (!goldenGoalActive) {
          timeLeft = Math.max(0, timeLeft - dt);
          const ceilSec = Math.ceil(timeLeft);
          if (ceilSec <= 10 && ceilSec > 0 && ceilSec !== lastCountdownSec) {
            lastCountdownSec = ceilSec;
            sound.countdown();
          }
          if (timeLeft <= 0) {
            if (config.mode !== 'training' && score.home === score.away) {
              goldenGoalActive = true;
              bannerText = 'GOL DE OURO!';
              bannerTimer = 2.6;
              sound.goldenGoal();
            } else {
              finishMatch(score.home, score.away);
            }
          }
        }
        if (bannerTimer > 0) bannerTimer -= dt;
        if (ball.flameTimer > 0) ball.flameTimer -= dt;

        const controlled = entities.find((e) => e.id === controlledIdRef.current) || entities.find((e) => e.team === 'home' && !e.isGk) || entities[0];
        const distControlledToBall = Math.hypot(ball.x - controlled.x, ball.y - controlled.y);

        // Player Switch when defending & pressing Pass/Switch!
        if (inputRef.current.passPending && distControlledToBall > 34 && config.mode !== 'training') {
          let bestMate: LocalEntity | null = null;
          let bestDist = Infinity;
          entities.forEach((e) => {
            if (e.team === 'home' && !e.isGk && e.id !== controlled.id) {
              const d = Math.hypot(ball.x - e.x, ball.y - e.y);
              if (d < bestDist) {
                bestDist = d;
                bestMate = e;
              }
            }
          });
          if (bestMate) {
            controlledIdRef.current = (bestMate as LocalEntity).id;
            sound.click();
          }
          inputRef.current.passPending = false;
        }

        // Update controlled player
        const activePlayer = entities.find((e) => e.id === controlledIdRef.current) || controlled;
        const mv = getMoveVec();
        const mag = Math.hypot(mv.dx, mv.dy);
        if (activePlayer.kickCooldown > 0) activePlayer.kickCooldown -= dt;
        if (activePlayer.kickAnim > 0) activePlayer.kickAnim = Math.max(0, activePlayer.kickAnim - dt * 5);
        if (activePlayer.sliding > 0) activePlayer.sliding -= dt;

        let pSpeed = 175;
        if (inputRef.current.sprint && activePlayer.stamina > 5 && mag > 0.1) {
          pSpeed = 252;
          activePlayer.stamina = Math.max(0, activePlayer.stamina - 28 * dt);
          if (Math.random() < 0.35) spawnParticles(activePlayer.x, activePlayer.y + 10, '#d6f5d6', 1, 0.45);
        } else {
          activePlayer.stamina = Math.min(100, activePlayer.stamina + 24 * dt);
        }
        activePlayer.special = Math.min(100, activePlayer.special + 8 * dt);

        if (mag > 0.05 && activePlayer.sliding <= 0) {
          activePlayer.facing = Math.atan2(mv.dy, mv.dx);
        }

        if (inputRef.current.tacklePending && activePlayer.sliding <= 0 && activePlayer.stamina >= 15) {
          activePlayer.sliding = 0.28;
          activePlayer.stamina -= 15;
          activePlayer.vx = Math.cos(activePlayer.facing) * 330;
          activePlayer.vy = Math.sin(activePlayer.facing) * 330;
          statsRef.current.tackles += 1;
          sound.tackle();
          skids.push({ x: activePlayer.x, y: activePlayer.y + 9, angle: activePlayer.facing, alpha: 0.48 });
          spawnRing(activePlayer.x, activePlayer.y + 4, '#4ade80', 34, 3, 0.25);
          spawnSlash(activePlayer.x, activePlayer.y + 2, activePlayer.facing, '#bbf7d0', 28, 0.22);
          spawnTurfDivots(activePlayer.x, activePlayer.y + 9, activePlayer.facing, 11);
          const nearRival = entities.some(
            (r) => r.team === 'away' && Math.hypot(r.x - activePlayer.x, r.y - activePlayer.y) < 52
          );
          if (nearRival && Math.hypot(ball.x - activePlayer.x, ball.y - activePlayer.y) < 56) {
            bannerText = 'DESARME LIMPO!';
            bannerTimer = 0.85;
          }
        }
        inputRef.current.tacklePending = false;

        if (activePlayer.sliding > 0) {
          activePlayer.x += activePlayer.vx * dt;
          activePlayer.y += activePlayer.vy * dt;
          activePlayer.vx *= 0.92;
          activePlayer.vy *= 0.92;
          if (Math.random() < 0.4) skids.push({ x: activePlayer.x, y: activePlayer.y + 9, angle: activePlayer.facing, alpha: 0.34 });
        } else {
          activePlayer.vx = mv.dx * pSpeed;
          activePlayer.vy = mv.dy * pSpeed;
          activePlayer.x += activePlayer.vx * dt;
          activePlayer.y += activePlayer.vy * dt;
        }
        activePlayer.x = Math.max(34, Math.min(FIELD_W - 34, activePlayer.x));
        activePlayer.y = Math.max(34, Math.min(FIELD_H - 34, activePlayer.y));

        // Find closest away outfielder to press the ball
        let closestAwayId = '';
        let closestAwayD = Infinity;
        entities.forEach((e) => {
          if (e.team === 'away' && !e.isGk) {
            const d = Math.hypot(ball.x - e.x, ball.y - e.y);
            if (d < closestAwayD) {
              closestAwayD = d;
              closestAwayId = e.id;
            }
          }
        });

        // Smart Tactical AI for teammates and rivals
        entities.forEach((e) => {
          if (e.id === activePlayer.id) return;
          if (e.kickCooldown > 0) e.kickCooldown -= dt;
          if (e.kickAnim > 0) e.kickAnim = Math.max(0, e.kickAnim - dt * 5);
          if (e.isGk) {
            const targetY = Math.max(GOAL_TOP + 12, Math.min(GOAL_BOTTOM - 12, ball.y));
            const targetX = e.team === 'home' ? 54 : FIELD_W - 54;
            const fastIncoming = Math.abs(ball.vx) > 260 && ((e.team === 'home' && ball.vx < 0) || (e.team === 'away' && ball.vx > 0));
            const gkSpd = (fastIncoming ? 178 : 138) * difficultyMult;
            e.vx = Math.max(-gkSpd, Math.min(gkSpd, (targetX - e.x) * 4.5));
            e.vy = Math.max(-gkSpd, Math.min(gkSpd, (targetY - e.y) * 4.8));
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            e.facing = e.team === 'home' ? 0 : Math.PI;
          } else {
            let tx = e.homeAnchorX;
            let ty = e.homeAnchorY;
            if (e.team === 'away') {
              if (e.id === closestAwayId) {
                tx = ball.x;
                ty = ball.y;
              } else if (e.role === 'def') {
                tx = Math.max(FIELD_W * 0.56, Math.min(FIELD_W - 110, ball.x + 125));
                ty = e.homeAnchorY + (ball.y - FIELD_H / 2) * 0.35;
              } else {
                tx = Math.max(FIELD_W * 0.34, Math.min(FIELD_W * 0.78, ball.x - 40));
                ty = e.homeAnchorY + (ball.y - FIELD_H / 2) * 0.45;
              }
            } else {
              // Smart Home teammate positioning based on role
              if (e.role === 'def') {
                tx = Math.max(105, Math.min(FIELD_W * 0.45, ball.x - 125));
                ty = e.homeAnchorY + (ball.y - FIELD_H / 2) * 0.32;
              } else if (e.role === 'mid') {
                tx = Math.max(170, Math.min(FIELD_W * 0.72, ball.x - 18));
                ty = ball.y > FIELD_H / 2 ? ball.y - 82 : ball.y + 82;
              } else {
                tx = Math.max(FIELD_W * 0.42, Math.min(FIELD_W - 120, ball.x + 65));
                ty = e.homeAnchorY + (ball.y - FIELD_H / 2) * 0.35;
              }
            }
            const ang = Math.atan2(ty - e.y, tx - e.x);
            const dist = Math.hypot(tx - e.x, ty - e.y);
            const spd = dist > 16 ? (e.team === 'home' ? 132 : 140 * difficultyMult) : 0;
            e.vx = Math.cos(ang) * spd;
            e.vy = Math.sin(ang) * spd;
            e.x = Math.max(40, Math.min(FIELD_W - 40, e.x + e.vx * dt));
            e.y = Math.max(40, Math.min(FIELD_H - 40, e.y + e.vy * dt));
            if (spd > 5) e.facing = ang;
          }
        });

        // Ball collisions & actions
        entities.forEach((e) => {
          const dx = ball.x - e.x;
          const dy = ball.y - e.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 24 && ball.z < 30) {
            const nx = dist > 0.01 ? dx / dist : Math.cos(e.facing);
            const ny = dist > 0.01 ? dy / dist : Math.sin(e.facing);

            if (e.id === activePlayer.id) {
              if (inputRef.current.specialPending && activePlayer.special >= 100 && activePlayer.kickCooldown <= 0) {
                ball.vx = Math.cos(activePlayer.facing) * 680;
                ball.vy = Math.sin(activePlayer.facing) * 680;
                ball.vz = 155;
                ball.flameTimer = 1.3;
                ball.curve = (activePlayer.y < FIELD_H / 2 ? 1 : -1) * 1.15;
                activePlayer.special = 0;
                activePlayer.kickAnim = 1;
                activePlayer.kickCooldown = 0.32;
                hitstopTimer = 0.055;
                shakeMag = 8.5;
                statsRef.current.shots += 1;
                statsRef.current.powerShots += 1;
                bannerText = 'SUPER CHUTE!';
                bannerTimer = 0.9;
                sound.superShot();
                spawnRing(ball.x, ball.y, '#f97316', 64, 5.5, 0.38);
                spawnRing(ball.x, ball.y, '#fef08a', 40, 3.5, 0.24);
                spawnSlash(activePlayer.x, activePlayer.y, activePlayer.facing, '#fde047', 40, 0.26);
                spawnTurfDivots(ball.x, ball.y + 4, activePlayer.facing, 12);
                spawnParticles(ball.x, ball.y, '#f97316', 24, 1.45);
                pushReplayFrame('super_shot');
                inputRef.current.specialPending = false;
              } else if (inputRef.current.shootPending && activePlayer.kickCooldown <= 0) {
                const c = inputRef.current.charge;
                const pwr = 360 + c * 290;
                ball.vx = Math.cos(activePlayer.facing) * pwr;
                ball.vy = Math.sin(activePlayer.facing) * pwr;
                ball.vz = 80 + c * 135;
                if (c >= 0.4) {
                  // Subtle Magnus curl aimed toward the center of goal depending on vertical offset
                  const dirSign = activePlayer.y < FIELD_H / 2 ? 1 : -1;
                  ball.curve = dirSign * (0.45 + c * 0.72);
                  if (c >= 0.55) {
                    bannerText = 'CHUTE DE EFEITO!';
                    bannerTimer = 0.75;
                  }
                } else {
                  ball.curve = 0;
                }
                activePlayer.kickAnim = 0.8 + c * 0.4;
                activePlayer.kickCooldown = 0.22;
                statsRef.current.shots += 1;
                if (c >= 0.45) {
                  statsRef.current.powerShots += 1;
                  shakeMag = Math.max(shakeMag, 4.5);
                }
                sound.kick(c);
                spawnRing(ball.x, ball.y, c > 0.5 ? '#facc15' : '#ffffff', 24 + c * 22, 2.5 + c * 2, 0.24);
                spawnSlash(activePlayer.x, activePlayer.y, activePlayer.facing, c > 0.55 ? '#facc15' : '#ffffff', 24 + c * 12, 0.19);
                spawnTurfDivots(ball.x, ball.y + 4, activePlayer.facing, 5 + Math.round(c * 7));
                spawnParticles(ball.x, ball.y, c > 0.6 ? '#facc15' : '#ffffff', 9);
                pushReplayFrame('kick');
                inputRef.current.shootPending = false;
                inputRef.current.charge = 0;
              } else if (inputRef.current.passPending && activePlayer.kickCooldown <= 0) {
                // Find open forward teammate
                let bestMate: LocalEntity | null = null;
                let bestScore = -9999;
                entities.forEach((m) => {
                  if (m.team === 'home' && !m.isGk && m.id !== activePlayer.id) {
                    const sc = m.x - Math.hypot(m.x - activePlayer.x, m.y - activePlayer.y) * 0.3;
                    if (sc > bestScore) {
                      bestScore = sc;
                      bestMate = m;
                    }
                  }
                });
                const ang = bestMate
                  ? Math.atan2((bestMate as LocalEntity).y - activePlayer.y, (bestMate as LocalEntity).x - activePlayer.x)
                  : activePlayer.facing;
                ball.vx = Math.cos(ang) * 365;
                ball.vy = Math.sin(ang) * 365;
                ball.vz = 38;
                ball.curve = 0;
                statsRef.current.passes += 1;
                activePlayer.kickAnim = 0.65;
                activePlayer.kickCooldown = 0.2;
                spawnSlash(activePlayer.x, activePlayer.y, ang, '#38bdf8', 22, 0.16);
                if (bestMate) controlledIdRef.current = (bestMate as LocalEntity).id;
                sound.pass();
                inputRef.current.passPending = false;
              } else {
                ball.x = e.x + nx * 21;
                ball.y = e.y + ny * 21;
                ball.vx = e.vx * 1.12 + nx * 42;
                ball.vy = e.vy * 1.12 + ny * 42;
                ball.curve *= 0.6;
              }
            } else if (e.kickCooldown <= 0) {
              if (e.isGk) {
                const fast = Math.hypot(ball.vx, ball.vy) > 300;
                const outAng = e.team === 'home' ? (Math.random() - 0.5) * 0.9 : Math.PI + (Math.random() - 0.5) * 0.9;
                ball.vx = Math.cos(outAng) * 390;
                ball.vy = Math.sin(outAng) * 390;
                ball.vz = 115;
                ball.curve = 0;
                e.kickAnim = 1;
                e.kickCooldown = 0.42;
                if (fast) {
                  if (e.team === 'home') statsRef.current.saves += 1;
                  sound.save();
                  bannerText = 'DEFESAÇA!';
                  bannerTimer = 0.95;
                  shakeMag = Math.max(shakeMag, 4.5);
                  spawnRing(ball.x, ball.y, '#38bdf8', 46, 4, 0.3);
                  spawnSlash(e.x, e.y, outAng, '#7dd3fc', 30, 0.22);
                  spawnParticles(ball.x, ball.y, '#38bdf8', 12);
                } else {
                  sound.kick(0.5);
                }
              } else if (dist < 22) {
                const gx = e.team === 'home' ? FIELD_W - 24 : 24;
                const ang = Math.atan2(FIELD_H / 2 + (Math.random() - 0.5) * 85 - ball.y, gx - ball.x);
                ball.vx = Math.cos(ang) * (e.team === 'home' ? 320 : 375 * difficultyMult);
                ball.vy = Math.sin(ang) * (e.team === 'home' ? 320 : 375 * difficultyMult);
                ball.vz = 75;
                ball.curve = 0;
                e.kickAnim = 0.8;
                e.kickCooldown = 0.52;
                spawnSlash(e.x, e.y, ang, '#e2e8f0', 22, 0.16);
                sound.kick(0.45);
              }
            }
          }
        });

        if (inputRef.current.shootPending && Math.hypot(ball.x - activePlayer.x, ball.y - activePlayer.y) > 46) {
          inputRef.current.shootPending = false;
          inputRef.current.charge = 0;
        }
        inputRef.current.passPending = false;
        inputRef.current.specialPending = false;

        if (config.mode === 'training' && config.drill === 'targets') {
          targets.forEach((t) => {
            t.y += t.vy * dt;
            if (t.y < GOAL_TOP + 20 || t.y > GOAL_BOTTOM - 20) t.vy = -t.vy;
            if (Math.hypot(ball.x - (FIELD_W - 28), ball.y - t.y) < t.radius + 10) {
              statsRef.current.trainingPoints += t.points;
              score.home += 1;
              bannerText = `+${t.points} PTS!`;
              bannerTimer = 1.2;
              goalCelebrateTimer = 1.2;
              sound.reward();
              spawnConfetti(FIELD_W - 28, t.y, ['#facc15', '#ffffff', '#22c55e']);
              resetKickoff();
            }
          });
        }

        if (config.mode === 'training' && config.drill === 'cones') {
          cones.forEach((c) => {
            const d = Math.hypot(ball.x - c.x, ball.y - c.y);
            if (d < 16) {
              const ang = Math.atan2(ball.y - c.y, ball.x - c.x);
              ball.vx = Math.cos(ang) * 185;
              ball.vy = Math.sin(ang) * 185;
              sound.postHit();
            }
          });
        }

        // Apply Magnus curve force perpendicular to ball velocity
        if (Math.abs(ball.curve) > 0.08) {
          const bSpd = Math.hypot(ball.vx, ball.vy);
          if (bSpd > 60) {
            const perpX = -ball.vy / bSpd;
            const perpY = ball.vx / bSpd;
            ball.vx += perpX * ball.curve * 190 * dt;
            ball.vy += perpY * ball.curve * 190 * dt;
          }
          ball.curve *= Math.pow(0.955, dt * 60);
        } else {
          ball.curve = 0;
        }

        ball.x += ball.vx * dt;
        ball.y += ball.vy * dt;
        ball.z += ball.vz * dt;
        ball.spin += Math.hypot(ball.vx, ball.vy) * dt * 0.042;
        if (ball.z > 0) ball.vz -= 520 * dt;
        else {
          ball.z = 0;
          if (Math.abs(ball.vz) > 35) ball.vz = -ball.vz * 0.45;
          else ball.vz = 0;
        }
        const fric = ball.z > 2 ? 0.99 : 0.962;
        ball.vx *= Math.pow(fric, dt * 60);
        ball.vy *= Math.pow(fric, dt * 60);

        // Update animated match referee jogging on diagonal keeping clear of ball
        if (config.mode !== 'training') {
          const rTargetX = Math.max(66, Math.min(FIELD_W - 66, ball.x + (ball.x > FIELD_W / 2 ? -94 : 94)));
          const rTargetY = Math.max(52, Math.min(FIELD_H - 52, ball.y + (ball.y > FIELD_H / 2 ? -86 : 86)));
          const rDx = rTargetX - refPos.x;
          const rDy = rTargetY - refPos.y;
          const rDist = Math.hypot(rDx, rDy);
          const rSpd = rDist > 12 ? Math.min(126, rDist * 2.2) : 0;
          refPos.vx = rDist > 0.1 ? (rDx / rDist) * rSpd : 0;
          refPos.vy = rDist > 0.1 ? (rDy / rDist) * rSpd : 0;
          refPos.x = Math.max(60, Math.min(FIELD_W - 60, refPos.x + refPos.vx * dt));
          refPos.y = Math.max(48, Math.min(FIELD_H - 48, refPos.y + refPos.vy * dt));
          refPos.facing = Math.atan2(ball.y - refPos.y, ball.x - refPos.x);

          // Real-time possession tracking by nearest player
          let nearTeam: 'home' | 'away' | null = null;
          let nearD = Infinity;
          entities.forEach((en) => {
            const d = Math.hypot(ball.x - en.x, ball.y - en.y);
            if (d < nearD) {
              nearD = d;
              nearTeam = en.team;
            }
          });
          if (nearTeam === 'home') statsRef.current.possHome += dt;
          else if (nearTeam === 'away') statsRef.current.possAway += dt;
        }

        ballTrail.push({ x: ball.x, y: ball.y - ball.z * 0.72 });
        if (ballTrail.length > 10) ballTrail.shift();

        if (ball.y < 28) {
          ball.y = 28;
          ball.vy = Math.abs(ball.vy) * 0.8;
          shakeMag = Math.max(shakeMag, 2.5);
          sound.postHit();
        } else if (ball.y > FIELD_H - 28) {
          ball.y = FIELD_H - 28;
          ball.vy = -Math.abs(ball.vy) * 0.8;
          shakeMag = Math.max(shakeMag, 2.5);
          sound.postHit();
        }

        const inGoal = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM;
        if (ball.x < 28) {
          if (inGoal && config.mode !== 'training') {
            score.away += 1;
            sound.goal();
            bannerText = goldenGoalActive ? 'GOL DE OURO!' : 'GOL DO RIVAL!';
            bannerTimer = 2.0;
            goalCelebrateTimer = 2.5;
            hitstopTimer = 0.075;
            goalRipple = { side: 'away', amount: 1 };
            shakeMag = 11;
            goalTimesRef.current.push({ t: matchElapsedMs, team: 'away', scorer: opponentLabel });
            spawnRing(28, ball.y, '#facc15', 90, 6, 0.55);
            spawnRing(28, ball.y, '#ffffff', 54, 4, 0.36);
            spawnConfetti(28, ball.y, awayTeam.flagColors);
            pushReplayFrame('goal_away');
            const startIdx = Math.max(0, framesRef.current.length - 44);
            goalReplayRef.current = { active: true, idx: startIdx, focusX: 60, focusY: ball.y };
            setHud((h) => ({ ...h, isReplayingGoal: true, banner: bannerText, scoreAway: score.away }));
          } else {
            const nearPost = Math.abs(ball.y - GOAL_TOP) < 22 || Math.abs(ball.y - GOAL_BOTTOM) < 22;
            if (nearPost && Math.abs(ball.vx) > 220) {
              bannerText = 'TRAVE!';
              bannerTimer = 0.85;
            }
            ball.x = 28;
            ball.vx = Math.abs(ball.vx) * 0.82;
            ball.curve = 0;
            shakeMag = Math.max(shakeMag, 3);
            sound.postHit();
          }
        } else if (ball.x > FIELD_W - 28) {
          if (inGoal) {
            score.home += 1;
            if (config.mode === 'training') statsRef.current.trainingPoints += 50;
            sound.goal();
            bannerText = goldenGoalActive ? 'GOL DE OURO!' : 'GOLAÇO!';
            bannerTimer = 2.1;
            goalCelebrateTimer = 2.6;
            hitstopTimer = 0.075;
            goalRipple = { side: 'home', amount: 1 };
            shakeMag = 12;
            goalTimesRef.current.push({ t: matchElapsedMs, team: 'home', scorer: playerName });
            spawnRing(FIELD_W - 28, ball.y, '#facc15', 96, 6.5, 0.55);
            spawnRing(FIELD_W - 28, ball.y, '#ffffff', 58, 4, 0.38);
            spawnConfetti(FIELD_W - 28, ball.y, homeTeam.flagColors);
            pushReplayFrame('goal_home');
            if (config.mode !== 'training') {
              const startIdx = Math.max(0, framesRef.current.length - 44);
              goalReplayRef.current = { active: true, idx: startIdx, focusX: FIELD_W - 60, focusY: ball.y };
              setHud((h) => ({ ...h, isReplayingGoal: true, banner: bannerText, scoreHome: score.home }));
            } else {
              resetKickoff();
            }
          } else {
            const nearPost = Math.abs(ball.y - GOAL_TOP) < 22 || Math.abs(ball.y - GOAL_BOTTOM) < 22;
            if (nearPost && Math.abs(ball.vx) > 220) {
              bannerText = 'TRAVE!';
              bannerTimer = 0.85;
            }
            ball.x = FIELD_W - 28;
            ball.vx = -Math.abs(ball.vx) * 0.82;
            ball.curve = 0;
            shakeMag = Math.max(shakeMag, 3);
            sound.postHit();
          }
        }

        if (matchElapsedMs - lastSampleMsRef.current > 80) {
          lastSampleMsRef.current = matchElapsedMs;
          pushReplayFrame();
        }
      }

      // Render pitch with screen shake
      ctx.save();
      if (shakeMag > 0.25) ctx.translate((Math.random() - 0.5) * shakeMag, (Math.random() - 0.5) * shakeMag);
      ctx.imageSmoothingEnabled = true; // visual realista 2D: suavização de alta qualidade
        ctx.imageSmoothingQuality = 'high';
      drawPerspectiveStadiumField(ctx, timeSec, stadiumId, goalRipple, goalCelebrateTimer);

      for (let i = skids.length - 1; i >= 0; i--) {
        const s = skids[i];
        s.alpha -= dt * 0.1;
        if (s.alpha <= 0) {
          skids.splice(i, 1);
          continue;
        }
        const pp = projectPitchPoint(s.x, s.y);
        ctx.save();
        ctx.translate(pp.x, pp.y);
        ctx.scale(pp.scale, pp.scale * 0.55);
        ctx.rotate(s.angle);
        ctx.fillStyle = `rgba(20, 48, 22, ${s.alpha})`;
        ctx.fillRect(-10, -2, 20, 4);
        ctx.restore();
      }

      if (config.mode === 'training' && config.drill === 'targets') {
        targets.forEach((t) => {
          const pp = projectPitchPoint(FIELD_W - 28, t.y);
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 4 * pp.scale;
          ctx.beginPath();
          ctx.ellipse(pp.x, pp.y, t.radius * pp.scale, t.radius * pp.scale * 0.78, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(239,68,68,0.68)';
          ctx.beginPath();
          ctx.ellipse(pp.x, pp.y, t.radius * 0.55 * pp.scale, t.radius * 0.43 * pp.scale, 0, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      if (config.mode === 'training' && config.drill === 'cones') {
        cones.forEach((c) => {
          const pp = projectPitchPoint(c.x, c.y);
          ctx.save();
          ctx.translate(pp.x, pp.y);
          ctx.scale(pp.scale, pp.scale);
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.ellipse(0, 6, 9, 4, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#f97316';
          ctx.beginPath();
          ctx.moveTo(0, -10);
          ctx.lineTo(-8, 6);
          ctx.lineTo(8, 6);
          ctx.closePath();
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(-4, -1, 8, 3);
          ctx.restore();
        });
      }

      const activeId = controlledIdRef.current;
      const actEnt = entities.find((e) => e.id === activeId) || entities[0];

      // Compute best pass-target teammate for subtle TV tactical line & ground ring
      let passTargetId = '';
      let passTargetEnt: LocalEntity | null = null;
      if (config.mode !== 'training' && actEnt) {
        let bestScore = -9999;
        entities.forEach((m) => {
          if (m.team === 'home' && !m.isGk && m.id !== activeId) {
            const sc = m.x - Math.hypot(m.x - actEnt.x, m.y - actEnt.y) * 0.3;
            if (sc > bestScore) {
              bestScore = sc;
              passTargetId = m.id;
              passTargetEnt = m;
            }
          }
        });
      }

      // Draw subtle translucent tactical pass guide when controlling the ball
      if (passTargetEnt && actEnt && Math.hypot(ball.x - actEnt.x, ball.y - actEnt.y) < 42) {
        const ptEnt = passTargetEnt as LocalEntity;
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([5, 5]);
        const pa = projectPitchPoint(actEnt.x, actEnt.y);
        const pb = projectPitchPoint(ptEnt.x, ptEnt.y);
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y + 6);
        ctx.lineTo(pb.x, pb.y + 6);
        ctx.stroke();
        ctx.restore();
      }

      // Subtle rain water-spray particles kicked up by fast sprints & ball bounces
      if (stadium.weather === 'rain') {
        entities.forEach((e) => {
          if (Math.hypot(e.vx, e.vy) > 125 && Math.random() < 0.25) {
            particles.push({
              x: e.x + (Math.random() - 0.5) * 6,
              y: e.y + 12,
              vx: -e.vx * 0.16 + (Math.random() - 0.5) * 28,
              vy: -e.vy * 0.16 - 10 - Math.random() * 18,
              life: 0.22,
              color: 'rgba(224,242,254,0.62)',
              size: 1.8,
            });
          }
        });
      }

      if (config.mode !== 'training') {
        drawProjectedReferee(ctx, refPos.x, refPos.y, refPos.facing, Math.hypot(refPos.vx, refPos.vy), timeSec);
      }

      const sorted = [...entities].sort((a, b) => a.y - b.y);
      sorted.forEach((e) => {
        drawProjectedPlayer(ctx, e.x, e.y, e.facing, e.avatar, Math.hypot(e.vx, e.vy), timeSec, {
          isControlled: e.id === activeId,
          isSliding: e.sliding > 0,
          isGk: e.isGk,
          kickAnim: e.kickAnim,
          charge: e.id === activeId ? inputRef.current.charge : 0,
          label: e.isGk ? undefined : e.id === activeId ? playerName : e.name,
          specialReady: e.id === activeId && e.special >= 100,
          stamina: e.id === activeId ? e.stamina : undefined,
          isPassTarget: e.id === passTargetId,
        });
      });

      drawProjectedBall(ctx, ball.x, ball.y, ball.z, ball.spin, ball.flameTimer > 0, ballTrail);
      drawImpacts(dt);
      drawEmoteBubbles(entities, dt);

      for (let i = particles.length - 1; i >= 0; i--) {
        const pt = particles[i];
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.life -= dt;
        if (pt.life <= 0) particles.splice(i, 1);
        else {
          const pp = projectPitchPoint(pt.x, pt.y);
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pp.x, pp.y, pt.size * 0.55 * pp.scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Dramatic subtle broadcast camera flash on goal impact
      if (goalCelebrateTimer > 2.25) {
        const flashAlpha = ((goalCelebrateTimer - 2.25) / 0.35) * 0.24;
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.28, flashAlpha)})`;
        ctx.fillRect(0, 0, ctx.canvas.width, FIELD_H);
      }
      ctx.restore();

      // Radar sits crisply centered above bottom edge
      drawMiniRadar(entities, ball.x, ball.y, activeId);

      const act = actEnt;
      hudTimer += dt;
      if (hudTimer >= 0.08) {
        hudTimer = 0;
        const totalPoss = statsRef.current.possHome + statsRef.current.possAway;
        const possHomePct = totalPoss > 0.1 ? Math.round((statsRef.current.possHome / totalPoss) * 100) : 50;
        const liveRating = Math.min(
          10,
          Math.max(
            5.5,
            6.2 +
              score.home * 0.9 +
              statsRef.current.shots * 0.15 +
              statsRef.current.passes * 0.12 +
              statsRef.current.tackles * 0.18 +
              statsRef.current.saves * 0.25 -
              score.away * 0.25
          )
        );
        setHud({
          scoreHome: score.home,
          scoreAway: score.away,
          timeLeft,
          stamina: act.stamina,
          special: act.special,
          charge: inputRef.current.charge,
          hasBall: Math.hypot(ball.x - act.x, ball.y - act.y) < 32,
          banner: bannerTimer > 0 ? bannerText : '',
          goldenGoal: goldenGoalActive,
          isReplayingGoal: false,
          trainingPoints: statsRef.current.trainingPoints,
          shots: statsRef.current.shots,
          passes: statsRef.current.passes,
          saves: statsRef.current.saves,
          tackles: statsRef.current.tackles,
          possHomePct,
          rating: liveRating.toFixed(1),
          ended: gameEnded,
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [config, playerAvatar, playerName, opponentLabel, ws, stadiumId, homeTeam, awayTeam, formationId, squadNumbers]);

  const formatClock = (sec: number) => {
    const s = Math.max(0, Math.ceil(sec));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };

  const handleShareResult = async () => {
    const text = `Placar no PixGol Arena: ${homeTeam.shortName} ${hud.scoreHome} x ${hud.scoreAway} ${opponentLabel}! Vem jogar em pixel art comigo!`;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'PixGol Arena', text });
        return;
      } catch {
        // Fallback
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Resultado copiado para compartilhar!');
    } catch {
      onToast(text);
    }
  };

  const handleDownloadCard = () => {
    const url = generateShareCardDataUrl({
      playerName,
      title: config.mode === 'tournament' ? 'Copa Pixel Semanal' : homeTeam.name,
      scoreText: `${hud.scoreHome} x ${hud.scoreAway}`,
      subtitle: `${homeTeam.name} vs ${opponentLabel}`,
      avatar: applyTeamKitToAvatar(playerAvatar, homeTeam),
      guildTag,
      statsLine: `Nota ${hud.rating} · Chutes: ${statsRef.current.shots} · Passes: ${statsRef.current.passes} · Desarmes: ${statsRef.current.tackles}`,
    });
    const a = document.createElement('a');
    a.href = url;
    a.download = `pixgol-${hud.scoreHome}x${hud.scoreAway}.png`;
    a.click();
    onToast('Card de resultado baixado!');
  };

  const rootStyle: React.CSSProperties = useCssRotate90
    ? {
        position: 'fixed',
        width: '100dvh',
        height: '100dvw',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%) rotate(90deg)',
        zIndex: 40,
      }
    : {};

  const urgentClock = !hud.goldenGoal && hud.timeLeft <= 10 && hud.timeLeft > 0;

  return (
    <div
      style={rootStyle}
      className={`${useCssRotate90 ? 'fixed' : parentRotated ? 'absolute inset-0 z-40' : 'fixed inset-0 z-40'} bg-[#060f0a] text-white overflow-hidden select-none`}
    >
      {/* Vista de dentro do campo do lobby, tela cheia e sem moldura:
          arquibancada ao fundo, placas e gramado em perspectiva até as
          bordas (mesma arte e tint do estádio escolhido no lobby). */}
      <canvas
        ref={canvasRef}
        width={FIELD_W}
        height={FIELD_H}
        className="absolute inset-0 h-full w-full"
        style={{ backgroundColor: stadium.borderBg }}
      />

      {/* Compact Floating Scoreboard & Corner Controls */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between gap-2 px-2.5 pt-2 sm:px-4 sm:pt-2.5">
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={onExit}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 bg-black/55 px-2.5 text-xs font-semibold backdrop-blur-sm hover:bg-black/75"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Sair</span>
          </button>
          <button
            type="button"
            onClick={() => setEditingHud((v) => !v)}
            className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold backdrop-blur-sm ${
              editingHud ? 'border-amber-300 bg-amber-400 text-slate-950' : 'border-white/15 bg-black/55 text-white hover:bg-black/75'
            }`}
            title="Mover botões do HUD (FF)"
          >
            <Move className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">HUD</span>
          </button>
          <button
            type="button"
            onClick={() => tryEnterNativeLandscape()}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-300/60 bg-black/55 px-2.5 text-xs font-semibold text-emerald-200 backdrop-blur-sm hover:bg-black/75"
            title="Tela cheia em paisagem"
            aria-label="Tela cheia em paisagem"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* TV-Broadcast Scoreboard Bug */}
        <div className="pointer-events-auto flex items-center overflow-hidden rounded-lg border border-white/15 bg-[#070e0b]/88 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.55)]">
          <div className="flex items-center gap-1.5 px-2.5 py-1">
            <span
              className="h-3.5 w-1.5 rounded-sm shadow-sm"
              style={{ backgroundColor: homeTeam.jerseyPrimary }}
            />
            <span className="font-pixel text-sm sm:text-base leading-none text-white">{homeTeam.shortName}</span>
          </div>
          <div className="flex items-center gap-1.5 bg-white/10 px-2.5 py-1 font-pixel text-base sm:text-lg leading-none text-amber-300 tabular-nums">
            <span>{hud.scoreHome}</span>
            <span className="text-white/40 text-xs">–</span>
            <span>{hud.scoreAway}</span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1">
            <span className="font-pixel text-sm sm:text-base leading-none text-slate-100">
              {config.mode === 'training' ? opponentLabel : awayTeam.shortName}
            </span>
            <span
              className="h-3.5 w-1.5 rounded-sm shadow-sm"
              style={{ backgroundColor: awayTeam.jerseyPrimary }}
            />
          </div>
          <span
            className={`border-l border-white/15 bg-black/45 px-2.5 py-1 font-mono-num text-[11px] sm:text-xs font-bold leading-none ${
              hud.goldenGoal
                ? 'text-amber-300 animate-pulse'
                : urgentClock
                  ? 'text-red-400 animate-pulse'
                  : 'text-emerald-300'
            }`}
          >
            {hud.goldenGoal ? 'OURO' : formatClock(hud.timeLeft)}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {config.mode === 'multiplayer' && (
            <VoiceChatBar
              ws={ws}
              roomCode={config.roomCode}
              myId={config.playerId}
              members={roomMembers}
              compact
              onToast={onToast}
            />
          )}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowEmotes((v) => !v)}
              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/15 bg-black/55 backdrop-blur-sm hover:bg-black/75"
              title="Mensagens rápidas em campo"
              aria-label="Abrir emotes rápidos"
            >
              <MessageSquare className="h-4 w-4 text-amber-300" />
            </button>
            {showEmotes && (
              <div className="absolute right-0 top-10 z-40 flex flex-col gap-1 rounded-lg border border-amber-300/40 bg-[#0d1f16]/95 p-1.5 shadow-2xl">
                {QUICK_EMOTES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => sendEmote(em)}
                    className="whitespace-nowrap rounded px-2.5 py-1 text-left font-pixel text-[10px] text-white hover:bg-amber-400 hover:text-slate-950"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              sound.enabled = !sound.enabled;
              setSoundOn(sound.enabled);
            }}
            className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/15 bg-black/55 backdrop-blur-sm hover:bg-black/75"
            aria-label="Alternar som"
          >
            {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {/* Overlays container */}
      <div className="pointer-events-none absolute inset-0">
        {hud.banner && (
          <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 text-center">
            <div className="rounded-lg border border-amber-300/60 bg-gradient-to-r from-[#060f0b]/92 via-[#0f291c]/95 to-[#060f0b]/92 px-7 py-1.5 font-pixel text-2xl sm:text-3xl tracking-wider text-amber-300 shadow-2xl backdrop-blur-md animate-stamp-pop whitespace-nowrap">
              {hud.banner}
            </div>
            {(hud.banner.includes('GOLAÇO') || hud.banner.includes('GOL DE OURO')) && (
              <>
                {/* Comemoração 2D: confete pixel + dança escolhida no lobby */}
                <div className="pointer-events-none absolute -inset-x-24 -top-6 bottom-0 overflow-visible" aria-hidden="true">
                  {Array.from({ length: 30 }).map((_, i) => (
                    <span
                      key={i}
                      className="animate-pixel-confetti absolute block"
                      style={{
                        left: `${(i * 41) % 100}%`,
                        bottom: '-10px',
                        width: i % 3 === 0 ? 8 : 6,
                        height: i % 3 === 0 ? 8 : 6,
                        backgroundColor: ['#facc15', '#34d399', '#38bdf8', '#f472b6', '#ffffff'][i % 5],
                        animationDelay: `${(i % 7) * 0.12}s`,
                        animationDuration: '2.2s',
                      }}
                    />
                  ))}
                </div>
                <div className="animate-goal-dance mt-1.5 inline-block rounded-md border border-emerald-300/50 bg-black/70 px-3 py-0.5 font-pixel text-sm tracking-widest text-emerald-300">
                  🕺 {GOAL_DANCES.find((d) => d.id === defaultDance)?.label || 'Samba'}!
                </div>
              </>
            )}
          </div>
        )}

        {hud.isReplayingGoal && (
          <button
            type="button"
            onClick={() => {
              goalReplayRef.current = null;
              setHud((h) => ({ ...h, isReplayingGoal: false, banner: '' }));
            }}
            className="pointer-events-auto absolute right-4 top-14 z-30 flex min-h-[38px] items-center gap-1.5 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950 shadow-lg hover:bg-amber-300"
          >
            <SkipForward className="h-4 w-4" />
            Pular replay
          </button>
        )}

        {config.mode === 'training' && config.drill === 'targets' && (
          <div className="pointer-events-none absolute left-4 top-14 rounded-lg bg-black/70 px-3 py-1.5 text-xs font-bold text-amber-300">
            Pontos: <span className="font-mono-num">{hud.trainingPoints}</span>
          </div>
        )}

        {!hud.ended && (
          <FFControls
            hudConfig={draftHud}
            editMode={editingHud}
            rotated90={controlsRotated90}
            onChangeHud={(next) => setDraftHud(next)}
            onExitEdit={() => {
              onSaveHudConfig(draftHud);
              setEditingHud(false);
              onToast('Posição do HUD salva com sucesso!');
            }}
            onMove={(dx, dy) => {
              inputRef.current.joyDx = dx;
              inputRef.current.joyDy = dy;
            }}
            onShootStart={() => {
              inputRef.current.charging = true;
            }}
            onShootRelease={() => {
              if (inputRef.current.charging) {
                inputRef.current.charging = false;
                inputRef.current.shootPending = true;
              }
            }}
            onPass={() => {
              inputRef.current.passPending = true;
            }}
            onTackle={() => {
              inputRef.current.tacklePending = true;
            }}
            onSprintChange={(sp) => {
              inputRef.current.sprint = sp;
            }}
            onSpecial={() => {
              inputRef.current.specialPending = true;
            }}
            stamina={hud.stamina}
            special={hud.special}
            charge={hud.charge}
            hasBall={hud.hasBall}
          />
        )}

        {hud.ended && (
          <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-black/78 p-3 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-2xl border-2 border-amber-300/60 bg-[#0b1c13]/96 p-4 text-center shadow-2xl animate-stamp-pop">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                  <Flag className="h-3.5 w-3.5" />
                  {config.mode === 'training' ? 'Treino concluído' : hud.goldenGoal ? 'Gol de Ouro' : 'Apito final'}
                </div>
                {config.mode !== 'training' && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-300/70 bg-amber-400/15 px-2.5 py-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Nota do Craque</span>
                    <span className="font-pixel text-sm text-amber-300 tabular-nums">{hud.rating}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-center gap-4 my-1">
                <div className="text-right">
                  <div className="font-pixel text-xs text-emerald-200">{homeTeam.shortName}</div>
                  <div className="text-[10px] text-white/60">{playerName}</div>
                </div>
                <div className="rounded-xl border border-white/15 bg-black/45 px-4 py-1 font-pixel text-2xl sm:text-3xl text-amber-300 tabular-nums">
                  {config.mode === 'training' ? `${hud.trainingPoints} PTS` : `${hud.scoreHome} x ${hud.scoreAway}`}
                </div>
                <div className="text-left">
                  <div className="font-pixel text-xs text-slate-200">{config.mode === 'training' ? opponentLabel : awayTeam.shortName}</div>
                  <div className="text-[10px] text-white/60">
                    {config.mode === 'training'
                      ? 'Alvo'
                      : hud.scoreHome > hud.scoreAway
                        ? 'Derrotado'
                        : hud.scoreHome < hud.scoreAway
                          ? 'Vencedor'
                          : 'Empate'}
                  </div>
                </div>
              </div>

              {config.mode !== 'training' && (
                <div className="my-2.5 rounded-xl border border-white/10 bg-black/35 p-2.5 text-left">
                  <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-emerald-100/80 mb-1">
                    <span>Posse {hud.possHomePct}%</span>
                    <span>Posse de Bola</span>
                    <span>{100 - hud.possHomePct}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-rose-500/75 flex mb-2.5">
                    <div
                      className="h-full bg-emerald-400 transition-all"
                      style={{ width: `${hud.possHomePct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 text-center">
                    <div className="rounded-lg bg-white/5 py-1.5">
                      <div className="font-pixel text-sm text-white tabular-nums">{hud.shots}</div>
                      <div className="text-[9px] uppercase text-emerald-200/75">Finalizações</div>
                    </div>
                    <div className="rounded-lg bg-white/5 py-1.5">
                      <div className="font-pixel text-sm text-white tabular-nums">{hud.passes}</div>
                      <div className="text-[9px] uppercase text-sky-200/75">Passes</div>
                    </div>
                    <div className="rounded-lg bg-white/5 py-1.5">
                      <div className="font-pixel text-sm text-white tabular-nums">{hud.saves}</div>
                      <div className="text-[9px] uppercase text-cyan-200/75">Defesas</div>
                    </div>
                    <div className="rounded-lg bg-white/5 py-1.5">
                      <div className="font-pixel text-sm text-white tabular-nums">{hud.tackles}</div>
                      <div className="text-[9px] uppercase text-amber-200/75">Desarmes</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 mb-2">
                <button
                  type="button"
                  onClick={handleShareResult}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Compartilhar
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCard}
                  className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25"
                >
                  <Download className="h-3.5 w-3.5" />
                  Baixar Card
                </button>
              </div>

              <div className="flex gap-2">
                {config.mode === 'multiplayer' && (
                  <button
                    type="button"
                    onClick={() => {
                      if (ws && ws.readyState === WebSocket.OPEN) {
                        reportedEndRef.current = false;
                        ws.send(JSON.stringify({ type: 'room:rematch' }));
                      }
                    }}
                    className="pixel-btn min-h-[40px] flex-1 rounded-lg bg-amber-400 px-4 text-xs sm:text-sm font-bold text-slate-950 hover:bg-amber-300 flex items-center justify-center gap-1.5"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Revanche
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExit}
                  className="pixel-btn min-h-[40px] flex-1 rounded-lg bg-emerald-500 px-4 text-xs sm:text-sm font-bold text-slate-950 hover:bg-emerald-400 flex items-center justify-center gap-1.5"
                >
                  <Play className="h-4 w-4" />
                  Lobby
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('pixgol:replay-last'));
                    onExit();
                  }}
                  className="min-h-[40px] rounded-lg border border-white/20 px-4 text-xs sm:text-sm font-semibold hover:bg-white/10 flex items-center justify-center gap-1.5"
                >
                  <RotateCcw className="h-4 w-4" />
                  Ver Replay
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
