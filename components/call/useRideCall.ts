'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { arrayUnion, doc, onSnapshot, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { apiService } from '@/services/apiService';
import { haptics } from '@/utils/haptics';
import { audio } from '@/utils/audio';
import { pushEvent } from '@/services/pushClient';

function fmtDurationLabel(totalSec: number): string {
  const s = Math.max(1, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m === 0) return `${rem} s`;
  return rem === 0 ? `${m} min` : `${m} min ${rem} s`;
}

export const MAX_CALL_SECONDS = 600; // 10 minutos máximo por llamada

export type CallPhase = 'idle' | 'calling' | 'ringing' | 'connected';

interface CallSignalDoc {
  callId: string;
  status: 'ringing' | 'connected' | 'ended';
  callerRole: 'PASSENGER' | 'DRIVER';
  callerName: string;
  startedAtMs: number;
  connectedAtMs?: number;
  endedAtMs?: number;
  offer?: { type: RTCSdpType; sdp: string };
  answer?: { type: RTCSdpType; sdp: string };
  callerIce?: string[];
  calleeIce?: string[];
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function useRideCall({
  rideId,
  role,
  myName,
}: {
  rideId?: string | null;
  role: 'PASSENGER' | 'DRIVER' | null;
  myName: string;
}) {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [peerName, setPeerName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needMicConsent, setNeedMicConsent] = useState<'start' | 'answer' | null>(null);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const callIdRef = useRef<string | null>(null);
  const isCallerRef = useRef(false);
  const addedIceRef = useRef<Set<string>>(new Set());
  const pendingSignalRef = useRef<CallSignalDoc | null>(null);
  const connectedAtRef = useRef<number | null>(null);
  const lastRungIdRef = useRef<string | null>(null);

  const stopTracksOnly = useCallback(() => {
    try {
      pcRef.current?.close();
    } catch {}
    pcRef.current = null;
    try {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
    } catch {}
    localStreamRef.current = null;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    addedIceRef.current.clear();
    connectedAtRef.current = null;
  }, []);

  const cleanupMedia = useCallback(() => {
    stopTracksOnly();
    setMuted(false);
    setElapsedSec(0);
  }, [stopTracksOnly]);

  const bindRemoteAudio = useCallback((el: HTMLAudioElement | null) => {
    remoteAudioRef.current = el;
  }, []);

  const endCall = useCallback(
    async (notifyFirestore = true) => {
      const currentCallId = callIdRef.current;
      const wasConnectedAt = connectedAtRef.current;
      const wasCaller = isCallerRef.current;
      callIdRef.current = null;
      isCallerRef.current = false;
      cleanupMedia();
      setPhase('idle');
      setNeedMicConsent(null);

      if (notifyFirestore && rideId && currentCallId) {
        try {
          await updateDoc(doc(db, 'rides', rideId), {
            'call.status': 'ended',
            'call.endedAtMs': Date.now(),
          });
        } catch {}

        // Registrar llamada automáticamente en el chat del viaje (tipo WhatsApp)
        if (role === 'PASSENGER' || role === 'DRIVER') {
          const logText = wasConnectedAt
            ? `📞 Llamada finalizada · duró ${fmtDurationLabel((Date.now() - wasConnectedAt) / 1000)}`
            : wasCaller
            ? '📞 Llamada sin respuesta'
            : null;
          if (logText) {
            void apiService.sendMessage(rideId, role, logText).catch(() => {});
          }
        }
      }
    },
    [cleanupMedia, rideId, role],
  );

  // Límite estricto de 10 minutos (600 s)
  useEffect(() => {
    if (phase !== 'connected') return;
    if (!connectedAtRef.current) connectedAtRef.current = Date.now();

    const iv = setInterval(() => {
      const sec = Math.floor((Date.now() - (connectedAtRef.current || Date.now())) / 1000);
      setElapsedSec(sec);
      if (sec >= MAX_CALL_SECONDS) {
        haptics.notification();
        setErrorMsg('Llamada finalizada: límite máximo de 10 minutos alcanzado.');
        void endCall(true);
      }
    }, 1000);

    return () => clearInterval(iv);
  }, [phase, endCall]);

  // Tono y vibración repetitiva mientras entra una llamada (como llamada real de teléfono)
  useEffect(() => {
    if (phase !== 'ringing') return;
    const ring = () => {
      haptics.driverIncoming();
      audio.messageReceived();
    };
    const iv = window.setInterval(ring, 2400);
    return () => window.clearInterval(iv);
  }, [phase]);

  // Mantener pantalla encendida durante una llamada activa en Capacitor
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const keepAwake = (window as unknown as {
      Capacitor?: { Plugins?: { KeepAwake?: { keepAwake: () => Promise<void>; allowSleep: () => Promise<void> } } };
    }).Capacitor?.Plugins?.KeepAwake;
    if (!keepAwake) return;
    if (phase !== 'idle') {
      void keepAwake.keepAwake().catch(() => {});
    } else {
      void keepAwake.allowSleep().catch(() => {});
    }
  }, [phase]);

  // Limpiar pistas de audio si el viaje termina o cambia
  useEffect(() => {
    return () => {
      stopTracksOnly();
    };
  }, [rideId, stopTracksOnly]);

  const setupPeerConnection = useCallback(
    async (activeRideId: string, asCaller: boolean) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Tu navegador no admite llamadas de voz.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      localStreamRef.current = stream;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (ev) => {
        const remoteStream = ev.streams[0];
        if (remoteAudioRef.current && remoteStream) {
          remoteAudioRef.current.srcObject = remoteStream;
          void remoteAudioRef.current.play().catch(() => {});
        }
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const field = asCaller ? 'call.callerIce' : 'call.calleeIce';
        void updateDoc(doc(db, 'rides', activeRideId), {
          [field]: arrayUnion(JSON.stringify(ev.candidate.toJSON())),
        }).catch(() => {});
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          connectedAtRef.current = Date.now();
          setPhase('connected');
          haptics.success();
        } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          void endCall(false);
        }
      };

      return pc;
    },
    [endCall],
  );

  const performStartCall = useCallback(
    async (targetName: string) => {
      if (!rideId || !role) return;
      setErrorMsg(null);
      setPeerName(targetName);
      setNeedMicConsent(null);

      try {
        const callId = `call-${Date.now()}`;
        callIdRef.current = callId;
        isCallerRef.current = true;
        setPhase('calling');
        haptics.impact();

        const pc = await setupPeerConnection(rideId, true);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await updateDoc(doc(db, 'rides', rideId), {
          call: {
            callId,
            status: 'ringing',
            callerRole: role,
            callerName: myName || (role === 'DRIVER' ? 'Conductor LlamaGO' : 'Pasajero LlamaGO'),
            startedAtMs: Date.now(),
            offer: { type: offer.type, sdp: offer.sdp || '' },
            callerIce: [],
            calleeIce: [],
          },
        });
        // Avisar por push de alta prioridad (canal llamago_calls_v1) para que suene aunque esté en segundo plano
        pushEvent('ride_call', rideId);
      } catch (err) {
        cleanupMedia();
        setPhase('idle');
        setErrorMsg(
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Permite el micrófono en tu teléfono para poder llamar.'
            : 'No se pudo iniciar la llamada. Verifica tu micrófono.',
        );
      }
    },
    [rideId, role, myName, setupPeerConnection, cleanupMedia],
  );

  const performAnswerCall = useCallback(async () => {
    const sig = pendingSignalRef.current;
    if (!rideId || !sig || !sig.offer) return;
    setErrorMsg(null);
    setNeedMicConsent(null);

    try {
      callIdRef.current = sig.callId;
      isCallerRef.current = false;
      setPeerName(sig.callerName);

      const pc = await setupPeerConnection(rideId, false);
      await pc.setRemoteDescription(new RTCSessionDescription(sig.offer));

      for (const raw of sig.callerIce || []) {
        if (!addedIceRef.current.has(raw)) {
          addedIceRef.current.add(raw);
          await pc.addIceCandidate(new RTCIceCandidate(JSON.parse(raw))).catch(() => {});
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      connectedAtRef.current = Date.now();
      setPhase('connected');
      haptics.success();

      await updateDoc(doc(db, 'rides', rideId), {
        'call.status': 'connected',
        'call.connectedAtMs': Date.now(),
        'call.answer': { type: answer.type, sdp: answer.sdp || '' },
      });
    } catch (err) {
      cleanupMedia();
      setPhase('idle');
      setErrorMsg(
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Permite el micrófono para contestar la llamada.'
          : 'No se pudo conectar el audio de la llamada.',
      );
    }
  }, [rideId, setupPeerConnection, cleanupMedia]);

  // Solicitar consentimiento claro del micrófono la primera vez (política Play Store / App Store)
  const requestStartCall = useCallback(
    (targetName: string) => {
      if (!rideId || !role) return;
      setPeerName(targetName);
      const seen = typeof window !== 'undefined' && localStorage.getItem('llamago_mic_disclosure_v1') === '1';
      if (!seen) {
        setNeedMicConsent('start');
      } else {
        void performStartCall(targetName);
      }
    },
    [rideId, role, performStartCall],
  );

  const requestAnswerCall = useCallback(() => {
    const seen = typeof window !== 'undefined' && localStorage.getItem('llamago_mic_disclosure_v1') === '1';
    if (!seen) {
      setNeedMicConsent('answer');
    } else {
      void performAnswerCall();
    }
  }, [performAnswerCall]);

  const confirmMicConsent = useCallback(() => {
    try {
      localStorage.setItem('llamago_mic_disclosure_v1', '1');
    } catch {}
    const action = needMicConsent;
    setNeedMicConsent(null);
    if (action === 'start') void performStartCall(peerName);
    else if (action === 'answer') void performAnswerCall();
  }, [needMicConsent, peerName, performStartCall, performAnswerCall]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      localStreamRef.current?.getAudioTracks().forEach((t) => {
        t.enabled = !next;
      });
      haptics.selection();
      return next;
    });
  }, []);

  // Escuchar señalización de llamada en Firestore (rides/{rideId}.call)
  useEffect(() => {
    if (!rideId || !role) return;

    const unsub = onSnapshot(doc(db, 'rides', rideId), (snap) => {
      const data = snap.data();
      const call = data?.call as CallSignalDoc | undefined;
      if (!call || !call.callId) return;

      // Ignorar llamadas viejas (> 2 min sin conectar o ya terminadas)
      if (call.status === 'ended') {
        if (callIdRef.current === call.callId || phase === 'ringing') {
          callIdRef.current = null;
          isCallerRef.current = false;
          cleanupMedia();
          setPhase('idle');
        }
        return;
      }

      const ageMs = Date.now() - (call.startedAtMs || 0);
      if (call.status === 'ringing' && ageMs > 90_000) return;

      // Llamada entrante del otro rol
      if (call.status === 'ringing' && call.callerRole !== role) {
        pendingSignalRef.current = call;
        setPeerName(call.callerName);
        if (lastRungIdRef.current !== call.callId) {
          lastRungIdRef.current = call.callId;
          audio.messageReceived();
          haptics.heavy();
        }
        if (phase === 'idle') setPhase('ringing');
      }

      // Soy quien llamó y llegó la respuesta SDP
      if (isCallerRef.current && callIdRef.current === call.callId && pcRef.current) {
        const pc = pcRef.current;
        if (call.answer && !pc.currentRemoteDescription) {
          void pc
            .setRemoteDescription(new RTCSessionDescription(call.answer))
            .then(() => {
              connectedAtRef.current = call.connectedAtMs || Date.now();
              setPhase('connected');
            })
            .catch(() => {});
        }
        for (const raw of call.calleeIce || []) {
          if (!addedIceRef.current.has(raw)) {
            addedIceRef.current.add(raw);
            void pc.addIceCandidate(new RTCIceCandidate(JSON.parse(raw))).catch(() => {});
          }
        }
      }

      // Soy quien contestó y llegan ICE candidates del caller
      if (!isCallerRef.current && callIdRef.current === call.callId && pcRef.current) {
        const pc = pcRef.current;
        for (const raw of call.callerIce || []) {
          if (!addedIceRef.current.has(raw)) {
            addedIceRef.current.add(raw);
            void pc.addIceCandidate(new RTCIceCandidate(JSON.parse(raw))).catch(() => {});
          }
        }
      }
    });

    return () => unsub();
  }, [rideId, role, phase, cleanupMedia]);

  return {
    phase: rideId ? phase : 'idle',
    muted,
    elapsedSec,
    peerName,
    errorMsg,
    clearError: () => setErrorMsg(null),
    needMicConsent,
    confirmMicConsent,
    cancelMicConsent: () => setNeedMicConsent(null),
    requestStartCall,
    requestAnswerCall,
    toggleMute,
    endCall,
    bindRemoteAudio,
  };
}
