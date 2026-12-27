import React from 'react';
import stadiumHero from '../assets/images/pixel_stadium_hero_1798065103520.jpg';
import { STADIUM_TINT } from '../lib/pixelSprites.ts';
import type { StadiumId } from '../types/game.ts';

interface PixelBackdrop2DProps {
  stadiumId?: StadiumId;
  opacityClass?: string;
}

/**
 * Fundo 2D pixel art do lobby/login: estádio desenhado em pixel art com
 * pan lento (parallax) e quadradinhos de confete subindo. A partida usa
 * a mesma arte/tint na vista de dentro do campo (drawPerspectiveStadiumField
 * em pixelSprites.ts), sem moldura ao redor do campo.
 */
export const PixelBackdrop2D: React.FC<PixelBackdrop2DProps> = ({
  stadiumId = 'maracana',
  opacityClass = 'opacity-100',
}) => {
  const tint = STADIUM_TINT[stadiumId] ?? STADIUM_TINT.maracana;
  return (
    <div className={`absolute inset-0 overflow-hidden ${opacityClass}`} aria-hidden="true">
      <img
        src={stadiumHero}
        alt=""
        draggable={false}
        className="animate-pixel-pan absolute inset-0 h-full w-full object-cover"
      />
      <div className="absolute inset-0" style={{ backgroundColor: tint }} />
      {/* Confetes pixel subindo (quadradinhos, sem blur) */}
      <div className="absolute inset-0">
        {Array.from({ length: 26 }).map((_, i) => (
          <span
            key={i}
            className="animate-pixel-confetti absolute block"
            style={{
              left: `${(i * 37) % 100}%`,
              bottom: '-12px',
              width: i % 3 === 0 ? 7 : 5,
              height: i % 3 === 0 ? 7 : 5,
              backgroundColor: ['#facc15', '#34d399', '#38bdf8', '#f472b6', '#ffffff'][i % 5],
              animationDelay: `${(i % 9) * 0.9}s`,
              animationDuration: `${7 + (i % 5)}s`,
              opacity: 0.75,
            }}
          />
        ))}
      </div>
      {/* Scanlines suaves de tela retrô */}
      <div
        className="absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(0,0,0,0.55) 0px, rgba(0,0,0,0.55) 1px, transparent 1px, transparent 4px)',
        }}
      />
    </div>
  );
};
