import React, { useState } from 'react';
import { Check, Lock, Mail, MailOpen, Maximize2, Shield, Sparkles, User, X } from 'lucide-react';
import {
  generateMailboxCode,
  registerAccount,
  verifyLogin,
} from '../lib/storage.ts';
import { sound } from '../lib/sound.ts';
import { tryEnterNativeLandscape } from './LandscapeFrame.tsx';
import { PixelBackdrop2D } from './PixelBackdrop2D.tsx';
import type { StadiumId, UserAccountRecord } from '../types/game.ts';

interface AuthMailboxScreenProps {
  onAuthenticated: (account: UserAccountRecord, isNew: boolean) => void;
  isRotated?: boolean;
}

const PREVIEW_STADIUMS: Array<{ id: StadiumId; label: string }> = [
  { id: 'maracana', label: 'Maracanã' },
  { id: 'noturna', label: 'Noturna' },
  { id: 'sol', label: 'Sol' },
  { id: 'chuva', label: 'Chuva' },
  { id: 'fechada', label: 'Coberta' },
];

export const AuthMailboxScreen: React.FC<AuthMailboxScreenProps> = ({
  onAuthenticated,
  isRotated = false,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [previewStadium, setPreviewStadium] = useState<StadiumId>('maracana');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Pending 4-digit mailbox verification state
  const [pendingAccount, setPendingAccount] = useState<{ account: UserAccountRecord; isNew: boolean } | null>(null);
  const [expectedCode, setExpectedCode] = useState<string | null>(null);
  const [codeDigits, setCodeDigits] = useState(['', '', '', '']);
  const [mailboxOpen, setMailboxOpen] = useState(false);
  const [mailboxUnread, setMailboxUnread] = useState(false);
  const [mailSentAt, setMailSentAt] = useState<string>('');

  const handleRequestAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result =
        mode === 'register'
          ? await registerAccount(email, password, name)
          : await verifyLogin(email, password);

      if (!result.ok) {
        setError(result.error);
        setBusy(false);
        return;
      }

      const code = generateMailboxCode();
      setPendingAccount({ account: result.account, isNew: mode === 'register' });
      setExpectedCode(code);
      setCodeDigits(['', '', '', '']);
      setMailboxUnread(true);
      setMailboxOpen(false);
      const now = new Date();
      setMailSentAt(
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      );
      sound.mailbox();
    } finally {
      setBusy(false);
    }
  };

  const handleDigitChange = (idx: number, raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(-1);
    const next = [...codeDigits];
    next[idx] = clean;
    setCodeDigits(next);
    setError(null);
    if (clean && idx < 3) {
      const el = document.getElementById(`otp-box-${idx + 1}`);
      el?.focus();
    }
  };

  const handleDigitKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !codeDigits[idx] && idx > 0) {
      const el = document.getElementById(`otp-box-${idx - 1}`);
      el?.focus();
    }
  };

  const handleAutoFillCode = () => {
    if (!expectedCode) return;
    sound.click();
    setCodeDigits(expectedCode.split(''));
    setMailboxUnread(false);
    setMailboxOpen(false);
    setError(null);
  };

  const handleConfirmCode = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAccount || !expectedCode) return;
    const typed = codeDigits.join('');
    if (typed.length < 4) {
      setError('Digite os 4 dígitos que chegaram na cartinha no canto direito.');
      return;
    }
    if (typed !== expectedCode) {
      setError('Código incorreto. Confira a cartinha no cantinho direito.');
      return;
    }
    sound.reward();
    onAuthenticated(pendingAccount.account, pendingAccount.isNew);
  };

  const handleResendCode = () => {
    if (!pendingAccount) return;
    const newCode = generateMailboxCode();
    setExpectedCode(newCode);
    setCodeDigits(['', '', '', '']);
    setMailboxUnread(true);
    setMailboxOpen(true);
    sound.mailbox();
  };

  return (
    <div className={`relative w-full overflow-hidden bg-[#050f0a] text-slate-100 ${isRotated ? 'h-full' : 'h-[100dvh]'}`}>
      {/* Animated 2D pixel art stadium backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <PixelBackdrop2D stadiumId={previewStadium} opacityClass="opacity-100" />
      </div>

      {/* Subtle cinema vignette — keeps the sweeping lights, ball and stands wide open */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#040c08]/62 via-transparent to-[#040c08]/88" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#040c08]/36 via-transparent to-[#040c08]/36" />

      {/* Theatrical Full-Screen Landscape Layout — zero scroll */}
      <div className={`relative z-10 mx-auto flex h-full w-full max-w-7xl flex-col justify-between ${isRotated ? 'px-3 py-2' : 'px-4 py-3 sm:px-7 sm:py-4'}`}>
        {/* Minimal top bar */}
        <header className="flex shrink-0 items-center justify-between gap-2">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <span className={`flex items-center justify-center rounded-md border border-amber-300/65 bg-gradient-to-br from-emerald-500 to-emerald-800 text-amber-200 shadow ${isRotated ? 'h-6 w-6' : 'h-8 w-8'}`}>
              <Shield className={isRotated ? 'h-3 w-3' : 'h-4 w-4'} strokeWidth={2.2} />
            </span>
            <span className={`font-pixel tracking-[0.07em] text-white/95 drop-shadow ${isRotated ? 'text-sm' : 'text-lg'}`}>
              PixGol <span className="text-amber-300">Arena</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className={`${isRotated ? 'inline' : 'hidden sm:inline'} whitespace-nowrap text-[10.5px] font-medium tracking-wide text-emerald-100/75 drop-shadow`}>
              Modo Paisagem · 5 Arenas Realistas
            </span>
            <button
              type="button"
              onClick={tryEnterNativeLandscape}
              className={`flex items-center justify-center rounded-lg border border-white/15 bg-[#05100b]/75 text-emerald-100 transition-colors hover:border-amber-300/50 hover:text-amber-300 ${isRotated ? 'h-7 w-7' : 'h-8 w-8'}`}
              title="Tela cheia"
              aria-label="Ativar tela cheia"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Open Centered Theatrical Hero Title over the animated stadium */}
        <section className="animate-soft-rise pointer-events-none flex flex-1 min-h-0 flex-col items-center justify-center text-center px-2">
          <p className={`font-bold uppercase tracking-[0.26em] text-amber-300 drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] ${isRotated ? 'text-[9px] mb-1' : 'text-[10.5px] sm:text-xs mb-1.5'}`}>
            Futebol 2D Realista · Arena ao Vivo
          </p>
          <h1
            className={`animate-title-shimmer bg-gradient-to-r from-white via-amber-200 to-white bg-clip-text font-pixel italic font-extrabold leading-[0.88] tracking-[0.03em] text-transparent drop-shadow-[0_12px_32px_rgba(0,0,0,0.85)] ${
              isRotated ? 'text-5xl' : 'text-6xl sm:text-7xl lg:text-8xl'
            }`}
          >
            PixGol Arena
          </h1>
          <div className={`${isRotated ? 'mt-1.5 mb-1 w-24' : 'mt-2.5 mb-1.5 w-36'} h-[2px] rounded-full bg-gradient-to-r from-transparent via-amber-300/90 to-transparent`} />
          <p className={`max-w-lg text-emerald-50/88 drop-shadow-[0_3px_12px_rgba(0,0,0,0.88)] ${isRotated ? 'text-[11px]' : 'text-xs sm:text-sm'}`}>
            Cinco estádios realistas em 2D, danças de gol, controles na tela e voz online com amigos.
          </p>
        </section>

        {/* Sleek Horizontal Bottom Access Dock (completely new layout, zero side wall blocking the stadium!) */}
        <section className="shrink-0">
          <div className={`mx-auto w-full max-w-5xl rounded-2xl border border-white/14 bg-[#040e09]/88 shadow-[0_20px_54px_rgba(0,0,0,0.72)] ${isRotated ? 'px-3 py-2' : 'px-4 py-3 sm:px-5 sm:py-3.5'}`}>
            {!pendingAccount ? (
              <div className="flex flex-col gap-2">
                {/* Top slim row: mode tabs + live stadium preview switcher */}
                <div className="flex items-center justify-between gap-3 border-b border-white/10 pb-1.5">
                  <div className="flex shrink-0 items-center gap-4">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                      }}
                      className={`relative whitespace-nowrap pb-1 text-xs font-bold transition-colors ${
                        mode === 'register' ? 'text-white' : 'text-emerald-100/50 hover:text-emerald-50'
                      }`}
                    >
                      Criar conta
                      {mode === 'register' && (
                        <span className="absolute -bottom-[7px] left-0 right-0 h-0.5 rounded-full bg-amber-300" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className={`relative whitespace-nowrap pb-1 text-xs font-bold transition-colors ${
                        mode === 'login' ? 'text-white' : 'text-emerald-100/50 hover:text-emerald-50'
                      }`}
                    >
                      Entrar
                      {mode === 'login' && (
                        <span className="absolute -bottom-[7px] left-0 right-0 h-0.5 rounded-full bg-amber-300" />
                      )}
                    </button>
                  </div>

                  {/* Live empty-stadium switcher */}
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    <span className="hidden sm:inline shrink-0 text-[9.5px] font-semibold uppercase tracking-[0.12em] text-white/45 mr-1">
                      Arena
                    </span>
                    {PREVIEW_STADIUMS.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          sound.click();
                          setPreviewStadium(st.id);
                        }}
                        className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 font-semibold transition-colors ${
                          isRotated ? 'text-[9.5px]' : 'text-[10.5px]'
                        } ${
                          previewStadium === st.id
                            ? 'bg-amber-300 text-slate-950'
                            : 'bg-white/8 text-emerald-100/75 hover:bg-white/15 hover:text-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Single sleek horizontal form row */}
                <form
                  onSubmit={handleRequestAccess}
                  className={`grid items-center gap-2 ${
                    mode === 'register'
                      ? 'grid-cols-12'
                      : 'grid-cols-12'
                  }`}
                >
                  {mode === 'register' && (
                    <div className="relative col-span-3">
                      <User className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-300/60" />
                      <input
                        id="auth-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Nome / Clube"
                        aria-label="Nome do jogador ou clube"
                        maxLength={22}
                        required
                        className={`w-full rounded-lg border border-white/15 bg-black/50 pl-8 pr-2.5 text-white placeholder:text-slate-400/80 transition-colors focus:border-amber-300 focus:outline-none ${
                          isRotated ? 'h-8 text-[11px]' : 'h-10 text-xs sm:text-sm'
                        }`}
                      />
                    </div>
                  )}

                  <div className={`relative ${mode === 'register' ? 'col-span-3' : 'col-span-5'}`}>
                    <Mail className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-300/60" />
                    <input
                      id="auth-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="seu@email.com"
                      aria-label="E-mail"
                      required
                      className={`w-full rounded-lg border border-white/15 bg-black/50 pl-8 pr-2.5 text-white placeholder:text-slate-400/80 transition-colors focus:border-amber-300 focus:outline-none ${
                        isRotated ? 'h-8 text-[11px]' : 'h-10 text-xs sm:text-sm'
                      }`}
                    />
                  </div>

                  <div className={`relative ${mode === 'register' ? 'col-span-3' : 'col-span-4'}`}>
                    <Lock className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-emerald-300/60" />
                    <input
                      id="auth-pass"
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Senha (mín. 4)"
                      aria-label="Senha"
                      required
                      minLength={4}
                      className={`w-full rounded-lg border border-white/15 bg-black/50 pl-8 pr-2.5 text-white placeholder:text-slate-400/80 transition-colors focus:border-amber-300 focus:outline-none ${
                        isRotated ? 'h-8 text-[11px]' : 'h-10 text-xs sm:text-sm'
                      }`}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className={`pixel-btn col-span-3 whitespace-nowrap rounded-lg bg-gradient-to-b from-amber-300 to-amber-500 px-3 font-pixel tracking-[0.06em] text-slate-950 hover:from-amber-200 hover:to-amber-400 disabled:opacity-60 ${
                      isRotated ? 'h-8 text-xs' : 'h-10 text-sm sm:text-base'
                    }`}
                  >
                    {busy
                      ? 'Enviando...'
                      : mode === 'register'
                        ? 'Criar e jogar'
                        : 'Entrar'}
                  </button>
                </form>

                {error && (
                  <p className="rounded-md border border-red-400/35 bg-red-950/70 px-2.5 py-1 text-[11px] text-red-200">
                    {error}
                  </p>
                )}
              </div>
            ) : (
              <form onSubmit={handleConfirmCode} className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-pixel text-base tracking-[0.05em] text-amber-300">
                    Confirme os 4 dígitos
                  </div>
                  <p className="truncate text-[11px] text-emerald-100/80">
                    Enviamos a cartinha para <strong className="text-white">{pendingAccount.account.email}</strong> (canto direito).
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {codeDigits.map((digit, i) => (
                    <input
                      key={i}
                      id={`otp-box-${i}`}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={digit}
                      onChange={(e) => handleDigitChange(i, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(i, e)}
                      className={`font-mono-num rounded-lg border border-emerald-400/55 bg-black/55 text-center font-bold text-amber-300 focus:border-amber-300 focus:outline-none ${
                        isRotated ? 'h-9 w-9 text-lg' : 'h-11 w-11 text-xl'
                      }`}
                      aria-label={`Dígito ${i + 1}`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className={`pixel-btn flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-gradient-to-b from-emerald-400 to-emerald-600 px-4 font-pixel tracking-[0.05em] text-slate-950 hover:from-emerald-300 hover:to-emerald-500 ${
                      isRotated ? 'h-9 text-xs' : 'h-11 text-sm'
                    }`}
                  >
                    <Check className="h-4 w-4" />
                    Entrar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingAccount(null);
                      setExpectedCode(null);
                      setMailboxOpen(false);
                      setMailboxUnread(false);
                      setError(null);
                    }}
                    className="text-[11px] text-emerald-100/70 underline underline-offset-4 hover:text-white whitespace-nowrap"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    onClick={handleResendCode}
                    className="text-[11px] text-amber-300/90 underline underline-offset-4 hover:text-amber-200 whitespace-nowrap"
                  >
                    Reenviar
                  </button>
                </div>

                {error && (
                  <p className="w-full rounded-md border border-red-400/35 bg-red-950/70 px-2.5 py-1 text-[11px] text-red-200">
                    {error}
                  </p>
                )}
              </form>
            )}
          </div>
        </section>
      </div>

      {/* Animated Floating Mailbox ("Cartinha") */}
      {expectedCode && (
        <div className={`${isRotated ? 'absolute bottom-24 right-3' : 'fixed bottom-28 right-5'} z-50 flex flex-col items-end gap-2`}>
          {mailboxOpen && (
            <div className={`animate-stamp-pop overflow-hidden rounded-xl border border-amber-900/35 bg-[#fdf8ec] text-slate-900 shadow-[0_20px_50px_rgba(0,0,0,0.65)] ${isRotated ? 'w-[260px]' : 'w-[300px]'}`}>
              <div className="airmail-border h-2 w-full" />
              <div className={isRotated ? 'p-3' : 'p-4'}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      <Sparkles className="h-3.5 w-3.5" />
                      Correio PixGol
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      Para: {pendingAccount?.account.name} · {mailSentAt}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="flex h-8 w-8 rotate-3 flex-col items-center justify-center rounded-sm border-2 border-dashed border-red-700/70 bg-emerald-700 font-pixel text-[8px] leading-tight text-amber-200">
                      <span>GOL</span>
                      <span>BR</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setMailboxOpen(false)}
                      className="rounded-md p-1 text-slate-500 transition-colors hover:bg-slate-200 hover:text-slate-900"
                      aria-label="Fechar cartinha"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className={`${isRotated ? 'my-2 py-2' : 'my-3 py-3'} border-b border-t border-dashed border-amber-900/25 text-center`}>
                  <div className="text-[11px] font-semibold text-slate-600">
                    Seu código de acesso
                  </div>
                  <div className={`font-mono-num mt-0.5 font-bold tracking-[0.28em] text-emerald-900 ${isRotated ? 'text-3xl' : 'text-4xl'}`}>
                    {expectedCode}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleAutoFillCode}
                  className={`pixel-btn w-full rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 ${isRotated ? 'h-8' : 'h-10'}`}
                >
                  Preencher automaticamente
                </button>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              sound.click();
              setMailboxOpen((prev) => !prev);
              setMailboxUnread(false);
            }}
            className={`relative flex items-center justify-center rounded-2xl border border-amber-900/30 bg-[#fdf8ec] text-amber-800 shadow-[0_10px_28px_rgba(0,0,0,0.55)] transition-colors hover:bg-amber-50 ${
              isRotated ? 'h-11 w-11' : 'h-14 w-14'
            } ${mailboxUnread ? 'animate-mail-bounce' : ''}`}
            aria-label="Abrir cartinha com código de verificação"
          >
            {mailboxOpen ? (
              <MailOpen className={isRotated ? 'h-5 w-5 text-emerald-700' : 'h-6 w-6 text-emerald-700'} />
            ) : (
              <Mail className={isRotated ? 'h-5 w-5 text-red-600' : 'h-6 w-6 text-red-600'} />
            )}
            {mailboxUnread && (
              <span className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#050f0a] bg-red-600 font-mono-num text-[10px] font-bold text-white">
                1
              </span>
            )}
          </button>
          {!mailboxOpen && mailboxUnread && (
            <span className="rounded-md bg-amber-300 px-2 py-0.5 text-[10px] font-bold text-slate-950 shadow">
              Código chegou!
            </span>
          )}
        </div>
      )}
    </div>
  );
};
