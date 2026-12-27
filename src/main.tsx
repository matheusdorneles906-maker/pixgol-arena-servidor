import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface BoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('PixGol Arena render error:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex min-h-[100dvh] w-full items-center justify-center bg-[#0b1711] p-4 text-slate-100">
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-amber-300/40 bg-[#0d1f16] p-5 text-center shadow-2xl">
            <h1 className="font-pixel text-base text-amber-300">Ops! Algo travou</h1>
            <p className="text-xs text-emerald-100/80">
              Não foi possível abrir o campo agora. Recarregue para continuar jogando.
            </p>
            <p className="rounded bg-black/40 px-2 py-1.5 font-mono text-[10px] text-red-200 break-words">
              {this.state.error.message}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="flex-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950"
              >
                Recarregar
              </button>
              <button
                type="button"
                onClick={() => {
                  try {
                    localStorage.removeItem('pixgol_landscape_v1');
                    localStorage.removeItem('pixgol_session_email_v1');
                  } catch {
                    // ignore
                  }
                  window.location.reload();
                }}
                className="flex-1 rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white"
              >
                Resetar tela
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}
