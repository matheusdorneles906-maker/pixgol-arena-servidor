import React, { useEffect, useRef, useState } from 'react';
import { Move, Play, Star } from 'lucide-react';
import {
  FIELD_H,
  FIELD_W,
  FORMATIONS_META,
  STADIUMS_CATALOG,
  TEAMS_CATALOG,
  applyTeamKitToAvatar,
  getStadiumById,
  getTeamById,
} from '../data/gameCatalog.ts';
import { drawStadiumField, drawTopDownPlayer } from '../lib/pixelSprites.ts';
import { sound } from '../lib/sound.ts';
import type { FormationId, PlayerAvatar, StadiumId, TeamKitDef } from '../types/game.ts';

interface SquadStadiumLobbyProps {
  playerName: string;
  playerAvatar: PlayerAvatar;
  selectedTeamId: string;
  selectedStadiumId: StadiumId;
  formation: FormationId;
  squadNumbers: number[];
  opponentTeamId: string;
  onSelectTeam: (id: string) => void;
  onSelectOpponent: (id: string) => void;
  onSelectStadium: (id: StadiumId) => void;
  onSelectFormation: (f: FormationId) => void;
  onUpdateSquadNumbers: (nums: number[]) => void;
  onOpenHudEditor: () => void;
  onKickOff: () => void;
}

