import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, PhoneOff, Radio } from 'lucide-react';
import type { RoomMemberInfo } from '../types/game.ts';

interface VoiceChatBarProps {
  ws: WebSocket | null;
  roomCode: string;
  myId: string;
  members: RoomMemberInfo[];
  compact?: boolean;
  onToast?: (msg: string) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export const VoiceChatBar: React.FC<VoiceChatBarProps> = ({
  ws,
  roomCode,
  myId,
  members,
  compact = false,
  onToast,
}) => {
  const [active, setActive] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [peerCount, setPeerCount] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // Ignore close error
      }
      peersRef.current.delete(peerId);
    }
    const el = audioElsRef.current.get(peerId);
    if (el) {
      try {
        el.pause();
        el.srcObject = null;
        el.remove();
      } catch {
        // Ignore DOM error
      }
      audioElsRef.current.delete(peerId);
    }
    setPeerCount(peersRef.current.size);
  }, []);

  const stopVoice = useCallback(() => {
    activeRef.current = false;
    if (meterTimerRef.current !== null) {
      cancelAnimationFrame(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'voice:mute', muted: true }));
    }
    setActive(false);
    setMuted(true);
    setSpeaking(false);
    setPeerCount(0);
  }, [cleanupPeer, ws]);

  const createPeerConnection = useCallback(
    (peerId: string) => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      peersRef.current.set(peerId, pc);
      setPeerCount(peersRef.current.size);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'rtc:signal',
              targetId: peerId,
              roomCode,
              signal: { candidate: ev.candidate },
            })
          );
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0];
        if (!stream) return;
        let audio = audioElsRef.current.get(peerId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          document.body.appendChild(audio);
          audioElsRef.current.set(peerId, audio);
        }
        audio.srcObject = stream;
        audio.play().catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed' || pc.connectionState === 'disconnected') {
          cleanupPeer(peerId);
        }
      };

      return pc;
    },
    [cleanupPeer, roomCode, ws]
  );

  const startVoice = async () => {
    setError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      const msg = 'Seu navegador não suporta chat por áudio.';
      setError(msg);
      onToast?.(msg);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      activeRef.current = true;
      setActive(true);
      setMuted(false);

      // Start lightweight speaking indicator
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (!activeRef.current) return;
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i++) sum += data[i];
            const avg = sum / data.length;
            setSpeaking(avg > 18 && !stream.getAudioTracks().every((t) => !t.enabled));
            meterTimerRef.current = requestAnimationFrame(tick);
          };
          tick();
        }
      } catch {
        // Speaking meter optional
      }

      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'voice:mute', muted: false }));
      }

      // Initiate offers to other members already in room
      for (const m of members) {
        if (m.id === myId) continue;
        const pc = createPeerConnection(m.id);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws?.send(
            JSON.stringify({
              type: 'rtc:signal',
              targetId: m.id,
              roomCode,
              signal: { sdp: pc.localDescription },
            })
          );
        } catch {
          cleanupPeer(m.id);
        }
      }

      onToast?.('Áudio da sala ativado!');
    } catch {
      const msg = 'Permita o microfone no navegador para falar com os amigos.';
      setError(msg);
      onToast?.(msg);
    }
  };

  const toggleMute = () => {
    if (!localStreamRef.current) return;
    const nextMuted = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (nextMuted) setSpeaking(false);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'voice:mute', muted: nextMuted }));
    }
  };

  // Listen to WebRTC signaling messages over WebSocket
  useEffect(() => {
    if (!ws) return;
    const onMsg = async (ev: MessageEvent) => {
      let msg: Record<string, any>;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.type !== 'rtc:signal' || !msg.fromId || !msg.signal) return;
      if (!activeRef.current) return;

      const pc = createPeerConnection(msg.fromId);
      const { sdp, candidate } = msg.signal;
      try {
        if (sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(sdp));
          if (sdp.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            ws.send(
              JSON.stringify({
                type: 'rtc:signal',
                targetId: msg.fromId,
                roomCode,
                signal: { sdp: pc.localDescription },
              })
            );
          }
        } else if (candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
      } catch {
        // Ignore transient ICE/SDP races
      }
    };
    ws.addEventListener('message', onMsg);
    return () => ws.removeEventListener('message', onMsg);
  }, [ws, roomCode, createPeerConnection]);

  // Clean up removed peers
  useEffect(() => {
    const ids = new Set(members.map((m) => m.id));
    for (const peerId of Array.from(peersRef.current.keys())) {
      if (!ids.has(peerId)) cleanupPeer(peerId);
    }
  }, [members, cleanupPeer]);

  useEffect(() => {
    return () => {
      stopVoice();
    };
  }, [stopVoice]);

  if (compact) {
    return (
      <div className="flex items-center gap-1">
        {!active ? (
          <button
            type="button"
            onClick={startVoice}
            className="flex min-h-[34px] items-center gap-1 rounded-lg border border-emerald-400/50 bg-black/55 px-2 text-[10px] font-bold text-emerald-300 backdrop-blur-sm hover:bg-emerald-500 hover:text-slate-950"
            title="Ativar voz da sala"
            aria-label="Ativar conversa por áudio"
          >
            <Radio className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Voz</span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              className={`flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border backdrop-blur-sm transition-colors ${
                muted
                  ? 'border-red-400/60 bg-red-500/30 text-red-200'
                  : speaking
                    ? 'border-amber-300 bg-emerald-500 text-slate-950 ring-2 ring-amber-300/60'
                    : 'border-emerald-400/60 bg-emerald-600/35 text-emerald-100'
              }`}
              title={muted ? 'Ativar microfone' : 'Silenciar microfone'}
              aria-label={muted ? 'Ativar microfone' : 'Silenciar microfone'}
            >
              {muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={stopVoice}
              className="flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg border border-white/15 bg-black/55 text-red-300 hover:bg-red-500/25"
              title="Desligar áudio"
              aria-label="Desligar áudio"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-400/25 bg-black/35 px-2 py-1 shrink-0">
      <div className="flex items-center gap-1.5 min-w-0">
        <span
          className={`h-2 w-2 rounded-full shrink-0 ${
            active
              ? muted
                ? 'bg-red-400'
                : speaking
                  ? 'bg-amber-300 animate-ping'
                  : 'bg-emerald-400'
              : 'bg-slate-500'
          }`}
        />
        <span className="text-[10px] font-bold text-emerald-100 truncate">
          {active
            ? muted
              ? 'Áudio mudo'
              : speaking
                ? 'Falando...'
                : `Voz ativa${peerCount > 0 ? ` (${peerCount})` : ''}`
            : error || 'Voz da sala (WebRTC)'}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {!active ? (
          <button
            type="button"
            onClick={startVoice}
            className="flex h-6 items-center gap-1 rounded bg-emerald-500 px-2 text-[9.5px] font-bold text-slate-950 hover:bg-emerald-400"
          >
            <Mic className="h-3 w-3" />
            Ligar voz
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={toggleMute}
              className={`flex h-6 items-center gap-1 rounded px-2 text-[9.5px] font-bold ${
                muted ? 'bg-red-500/80 text-white' : 'bg-white/15 text-emerald-100 hover:bg-white/25'
              }`}
            >
              {muted ? <MicOff className="h-3 w-3" /> : <Mic className="h-3 w-3" />}
              {muted ? 'Mudo' : 'Mic'}
            </button>
            <button
              type="button"
              onClick={stopVoice}
              className="flex h-6 items-center justify-center rounded bg-black/40 px-1.5 text-red-300 hover:bg-red-500/25"
              title="Desligar áudio"
              aria-label="Desligar áudio"
            >
              <PhoneOff className="h-3 w-3" />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
