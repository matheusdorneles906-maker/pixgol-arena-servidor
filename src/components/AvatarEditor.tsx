import React, { useEffect, useRef, useState } from 'react';
import { Check, Lock, Save } from 'lucide-react';
import {
  ACCESSORY_LIST,
  HAIR_PALETTE,
  HAIR_STYLES,
  JERSEY_PALETTE,
  JERSEY_PATTERNS,
  SKIN_PALETTE,
} from '../data/gameCatalog.ts';
import { drawAvatarPortrait } from '../lib/pixelSprites.ts';
import { sound } from '../lib/sound.ts';
import type { Accessory, PlayerAvatar } from '../types/game.ts';

interface AvatarEditorProps {
  avatar: PlayerAvatar;
  coins: number;
  unlockedAccessories: Accessory[];
  onSaveAvatar: (avatar: PlayerAvatar) => void;
  onBuyAccessory: (id: Accessory, cost: number) => void;
}

export const AvatarEditor: React.FC<AvatarEditorProps> = ({
  avatar,
  coins,
  unlockedAccessories,
  onSaveAvatar,
  onBuyAccessory,
}) => {
  const [draft, setDraft] = useState<PlayerAvatar>(avatar);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setDraft(avatar);
  }, [avatar]);

  useEffect(() => {
    if (canvasRef.current) {
      drawAvatarPortrait(canvasRef.current, draft);
    }
  }, [draft]);

  const SwatchRow = ({
    label,
    colors,
    value,
    onChange,
  }: {
    label: string;
    colors: string[];
    value: string;
    onChange: (c: string) => void;
  }) => (
    <div>
      <div className="mb-1 text-[9.5px] font-semibold text-emerald-200 leading-none">{label}</div>
      <div className="flex flex-wrap gap-1">
        {colors.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              sound.click();
              onChange(c);
            }}
            className={`h-5 w-5 rounded border transition-transform active:scale-90 ${
              value === c ? 'border-amber-300 scale-110 ring-1 ring-amber-300' : 'border-white/25'
            }`}
            style={{ backgroundColor: c }}
            aria-label={`Cor ${c}`}
          />
        ))}
      </div>
    </div>
  );

  return (
    <div className="grid h-full min-h-0 grid-cols-12 gap-2">
      {/* Left: Compact Live Character Preview */}
      <div className="col-span-3 flex min-h-0 flex-col items-center justify-between rounded-xl border border-white/10 bg-[#102419] p-2">
        <div className="flex min-h-0 flex-1 w-full items-center justify-center">
          <canvas
            ref={canvasRef}
            width={240}
            height={240}
            className="max-h-full max-w-full aspect-square rounded-lg border-2 border-emerald-500/40 shadow-xl"
          />
        </div>
        <div className="mt-1.5 w-full space-y-1.5 text-center shrink-0">
          <div className="flex items-center justify-center gap-2">
            <span className="font-pixel text-[11px] text-amber-300">#{draft.number}</span>
            <input
              id="jersey-num"
              type="number"
              min={1}
              max={99}
              value={draft.number}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  number: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                })
              }
              className="font-mono-num h-6 w-11 rounded border border-white/15 bg-black/50 text-center text-[11px] font-bold text-amber-300 focus:border-amber-300 focus:outline-none"
              aria-label="Número da camisa"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              sound.reward();
              onSaveAvatar(draft);
            }}
            className="pixel-btn flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-emerald-500 px-2 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
          >
            <Save className="h-3.5 w-3.5" />
            Salvar
          </button>
        </div>
      </div>

      {/* Right: All Controls Compacted on One Screen */}
      <div className="col-span-9 flex min-h-0 flex-col justify-between gap-1.5 rounded-xl border border-white/10 bg-[#102419] p-2.5 overflow-y-auto no-scrollbar">
        <div className="grid grid-cols-3 gap-x-2.5 gap-y-1.5">
          <SwatchRow label="Pele" colors={SKIN_PALETTE} value={draft.skin} onChange={(skin) => setDraft({ ...draft, skin })} />
          <SwatchRow label="Cabelo" colors={HAIR_PALETTE} value={draft.hairColor} onChange={(hairColor) => setDraft({ ...draft, hairColor })} />
          <SwatchRow label="Camisa" colors={JERSEY_PALETTE} value={draft.jerseyPrimary} onChange={(jerseyPrimary) => setDraft({ ...draft, jerseyPrimary })} />
          <SwatchRow label="Listras" colors={JERSEY_PALETTE} value={draft.jerseySecondary} onChange={(jerseySecondary) => setDraft({ ...draft, jerseySecondary })} />
          <SwatchRow label="Calção" colors={JERSEY_PALETTE} value={draft.shortsColor} onChange={(shortsColor) => setDraft({ ...draft, shortsColor })} />
          <SwatchRow label="Chuteira" colors={JERSEY_PALETTE} value={draft.bootsColor} onChange={(bootsColor) => setDraft({ ...draft, bootsColor })} />
        </div>

        {/* Hair style + Jersey Pattern */}
        <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-1.5">
          <div>
            <div className="mb-1 text-[9.5px] font-semibold text-emerald-200 leading-none">Estilo de cabelo</div>
            <div className="flex flex-wrap gap-1">
              {HAIR_STYLES.map((hs) => (
                <button
                  key={hs.id}
                  type="button"
                  onClick={() => {
                    sound.click();
                    setDraft({ ...draft, hairStyle: hs.id });
                  }}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    draft.hairStyle === hs.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-black/35 text-emerald-100 hover:bg-black/55'
                  }`}
                >
                  {hs.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 text-[9.5px] font-semibold text-emerald-200 leading-none">Uniforme</div>
            <div className="flex flex-wrap gap-1">
              {JERSEY_PATTERNS.map((pat) => (
                <button
                  key={pat.id}
                  type="button"
                  onClick={() => {
                    sound.click();
                    setDraft({ ...draft, jerseyPattern: pat.id });
                  }}
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    draft.jerseyPattern === pat.id
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-black/35 text-emerald-100 hover:bg-black/55'
                  }`}
                >
                  {pat.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Unlockable accessories */}
        <div className="border-t border-white/10 pt-1.5">
          <div className="mb-1 flex items-center justify-between text-[9.5px]">
            <span className="font-semibold text-emerald-200">Acessórios</span>
            <span className="font-mono-num text-amber-300">{coins} moedas</span>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ACCESSORY_LIST.map((acc) => {
              const unlocked = unlockedAccessories.includes(acc.id);
              const equipped = draft.accessory === acc.id;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => {
                    if (unlocked) {
                      sound.click();
                      setDraft({ ...draft, accessory: acc.id });
                    } else if (coins >= acc.cost) {
                      onBuyAccessory(acc.id, acc.cost);
                      setDraft({ ...draft, accessory: acc.id });
                    }
                  }}
                  disabled={!unlocked && coins < acc.cost}
                  className={`flex h-7 items-center justify-between rounded-md border px-2 text-[10px] font-semibold transition-colors ${
                    equipped
                      ? 'border-amber-300 bg-amber-400/20 text-amber-200'
                      : unlocked
                        ? 'border-white/10 bg-black/30 text-white hover:bg-black/50'
                        : 'border-white/10 bg-black/20 text-slate-400 disabled:opacity-50'
                  }`}
                >
                  <span className="truncate">{acc.label}</span>
                  {equipped ? (
                    <Check className="h-3 w-3 shrink-0 text-amber-300" />
                  ) : unlocked ? (
                    <span className="text-[9px] text-emerald-300 shrink-0">Usar</span>
                  ) : (
                    <span className="flex items-center gap-0.5 font-mono-num text-[9px] text-amber-300 shrink-0">
                      <Lock className="h-2.5 w-2.5" />
                      {acc.cost}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
