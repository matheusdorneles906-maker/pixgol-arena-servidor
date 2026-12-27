import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  Flame,
  Mic,
  MicOff,
  Palette,
  Play,
  Plus,
  Send,
  Share2,
  Shield,
  Star,
  Swords,
  Target,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Video,
  Wifi,
  Zap,
} from 'lucide-react';
import { ACHIEVEMENTS, STADIUMS_CATALOG } from '../data/gameCatalog.ts';
import { VoiceChatBar } from './VoiceChatBar.tsx';
import trophyCupImg from '../assets/images/pixel_trophy_cup_1798065103770.jpg';
import type {
  ChatMessage,
  FriendRecord,
  GuildInfo,
  LeaderboardEntry,
  PublicRoomSummary,
  RoomMemberInfo,
  SavedProgress,
  StadiumId,
} from '../types/game.ts';

const TROPHY_IMG = trophyCupImg;

export interface FriendStatusInfo {
  name: string;
  online: boolean;
  roomCode: string | null;
}

// ---------------- MULTIPLAYER HUB ----------------
interface MultiplayerHubProps {
  ws: WebSocket | null;
  connected: boolean;
  myId: string;
  pingMs: number | null;
  onlineCount: number;
  inQueue?: boolean;
  queueSize?: number;
  queueStartedAt?: number | null;
  onToggleQueue?: () => void;
  rooms: PublicRoomSummary[];
  activeRoom: { code: string; name: string; status: 'lobby' | 'playing' | 'ended'; members: RoomMemberInfo[] } | null;
  roomChat: ChatMessage[];
  friends: FriendRecord[];
  friendStatuses: Record<string, FriendStatusInfo>;
  stadiumId?: StadiumId;
  onChangeStadium?: (id: StadiumId) => void;
  onCreateRoom: (roomName: string) => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onSwitchTeam: () => void;
  onToggleReady: (ready: boolean) => void;
  onStartRoom: () => void;
  onSendRoomChat: (text: string) => void;
  onAddFriend: (name: string, meta?: { tag?: string | null; elo?: number }) => void;
  onRemoveFriend: (id: string) => void;
  onInviteFriend: (friendName: string) => void;
  onToast: (msg: string) => void;
}