const TeamCrest: React.FC<{ team: TeamKitDef; size?: 'sm' | 'md' }> = ({ team, size = 'md' }) => {
  const cls = size === 'sm' ? 'h-7 w-7 text-[8px]' : 'h-10 w-10 text-[10px]';
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-white/30 font-pixel text-white shadow ${cls}`}
      style={{
        background: `linear-gradient(135deg, ${team.flagColors[0]} 33%, ${team.flagColors[1]} 33% 66%, ${team.flagColors[2]} 66%)`,
      }}
    >
      <span className="rounded bg-black/55 px-0.5 leading-none">{team.shortName}</span>
    </div>
  );
};

export const SquadStadiumLobby: React.FC<SquadStadiumLobbyProps> = ({
  playerName,
  playerAvatar,
  selectedTeamId,
  selectedStadiumId,
  formation,
  squadNumbers,
  opponentTeamId,
  onSelectTeam,
  onSelectOpponent,
  onSelectStadium,
  onSelectFormation,
  onUpdateSquadNumbers,
  onOpenHudEditor,
  onKickOff,
}) => {
  const [teamFilter, setTeamFilter] = useState<'all' | 'country' | 'club'>('all');
  const [pickSide, setPickSide] = useState<'home' | 'away'>('home');
  const pitchRef = useRef<HTMLCanvasElement>(null);

  const homeTeam = getTeamById(selectedTeamId);
  const awayTeam = getTeamById(opponentTeamId);
  const stadium = getStadiumById(selectedStadiumId);
  const formationData = FORMATIONS_META[formation];

  // Live animated miniature pitch preview with real stadium weather & team kits!
  useEffect(() => {
    let raf = 0;
    const render = (now: number) => {
      const c = pitchRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        if (ctx) {
          const t = now / 1000;
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          drawStadiumField(ctx, t, stadium.id);

          // Draw HOME squad in chosen formation & chosen kit
          formationData.homeSlots.forEach((slot, idx) => {
            const isGk = idx === 0;
            const num = squadNumbers[idx] ?? (isGk ? 1 : idx * 3 + 4);
            const kit = isGk
              ? applyTeamKitToAvatar(
                  { ...playerAvatar, hairStyle: 'buzz' },
                  { ...homeTeam, jerseyPrimary: homeTeam.gkPrimary, jerseySecondary: homeTeam.gkSecondary, jerseyPattern: 'solid' },
                  num
                )
              : applyTeamKitToAvatar(
                  idx === 3 ? playerAvatar : { ...playerAvatar, skin: idx === 1 ? '#8d5524' : '#e6b18a', hairStyle: idx === 1 ? 'afro' : 'short' },
                  homeTeam,
                  num
                );
            drawTopDownPlayer(ctx, slot.x, slot.y, 0, kit, 18, t, {
              isControlled: idx === 3,
              isGk,
              label: idx === 3 ? playerName : slot.role,
              teamRingColor: '#facc15',
            });
          });

          // Draw AWAY squad mirrored on the right side
          const awaySlots = [
            { role: 'GOL', x: FIELD_W - 54, y: 250 },
            { role: 'ZAG', x: FIELD_W - 190, y: 185 },
            { role: 'MEI', x: FIELD_W - 250, y: 315 },
            { role: 'ATA', x: FIELD_W - 310, y: 250 },
          ];
          awaySlots.forEach((slot, idx) => {
            const isGk = idx === 0;
            const kit = isGk
              ? applyTeamKitToAvatar(
                  { ...playerAvatar, skin: '#e6b18a', hairStyle: 'short' },
                  { ...awayTeam, jerseyPrimary: awayTeam.gkPrimary, jerseySecondary: awayTeam.gkSecondary, jerseyPattern: 'solid' },
                  1
                )
              : applyTeamKitToAvatar(
                  { ...playerAvatar, skin: idx === 2 ? '#8d5524' : '#d99e73', hairStyle: 'spiky', accessory: 'none' },
                  awayTeam,
                  idx === 3 ? 9 : idx * 3 + 2
                );
            drawTopDownPlayer(ctx, slot.x, slot.y, Math.PI, kit, 16, t, {
              isGk,
              label: idx === 3 ? awayTeam.shortName : slot.role,
            });
          });
        }
      }
      raf = requestAnimationFrame(render);
    };
    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [stadium.id, formationData, homeTeam, awayTeam, playerAvatar, playerName, squadNumbers]);

  const filteredTeams = TEAMS_CATALOG.filter((t) => teamFilter === 'all' || t.category === teamFilter);

  return (
    <div className="flex h-full min-h-0 flex-col gap-1.5">
      {/* Compact Matchup Header & Quick Actions */}
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-white/15 bg-[#091510]/90 px-3 py-1.5 backdrop-blur-md shadow-lg">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <TeamCrest team={homeTeam} size="sm" />
            <div className="min-w-0">
              <div className="text-[8.5px] font-semibold text-emerald-300 leading-none">Casa</div>
              <div className="font-pixel text-sm leading-tight text-white truncate max-w-[100px]">{homeTeam.name}</div>
            </div>
          </div>
          <span className="font-pixel text-sm text-amber-300">VS</span>
          <div className="flex items-center gap-1.5">
            <TeamCrest team={awayTeam} size="sm" />
            <div className="min-w-0">
              <div className="text-[8.5px] font-semibold text-sky-300 leading-none">Rival</div>
              <div className="font-pixel text-sm leading-tight text-white truncate max-w-[100px]">{awayTeam.name}</div>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenHudEditor}
            className="flex h-8 items-center gap-1 rounded-lg border border-white/20 bg-black/35 px-2.5 text-[10px] font-semibold hover:bg-white/10"
          >
            <Move className="h-3.5 w-3.5 text-amber-300" />
            HUD
          </button>
          <button
            type="button"
            onClick={onKickOff}
            className="pixel-btn flex h-8 items-center gap-1.5 rounded-lg bg-emerald-500 px-3 font-pixel text-[10px] text-slate-950 hover:bg-emerald-400"
          >
            <Play className="h-3.5 w-3.5" />
            Jogar
          </button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 grid-cols-12 gap-2">
        {/* Left: Live Formation & Stadium Preview */}
        <div className="col-span-6 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2">
          <div className="flex shrink-0 items-center justify-between gap-1.5">
            <div className="min-w-0">
              <h2 className="font-pixel text-[10px] text-amber-300 truncate">{stadium.name}</h2>
            </div>
            <div className="flex shrink-0 gap-0.5 rounded-md bg-black/40 p-0.5">
              {(Object.keys(FORMATIONS_META) as FormationId[]).map((fid) => (
                <button
                  key={fid}
                  type="button"
                  onClick={() => {
                    sound.click();
                    onSelectFormation(fid);
                  }}
                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                    formation === fid ? 'bg-emerald-500 text-slate-950' : 'text-emerald-100/75 hover:text-white'
                  }`}
                >
                  {FORMATIONS_META[fid].label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center rounded-lg border border-emerald-400/40 bg-black/40 overflow-hidden">
            <canvas
              ref={pitchRef}
              width={FIELD_W}
              height={FIELD_H}
              className="h-full w-full object-contain"
            />
          </div>

          {/* Compact shirt number row */}
          <div className="grid shrink-0 grid-cols-4 gap-1">
            {formationData.homeSlots.map((slot, idx) => (
              <div key={idx} className="flex items-center justify-between rounded border border-white/10 bg-black/35 px-1.5 py-1 text-[9.5px]">
                <span className="font-bold text-amber-300">{slot.role}</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={squadNumbers[idx] ?? (idx === 0 ? 1 : idx * 3 + 4)}
                  onChange={(e) => {
                    const next = [...squadNumbers];
                    next[idx] = Math.max(1, Math.min(99, Number(e.target.value) || 1));
                    onUpdateSquadNumbers(next);
                  }}
                  className="font-mono-num w-8 rounded border border-white/15 bg-black/50 px-0.5 text-center text-[10px] font-bold text-white"
                  aria-label={`Número ${slot.role}`}
                />
              </div>
            ))}
          </div>

          {/* Compact stadium strip */}
          <div className="grid shrink-0 grid-cols-4 gap-1">
            {STADIUMS_CATALOG.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => {
                  sound.click();
                  onSelectStadium(st.id);
                }}
                className={`rounded border px-1 py-1 text-center text-[9px] font-bold truncate transition-colors ${
                  selectedStadiumId === st.id
                    ? 'border-amber-300 bg-emerald-800/80 text-amber-200'
                    : 'border-white/10 bg-black/30 text-emerald-100/80 hover:border-white/25'
                }`}
              >
                {st.name}
              </button>
            ))}
          </div>
        </div>

        {/* Right: Countries & Clubs 2-Column Grid */}
        <div className="col-span-6 flex min-h-0 flex-col gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2">
          <div className="flex shrink-0 items-center justify-between gap-1.5">
            <h2 className="font-pixel text-[10px] text-white">Times & Países</h2>
            <div className="flex rounded-md bg-black/45 p-0.5 text-[9.5px]">
              <button
                type="button"
                onClick={() => setPickSide('home')}
                className={`rounded px-2 py-0.5 font-bold ${
                  pickSide === 'home' ? 'bg-emerald-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Casa
              </button>
              <button
                type="button"
                onClick={() => setPickSide('away')}
                className={`rounded px-2 py-0.5 font-bold ${
                  pickSide === 'away' ? 'bg-sky-500 text-slate-950' : 'text-slate-300'
                }`}
              >
                Rival
              </button>
            </div>
          </div>

          <div className="flex shrink-0 gap-1">
            {([
              { id: 'all', label: 'Todos' },
              { id: 'country', label: 'Países' },
              { id: 'club', label: 'Clubes' },
            ] as const).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTeamFilter(f.id)}
                className={`flex-1 rounded py-1 text-[9.5px] font-bold ${
                  teamFilter === f.id ? 'bg-amber-400 text-slate-950' : 'bg-black/35 text-emerald-100/80 hover:bg-black/55'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="no-scrollbar grid min-h-0 flex-1 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5">
            {filteredTeams.map((team) => {
              const isSelected = pickSide === 'home' ? selectedTeamId === team.id : opponentTeamId === team.id;
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => {
                    sound.click();
                    if (pickSide === 'home') onSelectTeam(team.id);
                    else onSelectOpponent(team.id);
                  }}
                  className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 text-left transition-colors ${
                    isSelected
                      ? pickSide === 'home'
                        ? 'border-emerald-400 bg-emerald-900/55'
                        : 'border-sky-400 bg-sky-950/60'
                      : 'border-white/10 bg-black/30 hover:border-white/25'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <TeamCrest team={team} size="sm" />
                    <div className="min-w-0">
                      <div className="font-bold text-[10px] text-white leading-tight truncate">{team.name}</div>
                      <div className="flex items-center gap-0.5 text-amber-300 mt-0.5">
                        {Array.from({ length: team.rating }).map((_, i) => (
                          <Star key={i} className="h-2 w-2 fill-amber-300" />
                        ))}
                      </div>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
