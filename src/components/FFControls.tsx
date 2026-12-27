import React, { useRef, useState } from 'react';
import { Flame, Footprints, Move, Repeat, RotateCcw, Save, ShieldAlert, Zap } from 'lucide-react';
import { DEFAULT_HUD_CONFIG } from '../data/gameCatalog.ts';
import type { CustomHudConfig } from '../types/game.ts';

type HudKey = keyof CustomHudConfig;

const HUD_LABELS: Record<HudKey, string> = {
  joystick: 'Analógico',
  shoot: 'Chute',
  pass: 'Passe',
  tackle: 'Carrinho',
  sprint: 'Correr',
  special: 'Especial',
};

interface FFControlsProps {
  hudConfig: CustomHudConfig;
  editMode?: boolean;
  rotated90?: boolean;
  onChangeHud?: (cfg: CustomHudConfig) => void;
  onExitEdit?: () => void;
  onMove: (dx: number, dy: number) => void;
  onShootStart: () => void;
  onShootRelease: () => void;
  onPass: () => void;
  onTackle: () => void;
  onSprintChange: (sprinting: boolean) => void;
  onSpecial: () => void;
  stamina: number;
  special: number;
  charge: number;
  hasBall: boolean;
}

export const FFControls: React.FC<FFControlsProps> = ({
  hudConfig,
  editMode = false,
  rotated90 = false,
  onChangeHud,
  onExitEdit,
  onMove,
  onShootStart,
  onShootRelease,
  onPass,
  onTackle,
  onSprintChange,
  onSpecial,
  stamina,
  special,
  charge,
  hasBall,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const joyRef = useRef<HTMLDivElement>(null);
  const joyPointerRef = useRef<number | null>(null);
  const dragKeyRef = useRef<HudKey | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [sprinting, setSprinting] = useState(false);
  const [selectedKey, setSelectedKey] = useState<HudKey>('shoot');

  const maxRadius = 42;

  // Map screen delta into local rotated frame if CSS landscape lock is enabled
  const toLocalVec = (vx: number, vy: number) => {
    if (!rotated90) return { x: vx, y: vy };
    // When container is rotated +90deg clockwise:
    // screen right (+vx) corresponds to local down (+y) -> actually local +x is screen down (+vy), local +y is screen left (-vx)
    return { x: vy, y: -vx };
  };

  const toLocalPercent = (clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { x: 50, y: 50 };
    const rect = el.getBoundingClientRect();
    if (!rotated90) {
      return {
        x: Math.max(6, Math.min(94, ((clientX - rect.left) / rect.width) * 100)),
        y: Math.max(12, Math.min(92, ((clientY - rect.top) / rect.height) * 100)),
      };
    }
    const rx = (clientX - rect.left) / rect.width;
    const ry = (clientY - rect.top) / rect.height;
    return {
      x: Math.max(6, Math.min(94, ry * 100)),
      y: Math.max(12, Math.min(92, (1 - rx) * 100)),
    };
  };

  const updateJoystick = (clientX: number, clientY: number) => {
    const el = joyRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const local = toLocalVec(clientX - cx, clientY - cy);
    const dist = Math.hypot(local.x, local.y);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(local.y, local.x);
    const nx = dist > 4 ? Math.cos(angle) * (clamped / maxRadius) : 0;
    const ny = dist > 4 ? Math.sin(angle) * (clamped / maxRadius) : 0;
    setKnob({ x: Math.cos(angle) * clamped, y: Math.sin(angle) * clamped });
    onMove(nx, ny);
  };

  // Drag handler for Free Fire custom HUD editor
  const startDragHud = (key: HudKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragKeyRef.current = key;
    setSelectedKey(key);
  };

  const moveDragHud = (key: HudKey, e: React.PointerEvent<HTMLDivElement>) => {
    if (!editMode || dragKeyRef.current !== key || !onChangeHud) return;
    e.preventDefault();
    const pt = toLocalPercent(e.clientX, e.clientY);
    onChangeHud({
      ...hudConfig,
      [key]: { ...hudConfig[key], x: Math.round(pt.x * 10) / 10, y: Math.round(pt.y * 10) / 10 },
    });
  };

  const endDragHud = () => {
    dragKeyRef.current = null;
  };

  const styleFor = (key: HudKey): React.CSSProperties => {
    const cfg = hudConfig[key];
    return {
      left: `${cfg.x}%`,
      top: `${cfg.y}%`,
      transform: `translate(-50%, -50%) scale(${cfg.scale})`,
      opacity: editMode ? Math.max(0.85, cfg.opacity) : cfg.opacity,
    };
  };

  const specialReady = special >= 100;
  const chargeDeg = Math.round(charge * 360);
  const selectedCfg = hudConfig[selectedKey];

  return (
    <div
      ref={containerRef}
      className={`absolute inset-0 z-20 select-none overflow-hidden ${
        editMode ? 'pointer-events-auto bg-black/50' : 'pointer-events-none'
      }`}
    >
      {/* Visual alignment grid in HUD edit mode */}
      {editMode && (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(250,204,21,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(250,204,21,0.35) 1px, transparent 1px)',
            backgroundSize: '10% 10%',
          }}
        />
      )}

      {/* Top HUD Editor toolbar (Free Fire style) */}
      {editMode && onChangeHud && (
        <div className="pointer-events-auto absolute left-1/2 top-3 z-40 flex w-[94%] max-w-xl -translate-x-1/2 flex-col gap-2 rounded-xl border-2 border-amber-300 bg-[#0d1f16]/95 p-3 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <Move className="h-4 w-4" />
              <span>HUD Personalizado FF — Arraste os botões</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onChangeHud(JSON.parse(JSON.stringify(DEFAULT_HUD_CONFIG)))}
                className="flex min-h-[34px] items-center gap-1 rounded-md border border-white/20 px-2.5 text-[11px] font-semibold text-white hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Padrão
              </button>
              <button
                type="button"
                onClick={onExitEdit}
                className="flex min-h-[34px] items-center gap-1 rounded-md bg-emerald-500 px-3 text-[11px] font-bold text-slate-950 hover:bg-emerald-400"
              >
                <Save className="h-3.5 w-3.5" />
                Salvar HUD
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-[11px] text-emerald-100">
            <label className="flex items-center gap-2">
              <span className="min-w-[78px] font-semibold text-amber-200">{HUD_LABELS[selectedKey]}</span>
              <input
                type="range"
                min={0.65}
                max={1.4}
                step={0.05}
                value={selectedCfg.scale}
                onChange={(e) =>
                  onChangeHud({
                    ...hudConfig,
                    [selectedKey]: { ...selectedCfg, scale: Number(e.target.value) },
                  })
                }
                className="flex-1 accent-amber-400"
              />
              <span className="font-mono-num w-9 text-right">{Math.round(selectedCfg.scale * 100)}%</span>
            </label>
            <label className="flex items-center gap-2">
              <span className="min-w-[60px] font-semibold">Opacidade</span>
              <input
                type="range"
                min={0.35}
                max={1}
                step={0.05}
                value={selectedCfg.opacity}
                onChange={(e) =>
                  onChangeHud({
                    ...hudConfig,
                    [selectedKey]: { ...selectedCfg, opacity: Number(e.target.value) },
                  })
                }
                className="flex-1 accent-emerald-400"
              />
              <span className="font-mono-num w-9 text-right">{Math.round(selectedCfg.opacity * 100)}%</span>
            </label>
          </div>
        </div>
      )}

      {/* Draggable Joystick */}
      <div
        style={styleFor('joystick')}
        onPointerDown={(e) => editMode && startDragHud('joystick', e)}
        onPointerMove={(e) => editMode && moveDragHud('joystick', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full p-1 ring-2 ${selectedKey === 'joystick' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <div
          ref={joyRef}
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            joyPointerRef.current = e.pointerId;
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (editMode || joyPointerRef.current !== e.pointerId) return;
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            if (editMode || joyPointerRef.current !== e.pointerId) return;
            joyPointerRef.current = null;
            setKnob({ x: 0, y: 0 });
            onMove(0, 0);
          }}
          onPointerCancel={(e) => {
            if (editMode || joyPointerRef.current !== e.pointerId) return;
            joyPointerRef.current = null;
            setKnob({ x: 0, y: 0 });
            onMove(0, 0);
          }}
          className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center rounded-full border border-white/30 bg-[#050d08]/45 shadow-inner cursor-grab active:cursor-grabbing"
          aria-label="Analógico virtual"
        >
          <div className="pointer-events-none absolute inset-3 rounded-full border border-white/15" />
          <div className="pointer-events-none absolute h-1.5 w-1.5 rounded-full bg-white/40" />
          <div
            className="pointer-events-none h-11 w-11 rounded-full border border-white/70 bg-white/22 shadow-[0_4px_14px_rgba(0,0,0,0.45)] transition-transform duration-75"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
        </div>
        {editMode && (
          <div className="pointer-events-none mt-1 text-center text-[10px] font-bold text-amber-300">Analógico</div>
        )}
      </div>

      {/* Draggable Sprint button */}
      <div
        style={styleFor('sprint')}
        onPointerDown={(e) => editMode && startDragHud('sprint', e)}
        onPointerMove={(e) => editMode && moveDragHud('sprint', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full ring-2 ${selectedKey === 'sprint' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            setSprinting(true);
            onSprintChange(true);
          }}
          onPointerUp={() => {
            if (editMode) return;
            setSprinting(false);
            onSprintChange(false);
          }}
          onPointerLeave={() => {
            if (!editMode && sprinting) {
              setSprinting(false);
              onSprintChange(false);
            }
          }}
          className={`flex h-13 w-13 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border text-[10px] font-semibold transition-transform active:scale-92 shadow-lg ${
            sprinting
              ? 'border-amber-300/90 bg-amber-400/90 text-slate-950'
              : 'border-white/30 bg-[#06100b]/62 text-white/95'
          }`}
          style={{
            backgroundImage: `conic-gradient(rgba(250,204,21,0.34) ${stamina * 3.6}deg, transparent 0deg)`,
          }}
          aria-label="Correr"
        >
          <Footprints className="h-4 w-4" />
          <span>Correr</span>
        </button>
      </div>

      {/* Draggable Pass / Switch */}
      <div
        style={styleFor('pass')}
        onPointerDown={(e) => editMode && startDragHud('pass', e)}
        onPointerMove={(e) => editMode && moveDragHud('pass', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full ring-2 ${selectedKey === 'pass' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            onPass();
          }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border border-sky-300/65 bg-[#07121b]/70 text-white text-[10px] font-semibold shadow-lg active:scale-92 active:bg-sky-500/85"
          aria-label={hasBall ? 'Passe' : 'Trocar'}
        >
          <Repeat className="h-4 w-4 text-sky-300" />
          <span>{hasBall ? 'Passe' : 'Trocar'}</span>
        </button>
      </div>

      {/* Draggable Tackle / Dash */}
      <div
        style={styleFor('tackle')}
        onPointerDown={(e) => editMode && startDragHud('tackle', e)}
        onPointerMove={(e) => editMode && moveDragHud('tackle', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full ring-2 ${selectedKey === 'tackle' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            onTackle();
          }}
          className="flex h-13 w-13 sm:h-14 sm:w-14 flex-col items-center justify-center rounded-full border border-emerald-300/65 bg-[#06150e]/70 text-white text-[10px] font-semibold shadow-lg active:scale-92 active:bg-emerald-500/85"
          aria-label={hasBall ? 'Drible' : 'Carrinho'}
        >
          <ShieldAlert className="h-4 w-4 text-emerald-300" />
          <span>{hasBall ? 'Drible' : 'Carrinho'}</span>
        </button>
      </div>

      {/* Draggable Special Flame Shot */}
      <div
        style={styleFor('special')}
        onPointerDown={(e) => editMode && startDragHud('special', e)}
        onPointerMove={(e) => editMode && moveDragHud('special', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full ring-2 ${selectedKey === 'special' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            if (specialReady) onSpecial();
          }}
          disabled={!editMode && !specialReady}
          className={`flex h-12 w-12 flex-col items-center justify-center rounded-full border text-[9px] font-semibold shadow-lg transition-all ${
            specialReady || editMode
              ? 'border-orange-300 bg-orange-500/92 text-slate-950 shadow-[0_0_20px_rgba(249,115,22,0.75)] active:scale-92'
              : 'border-white/25 bg-[#06100b]/60 text-white/65'
          }`}
          style={{
            backgroundImage: !specialReady && !editMode
              ? `conic-gradient(rgba(249,115,22,0.4) ${special * 3.6}deg, transparent 0deg)`
              : undefined,
          }}
          aria-label="Especial"
        >
          {specialReady ? <Flame className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
          <span className="font-mono-num">{Math.floor(special)}%</span>
        </button>
      </div>

      {/* Draggable Primary Shoot Button */}
      <div
        style={styleFor('shoot')}
        onPointerDown={(e) => editMode && startDragHud('shoot', e)}
        onPointerMove={(e) => editMode && moveDragHud('shoot', e)}
        onPointerUp={endDragHud}
        className={`pointer-events-auto absolute touch-none ${
          editMode ? `cursor-move rounded-full ring-2 ${selectedKey === 'shoot' ? 'ring-amber-300' : 'ring-white/40'}` : ''
        }`}
      >
        <button
          type="button"
          onPointerDown={(e) => {
            if (editMode) return;
            e.preventDefault();
            onShootStart();
          }}
          onPointerUp={() => {
            if (!editMode) onShootRelease();
          }}
          onPointerLeave={() => {
            if (!editMode && charge > 0) onShootRelease();
          }}
          className="flex h-20 w-20 sm:h-22 sm:w-22 flex-col items-center justify-center rounded-full border-2 border-amber-200/90 bg-gradient-to-b from-amber-500/90 to-rose-600/92 text-white shadow-[0_8px_28px_rgba(0,0,0,0.55)] active:scale-95"
          style={{
            backgroundImage:
              charge > 0.02
                ? `conic-gradient(#fde047 ${chargeDeg}deg, rgba(225,29,72,0.88) 0deg)`
                : undefined,
          }}
          aria-label="Chutar"
        >
          <span className="flex h-16 w-16 sm:h-18 sm:w-18 flex-col items-center justify-center rounded-full bg-slate-950/32 font-pixel text-sm sm:text-base tracking-wide leading-tight">
            <span>{charge > 0.05 ? `${Math.round(charge * 100)}%` : 'CHUTE'}</span>
          </span>
        </button>
      </div>
    </div>
  );
};
