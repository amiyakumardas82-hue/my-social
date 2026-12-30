import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  AlertCircle,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { triggerHaptic } from '../lib/haptics';
import { CallSession, UserProfile } from '../types/social';
import { Avatar } from './Avatar';

interface CallModalProps {
  currentUser: UserProfile;
  peer: UserProfile | null;
  callSession: CallSession;
  role: 'caller' | 'callee';
  onClose: () => void;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function candidateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function CallModal({
  currentUser,
  peer,
  callSession,
  role,
  onClose,
}: CallModalProps) {
  const [status, setStatus] = useState<string>(
    role === 'caller' ? 'Calling…' : `Incoming ${callSession.mode} call`,
  );
  const [error, setError] = useState<string>('');
  const [accepted, setAccepted] = useState<boolean>(callSession.status === 'accepted');
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(callSession.mode === 'audio');
  const [remoteConnected, setRemoteConnected] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const startedRef = useRef(false);
  const closedRef = useRef(false);
  const appliedCandidatesRef = useRef<Set<string>>(new Set());

  function stopMedia() {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
  }

  async function endCall(finalStatus: 'ended' | 'declined' = 'ended') {
    if (closedRef.current) return;
    closedRef.current = true;
    triggerHaptic('medium');
    stopMedia();
    try {
      await updateDoc(doc(db, 'calls', callSession.id), {
        status: finalStatus,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if already ended
    }
    onClose();
  }

  async function setupPeerConnection(isCaller: boolean, offerFromDoc?: RTCSessionDescriptionInit) {
    if (startedRef.current) return;
    startedRef.current = true;
    setError('');

    if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
      setError('WebRTC calling is not supported in this browser.');
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callSession.mode === 'video',
      });
    } catch (err) {
      const msg =
        err instanceof Error && err.name === 'NotAllowedError'
          ? 'Camera or microphone permission was denied.'
          : 'Unable to access microphone or camera on this device.';
      setError(msg);
      setStatus('Permission needed');
      return;
    }

    localStreamRef.current = stream;
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }

