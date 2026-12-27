import React, { useEffect, useRef, useState } from 'react';
import { Download, Pause, Play, Repeat, Trash2, Video, ZoomIn } from 'lucide-react';
import { FIELD_H, FIELD_W } from '../data/gameCatalog.ts';
import {
  drawPerspectiveStadiumField,
  drawProjectedBall,
  drawProjectedPlayer,
  generateShareCardDataUrl,
  projectPitchPoint,
  setPitchViewWidth,
} from '../lib/pixelSprites.ts';
import type { MatchReplay, PlayerAvatar } from '../types/game.ts';

interface ReplayViewerProps {
  replays: MatchReplay[];
  playerName: string;
  playerAvatar: PlayerAvatar;
  guildTag: string | null;
  onDeleteReplay: (id: string) => void;
  onToast: (msg: string) => void;
}

export const ReplayViewer: React.FC<ReplayViewerProps> = ({
  replays,
  playerName,
  playerAvatar,
  guildTag,
  onDeleteReplay,
  onToast,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(replays[0]?.id ?? null);
  const [playing, setPlaying] = useState(true);
  const [autoLoop, setAutoLoop] = useState(true);
  const [zoomBall, setZoomBall] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [frameIdx, setFrameIdx] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Keep selectedId valid if replays list changes or an item is deleted
  useEffect(() => {
    if (replays.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !replays.some((r) => r.id === selectedId)) {
      setSelectedId(replays[0].id);
    }
  }, [replays, selectedId]);

  const selected = replays.find((r) => r.id === selectedId) ?? replays[0] ?? null;

  useEffect(() => {
    setFrameIdx(0);
    setPlaying(true);
  }, [selected?.id]);

  // Smooth replay frame stepper
  useEffect(() => {
    if (!selected || !playing || selected.frames.length === 0) return;
    const ms = Math.max(20, Math.round(78 / speed));
    const timer = setInterval(() => {
      setFrameIdx((prev) => {
        if (prev + 1 >= selected.frames.length) {
          if (autoLoop) return 0;
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, ms);
    return () => clearInterval(timer);
  }, [selected, playing, speed, autoLoop]);

  // Draw crisp frame with true stadium theme, ball trail, and optional zoom camera
  useEffect(() => {
    if (!selected || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const safeIdx = Math.max(0, Math.min(frameIdx, selected.frames.length - 1));
    const rf = selected.frames[safeIdx];
    const t = safeIdx * 0.08;

    // Replay na mesma vista de dentro do campo da partida (800x500 fixo)
    setPitchViewWidth(FIELD_W);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, FIELD_W, FIELD_H);

    if (rf && zoomBall) {
      const z = 1.38;
      const focus = projectPitchPoint(rf.ballX, rf.ballY);
      const fx = Math.max(FIELD_W / (2 * z), Math.min(FIELD_W - FIELD_W / (2 * z), focus.x));
      const fy = Math.max(FIELD_H / (2 * z), Math.min(FIELD_H - FIELD_H / (2 * z), focus.y));
      ctx.translate(FIELD_W / 2, FIELD_H / 2);
      ctx.scale(z, z);
      ctx.translate(-fx, -fy);
    }

    const isGoalFrame = rf?.event === 'goal_home' || rf?.event === 'goal_away';
    const ripple = isGoalFrame
      ? { side: (rf?.event === 'goal_home' ? 'home' : 'away') as 'home' | 'away', amount: 1 }
      : { side: '' as '', amount: 0 };

    drawPerspectiveStadiumField(ctx, t, selected.stadiumId || 'maracana', ripple, isGoalFrame ? 1.5 : 0);

    if (rf) {
      // Build mini trail from previous frames
      const trail: Array<{ x: number; y: number }> = [];
      for (let k = Math.max(0, safeIdx - 6); k <= safeIdx; k++) {
        const pf = selected.frames[k];
        if (pf) trail.push({ x: pf.ballX, y: pf.ballY - pf.ballZ * 0.72 });
      }

      const sorted = [...rf.players].sort((a, b) => a.y - b.y);
      sorted.forEach((p) => {
        drawProjectedPlayer(ctx, p.x, p.y, p.facing, p.avatar, Math.hypot(p.vx, p.vy), t, {
          isGk: p.isGk,
          isSliding: (p.sliding || 0) > 0,
          kickAnim: p.kickAnim,
          label: p.isGk ? undefined : p.label,
        });
      });

      drawProjectedBall(ctx, rf.ballX, rf.ballY, rf.ballZ, safeIdx * 0.35, Boolean(rf.ballFlame), trail);
    }
    ctx.restore();

    // TV-broadcast replay HUD overlay
    ctx.fillStyle = 'rgba(5,12,9,0.78)';
    ctx.fillRect(14, 14, 166, 28);
    ctx.fillStyle = '#fde047';
    ctx.font = '800 14px "Barlow Condensed", sans-serif';
    ctx.fillText(`REPLAY ${speed}X`, 26, 33);

    if (rf) {
      ctx.fillStyle = 'rgba(5,12,9,0.78)';
      ctx.fillRect(FIELD_W - 122, 14, 108, 28);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 16px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`${rf.scoreHome}  –  ${rf.scoreAway}`, FIELD_W - 68, 33);
      ctx.textAlign = 'left';
    }
  }, [selected, frameIdx, speed, zoomBall]);

  if (replays.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#102419] p-6 text-center">
        <Video className="h-9 w-9 text-emerald-400/60" />
        <h3 className="mt-2 font-pixel text-sm text-white">Nenhum replay salvo ainda</h3>
        <p className="mt-1 max-w-md text-xs text-emerald-100/70">
          Jogue uma partida rápida, torneio, treino ou multiplayer: cada partida gera um replay automático completo aqui!
        </p>
      </div>
    );
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-2">
      {/* Replay List */}
      <div className="no-scrollbar col-span-4 min-h-0 space-y-1.5 overflow-y-auto pr-0.5">
        {replays.map((r) => (
          <div
            key={r.id}
            onClick={() => setSelectedId(r.id)}
            className={`cursor-pointer rounded-xl border p-2 transition-colors ${
              selected?.id === r.id
                ? 'border-amber-300 bg-emerald-900/55'
                : 'border-white/10 bg-[#102419] hover:border-white/25'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[9.5px] font-bold text-amber-300 uppercase">
                {r.mode === 'tournament'
                  ? 'Copa Pixel'
                  : r.mode === 'multiplayer'
                    ? 'Multiplayer'
                    : r.mode === 'training'
                      ? 'Treino'
                      : 'Amistoso'}
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteReplay(r.id);
                }}
                className="rounded p-0.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                aria-label="Excluir replay"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
            <div className="mt-0.5 font-pixel text-[10px] text-white tabular-nums truncate">
              {r.homeName} {r.scoreHome} x {r.scoreAway} {r.awayName}
            </div>
            <div className="mt-0.5 text-[9px] text-emerald-100/65">
              {r.goalTimes.length} gols · {r.frames.length} quadros
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Video-Style Replay Player */}
      {selected && (
        <div className="col-span-8 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2">
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="font-pixel text-[11px] text-amber-300 truncate">
                {selected.homeName} {selected.scoreHome} x {selected.scoreAway} {selected.awayName}
              </h3>
              <p className="text-[9px] text-emerald-100/70">
                Quadro {Math.min(frameIdx + 1, selected.frames.length)}/{selected.frames.length} · {selected.stadiumId || 'maracana'}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setZoomBall((z) => !z)}
                className={`flex h-7 items-center gap-1 rounded-md px-2 text-[10px] font-semibold ${
                  zoomBall ? 'bg-amber-400 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                <ZoomIn className="h-3 w-3" />
                Zoom
              </button>
              <button
                type="button"
                onClick={() => {
                  const url = generateShareCardDataUrl({
                    playerName,
                    title: 'Replay de Partida',
                    scoreText: `${selected.scoreHome} x ${selected.scoreAway}`,
                    subtitle: `${selected.homeName} vs ${selected.awayName}`,
                    avatar: playerAvatar,
                    guildTag,
                    statsLine: `${selected.goalTimes.length} gols no replay automático`,
                  });
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `pixgol-replay-${selected.id}.png`;
                  a.click();
                  onToast('Card do replay baixado!');
                }}
                className="flex h-7 items-center gap-1 rounded-md bg-sky-500 px-2 text-[10px] font-bold text-slate-950 hover:bg-sky-400"
              >
                <Download className="h-3 w-3" />
                Card
              </button>
            </div>
          </div>

          {/* Replay na vista de dentro do campo, igual à partida */}
          <div className="relative min-h-0 flex-1 rounded-lg border border-emerald-400/35 bg-black overflow-hidden">
            <canvas
              ref={canvasRef}
              width={FIELD_W}
              height={FIELD_H}
              className="absolute inset-0 h-full w-full object-contain"
            />
          </div>

          {/* Compact Scrubber with Goal Markers */}
          <div className="shrink-0 space-y-0.5">
            <div className="relative h-2 w-full">
              {selected.goalTimes.map((gt, idx) => {
                const target = selected.frames.findIndex((f) => f.t >= gt.t - 400);
                const pct =
                  selected.frames.length > 1 && target >= 0
                    ? (target / (selected.frames.length - 1)) * 100
                    : 50;
                return (
                  <button
                    key={idx}
                    type="button"
                    title={`Gol #${idx + 1} (${gt.scorer})`}
                    onClick={() => {
                      const jump = selected.frames.findIndex((f) => f.t >= gt.t - 2200);
                      setFrameIdx(Math.max(0, jump));
                      setPlaying(true);
                    }}
                    className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full border border-black bg-amber-400"
                    style={{ left: `${pct}%` }}
                  />
                );
              })}
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, selected.frames.length - 1)}
              value={Math.min(frameIdx, Math.max(0, selected.frames.length - 1))}
              onChange={(e) => setFrameIdx(Number(e.target.value))}
              className="block w-full accent-amber-400 h-2"
              aria-label="Linha do tempo do replay"
            />
          </div>

          {/* Compact Playback Controls */}
          <div className="flex shrink-0 items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (frameIdx >= selected.frames.length - 1) setFrameIdx(0);
                  setPlaying((p) => !p);
                }}
                className="flex h-7 items-center gap-1 rounded-md bg-amber-400 px-2.5 text-[10px] font-bold text-slate-950 hover:bg-amber-300"
              >
                {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                {playing ? 'Pausar' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => setAutoLoop((l) => !l)}
                className={`flex h-7 items-center gap-1 rounded-md px-2 text-[10px] font-semibold ${
                  autoLoop ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40' : 'bg-white/10 text-slate-300'
                }`}
              >
                <Repeat className="h-3 w-3" />
                Loop
              </button>
            </div>

            <div className="flex gap-0.5 rounded-md bg-black/45 p-0.5">
              {[0.25, 0.5, 1, 2].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSpeed(s)}
                  className={`h-6 rounded px-2 font-mono-num text-[10px] font-bold ${
                    speed === s ? 'bg-emerald-500 text-slate-950' : 'text-emerald-100/75 hover:text-white'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