export const MultiplayerHub: React.FC<MultiplayerHubProps> = ({
  ws,
  connected,
  myId,
  pingMs,
  onlineCount,
  inQueue = false,
  queueSize = 0,
  queueStartedAt = null,
  onToggleQueue,
  rooms,
  activeRoom,
  roomChat,
  friends,
  friendStatuses,
  stadiumId = 'noturna',
  onChangeStadium,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSwitchTeam,
  onToggleReady,
  onStartRoom,
  onSendRoomChat,
  onAddFriend,
  onRemoveFriend,
  onInviteFriend,
  onToast,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [roomName, setRoomName] = useState('');
  const [chatText, setChatText] = useState('');
  const [friendNameInput, setFriendNameInput] = useState('');
  const [waitSeconds, setWaitSeconds] = useState(0);

  useEffect(() => {
    if (!inQueue || !queueStartedAt) {
      setWaitSeconds(0);
      return;
    }
    const update = () => setWaitSeconds(Math.max(0, Math.floor((Date.now() - queueStartedAt) / 1000)));
    update();
    const timer = setInterval(update, 500);
    return () => clearInterval(timer);
  }, [inQueue, queueStartedAt]);

  const meMember = activeRoom?.members.find((m) => m.id === myId);
  const isHost = meMember?.isHost ?? false;
  const isReady = meMember?.ready ?? false;

  const isAlreadyFriend = (name: string) =>
    friends.some((f) => f.name.trim().toLowerCase() === name.trim().toLowerCase());

  // Convite só pelo código da sala: nenhum endereço aparece no jogo
  // (privacidade). O amigo abre o Online e digita o código.
  const copyInvite = async (code: string) => {
    const text = `Bora jogar PixGol Arena online com voz! Abre a tela Online do jogo e entra com o código da sala: ${code}`;
    try {
      await navigator.clipboard.writeText(text);
      onToast(`Código da sala ${code} copiado!`);
    } catch {
      onToast(`Código da sala: ${code}`);
    }
  };

  const shareInvite = async (code: string) => {
    const nav = navigator as Navigator & { share?: (data: { title?: string; text?: string; url?: string }) => Promise<void> };
    if (nav.share) {
      try {
        await nav.share({
          title: 'PixGol Arena Online',
          text: `Bora jogar PixGol Arena online com voz! Abre a tela Online do jogo e entra com o código da sala: ${code}`,
        });
        return;
      } catch {
        // User cancelled or unsupported — fall through to copy
      }
    }
    await copyInvite(code);
  };

  if (activeRoom) {
    return (
      <div className="grid h-full min-h-0 grid-cols-12 gap-2">
        <div className="col-span-7 flex min-h-0 flex-col justify-between gap-1.5 rounded-xl border border-emerald-400/35 bg-[#102419] p-2">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[9.5px] font-semibold text-amber-300 leading-tight">
                <span>Sala Online · {connected ? 'Ativa' : 'Reconectando...'}</span>
                {pingMs !== null && (
                  <span className={`rounded px-1 font-mono-num text-[8.5px] ${pingMs < 90 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                    {pingMs}ms
                  </span>
                )}
              </div>
              <h2 className="font-pixel text-xs text-white truncate">{activeRoom.name}</h2>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => copyInvite(activeRoom.code)}
                className="flex h-7 items-center gap-1 rounded-md bg-amber-400 px-2 font-mono-num text-[10px] font-bold text-slate-950 hover:bg-amber-300"
                title="Copiar código da sala"
              >
                <Copy className="h-3 w-3" />
                {activeRoom.code}
              </button>
              <button
                type="button"
                onClick={() => shareInvite(activeRoom.code)}
                className="flex h-7 w-7 items-center justify-center rounded-md bg-sky-500 text-slate-950 hover:bg-sky-400"
                title="Compartilhar código da sala"
                aria-label="Compartilhar código da sala"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onLeaveRoom}
                className="h-7 rounded-md border border-white/20 px-2 text-[10px] font-semibold hover:bg-white/10"
              >
                Sair
              </button>
            </div>
          </div>

          <div className="grid min-h-0 flex-1 grid-cols-2 gap-1.5 overflow-hidden">
            {(['home', 'away'] as const).map((team) => {
              const list = activeRoom.members.filter((m) => m.team === team);
              return (
                <div key={team} className="flex flex-col rounded-lg border border-white/10 bg-black/30 p-1.5 overflow-hidden">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-bold shrink-0">
                    <span className={team === 'home' ? 'text-emerald-300' : 'text-sky-300'}>
                      {team === 'home' ? 'Time Verde' : 'Time Azul'}
                    </span>
                    <span className="font-mono-num text-white/60">{list.length}/2</span>
                  </div>
                  {list.length === 0 ? (
                    <p className="text-[10px] text-slate-400 leading-tight">Vaga aberta (ou Bot)</p>
                  ) : (
                    <ul className="space-y-1 overflow-y-auto no-scrollbar">
                      {list.map((m) => {
                        const isSelf = m.id === myId;
                        const added = isAlreadyFriend(m.name);
                        return (
                          <li key={m.id} className="flex items-center justify-between gap-1 rounded bg-white/5 px-1.5 py-1 text-[10px]">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${m.ready ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                              <span className="font-semibold truncate">
                                {m.name} {m.isHost ? '★' : ''}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              {m.muted ? (
                                <MicOff className="h-3 w-3 text-slate-400" />
                              ) : (
                                <Mic className="h-3 w-3 text-emerald-300" />
                              )}
                              {!isSelf && (
                                <button
                                  type="button"
                                  disabled={added}
                                  onClick={() => onAddFriend(m.name)}
                                  className={`flex h-5 items-center gap-0.5 rounded px-1 text-[8.5px] font-bold transition-colors ${
                                    added
                                      ? 'bg-emerald-500/20 text-emerald-300'
                                      : 'bg-sky-500/80 text-slate-950 hover:bg-sky-400'
                                  }`}
                                  title={added ? 'Já é amigo' : `Adicionar ${m.name} como amigo`}
                                >
                                  {added ? <Check className="h-2.5 w-2.5" /> : <UserPlus className="h-2.5 w-2.5" />}
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>

          <VoiceChatBar
            ws={ws}
            roomCode={activeRoom.code}
            myId={myId}
            members={activeRoom.members}
            onToast={onToast}
          />

          <div className="flex items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1 shrink-0">
            <span className="text-[9.5px] font-bold text-emerald-200 shrink-0">Arena:</span>
            <div className="flex flex-wrap justify-end gap-1">
              {STADIUMS_CATALOG.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onChangeStadium?.(st.id)}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                    stadiumId === st.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-white/10 text-emerald-100/80 hover:bg-white/20 disabled:opacity-50'
                  }`}
                >
                  {st.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onSwitchTeam}
              className="h-7 rounded-lg border border-white/20 px-2 text-[10px] font-semibold hover:bg-white/10 shrink-0"
            >
              Trocar time
            </button>
            {isHost ? (
              <button
                type="button"
                onClick={onStartRoom}
                className="pixel-btn flex h-7 flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3 font-pixel text-[10px] text-slate-950 hover:bg-emerald-400"
              >
                <Play className="h-3 w-3" />
                Iniciar partida
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onToggleReady(!isReady)}
                className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-lg px-3 text-[10px] font-bold transition-colors ${
                  isReady
                    ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                    : 'border border-amber-300/60 bg-amber-400/20 text-amber-200 hover:bg-amber-400/35'
                }`}
              >
                <Check className="h-3 w-3" />
                {isReady ? 'Pronto!' : 'Marcar pronto'}
              </button>
            )}
          </div>
        </div>

        {/* Right: Real-time Room Chat + Quick Invite Friends */}
        <div className="col-span-5 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2">
          <div className="flex items-center justify-between shrink-0">
            <h3 className="text-[11px] font-bold text-emerald-200">Chat da sala</h3>
            {friends.length > 0 && (
              <span className="text-[9px] text-amber-300">{friends.filter((f) => friendStatuses[f.name.toLowerCase()]?.online).length} amigos online</span>
            )}
          </div>
          {friends.length > 0 && (
            <div className="no-scrollbar flex shrink-0 gap-1 overflow-x-auto pb-0.5">
              {friends.slice(0, 6).map((f) => {
                const st = friendStatuses[f.name.toLowerCase()];
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onInviteFriend(f.name)}
                    className={`flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 text-[9px] font-semibold transition-colors ${
                      st?.online
                        ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500 hover:text-slate-950'
                        : 'border-white/10 bg-black/30 text-slate-400'
                    }`}
                    title={`Convidar ${f.name}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${st?.online ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                    <span className="max-w-[70px] truncate">{f.name}</span>
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex-1 min-h-0 space-y-1 overflow-y-auto no-scrollbar rounded-lg bg-black/35 p-2 text-[10px]">
            {roomChat.length === 0 ? (
              <p className="text-slate-400">Combine o time ou ligue o microfone com seus amigos.</p>
            ) : (
              roomChat.map((c) => (
                <div key={c.id} className="leading-snug">
                  <span className="font-bold text-amber-300">{c.senderName}: </span>
                  <span className="text-slate-100">{c.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatText.trim()) return;
              onSendRoomChat(chatText.trim());
              setChatText('');
            }}
            className="flex gap-1.5 shrink-0"
          >
            <input
              type="text"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="Mensagem..."
              className="h-7 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-2 text-[10.5px] text-white placeholder:text-slate-400 focus:border-amber-300 focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              aria-label="Enviar mensagem"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-2">
      {/* Real Online Matchmaking Quick Strip */}
      <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-gradient-to-r from-[#0d281a] via-[#0e211b] to-[#0a1d28] px-3 py-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-[11px] font-bold text-white">
            <Zap className="h-3.5 w-3.5 text-amber-300 shrink-0" />
            <span className="truncate">
              {inQueue ? `Buscando adversário online (${waitSeconds}s)` : 'Partida rápida pela internet'}
            </span>
            <span className="hidden sm:inline font-mono-num text-[9.5px] text-emerald-300">
              · {onlineCount} online{queueSize > 0 ? ` · ${queueSize} na fila` : ''}
            </span>
          </div>
          <p className="text-[9.5px] text-emerald-100/75 truncate">
            {inQueue
              ? 'Assim que outro jogador entrar na fila, a partida começa automaticamente com chat e voz.'
              : 'Pareamento automático em tempo real, com chat, voz e código de sala para convidar amigos.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleQueue}
          disabled={!connected}
          className={`pixel-btn shrink-0 whitespace-nowrap rounded-lg px-3.5 text-[11px] font-bold transition-colors disabled:opacity-50 ${
            inQueue
              ? 'h-8 bg-red-500 text-white hover:bg-red-400'
              : 'h-8 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 hover:from-amber-200 hover:to-amber-400'
          }`}
        >
          {!connected ? 'Reconectando...' : inQueue ? 'Cancelar' : 'Buscar adversário'}
        </button>
      </div>

      <div className="grid shrink-0 grid-cols-2 gap-2">
        {/* Create Room */}
        <div className="flex flex-col justify-between gap-1.5 rounded-xl border border-emerald-400/25 bg-[#102419] p-2">
          <div>
            <div className="flex items-center justify-between gap-1">
              <h3 className="font-pixel text-[11px] text-amber-300 leading-tight">Criar sala com voz</h3>
              <span className="flex items-center gap-1 rounded bg-black/40 px-1.5 py-0.5 font-mono-num text-[9px] text-emerald-300">
                <Wifi className="h-2.5 w-2.5" />
                {onlineCount} online
              </span>
            </div>
            <p className="mt-0.5 text-[9.5px] text-emerald-100/75 leading-tight">
              Código de 5 letras, áudio WebRTC e placar ao vivo.
            </p>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Nome (ex: Pelada)"
              maxLength={32}
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/45 px-2 text-xs text-white placeholder:text-slate-400 focus:border-amber-300 focus:outline-none"
            />
            <button
              type="button"
              disabled={!connected}
              onClick={() => onCreateRoom(roomName)}
              className="pixel-btn flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Criar
            </button>
          </div>
        </div>

        {/* Join by Code */}
        <div className="flex flex-col justify-between gap-1.5 rounded-xl border border-sky-400/25 bg-[#102419] p-2">
          <div>
            <div className="flex items-center justify-between gap-1">
              <h3 className="font-pixel text-[11px] text-sky-300 leading-tight">Entrar com código</h3>
              {pingMs !== null && (
                <span className={`font-mono-num text-[9px] font-bold ${pingMs < 90 ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {pingMs}ms
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[9.5px] text-emerald-100/75 leading-tight">
              Digite o código para entrar direto no lobby e conversar.
            </p>
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="EX: GOL42"
              maxLength={6}
              className="font-mono-num h-8 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/45 px-2 text-xs font-bold tracking-widest text-amber-300 uppercase placeholder:text-slate-400 focus:border-amber-300 focus:outline-none"
            />
            <button
              type="button"
              disabled={!connected}
              onClick={() => {
                if (joinCode.trim().length >= 4) onJoinRoom(joinCode.trim());
              }}
              className="pixel-btn h-8 shrink-0 rounded-lg bg-sky-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              Entrar
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Half: Side-by-Side Open Rooms & Friends List */}
      <div className="grid min-h-0 flex-1 grid-cols-12 gap-2">
        {/* Live Public Rooms */}
        <div className="col-span-6 flex min-h-0 flex-col rounded-xl border border-white/10 bg-[#102419] p-2">
          <div className="mb-1 flex shrink-0 items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold text-white">Salas abertas</h3>
            <span className="text-[9.5px] font-semibold text-emerald-300">
              {connected ? `${rooms.length} ativas` : 'Conectando...'}
            </span>
          </div>
          {rooms.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg bg-black/30 px-2 text-center text-[10px] text-slate-400">
              Nenhuma sala aberta agora. Crie acima e chame seus amigos!
            </div>
          ) : (
            <div className="no-scrollbar flex-1 min-h-0 divide-y divide-white/10 overflow-y-auto">
              {rooms.map((r) => (
                <div key={r.code} className="flex items-center justify-between gap-1.5 py-1">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-white truncate">{r.name}</div>
                    <div className="text-[9.5px] text-emerald-100/70 truncate">
                      <span className="font-mono-num text-amber-300">{r.code}</span> · {r.playerCount}/{r.maxPlayers} ·{' '}
                      {r.status === 'playing' ? `Ao vivo ${r.scoreHome}x${r.scoreAway}` : 'Lobby'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJoinRoom(r.code)}
                    className="h-6 shrink-0 rounded bg-white/10 px-2 text-[10px] font-bold hover:bg-emerald-500 hover:text-slate-950 transition-colors"
                  >
                    Entrar
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Friends List Panel */}
        <div className="col-span-6 flex min-h-0 flex-col gap-1.5 rounded-xl border border-amber-300/25 bg-[#102419] p-2">
          <div className="flex shrink-0 items-center justify-between gap-1">
            <h3 className="flex items-center gap-1 text-[11px] font-bold text-amber-300">
              <Users className="h-3 w-3" />
              Meus Amigos ({friends.length})
            </h3>
            <span className="text-[9px] text-emerald-300">
              {friends.filter((f) => friendStatuses[f.name.toLowerCase()]?.online).length} online
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!friendNameInput.trim()) return;
              onAddFriend(friendNameInput.trim());
              setFriendNameInput('');
            }}
            className="flex shrink-0 gap-1"
          >
            <input
              type="text"
              value={friendNameInput}
              onChange={(e) => setFriendNameInput(e.target.value)}
              placeholder="Adicionar amigo pelo nick..."
              maxLength={22}
              className="h-7 min-w-0 flex-1 rounded-md border border-white/15 bg-black/45 px-2 text-[10.5px] text-white placeholder:text-slate-400 focus:border-amber-300 focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-7 shrink-0 items-center gap-1 rounded-md bg-amber-400 px-2 text-[10px] font-bold text-slate-950 hover:bg-amber-300"
            >
              <UserPlus className="h-3 w-3" />
              Add
            </button>
          </form>
          {friends.length === 0 ? (
            <div className="flex flex-1 items-center justify-center rounded-lg bg-black/30 px-2 text-center text-[10px] text-slate-400">
              Adicione amigos pelo nick ou no Ranking/Sala para jogar juntos!
            </div>
          ) : (
            <div className="no-scrollbar flex-1 min-h-0 divide-y divide-white/10 overflow-y-auto">
              {friends.map((f) => {
                const st = friendStatuses[f.name.toLowerCase()];
                return (
                  <div key={f.id} className="flex items-center justify-between gap-1.5 py-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          st?.roomCode ? 'bg-amber-400' : st?.online ? 'bg-emerald-400' : 'bg-slate-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-[10.5px] font-bold text-white">
                          {f.tag ? `[${f.tag}] ` : ''}{f.name}
                        </div>
                        <div className="text-[9px] text-emerald-100/70">
                          {st?.roomCode ? `Na sala ${st.roomCode}` : st?.online ? 'Online agora' : 'Offline'}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {st?.roomCode && (
                        <button
                          type="button"
                          onClick={() => onJoinRoom(st.roomCode!)}
                          className="h-6 rounded bg-emerald-500 px-2 text-[9.5px] font-bold text-slate-950 hover:bg-emerald-400"
                        >
                          Entrar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveFriend(f.id)}
                        className="flex h-6 w-6 items-center justify-center rounded bg-white/5 text-slate-400 hover:bg-red-500/25 hover:text-red-300"
                        aria-label={`Remover ${f.name}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------- WEEKLY TOURNAMENT ----------------
interface TournamentViewProps {
  progress: SavedProgress;
  onPlayRound: (matchId: string, round: 'quarter' | 'semi' | 'final', opponent: string) => void;
  onClaimChampionReward: () => void;
  onRestartCup: () => void;
  onToast: (msg: string) => void;
}

export const TournamentView: React.FC<TournamentViewProps> = ({
  progress,
  onPlayRound,
  onClaimChampionReward,
  onRestartCup,
  onToast,
}) => {
  const t = progress.tournament;
  const nextMatch = t.matches.find((m) => m.isPlayerMatch && m.round === t.currentRound && !m.winner);

  const shareCup = async () => {
    const txt = t.champion
      ? `Sou campeão da Copa Pixel Semanal (${t.weekKey}) no PixGol Arena!`
      : `Estou disputando a Copa Pixel Semanal no PixGol Arena!`;
    try {
      await navigator.clipboard.writeText(txt);
      onToast('Texto da copa copiado para compartilhar!');
    } catch {
      onToast(txt);
    }
  };

  const dayOfWeek = new Date().getDay();
  const daysLeft = 7 - dayOfWeek;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Compact Hero Banner */}
      <div className="flex shrink-0 items-center justify-between gap-3 rounded-xl border border-amber-300/35 bg-[#102419] p-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <img
            src={TROPHY_IMG}
            alt="Taça dourada da Copa Pixel"
            referrerPolicy="no-referrer"
            className="h-14 w-14 shrink-0 rounded-lg border border-amber-300/40 object-cover"
          />
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-amber-300">
              Torneio Semanal {t.weekKey} · Encerra em {daysLeft}d
            </div>
            <h2 className="font-pixel text-sm text-white leading-tight">Copa Pixel</h2>
            <p className="text-[10px] text-emerald-100/80 truncate">
              Prêmio: <strong className="text-amber-300">1.000 moedas</strong> + <strong className="text-amber-300">500 XP</strong> e taça!
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {t.champion && !t.rewardClaimed ? (
            <button
              type="button"
              onClick={onClaimChampionReward}
              className="pixel-btn h-9 rounded-lg bg-amber-400 px-3 text-xs font-bold text-slate-950 hover:bg-amber-300"
            >
              Resgatar prêmio
            </button>
          ) : nextMatch && !t.eliminated ? (
            <button
              type="button"
              onClick={() => onPlayRound(nextMatch.id, nextMatch.round, nextMatch.away)}
              className="pixel-btn flex h-9 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 text-xs font-bold text-slate-950 hover:bg-emerald-400"
            >
              <Play className="h-3.5 w-3.5" />
              {nextMatch.round === 'quarter' ? 'Quartas' : nextMatch.round === 'semi' ? 'Semifinal' : 'Final'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onRestartCup}
              className="pixel-btn h-9 rounded-lg bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400"
            >
              Nova chave
            </button>
          )}
          <button
            type="button"
            onClick={shareCup}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/20 hover:bg-white/10"
            title="Compartilhar"
            aria-label="Compartilhar copa"
          >
            <Share2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 3-Column Always-Side-by-Side Bracket */}
      <div className="grid min-h-0 flex-1 grid-cols-3 gap-2">
        {(['quarter', 'semi', 'final'] as const).map((round) => {
          const list = t.matches.filter((m) => m.round === round);
          return (
            <div key={round} className="flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2">
              <h3 className="shrink-0 text-[10px] font-bold text-amber-300 uppercase">
                {round === 'quarter' ? 'Quartas' : round === 'semi' ? 'Semifinais' : 'Grande Final'}
              </h3>
              <div className="no-scrollbar flex flex-1 min-h-0 flex-col justify-center gap-1.5 overflow-y-auto">
                {list.map((m) => (
                  <div
                    key={m.id}
                    className={`rounded-lg border px-2 py-1 text-[10px] space-y-0.5 ${
                      m.isPlayerMatch
                        ? 'border-emerald-400/50 bg-emerald-950/50'
                        : 'border-white/10 bg-black/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className={`truncate ${m.winner === m.home ? 'font-bold text-amber-300' : 'text-white'}`}>{m.home}</span>
                      <span className="font-mono-num text-emerald-200 shrink-0">{m.homeScore ?? '-'}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className={`truncate ${m.winner === m.away ? 'font-bold text-amber-300' : 'text-slate-300'}`}>{m.away}</span>
                      <span className="font-mono-num text-emerald-200 shrink-0">{m.awayScore ?? '-'}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------------- LEADERBOARD ----------------
interface LeaderboardViewProps {
  entries: LeaderboardEntry[];
  selfName: string;
  friends: FriendRecord[];
  onAddFriend: (name: string, meta?: { tag?: string | null; elo?: number }) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({ entries, selfName, friends, onAddFriend }) => {
  const [sortBy, setSortBy] = useState<'elo' | 'goals' | 'wins'>('elo');
  const sorted = [...entries].sort((a, b) => b[sortBy] - a[sortBy]);
  const friendSet = new Set(friends.map((f) => f.name.trim().toLowerCase()));

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 rounded-xl border border-white/10 bg-[#102419] p-2.5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <div>
          <h2 className="font-pixel text-xs text-amber-300 leading-tight">Classificação Global</h2>
          <p className="text-[10px] text-emerald-100/70">Atualizada após cada partida</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-black/40 p-0.5">
          {([
            { id: 'elo', label: 'Pontos' },
            { id: 'goals', label: 'Gols' },
            { id: 'wins', label: 'Vitórias' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSortBy(tab.id)}
              className={`h-7 rounded px-2.5 text-[10px] font-bold ${
                sortBy === tab.id ? 'bg-emerald-500 text-slate-950' : 'text-emerald-100/75 hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-[#102419] border-b border-white/10 text-[10px] text-emerald-200/75">
            <tr>
              <th className="py-1 pr-2">#</th>
              <th className="py-1 pr-2">Jogador</th>
              <th className="py-1 pr-2 text-right">Nv.</th>
              <th className="py-1 pr-2 text-right">Vit.</th>
              <th className="py-1 pr-2 text-right">Gols</th>
              <th className="py-1 pr-2 text-right">Pts</th>
              <th className="py-1 text-right">Amigo</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {sorted.map((row, idx) => {
              const isMe = row.isSelf || row.name === selfName;
              const isFriend = friendSet.has(row.name.trim().toLowerCase());
              return (
                <tr key={row.id} className={isMe ? 'bg-emerald-500/15 font-bold text-amber-200' : 'text-slate-100'}>
                  <td className="py-1 pr-2 font-mono-num text-[10px]">{idx + 1}</td>
                  <td className="py-1 pr-2 truncate">
                    {row.guildTag && <span className="mr-1 text-[10px] text-emerald-300">[{row.guildTag}]</span>}
                    {row.name}
                  </td>
                  <td className="py-1 pr-2 text-right font-mono-num text-[10px]">{row.level}</td>
                  <td className="py-1 pr-2 text-right font-mono-num text-[10px]">{row.wins}</td>
                  <td className="py-1 pr-2 text-right font-mono-num text-[10px]">{row.goals}</td>
                  <td className="py-1 pr-2 text-right font-mono-num text-[11px] text-amber-300">{row.elo}</td>
                  <td className="py-1 text-right">
                    {isMe ? (
                      <span className="text-[9px] text-emerald-300">Você</span>
                    ) : isFriend ? (
                      <span className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-300">
                        <Check className="h-2.5 w-2.5" /> Amigo
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddFriend(row.name, { tag: row.guildTag, elo: row.elo })}
                        className="inline-flex items-center gap-0.5 rounded bg-sky-500/85 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 hover:bg-sky-400"
                      >
                        <UserPlus className="h-2.5 w-2.5" /> Add
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------------- GUILDS ----------------
interface GuildsViewProps {
  guilds: GuildInfo[];
  progress: SavedProgress;
  guildChat: ChatMessage[];
  onJoinGuild: (guild: GuildInfo) => void;
  onCreateGuild: (name: string, tag: string, color: string, desc: string) => void;
  onLeaveGuild: () => void;
  onSendGuildChat: (text: string) => void;
}

export const GuildsView: React.FC<GuildsViewProps> = ({
  guilds,
  progress,
  guildChat,
  onJoinGuild,
  onCreateGuild,
  onLeaveGuild,
  onSendGuildChat,
}) => {
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [desc, setDesc] = useState('');
  const [color, setColor] = useState('#16a34a');
  const [msg, setMsg] = useState('');

  const myGuild = guilds.find((g) => g.id === progress.guildId) ?? null;

  useEffect(() => {
    // Keep view reactive
  }, [progress.guildId]);

  if (myGuild) {
    return (
      <div className="grid h-full min-h-0 grid-cols-12 gap-2.5">
        <div className="col-span-5 flex min-h-0 flex-col justify-between gap-2 rounded-xl border border-emerald-400/35 bg-[#102419] p-2.5">
          <div className="space-y-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[10px] font-semibold text-amber-300">
                  Sua guilda · Nv.{myGuild.level}
                </div>
                <h2 className="font-pixel text-xs text-white truncate">
                  [{myGuild.tag}] {myGuild.name}
                </h2>
              </div>
              <div className="h-8 w-8 shrink-0 rounded-lg border-2 border-white/30" style={{ backgroundColor: myGuild.color }} />
            </div>
            <p className="text-[10px] text-emerald-100/80 line-clamp-2">{myGuild.description}</p>
            <div className="text-[10px] text-emerald-200 font-mono-num">
              {myGuild.points} pts · {myGuild.memberCount} membros
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar border-t border-white/10 pt-1.5 space-y-1">
            <h3 className="text-[10px] font-bold text-emerald-200">Elenco</h3>
            {myGuild.members.map((m, i) => (
              <div key={i} className="flex items-center justify-between text-[10px]">
                <span className="text-white font-semibold truncate">{m.name}</span>
                <span className="text-emerald-200/75 shrink-0">{m.goals} gols</span>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={onLeaveGuild}
            className="h-8 shrink-0 w-full rounded-lg border border-red-400/35 px-3 text-[11px] font-semibold text-red-200 hover:bg-red-500/15"
          >
            Sair da guilda
          </button>
        </div>

        {/* Real-time Guild Chat */}
        <div className="col-span-7 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2.5">
          <h3 className="font-pixel text-xs text-amber-300 shrink-0">Chat da guilda ao vivo</h3>
          <div className="no-scrollbar min-h-0 flex-1 space-y-1 overflow-y-auto rounded-lg bg-black/35 p-2 text-[11px]">
            {guildChat.length === 0 ? (
              <p className="text-slate-400">Comece a conversa com os parceiros do clube!</p>
            ) : (
              guildChat.map((c) => (
                <div key={c.id} className="leading-snug">
                  <span className="font-bold text-amber-300">{c.senderName}: </span>
                  <span className="text-white">{c.text}</span>
                </div>
              ))
            )}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!msg.trim()) return;
              onSendGuildChat(msg.trim());
              setMsg('');
            }}
            className="flex shrink-0 gap-1.5"
          >
            <input
              type="text"
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              placeholder="Escreva para sua guilda..."
              className="h-8 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-2.5 text-xs text-white focus:border-amber-300 focus:outline-none"
            />
            <button
              type="submit"
              className="flex h-8 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              aria-label="Enviar mensagem para guilda"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-2.5">
      <div className="col-span-7 flex min-h-0 flex-col gap-1.5">
        <h2 className="shrink-0 font-pixel text-xs text-amber-300">Guildas abertas</h2>
        <div className="no-scrollbar flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-0.5">
          {guilds.map((g) => (
            <div key={g.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#102419] p-2">
              <div className="flex min-w-0 items-center gap-2">
                <div
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/25 font-pixel text-[9px] text-white"
                  style={{ backgroundColor: g.color }}
                >
                  {g.tag}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{g.name}</div>
                  <div className="text-[10px] font-mono-num text-amber-300 truncate">
                    Nv.{g.level} · {g.points} pts · {g.memberCount} memb.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onJoinGuild(g)}
                className="pixel-btn h-7 shrink-0 rounded-lg bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                Entrar
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Create Guild */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim().length < 3 || tag.trim().length < 2) return;
          onCreateGuild(name.trim(), tag.trim().toUpperCase(), color, desc.trim());
          setName('');
          setTag('');
          setDesc('');
        }}
        className="col-span-5 flex min-h-0 flex-col justify-between gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2.5"
      >
        <h3 className="font-pixel text-xs text-sky-300 shrink-0">Fundar nova guilda</h3>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nome da guilda"
          maxLength={28}
          required
          className="h-8 w-full rounded-lg border border-white/15 bg-black/40 px-2.5 text-xs text-white focus:border-amber-300 focus:outline-none"
        />
        <div className="flex gap-1.5">
          <input
            type="text"
            value={tag}
            onChange={(e) => setTag(e.target.value.toUpperCase())}
            placeholder="TAG (3)"
            maxLength={4}
            required
            className="font-mono-num h-8 flex-1 min-w-0 rounded-lg border border-white/15 bg-black/40 px-2.5 text-xs font-bold text-amber-300 uppercase focus:border-amber-300 focus:outline-none"
          />
          <input
            type="color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-8 w-11 shrink-0 cursor-pointer rounded-lg border border-white/15 bg-black/40 p-0.5"
            aria-label="Cor da guilda"
          />
        </div>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="Descrição curta..."
          maxLength={120}
          rows={2}
          className="min-h-0 flex-1 w-full resize-none rounded-lg border border-white/15 bg-black/40 p-2 text-[11px] text-white focus:border-amber-300 focus:outline-none"
        />
        <button
          type="submit"
          className="pixel-btn h-8 shrink-0 w-full rounded-lg bg-sky-500 px-3 text-xs font-bold text-slate-950 hover:bg-sky-400"
        >
          Criar guilda
        </button>
      </form>
    </div>
  );
};

// ---------------- MISSIONS & ACHIEVEMENTS ----------------
interface MissionsAchievementsProps {
  progress: SavedProgress;
  onClaimMission: (id: string) => void;
  onClaimAchievement: (id: string, coins: number, xp: number) => void;
}

const AchIcon = ({ name }: { name: string }) => {
  const cls = 'h-5 w-5 text-amber-300';
  switch (name) {
    case 'flame': return <Flame className={cls} />;
    case 'target': return <Target className={cls} />;
    case 'shield': return <Shield className={cls} />;
    case 'users': return <Users className={cls} />;
    case 'palette': return <Palette className={cls} />;
    case 'star': return <Star className={cls} />;
    case 'zap': return <Zap className={cls} />;
    case 'crown': return <Crown className={cls} />;
    case 'video': return <Video className={cls} />;
    case 'award': return <Award className={cls} />;
    case 'swords': return <Swords className={cls} />;
    default: return <Trophy className={cls} />;
  }
};

export const MissionsAchievementsView: React.FC<MissionsAchievementsProps> = ({
  progress,
  onClaimMission,
  onClaimAchievement,
}) => {
  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-2.5">
      {/* Daily Missions */}
      <section className="col-span-5 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2.5">
        <div className="shrink-0">
          <h2 className="font-pixel text-xs text-amber-300 leading-tight">Missões diárias</h2>
          <p className="text-[9.5px] text-emerald-100/70">Renovadas hoje ({progress.missionsDate})</p>
        </div>
        <div className="no-scrollbar flex-1 min-h-0 space-y-1.5 overflow-y-auto pr-0.5">
          {progress.missions.map((m) => {
            const done = m.progress >= m.target;
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            return (
              <div key={m.id} className="rounded-lg border border-white/10 bg-black/30 p-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-white text-[11px] truncate">{m.title}</div>
                    <div className="text-[9.5px] text-emerald-100/70 line-clamp-1">{m.description}</div>
                  </div>
                  <div className="shrink-0 text-right font-mono-num text-[9px]">
                    <div className="text-amber-300">+{m.rewardCoins}</div>
                    <div className="text-emerald-300">+{m.rewardXp}XP</div>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center gap-1.5">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full bg-emerald-400 transition-[width]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="font-mono-num text-[9.5px] text-amber-300 shrink-0">{m.progress}/{m.target}</span>
                  {m.claimed ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  ) : (
                    <button
                      type="button"
                      disabled={!done}
                      onClick={() => onClaimMission(m.id)}
                      className="h-6 shrink-0 rounded bg-amber-400 px-2 text-[9.5px] font-bold text-slate-950 hover:bg-amber-300 disabled:bg-white/10 disabled:text-white/40"
                    >
                      Coletar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Achievements */}
      <section className="col-span-7 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2.5">
        <div className="shrink-0 flex items-center justify-between gap-2">
          <h2 className="font-pixel text-xs text-white leading-tight">Conquistas</h2>
          <p className="text-[10px] font-mono-num text-emerald-200">
            {progress.claimedAchievements.length}/{ACHIEVEMENTS.length}
          </p>
        </div>
        <div className="no-scrollbar grid flex-1 min-h-0 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
          {ACHIEVEMENTS.map((ach) => {
            const { current, target } = ach.check(progress.stats, progress);
            const unlocked = current >= target;
            const claimed = progress.claimedAchievements.includes(ach.id);
            return (
              <div
                key={ach.id}
                className={`flex flex-col justify-between rounded-lg border p-2 ${
                  claimed
                    ? 'border-emerald-400/40 bg-emerald-950/40'
                    : unlocked
                      ? 'border-amber-300/60 bg-amber-500/10'
                      : 'border-white/10 bg-black/25'
                }`}
              >
                <div className="flex items-start gap-2">
                  <div className="rounded bg-black/40 p-1 shrink-0">
                    <AchIcon name={ach.icon} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-[10.5px] text-white leading-tight truncate">{ach.title}</div>
                    <p className="text-[9px] text-emerald-100/70 line-clamp-1">{ach.description}</p>
                  </div>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[9.5px]">
                  <span className="font-mono-num text-emerald-200">{current}/{target}</span>
                  {claimed ? (
                    <span className="font-semibold text-emerald-400">Ok</span>
                  ) : unlocked ? (
                    <button
                      type="button"
                      onClick={() => onClaimAchievement(ach.id, ach.rewardCoins, ach.rewardXp)}
                      className="rounded bg-amber-400 px-1.5 py-0.5 font-bold text-slate-950 hover:bg-amber-300"
                    >
                      +{ach.rewardCoins}
                    </button>
                  ) : (
                    <span className="font-mono-num text-amber-300/80">+{ach.rewardCoins}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
