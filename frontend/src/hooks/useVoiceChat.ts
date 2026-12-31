import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';

interface UseVoiceChatOptions {
  enabled: boolean;
  socket: Socket | null;
  remoteUserIds: string[];
  onAudioLevelChange: (level: number, isMicOn: boolean) => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export function useVoiceChat({
  enabled,
  socket,
  remoteUserIds,
  onAudioLevelChange,
}: UseVoiceChatOptions) {
  const [isMicOn, setIsMicOn] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [localAudioLevel, setLocalAudioLevel] = useState(0);

  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudiosRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const onAudioLevelRef = useRef(onAudioLevelChange);
  onAudioLevelRef.current = onAudioLevelChange;

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.close();
      peersRef.current.delete(peerId);
    }
    const audioEl = remoteAudiosRef.current.get(peerId);
    if (audioEl) {
      audioEl.srcObject = null;
      audioEl.remove();
      remoteAudiosRef.current.delete(peerId);
    }
  }, []);

  const createPeerConnection = useCallback(
    (peerId: string): RTCPeerConnection => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);

      if (localStreamRef.current) {
        for (const track of localStreamRef.current.getTracks()) {
          pc.addTrack(track, localStreamRef.current);
        }
      }

      pc.onicecandidate = (e) => {
        if (e.candidate && socket && enabled) {
          socket.emit('voice:ice-candidate', {
            targetId: peerId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        const stream = e.streams[0];
        if (!stream) return;
        let audioEl = remoteAudiosRef.current.get(peerId);
        if (!audioEl) {
          audioEl = document.createElement('audio');
          audioEl.autoplay = true;
          audioEl.setAttribute('playsinline', 'true');
          remoteAudiosRef.current.set(peerId, audioEl);
        }
        audioEl.srcObject = stream;
        audioEl.play().catch(() => {
          // Autoplay may wait for next interaction
        });
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          cleanupPeer(peerId);
        }
      };

      peersRef.current.set(peerId, pc);
      return pc;
    },
    [cleanupPeer, enabled, socket]
  );

  // Listen to WebRTC signaling events ONLY when enabled (Private Rooms only)
  useEffect(() => {
    if (!socket || !enabled) return;

    const handleOffer = async (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => {
      try {
        const pc = createPeerConnection(payload.fromId);
        await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('voice:answer', { targetId: payload.fromId, sdp: answer });
      } catch {
        // Ignore transient negotiation race
      }
    };

    const handleAnswer = async (payload: { fromId: string; sdp: RTCSessionDescriptionInit }) => {
      try {
        const pc = peersRef.current.get(payload.fromId);
        if (pc) {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
        }
      } catch {
        // Ignore stale answer
      }
    };

    const handleIce = async (payload: { fromId: string; candidate: RTCIceCandidateInit }) => {
      try {
        const pc = peersRef.current.get(payload.fromId);
        if (pc && payload.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        }
      } catch {
        // Ignore ice race
      }
    };

    socket.on('voice:offer', handleOffer);
    socket.on('voice:answer', handleAnswer);
    socket.on('voice:ice-candidate', handleIce);

    return () => {
      socket.off('voice:offer', handleOffer);
      socket.off('voice:answer', handleAnswer);
      socket.off('voice:ice-candidate', handleIce);
    };
  }, [createPeerConnection, enabled, socket]);

  // Clean up disconnected peers
  useEffect(() => {
    const activeSet = new Set(remoteUserIds);
    for (const peerId of Array.from(peersRef.current.keys())) {
      if (!activeSet.has(peerId)) {
        cleanupPeer(peerId);
      }
    }
  }, [cleanupPeer, remoteUserIds]);

  const stopMic = useCallback(() => {
    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    for (const peerId of Array.from(peersRef.current.keys())) {
      cleanupPeer(peerId);
    }
    setIsMicOn(false);
    setLocalAudioLevel(0);
    onAudioLevelRef.current(0, false);
  }, [cleanupPeer]);

  // Automatically disable microphone & close WebRTC peers whenever voice is disabled (e.g., entering Public room)
  useEffect(() => {
    if (!enabled) {
      stopMic();
      setMicError(null);
    }
  }, [enabled, stopMic]);

  const toggleMic = useCallback(async () => {
    setMicError(null);
    if (!enabled) {
      stopMic();
      return;
    }
    if (isMicOn) {
      stopMic();
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setMicError('Trình duyệt không hỗ trợ micro hoặc kết nối chưa bảo mật.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      localStreamRef.current = stream;
      setIsMicOn(true);
      onAudioLevelRef.current(0.05, true);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = ctx;

        const bins = new Uint8Array(analyser.frequencyBinCount);
        meterTimerRef.current = window.setInterval(() => {
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i++) sum += bins[i];
          const avg = sum / bins.length / 110;
          const level = Math.min(1, Math.max(0, Number(avg.toFixed(2))));
          setLocalAudioLevel(level);
          onAudioLevelRef.current(level, true);
        }, 120);
      }

      if (socket) {
        for (const peerId of remoteUserIds) {
          const pc = createPeerConnection(peerId);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit('voice:offer', { targetId: peerId, sdp: offer });
        }
      }
    } catch {
      setMicError('Không tìm thấy micro hoặc chưa cấp quyền truy cập micro.');
      setIsMicOn(false);
    }
  }, [createPeerConnection, enabled, isMicOn, remoteUserIds, socket, stopMic]);

  useEffect(() => {
    return () => {
      stopMic();
    };
  }, [stopMic]);

  return {
    isMicOn,
    micError,
    localAudioLevel,
    toggleMic,
    stopMic,
    clearMicError: () => setMicError(null),
  };
}
