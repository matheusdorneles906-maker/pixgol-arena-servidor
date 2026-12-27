import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BarChart3,
  ChevronRight,
  Coins,
  LogOut,
  Maximize2,
  Palette,
  Play,
  Shield,
  Target,
  Trophy,
  Users,
  Video,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  DEFAULT_HUD_CONFIG,
  STADIUMS_CATALOG,
  applyTeamKitToAvatar,
  createWeeklyTournament,
  getStadiumById,
  getTeamById,
  getTodayKey,
  getWeekKey,
} from './data/gameCatalog.ts';
import {
  applyXpGain,
  getActiveSessionEmail,
  loadAccounts,
  loadProgress,
  saveProgress,
  setActiveSessionEmail,
  xpForLevel,
} from './lib/storage.ts';
import { drawAvatarPortrait } from './lib/pixelSprites.ts';
import { apiUrl, wsUrl } from './lib/server.ts';
import { sound } from './lib/sound.ts';
import { AuthMailboxScreen } from './components/AuthMailboxScreen.tsx';
import { AvatarEditor } from './components/AvatarEditor.tsx';
import { FFControls } from './components/FFControls.tsx';
import { LandscapeFrame, tryEnterNativeLandscape } from './components/LandscapeFrame.tsx';
import { PixelBackdrop2D } from './components/PixelBackdrop2D.tsx';
import { ReplayViewer } from './components/ReplayViewer.tsx';
import { SoccerCanvas } from './components/SoccerCanvas.tsx';
import { GOAL_DANCES, type GoalDanceId } from './lib/goalDances.ts';
import { SquadStadiumLobby } from './components/SquadStadiumLobby.tsx';
import {
  GuildsView,
  LeaderboardView,
  MissionsAchievementsView,
  MultiplayerHub,
  TournamentView,
  type FriendStatusInfo,
} from './components/HubTabs.tsx';
import type {
  Accessory,
  ChatMessage,
  CustomHudConfig,
  FormationId,
  GameLaunchConfig,
  GuildInfo,
  LeaderboardEntry,
  LiveMatchSnapshot,
  MatchReplay,
  PlayerAvatar,
  PublicRoomSummary,
  RoomMemberInfo,
  SavedProgress,
  StadiumId,
  UserAccountRecord,
} from './types/game.ts';

type HubTab = 'play' | 'lobby' | 'multiplayer' | 'tournament' | 'ranking' | 'guilds' | 'missions' | 'avatar' | 'replays';

const LivePlayerBadge: React.FC<{ avatar: PlayerAvatar; compact?: boolean }> = ({ avatar, compact }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      if (ref.current) {
        drawAvatarPortrait(ref.current, avatar, now / 1000);
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [avatar]);

  return (
    <canvas
      ref={ref}
      width={120}
      height={120}
      className={`shrink-0 rounded-xl border-2 border-amber-300/60 bg-black/45 shadow-lg ${
        compact ? 'h-20 w-20' : 'h-24 w-24 sm:h-28 sm:w-28'
      }`}
    />
  );
};

