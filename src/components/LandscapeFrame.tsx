import React, { useEffect, useRef, useState } from 'react';

interface LandscapeFrameProps {
  children: (ctx: { isRotated: boolean }) => React.ReactNode;
}

const readViewport = (el: HTMLDivElement | null) => {
  if (el) {
    const rect = el.getBoundingClientRect();
    if (rect.width >= 100 && rect.height >= 100) {
      return { w: Math.round(rect.width), h: Math.round(rect.height) };
    }
  }
  if (typeof window === 'undefined') return { w: 1280, h: 720 };
  const iw = window.innerWidth || document.documentElement?.clientWidth || 0;
  const ih = window.innerHeight || document.documentElement?.clientHeight || 0;
  if (iw >= 100 && ih >= 100) {
    return { w: Math.round(iw), h: Math.round(ih) };
  }
  const vv = window.visualViewport;
  const vw = Math.round(vv?.width || 0);
  const vh = Math.round(vv?.height || 0);
  if (vw >= 100 && vh >= 100) return { w: vw, h: vh };
  return { w: 0, h: 0 };
};

export function tryEnterNativeLandscape() {
  if (typeof window === 'undefined') return;
  try {
    if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    const orient = (typeof screen !== 'undefined' ? screen.orientation : undefined) as
      | { lock?: (m: string) => Promise<void> }
      | undefined;
    if (orient?.lock) {
      orient.lock('landscape').catch(() => {});
    }
  } catch {
    // Ignore when blocked by browser/iframe policies
  }
}

/**
 * Permanently locks the entire game (Login, Hub, Lobby, HUD Editor, and Match)
 * in Landscape ("Modo Paisagem") with no portrait/normal mode.
 * - Uses ResizeObserver on a real `fixed inset-0` container (never mutates body position)
 *   so Android Chrome iframes always measure exact non-zero dimensions and never go blank.
 */
export const LandscapeFrame: React.FC<LandscapeFrameProps> = ({ children }) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const [vp, setVp] = useState<{ w: number; h: number }>(() => readViewport(null));

  useEffect(() => {
    const update = () => {
      const next = readViewport(outerRef.current);
      if (next.w >= 100 && next.h >= 100) {
        setVp((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
      }
    };

    update();
    const raf = requestAnimationFrame(update);
    const t = setTimeout(update, 180);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && outerRef.current) {
      ro = new ResizeObserver(update);
      ro.observe(outerRef.current);
    }

    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    window.visualViewport?.addEventListener('resize', update);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      ro?.disconnect();
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);

  const hasValidSize = vp.w >= 100 && vp.h >= 100;
  const isRotated = hasValidSize && vp.h > vp.w;

  useEffect(() => {
    if (isRotated) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [isRotated]);

  return (
    <div
      ref={outerRef}
      data-landscape={isRotated ? 'rotated' : 'wide'}
      className={
        isRotated
          ? 'fixed inset-0 overflow-hidden bg-[#0b1711] text-slate-100'
          : 'relative min-h-[100dvh] w-full bg-[#0b1711] text-slate-100'
      }
    >
      {isRotated ? (
        <div
          className="absolute overflow-hidden bg-[#0b1711] text-slate-100"
          style={{
            width: `${vp.h}px`,
            height: `${vp.w}px`,
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%) rotate(90deg)',
            transformOrigin: 'center center',
            WebkitTransform: 'translate(-50%, -50%) rotate(90deg)',
          }}
        >
          <div className="relative h-full w-full overflow-hidden">
            {children({ isRotated: true })}
          </div>
        </div>
      ) : (
        children({ isRotated: false })
      )}
    </div>
  );
};