    const pc = new RTCPeerConnection(RTC_CONFIG);
    pcRef.current = pc;

    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (!remoteStream) return;
      if (callSession.mode === 'video' && remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
      }
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
      }
      setRemoteConnected(true);
      setStatus('Connected');
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate) return;
      const cid = candidateId(currentUser.uid.slice(0, 6));
      void setDoc(doc(db, 'calls', callSession.id, 'candidates', cid), {
        senderId: currentUser.uid,
        candidate: event.candidate.toJSON(),
      }).catch(() => {});
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setRemoteConnected(true);
        setStatus('Connected');
      } else if (pc.connectionState === 'failed') {
        setError('Connection failed. Strict mobile networks require a TURN relay server.');
      } else if (pc.connectionState === 'disconnected') {
        setStatus('Reconnecting…');
      }
    };

    try {
      if (isCaller) {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await updateDoc(doc(db, 'calls', callSession.id), {
          offer: { type: offer.type, sdp: offer.sdp },
          status: 'ringing',
          updatedAt: serverTimestamp(),
        });
        setStatus('Ringing…');
      } else if (offerFromDoc) {
        await pc.setRemoteDescription(new RTCSessionDescription(offerFromDoc));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await updateDoc(doc(db, 'calls', callSession.id), {
          answer: { type: answer.type, sdp: answer.sdp },
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        setAccepted(true);
        setStatus('Connecting…');
      }
    } catch {
      setError('Could not complete WebRTC signaling.');
    }
  }

  // Caller initializes offer right away
  useEffect(() => {
    if (role === 'caller') {
      void setupPeerConnection(true);
    }
    return () => {
      stopMedia();
    };
  }, [callSession.id, role]);

  // Listen to call document changes (answer, status)
  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'calls', callSession.id), (snap) => {
      if (!snap.exists()) {
        if (!closedRef.current) {
          closedRef.current = true;
          stopMedia();
          onClose();
        }
        return;
      }
      const data = snap.data() as Omit<CallSession, 'id'>;
      if (data.status === 'declined' || data.status === 'ended') {
        if (!closedRef.current) {
          closedRef.current = true;
          stopMedia();
          onClose();
        }
        return;
      }
      if (role === 'caller' && data.status === 'accepted') {
        setAccepted(true);
        if (data.answer && pcRef.current && !pcRef.current.remoteDescription) {
          void pcRef.current
            .setRemoteDescription(new RTCSessionDescription(data.answer))
            .then(() => setStatus('Connecting…'))
            .catch(() => {});
        }
      }
    });
    return unsub;
  }, [callSession.id, role, onClose]);

  // Listen to remote ICE candidates
  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'calls', callSession.id, 'candidates'),
      (snap) => {
        const pc = pcRef.current;
        if (!pc) return;
        snap.docs.forEach((d) => {
          if (appliedCandidatesRef.current.has(d.id)) return;
          const data = d.data() as { senderId?: string; candidate?: RTCIceCandidateInit };
          if (data.senderId === currentUser.uid || !data.candidate) return;
          appliedCandidatesRef.current.add(d.id);
          void pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
        });
      },
    );
    return unsub;
  }, [callSession.id, currentUser.uid]);

  function handleToggleMute() {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  }

  function handleToggleCam() {
    if (callSession.mode !== 'video') return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#09090D]/95 backdrop-blur-xl p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex h-full max-h-[680px] w-full max-w-md flex-col justify-between overflow-hidden rounded-[36px] border border-white/15 bg-[#121218] p-6 text-white shadow-2xl"
      >
        {/* Remote Video Layer */}
        {callSession.mode === 'video' && (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
              remoteConnected ? 'opacity-100' : 'opacity-0'
            }`}
          />
        )}
        <audio ref={remoteAudioRef} autoPlay />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/60 via-black/20 to-black/80" />

        {/* Local PiP Video */}
        {callSession.mode === 'video' && !camOff && (
          <video
            ref={localVideoRef}
            autoPlay
            muted
            playsInline
            className="absolute right-4 top-4 z-20 h-32 w-24 rounded-2xl border border-white/25 object-cover shadow-lg bg-black"
          />
        )}

        {/* Caller Identity */}
        <div className="relative z-10 flex flex-col items-center text-center pt-8">
          <Avatar
            name={peer?.displayName || 'Member'}
            src={peer?.avatarUrl}
            size="xl"
            ring
            accentTheme={peer?.accentTheme}
          />
          <h3 className="mt-4 text-2xl font-bold tracking-tight">
            {peer?.displayName || 'Member'}
          </h3>
          <p className="mt-1 text-sm text-white/75">{status}</p>
          <p className="mt-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-medium uppercase tracking-wider text-white/70">
            WebRTC {callSession.mode} call
          </p>
        </div>

        {/* Honest Error / TURN Info */}
        <div className="relative z-10 space-y-2">
          {error && (
            <div className="flex items-start gap-2 rounded-2xl border border-rose-400/35 bg-rose-500/20 px-4 py-3 text-xs text-rose-100">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
          <p className="text-center text-[10px] leading-relaxed text-white/45">
            Direct peer-to-peer WebRTC using STUN signaling. Cross-carrier mobile calls require a configured TURN server or LiveKit/Agora relay.
          </p>
        </div>

        {/* Controls */}
        <div className="relative z-10 flex items-center justify-center gap-4 pb-2">
          {role === 'callee' && !accepted ? (
            <>
              <button
                type="button"
                onClick={() => void endCall('declined')}
                aria-label="Decline call"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg hover:bg-rose-600 cursor-pointer"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('medium');
                  if (callSession.offer) {
                    void setupPeerConnection(false, callSession.offer);
                  } else {
                    setError('Waiting for caller offer signal…');
                  }
                }}
                aria-label="Accept call"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg hover:bg-emerald-600 cursor-pointer"
              >
                <Phone className="h-6 w-6" />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors cursor-pointer ${
                  muted ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
              </button>
              {callSession.mode === 'video' && (
                <button
                  type="button"
                  onClick={handleToggleCam}
                  aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors cursor-pointer ${
                    camOff ? 'bg-white text-black' : 'bg-white/15 text-white hover:bg-white/25'
                  }`}
                >
                  {camOff ? <VideoOff className="h-5 w-5" /> : <Video className="h-5 w-5" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => void endCall('ended')}
                aria-label="End call"
                className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-500 text-white shadow-lg hover:bg-rose-600 cursor-pointer"
              >
                <PhoneOff className="h-6 w-6" />
              </button>
            </>
          )}
        </div>
      </motion.div>
    </div>
  );
}