export default function App() {
  const [account, setAccount] = useState<UserAccountRecord | null>(null);
  const [progress, setProgress] = useState<SavedProgress | null>(null);
  const [activeTab, setActiveTab] = useState<HubTab>('play');
  const [launchConfig, setLaunchConfig] = useState<GameLaunchConfig | null>(null);
  const [quickDifficulty, setQuickDifficulty] = useState<'easy' | 'normal' | 'hard'>('normal');
  const [opponentTeamId, setOpponentTeamId] = useState<string>('arg');
  const [selectedDance, setSelectedDance] = useState<GoalDanceId>(() => {
    try {
      const saved = localStorage.getItem('pixgol:dance') as GoalDanceId | null;
      if (saved && GOAL_DANCES.some((d) => d.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'samba';
  });
  const handleSelectDance = useCallback((dance: GoalDanceId) => {
    setSelectedDance(dance);
    try {
      localStorage.setItem('pixgol:dance', dance);
    } catch {
      // ignore
    }
  }, []);
  const [hudEditorOpen, setHudEditorOpen] = useState(false);
  const [draftHud, setDraftHud] = useState<CustomHudConfig>(DEFAULT_HUD_CONFIG);
  const [soundOn, setSoundOn] = useState(sound.enabled);
  const [toast, setToast] = useState<string | null>(null);

  // Server & WebSocket real-time state
  const wsRef = useRef<WebSocket | null>(null);
  const myClientIdRef = useRef<string>('');
  const roomStadiumIdRef = useRef<StadiumId>('noturna');
  const [wsConnected, setWsConnected] = useState(false);
  const [myClientId, setMyClientId] = useState<string>('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [roomStadiumId, setRoomStadiumId] = useState<StadiumId>('noturna');
  const [activeRoom, setActiveRoom] = useState<{
    code: string;
    name: string;
    status: 'lobby' | 'playing' | 'ended';
    members: RoomMemberInfo[];
  } | null>(null);
  const [roomChat, setRoomChat] = useState<ChatMessage[]>([]);
  const [guildChat, setGuildChat] = useState<ChatMessage[]>([]);
  const [liveSnapshot, setLiveSnapshot] = useState<LiveMatchSnapshot | null>(null);
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [onlineCount, setOnlineCount] = useState<number>(0);
  const [inQueue, setInQueue] = useState<boolean>(false);
  const [queueSize, setQueueSize] = useState<number>(0);
  const [queueStartedAt, setQueueStartedAt] = useState<number | null>(null);
  const [friendStatuses, setFriendStatuses] = useState<Record<string, FriendStatusInfo>>({});
  const [pendingInvite, setPendingInvite] = useState<{ fromName: string; roomCode: string; roomName: string } | null>(null);
  const pendingUrlRoomRef = useRef<string | null>(null);
  // Online direto, sem apertar para conectar e sem mostrar endereço:
  // só conecta quando o jogador abre a tela Online (solo fica 100% offline).
  const [onlineWanted, setOnlineWanted] = useState(false);
  const [connStatus, setConnStatus] = useState<'idle' | 'connecting' | 'connected' | 'failed'>('idle');
  const [connSeed, setConnSeed] = useState(0);
  const [pendingQueue, setPendingQueue] = useState(false);

  // API-backed lists
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [guilds, setGuilds] = useState<GuildInfo[]>([]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Auto-restore browser session on load & read invite room code from URL (?sala=CODE)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const inviteCode = (params.get('sala') || params.get('room') || '').trim().toUpperCase().slice(0, 8);
      if (inviteCode.length >= 4) {
        pendingUrlRoomRef.current = inviteCode;
        params.delete('sala');
        params.delete('room');
        const nextQuery = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`);
      }
    } catch {
      // ignore URL parsing errors
    }
    const email = getActiveSessionEmail();
    if (!email) return;
    const accounts = loadAccounts();
    const found = accounts[email];
    if (found) {
      const loaded = loadProgress(found.email, found.name);
      setAccount(found);
      setProgress(loaded);
    }
  }, []);

  // Listen to shortcut event from post-match modal to jump to replays
  useEffect(() => {
    const onReplayLast = () => setActiveTab('replays');
    window.addEventListener('pixgol:replay-last', onReplayLast);
    return () => window.removeEventListener('pixgol:replay-last', onReplayLast);
  }, []);

  // Persist every progress update automatically in localStorage
  const updateProgress = useCallback((updater: (prev: SavedProgress) => SavedProgress) => {
    setProgress((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      saveProgress(next);
      return next;
    });
  }, []);

  // Fetch initial leaderboard and guilds from backend
  const fetchSocialData = useCallback(async () => {
    try {
      const [lbRes, gRes] = await Promise.all([
        fetch(apiUrl('/api/leaderboard')),
        fetch(apiUrl('/api/guilds')),
      ]);
      if (lbRes.ok) {
        const data = await lbRes.json();
        setLeaderboard(data.leaderboard || []);
      }
      if (gRes.ok) {
        const data = await gRes.json();
        setGuilds(data.guilds || []);
      }
    } catch {
      // Offline mode keeps working cleanly
    }
  }, []);

  // Ranking/guildas só buscam no servidor depois que o Online foi aberto
  // (abrir o jogo não conecta em nada; solo é 100% offline).
  useEffect(() => {
    if (!account || !onlineWanted) return;
    fetchSocialData();
  }, [account, onlineWanted, fetchSocialData]);

  // Abriu a tela Online -> conecta sozinho, sem botão e sem mostrar endereço.
  useEffect(() => {
    if (activeTab === 'multiplayer') setOnlineWanted(true);
  }, [activeTab]);

  const submitLeaderboard = useCallback(async (p: SavedProgress) => {
    if (!onlineWanted) return; // solo offline: nada conecta sem abrir o Online
    try {
      const res = await fetch(apiUrl('/api/leaderboard/submit'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: p.email,
          name: p.name,
          guildTag: p.guildTag,
          elo: p.elo,
          wins: p.stats.wins,
          goals: p.stats.goalsScored,
          level: p.level,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setLeaderboard(data.leaderboard || []);
      }
    } catch {
      // Ignore if offline
    }
  }, [onlineWanted]);

  // WebSocket: conecta sozinho ao abrir o Online (endereço embutido e
  // escondido, ver lib/server.ts). Retenta por até ~90s para acordar o
  // servidor gratuito que dorme; depois mostra alerta honesto, sem endereço.
  useEffect(() => {
    if (!account || !onlineWanted) return;
    let closedByUs = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();
    setConnStatus('connecting');

    const connect = () => {
      let ws: WebSocket;
      try {
        ws = new WebSocket(wsUrl());
      } catch {
        setWsConnected(false);
        reconnectTimer = setTimeout(connect, 2500);
        return;
      }
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setConnStatus('connected');
        ws.send(JSON.stringify({ type: 'rooms:get' }));
        ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      };

      ws.onmessage = (ev) => {
        let msg: Record<string, any>;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        switch (msg.type) {
          case 'connected':
            myClientIdRef.current = msg.clientId;
            setMyClientId(msg.clientId);
            setPublicRooms(msg.rooms || []);
            break;
          case 'pong':
            if (typeof msg.ts === 'number') setPingMs(Math.max(1, Date.now() - msg.ts));
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            if (typeof msg.queueSize === 'number') setQueueSize(msg.queueSize);
            break;
          case 'matchmaking:status':
            setInQueue(Boolean(msg.inQueue));
            if (typeof msg.queueSize === 'number') setQueueSize(msg.queueSize);
            setQueueStartedAt((prev) => (msg.inQueue ? prev ?? Date.now() : null));
            break;
          case 'matchmaking:matched':
            setInQueue(false);
            setQueueStartedAt(null);
            sound.reward();
            showToast(`Adversário encontrado! ${msg.roomName || ''}`);
            break;
          case 'presence:ok':
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            break;
          case 'friends:status': {
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            const map: Record<string, FriendStatusInfo> = {};
            if (Array.isArray(msg.statuses)) {
              for (const s of msg.statuses) {
                if (s && s.name) map[s.name.toLowerCase()] = { name: s.name, online: Boolean(s.online), roomCode: s.roomCode || null };
              }
            }
            setFriendStatuses(map);
            break;
          }
          case 'friend:invited':
            if (msg.roomCode && msg.fromName) {
              sound.mailbox();
              setPendingInvite({ fromName: msg.fromName, roomCode: msg.roomCode, roomName: msg.roomName || 'Sala' });
            }
            break;
          case 'rooms:list':
            setPublicRooms(msg.rooms || []);
            if (typeof msg.onlineCount === 'number') setOnlineCount(msg.onlineCount);
            if (typeof msg.queueSize === 'number') setQueueSize(msg.queueSize);
            break;
          case 'room:joined':
            setActiveRoom({
              code: msg.code,
              name: msg.name,
              status: msg.status,
              members: msg.members || [],
            });
            if (msg.stadiumId) {
              roomStadiumIdRef.current = msg.stadiumId as StadiumId;
              setRoomStadiumId(msg.stadiumId as StadiumId);
            }
            setRoomChat(msg.chat || []);
            if (msg.playerId) {
              myClientIdRef.current = msg.playerId;
              setMyClientId(msg.playerId);
            }
            break;
          case 'room:stadium':
            if (msg.stadiumId) {
              roomStadiumIdRef.current = msg.stadiumId as StadiumId;
              setRoomStadiumId(msg.stadiumId as StadiumId);
            }
            break;
          case 'room:lobby':
            setActiveRoom((prev) =>
              prev && prev.code === msg.code
                ? { ...prev, name: msg.name, status: msg.status, members: msg.members || [] }
                : { code: msg.code, name: msg.name, status: msg.status, members: msg.members || [] }
            );
            break;
          case 'room:started':
            setLiveSnapshot(msg.snapshot);
            setLaunchConfig({
              mode: 'multiplayer',
              roomCode: msg.snapshot.code,
              playerId: myClientIdRef.current,
              stadiumId: (msg.snapshot?.stadiumId as StadiumId) || roomStadiumIdRef.current || 'noturna',
            });
            break;
          case 'room:state':
            setLiveSnapshot(msg.snapshot);
            break;
          case 'room:ended':
            setLiveSnapshot(msg.snapshot);
            break;
          case 'room:left':
            setActiveRoom(null);
            setLiveSnapshot(null);
            roomStadiumIdRef.current = 'noturna';
            setRoomStadiumId('noturna');
            break;
          case 'room:chat_message':
            setRoomChat((prev) => [...prev.slice(-49), msg.message]);
            break;
          case 'room:error':
            showToast(msg.error || 'Erro na sala.');
            break;
          case 'guild:history':
            setGuildChat(msg.messages || []);
            break;
          case 'guild:message':
            setGuildChat((prev) => [...prev.slice(-49), msg.message]);
            break;
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        setInQueue(false);
        setQueueStartedAt(null);
        if (closedByUs) return;
        if (Date.now() - startedAt < 90_000) {
          setConnStatus('connecting');
          reconnectTimer = setTimeout(connect, 2500);
        } else {
          setConnStatus('failed');
        }
      };
    };

    connect();
    return () => {
      closedByUs = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [account, onlineWanted, connSeed, showToast]);

  // Keep playerId synced inside launchConfig once connected
  useEffect(() => {
    if (launchConfig?.mode === 'multiplayer' && myClientId && launchConfig.playerId !== myClientId) {
      setLaunchConfig({ ...launchConfig, playerId: myClientId });
    }
  }, [launchConfig, myClientId]);

  // Subscribe to guild real-time chat when guild changes
  useEffect(() => {
    if (wsConnected && wsRef.current && progress?.guildId) {
      wsRef.current.send(JSON.stringify({ type: 'guild:subscribe', guildId: progress.guildId }));
    }
  }, [wsConnected, progress?.guildId]);

  // Keep player presence, ping, and friends' online/room status fresh
  useEffect(() => {
    if (!wsConnected || !wsRef.current || !progress?.name) return;
    const syncPresence = () => {
      const sock = wsRef.current;
      if (!sock || sock.readyState !== WebSocket.OPEN) return;
      sock.send(JSON.stringify({ type: 'presence:set', name: progress.name }));
      sock.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
      const names = (progress.friends || []).map((f) => f.name);
      if (names.length > 0) {
        sock.send(JSON.stringify({ type: 'friends:check', names }));
      }
    };
    syncPresence();
    const timer = setInterval(syncPresence, 6000);
    return () => clearInterval(timer);
  }, [wsConnected, progress?.name, progress?.friends]);

  // Auto-join room invite passed via shareable link (?sala=CODE)
  useEffect(() => {
    if (!wsConnected || !wsRef.current || !progress || !pendingUrlRoomRef.current) return;
    const code = pendingUrlRoomRef.current;
    pendingUrlRoomRef.current = null;
    setActiveTab('multiplayer');
    wsRef.current.send(
      JSON.stringify({
        type: 'room:join',
        code,
        name: progress.name,
        avatar: progress.avatar,
      })
    );
    showToast(`Entrando na sala convidada: ${code}`);
  }, [wsConnected, progress, showToast]);

  // "Buscar Online" na tela inicial: abre o Online, conecta sozinho e já
  // entra na fila quando a conexão abrir — sem apertar nada de novo.
  useEffect(() => {
    if (!pendingQueue || !wsConnected || !progress || !wsRef.current) return;
    setPendingQueue(false);
    wsRef.current.send(
      JSON.stringify({
        type: 'matchmaking:join',
        name: progress.name,
        avatar: progress.avatar,
        stadiumId: progress.selectedStadiumId,
      })
    );
    setInQueue(true);
    setQueueStartedAt(Date.now());
    showToast('Buscando adversário pela internet...');
  }, [pendingQueue, wsConnected, progress, showToast]);

  const handleToggleMatchmaking = useCallback(() => {
    if (!progress) return;
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setOnlineWanted(true);
      setPendingQueue(true);
      showToast('Conectando ao servidor... já entra na fila.');
      return;
    }
    if (inQueue) {
      wsRef.current.send(JSON.stringify({ type: 'matchmaking:leave' }));
      setInQueue(false);
      setQueueStartedAt(null);
      showToast('Busca cancelada.');
    } else {
      wsRef.current.send(
        JSON.stringify({
          type: 'matchmaking:join',
          name: progress.name,
          avatar: progress.avatar,
          stadiumId: progress.selectedStadiumId,
        })
      );
      setInQueue(true);
      setQueueStartedAt(Date.now());
      showToast('Buscando adversário pela internet...');
    }
  }, [inQueue, progress, showToast]);

  const handleAddFriend = useCallback(
    (rawName: string, meta?: { tag?: string | null; elo?: number }) => {
      const clean = rawName.trim().slice(0, 22);
      if (!clean || !progress) return;
      if (clean.toLowerCase() === progress.name.trim().toLowerCase()) {
        showToast('Você não pode se adicionar como amigo.');
        return;
      }
      const already = (progress.friends || []).some((f) => f.name.trim().toLowerCase() === clean.toLowerCase());
      if (already) {
        showToast(`${clean} já está na sua lista de amigos.`);
        return;
      }
      updateProgress((prev) => ({
        ...prev,
        friends: [
          {
            id: `fr-${Date.now()}-${Math.floor(Math.random() * 999)}`,
            name: clean,
            tag: meta?.tag || null,
            elo: meta?.elo,
            addedAt: Date.now(),
          },
          ...(prev.friends || []),
        ],
      }));
      sound.reward();
      showToast(`${clean} adicionado como amigo!`);
    },
    [progress, showToast, updateProgress]
  );

  const handleRemoveFriend = useCallback(
    (id: string) => {
      updateProgress((prev) => ({
        ...prev,
        friends: (prev.friends || []).filter((f) => f.id !== id),
      }));
      showToast('Amigo removido.');
    },
    [showToast, updateProgress]
  );

  const handleInviteFriend = useCallback(
    (friendName: string) => {
      if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN || !activeRoom) {
        showToast('Entre em uma sala primeiro para convidar amigos.');
        return;
      }
      wsRef.current.send(JSON.stringify({ type: 'friend:invite', targetName: friendName }));
      showToast(`Convite enviado para ${friendName}!`);
    },
    [activeRoom, showToast]
  );

  // Sync self row into leaderboard view even when offline
  const displayLeaderboard: LeaderboardEntry[] = (() => {
    if (!progress) return leaderboard;
    const exists = leaderboard.some((e) => e.id === progress.email);
    const selfRow: LeaderboardEntry = {
      id: progress.email,
      name: progress.name,
      guildTag: progress.guildTag,
      elo: progress.elo,
      wins: progress.stats.wins,
      goals: progress.stats.goalsScored,
      level: progress.level,
      isSelf: true,
    };
    return exists
      ? leaderboard.map((e) => (e.id === progress.email ? { ...selfRow } : e))
      : [...leaderboard, selfRow];
  })();

  const handleAuthenticated = (acc: UserAccountRecord, isNew: boolean) => {
    setActiveSessionEmail(acc.email);
    const prog = loadProgress(acc.email, acc.name);
    setAccount(acc);
    setProgress(prog);
    showToast(
      isNew
        ? `Bem-vindo, ${acc.name}! Sua conta foi salva neste navegador.`
        : `Bem-vindo de volta, ${acc.name}! Progresso carregado.`
    );
  };

  const handleLogout = () => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'room:leave' }));
    }
    setActiveSessionEmail(null);
    setAccount(null);
    setProgress(null);
    setActiveRoom(null);
    setLaunchConfig(null);
    setActiveTab('play');
  };

  // Match Completion -> update stats, missions, coins, XP, elo, replays, tournament bracket!
  const handleMatchComplete = useCallback(
    (result: {
      mode: GameLaunchConfig['mode'];
      scoreHome: number;
      scoreAway: number;
      opponentName: string;
      powerShots: number;
      tackles: number;
      trainingScore?: number;
      replay: MatchReplay;
      tournamentMeta?: { matchId: string; round: 'quarter' | 'semi' | 'final' };
    }) => {
      updateProgress((prev) => {
        const won = result.mode !== 'training' && result.scoreHome > result.scoreAway;
        const draw = result.mode !== 'training' && result.scoreHome === result.scoreAway;
        const lost = result.mode !== 'training' && result.scoreHome < result.scoreAway;

        const earnedCoins =
          result.mode === 'training'
            ? 40 + Math.floor((result.trainingScore || 0) / 10)
            : won
              ? 120 + result.scoreHome * 20
              : draw
                ? 60
                : 35;
        const earnedXp = result.mode === 'training' ? 50 : won ? 110 : 55;
        const eloDelta = result.mode === 'training' ? 0 : won ? 28 : draw ? 5 : -12;

        const nextStats = {
          ...prev.stats,
          matchesPlayed: prev.stats.matchesPlayed + (result.mode === 'training' ? 0 : 1),
          wins: prev.stats.wins + (won ? 1 : 0),
          draws: prev.stats.draws + (draw ? 1 : 0),
          losses: prev.stats.losses + (lost ? 1 : 0),
          goalsScored: prev.stats.goalsScored + result.scoreHome,
          goalsConceded: prev.stats.goalsConceded + result.scoreAway,
          powerShotsUsed: prev.stats.powerShotsUsed + result.powerShots,
          tacklesWon: prev.stats.tacklesWon + result.tackles,
          trainingSessions: prev.stats.trainingSessions + (result.mode === 'training' ? 1 : 0),
          trainingHighScore: Math.max(prev.stats.trainingHighScore, result.trainingScore || 0),
          maxGoalsInMatch: Math.max(prev.stats.maxGoalsInMatch, result.scoreHome),
          replaysSaved: prev.stats.replaysSaved + 1,
        };

        // Advance daily missions
        const nextMissions = prev.missions.map((m) => {
          if (m.claimed) return m;
          let inc = 0;
          if (m.type === 'goals') inc = result.scoreHome;
          if (m.type === 'wins' && won) inc = 1;
          if (m.type === 'power_shots') inc = result.powerShots;
          if (m.type === 'training' && result.mode === 'training') inc = 1;
          return { ...m, progress: Math.min(m.target, m.progress + inc) };
        });

        // Advance weekly tournament bracket
        let nextTour = { ...prev.tournament, matches: prev.tournament.matches.map((m) => ({ ...m })) };
        if (result.mode === 'tournament' && result.tournamentMeta) {
          const idx = nextTour.matches.findIndex((m) => m.id === result.tournamentMeta!.matchId);
          if (idx >= 0) {
            const m = nextTour.matches[idx];
            const playerWon = result.scoreHome >= result.scoreAway;
            m.homeScore = result.scoreHome;
            m.awayScore = result.scoreAway;
            m.winner = playerWon ? m.home : m.away;

            if (!playerWon) {
              nextTour.eliminated = true;
              nextTour.currentRound = 'done';
            } else if (m.round === 'quarter') {
              // Simulate other quarters quickly
              const q2 = nextTour.matches.find((x) => x.id === 'q2');
              if (q2 && !q2.winner) {
                q2.homeScore = 2;
                q2.awayScore = 1;
                q2.winner = q2.home;
              }
              const s1 = nextTour.matches.find((x) => x.id === 's1');
              if (s1) {
                s1.home = m.home;
                s1.away = q2?.winner || 'Estrela 8-Bits';
              }
              nextTour.currentRound = 'semi';
            } else if (m.round === 'semi') {
              const s2 = nextTour.matches.find((x) => x.id === 's2');
              if (s2 && !s2.winner) {
                s2.home = 'Real Retro';
                s2.away = 'Tubarões FC';
                s2.homeScore = 1;
                s2.awayScore = 0;
                s2.winner = s2.home;
              }
              const f1 = nextTour.matches.find((x) => x.id === 'f1');
              if (f1) {
                f1.home = m.home;
                f1.away = s2?.winner || 'Real Retro';
              }
              nextTour.currentRound = 'final';
            } else if (m.round === 'final') {
              nextTour.champion = true;
              nextTour.currentRound = 'done';
              nextStats.tournamentTitles += 1;
            }
          }
        }

        const updated = applyXpGain(
          {
            ...prev,
            coins: prev.coins + earnedCoins,
            elo: Math.max(100, prev.elo + eloDelta),
            stats: nextStats,
            missions: nextMissions,
            replays: [result.replay, ...prev.replays].slice(0, 8),
            tournament: nextTour,
          },
          earnedXp
        );

        // Submit updated leaderboard score
        submitLeaderboard(updated);
        showToast(`+${earnedCoins} moedas · +${earnedXp} XP · Replay salvo!`);
        return updated;
      });
    },
    [updateProgress, submitLeaderboard, showToast]
  );

  // If not logged in -> show Email/Password + 4-digit mailbox code screen (always landscape!)
  if (!account || !progress) {
    return (
      <LandscapeFrame>
        {({ isRotated }) => (
          <AuthMailboxScreen
            onAuthenticated={handleAuthenticated}
            isRotated={isRotated}
          />
        )}
      </LandscapeFrame>
    );
  }

  // If in an active match -> full-screen Soccer Canvas inside LandscapeFrame
  if (launchConfig) {
    return (
      <LandscapeFrame>
        {({ isRotated }) => (
          <SoccerCanvas
            config={launchConfig}
            playerName={progress.name}
            playerAvatar={progress.avatar}
            guildTag={progress.guildTag}
            hudConfig={progress.hudConfig || DEFAULT_HUD_CONFIG}
            parentRotated={isRotated}
            squadNumbers={progress.squadNumbers}
            defaultDance={selectedDance}
            ws={wsRef.current}
            roomMembers={activeRoom?.members || []}
            liveSnapshot={liveSnapshot}
            onChangeDance={handleSelectDance}
            onSaveHudConfig={(cfg) => updateProgress((prev) => ({ ...prev, hudConfig: cfg }))}
            onExit={() => setLaunchConfig(null)}
            onMatchComplete={handleMatchComplete}
            onToast={showToast}
          />
        )}
      </LandscapeFrame>
    );
  }

  const currentTeam = getTeamById(progress.selectedTeamId);
  const currentOpponent = getTeamById(opponentTeamId);
  const currentStadium = getStadiumById(progress.selectedStadiumId);

  const navItems: Array<{ id: HubTab; label: string; shortLabel: string; icon: React.ReactNode }> = [
    { id: 'play', label: 'Jogar', shortLabel: 'Jogar', icon: <Play className="h-3.5 w-3.5" /> },
    { id: 'lobby', label: 'Elenco', shortLabel: 'Elenco', icon: <Shield className="h-3.5 w-3.5" /> },
    { id: 'multiplayer', label: 'Online', shortLabel: 'Online', icon: <Wifi className="h-3.5 w-3.5" /> },
    { id: 'tournament', label: 'Copa', shortLabel: 'Copa', icon: <Trophy className="h-3.5 w-3.5" /> },
    { id: 'ranking', label: 'Ranking', shortLabel: 'Rank', icon: <BarChart3 className="h-3.5 w-3.5" /> },
    { id: 'guilds', label: 'Guildas', shortLabel: 'Guilda', icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'missions', label: 'Missões', shortLabel: 'Missão', icon: <Award className="h-3.5 w-3.5" /> },
    { id: 'avatar', label: 'Avatar', shortLabel: 'Avatar', icon: <Palette className="h-3.5 w-3.5" /> },
    { id: 'replays', label: 'Replays', shortLabel: 'Replay', icon: <Video className="h-3.5 w-3.5" /> },
  ];

  const unclaimedMissions = progress.missions.filter((m) => m.progress >= m.target && !m.claimed).length;
  const heroAvatar = applyTeamKitToAvatar(progress.avatar, currentTeam, progress.avatar.number);
  const winRate = progress.stats.matchesPlayed > 0 ? Math.round((progress.stats.wins / progress.stats.matchesPlayed) * 100) : 0;
  const goalsPerMatch = progress.stats.matchesPlayed > 0 ? (progress.stats.goalsScored / progress.stats.matchesPlayed).toFixed(1) : '0.0';
  const playerOvr = Math.min(99, Math.max(62, Math.round(68 + (progress.elo - 1000) / 24 + progress.level * 1.4)));

  return (
    <LandscapeFrame>
      {({ isRotated }) => (
        <div
          className={`relative flex w-full flex-col overflow-hidden bg-[#06130b] text-slate-100 ${
            isRotated ? 'h-full' : 'h-[100dvh]'
          }`}
        >
          {/* Full-screen 2D pixel art stadium backdrop */}
          {activeTab === 'play' && (
            <>
              <div className="pointer-events-none absolute inset-0 overflow-hidden">
                <PixelBackdrop2D stadiumId={currentStadium.id} opacityClass="opacity-100" />
              </div>
              {/* Classic EA FC / PS5 left-to-right scrim: rich dark rail fade, bright open pixel art stadium on right */}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#05080f]/94 via-[#05080f]/46 to-[#05080f]/24" />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#05080f]/90 via-transparent to-[#05080f]/52" />
            </>
          )}

          {/* Horizontal Top Header — shown on sub-pages so they keep 100% landscape width */}
          {activeTab !== 'play' && (
          <header className="relative z-30 shrink-0 border-b border-white/10 bg-[#071016]/95">
            <div className={`mx-auto flex w-full max-w-7xl items-center justify-between ${isRotated ? 'h-9 gap-1.5 px-2.5' : 'h-12 gap-3 px-4 sm:px-6'}`}>
              <button
                type="button"
                onClick={() => setActiveTab('play')}
                className="flex shrink-0 items-center gap-2 whitespace-nowrap"
                title="PixGol Arena"
              >
                <span className={`flex items-center justify-center rounded-md border border-white/25 bg-white/10 text-white shadow ${isRotated ? 'h-6 w-6' : 'h-7 w-7'}`}>
                  <Shield className={isRotated ? 'h-3 w-3' : 'h-3.5 w-3.5'} strokeWidth={2.2} />
                </span>
                {!isRotated && (
                  <span className="hidden lg:inline font-pixel text-sm tracking-[0.07em] text-white">
                    PixGol <span className="text-amber-300">Arena</span>
                  </span>
                )}
              </button>

              {/* All 9 console tabs — clean underline active indicator */}
              <nav className="flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-2.5">
                {navItems.map((item) => {
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        sound.click();
                        setActiveTab(item.id);
                      }}
                      className={`relative flex shrink-0 items-center justify-center font-semibold transition-colors whitespace-nowrap ${
                        isRotated
                          ? 'px-1 py-1 text-[9.5px] leading-none'
                          : 'px-1.5 py-1.5 text-[11px] sm:text-xs leading-none'
                      } ${
                        isActive
                          ? 'text-white'
                          : 'text-white/55 hover:text-white/90'
                      }`}
                    >
                      {isRotated ? item.shortLabel : item.label}
                      {item.id === 'missions' && unclaimedMissions > 0 && (
                        <span className="ml-1 rounded-full bg-amber-300 px-1 text-[8px] font-bold text-slate-950 leading-tight">
                          {unclaimedMissions}
                        </span>
                      )}
                      {isActive && (
                        <span className="absolute -bottom-[2px] left-1 right-1 h-[2px] rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.75)]" />
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Quiet right status cluster */}
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setActiveTab('multiplayer');
                  }}
                  className={`flex items-center gap-1 rounded-md bg-white/10 font-mono-num font-semibold transition-colors whitespace-nowrap hover:bg-white/20 ${
                    wsConnected ? 'text-emerald-300' : 'text-amber-300'
                  } ${isRotated ? 'px-1.5 py-0.5 text-[9px]' : 'px-2 py-1 text-[10px]'}`}
                  title={wsConnected ? `${onlineCount} conectados · Ping ${pingMs ?? '--'}ms` : 'Reconectando ao servidor online...'}
                >
                  <Wifi className={isRotated ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
                  <span>{wsConnected ? (pingMs !== null ? `${pingMs}ms` : 'Online') : 'Offline'}</span>
                </button>
                <div className={`flex items-center gap-1 font-mono-num font-bold text-amber-300 ${isRotated ? 'text-[9.5px]' : 'text-[11px]'}`}>
                  <Coins className={isRotated ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
                  <span>{progress.coins}</span>
                </div>
                <span className="hidden sm:inline font-mono-num text-[10.5px] font-semibold text-white/70">
                  Nv.{progress.level}
                </span>
                <button
                  type="button"
                  onClick={tryEnterNativeLandscape}
                  className={`flex items-center justify-center rounded-md text-white/75 transition-colors hover:bg-white/15 hover:text-white ${isRotated ? 'h-6 w-6' : 'h-7 w-7'}`}
                  title="Tela cheia"
                  aria-label="Ativar tela cheia"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sound.enabled = !sound.enabled;
                    setSoundOn(sound.enabled);
                  }}
                  className={`flex items-center justify-center rounded-md text-white/75 transition-colors hover:bg-white/15 hover:text-white ${isRotated ? 'h-6 w-6' : 'h-7 w-7'}`}
                  aria-label="Alternar som"
                >
                  {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className={`flex items-center justify-center rounded-md text-white/75 transition-colors hover:bg-red-500/35 hover:text-white ${isRotated ? 'h-6 w-6' : 'h-7 w-7'}`}
                  title="Trocar conta"
                  aria-label="Sair da conta"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </header>
          )}

          {/* Main Content Container — exact zero-scroll full-height fit */}
          <main
            className={`relative z-10 flex w-full flex-1 min-h-0 flex-col overflow-hidden ${
              activeTab === 'play'
                ? 'px-0 py-0'
                : isRotated
                  ? 'mx-auto max-w-7xl px-2 py-1.5'
                  : 'mx-auto max-w-7xl px-3 py-2 sm:px-5 sm:py-2.5'
            }`}
          >
            {/* LOBBY — Left Vertical Menu Rail + Right 2D Pixel Showcase Stage */}
            {activeTab === 'play' && (
              <div className="flex h-full w-full min-h-0">
                {/* LEFT VERTICAL MENU RAIL (signature EA FC / FIFA PS5 layout!) */}
                <aside
                  className={`flex shrink-0 flex-col justify-between border-r border-white/10 bg-[#060a11]/86 ${
                    isRotated ? 'w-32 px-2 py-2' : 'w-44 sm:w-52 px-3 py-3.5'
                  }`}
                >
                  {/* Brand crest */}
                  <div className={`flex items-center gap-2 shrink-0 ${isRotated ? 'px-1 pb-1.5' : 'px-1.5 pb-3'}`}>
                    <span
                      className={`flex items-center justify-center rounded-md bg-gradient-to-br from-emerald-400 to-emerald-700 text-slate-950 shadow ${
                        isRotated ? 'h-6 w-6' : 'h-8 w-8'
                      }`}
                    >
                      <Shield className={isRotated ? 'h-3.5 w-3.5' : 'h-4 w-4'} strokeWidth={2.5} />
                    </span>
                    <div className="min-w-0 leading-none">
                      <div className={`font-pixel italic tracking-[0.06em] text-white ${isRotated ? 'text-xs' : 'text-base'}`}>
                        PixGol
                      </div>
                      <div className="text-[8px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                        Arena 2D
                      </div>
                    </div>
                  </div>

                  {/* Stacked vertical console navigation */}
                  <nav className="flex flex-1 min-h-0 flex-col justify-center gap-0.5">
                    {navItems.map((item) => {
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            sound.click();
                            setActiveTab(item.id);
                          }}
                          className={`group flex w-full items-center justify-between gap-2 rounded-lg text-left transition-colors ${
                            isRotated ? 'px-2 py-[5px] text-[10.5px]' : 'px-2.5 py-[7px] text-xs sm:text-[13px]'
                          } ${
                            isActive
                              ? 'bg-white font-bold text-slate-950 shadow-[0_6px_20px_rgba(255,255,255,0.18)]'
                              : 'font-semibold text-white/72 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={isActive ? 'text-slate-950' : 'text-white/55 group-hover:text-emerald-300'}>
                              {item.icon}
                            </span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          {item.id === 'multiplayer' && !isActive && (
                            <span className={`font-mono-num shrink-0 text-[9px] ${wsConnected ? 'text-emerald-300' : 'text-amber-300'}`}>
                              {wsConnected ? onlineCount : '--'}
                            </span>
                          )}
                          {item.id === 'missions' && unclaimedMissions > 0 && (
                            <span className="shrink-0 rounded-full bg-amber-300 px-1.5 text-[8.5px] font-bold text-slate-950 leading-tight">
                              {unclaimedMissions}
                            </span>
                          )}
                          {isActive && <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-950" />}
                        </button>
                      );
                    })}
                  </nav>

                  {/* Rail footer: real Internet ping + quick utility icons */}
                  <div className="shrink-0 border-t border-white/10 pt-2">
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setActiveTab('multiplayer');
                        }}
                        className={`flex items-center gap-1 rounded px-1 py-0.5 font-mono-num text-[9.5px] font-bold transition-colors hover:bg-white/10 ${
                          wsConnected ? 'text-emerald-300' : 'text-amber-300'
                        }`}
                        title={wsConnected ? `${onlineCount} online · ${pingMs ?? '--'}ms` : 'Reconectando...'}
                      >
                        <Wifi className="h-3 w-3" />
                        <span>{wsConnected ? (pingMs !== null ? `${pingMs}ms` : 'On') : 'Off'}</span>
                      </button>

                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={tryEnterNativeLandscape}
                          className="flex h-6 w-6 items-center justify-center rounded text-white/65 hover:bg-white/12 hover:text-white"
                          title="Tela cheia"
                          aria-label="Ativar tela cheia"
                        >
                          <Maximize2 className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sound.enabled = !sound.enabled;
                            setSoundOn(sound.enabled);
                          }}
                          className="flex h-6 w-6 items-center justify-center rounded text-white/65 hover:bg-white/12 hover:text-white"
                          aria-label="Alternar som"
                        >
                          {soundOn ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={handleLogout}
                          className="flex h-6 w-6 items-center justify-center rounded text-white/65 hover:bg-red-500/35 hover:text-white"
                          title="Trocar conta"
                          aria-label="Sair da conta"
                        >
                          <LogOut className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </aside>

                {/* RIGHT OPEN 2D PIXEL SHOWCASE STAGE (EA FC / FIFA Match Center) */}
                <div className={`flex flex-1 min-w-0 min-h-0 flex-col justify-between ${isRotated ? 'px-3 py-2' : 'px-5 py-3.5 sm:px-7 sm:py-4'}`}>
                  {/* Top Row: Quiet Stadium Tag (left) + Console Gamer Profile & Coins (right) */}
                  <div className="flex shrink-0 items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-300 drop-shadow">
                        <span>Kick-Off</span>
                        <span className="text-white/30">·</span>
                        <span className="text-white/85 truncate">{currentStadium.name}</span>
                      </div>
                      <div className="hidden sm:block text-[10.5px] text-white/65 drop-shadow">
                        {currentStadium.subtitle}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      <div className="flex items-center gap-2.5 text-[11px] font-mono-num">
                        <span className="flex items-center gap-1 font-bold text-amber-300 drop-shadow">
                          <Coins className="h-3.5 w-3.5" />
                          {progress.coins}
                        </span>
                        <span className="hidden sm:inline text-white/70 font-semibold">
                          Nv.{progress.level}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="hidden sm:block text-right leading-tight drop-shadow">
                          <div className="text-[11px] font-bold text-white">
                            {progress.guildTag ? `[${progress.guildTag}] ` : ''}
                            {progress.name}
                          </div>
                          <div className="font-mono-num text-[9.5px] text-emerald-300">
                            {progress.elo} pts · {winRate}% vit.
                          </div>
                          <div className="mt-1 ml-auto h-1 w-24 overflow-hidden rounded-full bg-white/15">
                            <div
                              className="h-full bg-emerald-400"
                              style={{
                                width: `${Math.min(100, Math.round((progress.xp / xpForLevel(progress.level)) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div className="relative shrink-0 scale-[0.72] origin-right -ml-4">
                          <LivePlayerBadge avatar={heroAvatar} compact={true} />
                          <div className="absolute -bottom-1 -right-1 rounded border border-emerald-400/75 bg-[#060a11] px-1.5 py-0.5 text-center leading-none">
                            <div className="font-pixel text-xs leading-none text-white tabular-nums">{playerOvr}</div>
                            <div className="text-[6px] font-bold text-emerald-300">GER</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Middle Hero Match Presentation over the pixel art stadium */}
                  <div className={`animate-soft-rise my-auto flex flex-col items-start justify-center ${isRotated ? 'gap-1.5' : 'gap-2.5 sm:gap-3'}`}>
                    {/* Team crests & giant italic matchup title */}
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <span
                        className={`inline-block rounded-sm border border-white/40 shadow ${isRotated ? 'h-4 w-4' : 'h-6 w-6'}`}
                        style={{ background: `linear-gradient(135deg, ${currentTeam.jerseyPrimary} 55%, ${currentTeam.jerseySecondary} 55%)` }}
                        aria-hidden="true"
                      />
                      <h1
                        className={`font-pixel italic font-extrabold leading-[0.9] tracking-[0.02em] text-white drop-shadow-[0_10px_28px_rgba(0,0,0,0.88)] ${
                          isRotated ? 'text-3xl' : 'text-5xl sm:text-6xl'
                        }`}
                      >
                        {currentTeam.name} <span className="text-emerald-300">×</span> {currentOpponent.name}
                      </h1>
                      <span
                        className={`inline-block rounded-sm border border-white/40 shadow ${isRotated ? 'h-4 w-4' : 'h-6 w-6'}`}
                        style={{ background: `linear-gradient(135deg, ${currentOpponent.jerseyPrimary} 55%, ${currentOpponent.jerseySecondary} 55%)` }}
                        aria-hidden="true"
                      />
                    </div>

                    {/* Primary EA FC Action Bar */}
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setLaunchConfig({
                            mode: 'quick',
                            difficulty: quickDifficulty,
                            opponentName: currentOpponent.name,
                            homeTeamId: currentTeam.id,
                            awayTeamId: currentOpponent.id,
                            stadiumId: currentStadium.id,
                            formation: progress.formation || 'balanced',
                          })
                        }
                        className={`flex items-center gap-2 whitespace-nowrap rounded-lg bg-emerald-400 px-5 font-pixel italic font-extrabold tracking-[0.05em] text-slate-950 shadow-[0_10px_28px_rgba(52,211,153,0.34)] transition-transform hover:scale-[1.02] hover:bg-emerald-300 active:scale-[0.98] ${
                          isRotated ? 'h-9 text-base px-4' : 'h-11 text-xl sm:px-7'
                        }`}
                      >
                        <Play className={isRotated ? 'h-3.5 w-3.5 fill-slate-950' : 'h-4 w-4 fill-slate-950'} />
                        Entrar em campo
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setActiveTab('multiplayer');
                          handleToggleMatchmaking();
                        }}
                        className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/25 bg-[#08101c]/82 px-3.5 font-bold text-white transition-colors hover:border-white/70 hover:bg-[#112036] ${
                          isRotated ? 'h-9 text-[11px]' : 'h-11 text-xs sm:text-sm'
                        }`}
                      >
                        <Zap className="h-3.5 w-3.5 text-amber-300" />
                        {inQueue ? 'Buscando...' : 'Buscar Online'}
                      </button>

                      {/* Difficulty toggle */}
                      <div className="flex items-center gap-0.5 rounded-lg bg-black/50 p-0.5">
                        {([
                          { id: 'easy', label: 'Fácil' },
                          { id: 'normal', label: 'Normal' },
                          { id: 'hard', label: 'Difícil' },
                        ] as const).map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => setQuickDifficulty(d.id)}
                            className={`whitespace-nowrap rounded-md font-semibold transition-colors ${
                              isRotated ? 'px-2 py-1 text-[9.5px]' : 'px-2.5 py-1.5 text-[10.5px]'
                            } ${
                              quickDifficulty === d.id
                                ? 'bg-white text-slate-950'
                                : 'text-white/55 hover:text-white'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Console Featured Mode Tiles + Inline Arena/Dança Strip */}
                  <div className="shrink-0 space-y-2">
                    <div className={`grid grid-cols-4 ${isRotated ? 'gap-1.5' : 'gap-2.5'}`}>
                      <button
                        type="button"
                        onClick={() =>
                          setLaunchConfig({
                            mode: 'quick',
                            difficulty: quickDifficulty,
                            opponentName: currentOpponent.name,
                            homeTeamId: currentTeam.id,
                            awayTeamId: currentOpponent.id,
                            stadiumId: currentStadium.id,
                            formation: progress.formation || 'balanced',
                          })
                        }
                        className={`flex flex-col justify-between rounded-xl border border-emerald-300/65 bg-gradient-to-br from-[#0e3226]/92 to-[#06110e]/92 text-left transition-transform hover:-translate-y-0.5 ${
                          isRotated ? 'h-14 p-2' : 'h-[72px] p-2.5 sm:p-3'
                        }`}
                      >
                        <Play className="h-3.5 w-3.5 text-emerald-300 fill-emerald-300" />
                        <div className="min-w-0">
                          <div className="font-pixel text-xs sm:text-sm leading-none text-white truncate">
                            Amistoso
                          </div>
                          <div className="text-[9px] text-emerald-200/80 truncate">
                            {currentTeam.shortName} × {currentOpponent.shortName}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setActiveTab('multiplayer');
                        }}
                        className={`flex flex-col justify-between rounded-xl border border-white/15 bg-gradient-to-br from-[#0d2238]/92 to-[#060f19]/92 text-left transition-all hover:-translate-y-0.5 hover:border-white/70 ${
                          isRotated ? 'h-14 p-2' : 'h-[72px] p-2.5 sm:p-3'
                        }`}
                      >
                        <Wifi className="h-3.5 w-3.5 text-sky-300" />
                        <div className="min-w-0">
                          <div className="font-pixel text-xs sm:text-sm leading-none text-white truncate">
                            Online + Voz
                          </div>
                          <div className="text-[9px] font-mono-num text-sky-200/80 truncate">
                            {wsConnected ? `${onlineCount} online` : 'Entrar direto'}
                          </div>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          sound.click();
                          setActiveTab('tournament');
                        }}
                        className={`flex flex-col justify-between rounded-xl border border-white/15 bg-gradient-to-br from-[#2d220c]/92 to-[#100c05]/92 text-left transition-all hover:-translate-y-0.5 hover:border-white/70 ${
                          isRotated ? 'h-14 p-2' : 'h-[72px] p-2.5 sm:p-3'
                        }`}
                      >
                        <Trophy className="h-3.5 w-3.5 text-amber-300" />
                        <div className="min-w-0">
                          <div className="font-pixel text-xs sm:text-sm leading-none text-white truncate">
                            Copa Semanal
                          </div>
                          <div className="text-[9px] text-amber-200/80 truncate">
                            Mata-mata
                          </div>
                        </div>
                      </button>

                      <div
                        className={`flex flex-col justify-between rounded-xl border border-white/15 bg-gradient-to-br from-[#172233]/92 to-[#070b12]/92 text-left ${
                          isRotated ? 'h-14 p-1.5' : 'h-[72px] p-2 sm:p-2.5'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <Target className="h-3 w-3 text-emerald-300 shrink-0" />
                          <span className="font-mono-num text-[8.5px] text-amber-300/90">
                            {progress.stats.trainingHighScore}
                          </span>
                        </div>
                        <div>
                          <div className="font-pixel text-[11px] sm:text-xs leading-none text-white mb-1">
                            Treino
                          </div>
                          <div className="grid grid-cols-3 gap-0.5">
                            <button
                              type="button"
                              onClick={() => setLaunchConfig({ mode: 'training', drill: 'targets', homeTeamId: currentTeam.id, stadiumId: currentStadium.id })}
                              className="rounded bg-white/12 py-0.5 text-[8px] font-bold text-white hover:bg-amber-300 hover:text-slate-950"
                            >
                              Alvo
                            </button>
                            <button
                              type="button"
                              onClick={() => setLaunchConfig({ mode: 'training', drill: 'cones', homeTeamId: currentTeam.id, stadiumId: currentStadium.id })}
                              className="rounded bg-white/12 py-0.5 text-[8px] font-bold text-white hover:bg-emerald-400 hover:text-slate-950"
                            >
                              Cone
                            </button>
                            <button
                              type="button"
                              onClick={() => setLaunchConfig({ mode: 'training', drill: 'practice', homeTeamId: currentTeam.id, stadiumId: currentStadium.id })}
                              className="rounded bg-white/12 py-0.5 text-[8px] font-bold text-white hover:bg-sky-400 hover:text-slate-950"
                            >
                              1v1
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Slim Arena & Goal Dance inline control strip */}
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-white/10 pt-1.5">
                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] text-white/45 mr-0.5">
                          Arena
                        </span>
                        {STADIUMS_CATALOG.map((st) => {
                          const shortName =
                            st.id === 'noturna' ? 'Noturna'
                              : st.id === 'sol' ? 'Sol'
                                : st.id === 'chuva' ? 'Chuva'
                                  : st.id === 'fechada' ? 'Coberta'
                                    : st.name;
                          return (
                            <button
                              key={st.id}
                              type="button"
                              onClick={() => {
                                sound.click();
                                updateProgress((prev) => ({ ...prev, selectedStadiumId: st.id }));
                              }}
                              className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                                currentStadium.id === st.id
                                  ? 'bg-white text-slate-950'
                                  : 'text-white/60 hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              {shortName}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                        <span className="shrink-0 text-[9px] font-bold uppercase tracking-[0.14em] text-white/45 mr-0.5">
                          Dança
                        </span>
                        {GOAL_DANCES.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              sound.click();
                              handleSelectDance(d.id);
                              showToast(`Dança de gol: ${d.label}!`);
                            }}
                            className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                              selectedDance === d.id
                                ? 'bg-emerald-400 text-slate-950'
                                : 'text-white/60 hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {d.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

        {activeTab === 'lobby' && (
          <SquadStadiumLobby
            playerName={progress.name}
            playerAvatar={progress.avatar}
            selectedTeamId={currentTeam.id}
            selectedStadiumId={currentStadium.id}
            formation={progress.formation || 'balanced'}
            squadNumbers={progress.squadNumbers || [1, 4, 8, 10]}
            opponentTeamId={opponentTeamId}
            onSelectTeam={(id) => {
              updateProgress((prev) => ({ ...prev, selectedTeamId: id }));
              showToast(`Time selecionado: ${getTeamById(id).name}`);
            }}
            onSelectOpponent={(id) => {
              setOpponentTeamId(id);
              showToast(`Adversário: ${getTeamById(id).name}`);
            }}
            onSelectStadium={(id: StadiumId) => {
              updateProgress((prev) => ({ ...prev, selectedStadiumId: id }));
              showToast(`Estádio: ${getStadiumById(id).name}`);
            }}
            onSelectFormation={(formation: FormationId) => {
              updateProgress((prev) => ({ ...prev, formation }));
            }}
            onUpdateSquadNumbers={(squadNumbers) => {
              updateProgress((prev) => ({ ...prev, squadNumbers }));
            }}
            onOpenHudEditor={() => {
              setDraftHud(progress.hudConfig || DEFAULT_HUD_CONFIG);
              setHudEditorOpen(true);
            }}
            onKickOff={() =>
              setLaunchConfig({
                mode: 'quick',
                difficulty: quickDifficulty,
                opponentName: currentOpponent.name,
                homeTeamId: currentTeam.id,
                awayTeamId: currentOpponent.id,
                stadiumId: currentStadium.id,
                formation: progress.formation || 'balanced',
              })
            }
          />
        )}

        {activeTab === 'multiplayer' && (
          <div className="flex h-full min-h-0 flex-col gap-2">
            {!wsConnected && connStatus === 'connecting' && (
              <div className="flex shrink-0 items-center gap-2 rounded-xl border border-sky-400/35 bg-sky-950/70 px-3 py-2 text-[11px] font-semibold text-sky-100">
                <span className="h-2 w-2 animate-pulse rounded-full bg-sky-300" />
                Conectando ao servidor... pode levar um pouquinho na primeira vez.
              </div>
            )}
            {!wsConnected && connStatus === 'failed' && (
              <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-red-400/40 bg-red-950/70 px-3 py-2 text-[11px] font-semibold text-red-100">
                <span>Não consegui conectar ao servidor agora. Confira sua internet e tente de novo.</span>
                <button
                  type="button"
                  onClick={() => {
                    sound.click();
                    setConnStatus('connecting');
                    setConnSeed((v) => v + 1);
                  }}
                  className="shrink-0 rounded-lg bg-red-400 px-3 py-1.5 text-[11px] font-bold text-slate-950 hover:bg-red-300"
                >
                  Tentar de novo
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1">
          <MultiplayerHub
            ws={wsRef.current}
            connected={wsConnected}
            myId={myClientId}
            pingMs={pingMs}
            onlineCount={onlineCount}
            inQueue={inQueue}
            queueSize={queueSize}
            queueStartedAt={queueStartedAt}
            onToggleQueue={handleToggleMatchmaking}
            rooms={publicRooms}
            activeRoom={activeRoom}
            roomChat={roomChat}
            friends={progress.friends || []}
            friendStatuses={friendStatuses}
            stadiumId={roomStadiumId}
            onChangeStadium={(id) => {
              setRoomStadiumId(id);
              roomStadiumIdRef.current = id;
              wsRef.current?.send(JSON.stringify({ type: 'room:set_stadium', stadiumId: id }));
            }}
            onCreateRoom={(roomName) => {
              wsRef.current?.send(
                JSON.stringify({
                  type: 'room:create',
                  name: progress.name,
                  roomName,
                  avatar: progress.avatar,
                })
              );
            }}
            onJoinRoom={(code) => {
              wsRef.current?.send(
                JSON.stringify({
                  type: 'room:join',
                  code,
                  name: progress.name,
                  avatar: progress.avatar,
                })
              );
            }}
            onLeaveRoom={() => {
              wsRef.current?.send(JSON.stringify({ type: 'room:leave' }));
            }}
            onSwitchTeam={() => {
              wsRef.current?.send(JSON.stringify({ type: 'room:switch_team' }));
            }}
            onToggleReady={(ready) => {
              wsRef.current?.send(JSON.stringify({ type: 'room:ready', ready }));
            }}
            onStartRoom={() => {
              wsRef.current?.send(JSON.stringify({ type: 'room:start' }));
            }}
            onSendRoomChat={(text) => {
              wsRef.current?.send(JSON.stringify({ type: 'room:chat', text }));
            }}
            onAddFriend={handleAddFriend}
            onRemoveFriend={handleRemoveFriend}
            onInviteFriend={handleInviteFriend}
            onToast={showToast}
          />
            </div>
          </div>
        )}

        {activeTab === 'tournament' && (
          <TournamentView
            progress={progress}
            onPlayRound={(matchId, round, opponentName) => {
              setLaunchConfig({
                mode: 'tournament',
                matchId,
                round,
                opponentName,
                homeTeamId: currentTeam.id,
                awayTeamId: currentOpponent.id,
                stadiumId: currentStadium.id,
                formation: progress.formation || 'balanced',
                difficulty: round === 'quarter' ? 'easy' : round === 'semi' ? 'normal' : 'hard',
              });
            }}
            onClaimChampionReward={() => {
              sound.reward();
              updateProgress((prev) =>
                applyXpGain(
                  {
                    ...prev,
                    coins: prev.coins + 1000,
                    tournament: { ...prev.tournament, rewardClaimed: true },
                  },
                  500
                )
              );
              showToast('Premiação da Copa Pixel resgatada: +1.000 moedas e +500 XP!');
            }}
            onRestartCup={() => {
              updateProgress((prev) => ({
                ...prev,
                tournament: { ...createWeeklyTournament(`${prev.name} FC`), weekKey: getWeekKey() },
              }));
              showToast('Nova chave da Copa Pixel criada!');
            }}
            onToast={showToast}
          />
        )}

        {activeTab === 'ranking' && (
          <LeaderboardView
            entries={displayLeaderboard}
            selfName={progress.name}
            friends={progress.friends || []}
            onAddFriend={handleAddFriend}
          />
        )}

        {activeTab === 'guilds' && (
          <GuildsView
            guilds={guilds}
            progress={progress}
            guildChat={guildChat}
            onJoinGuild={(g) => {
              sound.reward();
              updateProgress((prev) => ({
                ...prev,
                guildId: g.id,
                guildName: g.name,
                guildTag: g.tag,
              }));
              showToast(`Você entrou na guilda [${g.tag}] ${g.name}!`);
            }}
            onCreateGuild={async (name, tag, color, description) => {
              try {
                const res = await fetch(apiUrl('/api/guilds'), {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ name, tag, color, description, leaderName: progress.name }),
                });
                if (res.ok) {
                  const data = await res.json();
                  const g: GuildInfo = data.guild;
                  setGuilds((prev) => [g, ...prev]);
                  updateProgress((prev) => ({
                    ...prev,
                    guildId: g.id,
                    guildName: g.name,
                    guildTag: g.tag,
                  }));
                  sound.reward();
                  showToast(`Guilda [${g.tag}] ${g.name} criada!`);
                } else {
                  const err = await res.json();
                  showToast(err.error || 'Erro ao criar guilda.');
                }
              } catch {
                showToast('Sem conexão para criar guilda agora.');
              }
            }}
            onLeaveGuild={() => {
              updateProgress((prev) => ({
                ...prev,
                guildId: null,
                guildName: null,
                guildTag: null,
              }));
              showToast('Você saiu da guilda.');
            }}
            onSendGuildChat={(text) => {
              wsRef.current?.send(
                JSON.stringify({
                  type: 'guild:chat',
                  guildId: progress.guildId,
                  senderName: progress.name,
                  text,
                })
              );
            }}
          />
        )}

        {activeTab === 'missions' && (
          <MissionsAchievementsView
            progress={progress}
            onClaimMission={(id) => {
              sound.reward();
              updateProgress((prev) => {
                const target = prev.missions.find((m) => m.id === id);
                if (!target || target.claimed) return prev;
                return applyXpGain(
                  {
                    ...prev,
                    coins: prev.coins + target.rewardCoins,
                    missionsDate: getTodayKey(),
                    missions: prev.missions.map((m) => (m.id === id ? { ...m, claimed: true } : m)),
                  },
                  target.rewardXp
                );
              });
              showToast('Recompensa da missão coletada!');
            }}
            onClaimAchievement={(id, coins, xp) => {
              sound.reward();
              updateProgress((prev) => {
                if (prev.claimedAchievements.includes(id)) return prev;
                return applyXpGain(
                  {
                    ...prev,
                    coins: prev.coins + coins,
                    claimedAchievements: [...prev.claimedAchievements, id],
                  },
                  xp
                );
              });
              showToast(`Conquista resgatada: +${coins} moedas!`);
            }}
          />
        )}

        {activeTab === 'avatar' && (
          <AvatarEditor
            avatar={progress.avatar}
            coins={progress.coins}
            unlockedAccessories={progress.unlockedAccessories}
            onSaveAvatar={(newAvatar: PlayerAvatar) => {
              updateProgress((prev) => ({
                ...prev,
                avatar: newAvatar,
                stats: { ...prev.stats, avatarCustomized: prev.stats.avatarCustomized + 1 },
                missions: prev.missions.map((m) =>
                  m.type === 'avatar' ? { ...m, progress: Math.min(m.target, m.progress + 1) } : m
                ),
              }));
              showToast('Avatar pixel art salvo!');
            }}
            onBuyAccessory={(accId: Accessory, cost: number) => {
              sound.reward();
              updateProgress((prev) => {
                if (prev.coins < cost || prev.unlockedAccessories.includes(accId)) return prev;
                return {
                  ...prev,
                  coins: prev.coins - cost,
                  unlockedAccessories: [...prev.unlockedAccessories, accId],
                  avatar: { ...prev.avatar, accessory: accId },
                };
              });
              showToast('Acessório desbloqueado e equipado!');
            }}
          />
        )}

        {activeTab === 'replays' && (
          <ReplayViewer
            replays={progress.replays}
            playerName={progress.name}
            playerAvatar={progress.avatar}
            guildTag={progress.guildTag}
            onDeleteReplay={(id) => {
              updateProgress((prev) => ({
                ...prev,
                replays: prev.replays.filter((r) => r.id !== id),
              }));
              showToast('Replay removido.');
            }}
            onToast={showToast}
          />
        )}
      </main>

      {/* Permanent Landscape Mode: all tabs sit cleanly in the top header bar */}

      {/* Standalone Free Fire HUD Editor Overlay from Lobby (already inside LandscapeFrame!) */}
      {hudEditorOpen && (
        <div className={`${isRotated ? 'absolute inset-0' : 'fixed inset-0'} z-50 bg-[#08150e]/95`}>
          <FFControls
            hudConfig={draftHud}
            editMode
            rotated90={isRotated}
            onChangeHud={(next) => setDraftHud(next)}
            onExitEdit={() => {
              updateProgress((prev) => ({ ...prev, hudConfig: draftHud }));
              setHudEditorOpen(false);
              showToast('HUD personalizado salvo!');
            }}
            onMove={() => {}}
            onShootStart={() => {}}
            onShootRelease={() => {}}
            onPass={() => {}}
            onTackle={() => {}}
            onSprintChange={() => {}}
            onSpecial={() => {}}
            stamina={100}
            special={100}
            charge={0}
            hasBall
          />
        </div>
      )}

      {/* Friend Room Invite Notification */}
      {pendingInvite && (
        <div className={`${isRotated ? 'absolute' : 'fixed'} right-3 top-12 z-50 flex items-center gap-2 rounded-xl border border-amber-300/70 bg-[#0d1f16]/96 px-3 py-2 text-[11px] shadow-2xl animate-stamp-pop`}>
          <div className="min-w-0">
            <div className="font-bold text-amber-300 truncate">{pendingInvite.fromName} convidou você!</div>
            <div className="text-[10px] text-emerald-100/80 truncate">
              Sala {pendingInvite.roomName} ({pendingInvite.roomCode})
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              wsRef.current?.send(
                JSON.stringify({
                  type: 'room:join',
                  code: pendingInvite.roomCode,
                  name: progress.name,
                  avatar: progress.avatar,
                })
              );
              setPendingInvite(null);
              setActiveTab('multiplayer');
            }}
            className="h-7 shrink-0 rounded-lg bg-emerald-500 px-2.5 text-[10px] font-bold text-slate-950 hover:bg-emerald-400"
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => setPendingInvite(null)}
            className="h-7 shrink-0 rounded-lg border border-white/15 px-2 text-[10px] text-slate-300 hover:bg-white/10"
          >
            Agora não
          </button>
        </div>
      )}

      {/* Toast Notification */}
      {toast && (
        <div className={`${isRotated ? 'absolute' : 'fixed'} left-1/2 top-16 z-50 -translate-x-1/2 rounded-lg border border-amber-300/60 bg-[#0d1f16]/95 px-4 py-2.5 text-xs font-semibold text-amber-200 shadow-2xl animate-stamp-pop whitespace-nowrap max-w-[92%] truncate`}>
          {toast}
        </div>
      )}
    </div>
      )}
    </LandscapeFrame>
  );
}
