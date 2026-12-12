import { useCallback, useEffect, useRef, useState } from 'react';
import {
  acceptCall,
  cleanup,
  endCall,
  initiateCall,
  mediaPermissionMessage,
  onIncomingCall,
  rejectCall,
  removeCall,
  type CallHandle,
  type CallType,
  type ConnectionPhase,
  type IncomingCallEntry,
} from '../lib/calls';
import toast from 'react-hot-toast';
import { onValue, ref, remove } from 'firebase/database';
import { getRtdb } from '../lib/firebase';
import { setCallStatus } from '../lib/calls';
import { insertMessage, fetchProfileById } from '../lib/chatApi';
import { currentUserId as getCurrentUserId } from '../lib/chatApi';
import type { Conversation } from '../types/chat';

// Ringtone for incoming calls
function playRingtone(): () => void {
  const AudioCtx = (window as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext || (window as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return () => {};
  const ctx = new AudioCtx();
  let stopped = false;
  const play = () => {
    if (stopped) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 440;
    gain.gain.value = 0.08;
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
    setTimeout(() => {
      if (stopped) return;
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.frequency.value = 480;
      gain2.gain.value = 0.08;
      osc2.start();
      osc2.stop(ctx.currentTime + 0.15);
    }, 200);
  };
  const interval = setInterval(play, 1500);
  play();
  return () => {
    stopped = true;
    clearInterval(interval);
    ctx.close().catch(() => {});
  };
}
export function useCall(conversation: Conversation | null, currentUserId: string) {
  const [activeCall, setActiveCall] = useState<CallHandle | null>(null);
  const [incomingCall, setIncomingCall] = useState<{
    callId: string;
    type: CallType;
    callerName: string;
    conversationId?: string;
    callerId?: string;
  } | null>(null);
  const [callModalOpen, setCallModalOpen] = useState(false);
  const [isIncoming, setIsIncoming] = useState(false);
  const [connectionPhase, setConnectionPhase] = useState<ConnectionPhase>('ringing');
  const activeCallRef = useRef<CallHandle | null>(null);
  const callStartRef = useRef<number | null>(null);
  const terminatingRef = useRef(false);
  const acceptedRef = useRef(false);
  const statusUnsubRef = useRef<(() => void) | null>(null);
  const missedTimerRef = useRef<number | null>(null);
  const ringingCallIdRef = useRef<string | null>(null);

  const clearMissedTimer = useCallback(() => {
    if (missedTimerRef.current !== null) {
      window.clearTimeout(missedTimerRef.current);
      missedTimerRef.current = null;
    }
  }, []);

  const incomingUnsubRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  // Listen for incoming calls
  useEffect(() => {
    if (!conversation || conversation.is_group) return;
    const unsub = onIncomingCall(conversation.id, currentUserId, (callId, data) => {
      if (activeCallRef.current) {
        // Already in a call: tell the caller we are busy instead of ignoring.
        void setCallStatus(conversation.id, callId, 'busy')
          .then(() => removeCall(conversation.id, callId))
          .catch(() => {});
        return;
      }
      if (ringingCallIdRef.current === callId) return; // ringtone already playing for this call
      ringingCallIdRef.current = callId;
      const otherUser = conversation.other_user;
      setIncomingCall({
        callId,
        type: data.type,
        callerName: otherUser?.display_name || otherUser?.username || 'Unknown',
        conversationId: conversation.id,
        callerId: data.callerId,
      });
      setIsIncoming(true);
      setCallModalOpen(true);
      // Play ringtone (once per call)
      const stopRingtone = playRingtone();
      (window as { __stopRingtone?: () => void }).__stopRingtone = stopRingtone;
    });
    incomingUnsubRef.current = unsub;
    return () => {
      unsub();
      incomingUnsubRef.current = null;
      if ((window as { __stopRingtone?: () => void }).__stopRingtone) {
        (window as { __stopRingtone?: () => void }).__stopRingtone!();
        delete (window as { __stopRingtone?: () => void }).__stopRingtone;
      }
      ringingCallIdRef.current = null;
    };
  }, [conversation, currentUserId]);

  // Global incoming-call surface: mirror entries appear regardless of which
  // conversation/screen is open (per-conversation listener above is deduped).
  useEffect(() => {
    if (!currentUserId) return;
    const unsub = onValue(ref(getRtdb(), `incomingCalls/${currentUserId}`), (snap) => {
      if (!snap.exists()) return;
      const entries = snap.val() as Record<string, IncomingCallEntry>;
      const sorted = Object.entries(entries).sort(
        (a, b) => new Date(a[1].createdAt).getTime() - new Date(b[1].createdAt).getTime(),
      );
      for (const [callId, entry] of sorted) {
        const ageMs = Date.now() - new Date(entry.createdAt).getTime();
        if (Number.isFinite(ageMs) && ageMs > 90_000) {
          // Stale mirror (caller died): clean up and ignore.
          void remove(ref(getRtdb(), `incomingCalls/${currentUserId}/${callId}`)).catch(() => {});
          continue;
        }
        if (ringingCallIdRef.current === callId) return;
        if (activeCallRef.current) {
          void setCallStatus(entry.conversationId, callId, 'busy')
            .then(() => removeCall(entry.conversationId, callId))
            .catch(() => {});
          return;
        }
        ringingCallIdRef.current = callId;
        setIncomingCall({
          callId,
          type: entry.type,
          callerName: 'Unknown',
          conversationId: entry.conversationId,
          callerId: entry.callerId,
        });
        setIsIncoming(true);
        setCallModalOpen(true);
        const stopRingtone = playRingtone();
        (window as { __stopRingtone?: () => void }).__stopRingtone = stopRingtone;
        void fetchProfileById(entry.callerId).then((profile) => {
          if (!profile || ringingCallIdRef.current !== callId) return;
          setIncomingCall((prev) =>
            prev && prev.callId === callId
              ? { ...prev, callerName: profile.display_name || profile.username || 'Unknown' }
              : prev,
          );
        });
        return;
      }
    });
    return () => unsub();
  }, [currentUserId]);

  const startCall = useCallback(
    async (type: CallType) => {
      if (!conversation || conversation.is_group) return;
      const otherUserId = conversation.other_user?.id;
      if (!otherUserId) return;
      terminatingRef.current = false;
      acceptedRef.current = false;
      clearMissedTimer();
      setConnectionPhase('ringing');
      try {
        const handle = await initiateCall(conversation.id, otherUserId, type, {
          onConnectionState: (phase) => setConnectionPhase(phase),
        });
        setActiveCall(handle);
        setIsIncoming(false);
        setCallModalOpen(true);
        callStartRef.current = Date.now();

        // Missed-call timeout (caller side): if not accepted within 30s, mark missed.
        const missedTimer = window.setTimeout(async () => {
          missedTimerRef.current = null;
          if (terminatingRef.current) return;
          terminatingRef.current = true;
          try {
            await setCallStatus(conversation.id, handle.callId, 'missed');
            await removeCall(conversation.id, handle.callId);
          } catch {
            // ignore
          }
          try {
            cleanup(handle);
          } catch {
            // ignore
          }
          setActiveCall(null);
          setIncomingCall(null);
          setIsIncoming(false);
          setCallModalOpen(false);
          // Caller writes a missed-call log message.
          try {
            const icon = type === 'video' ? '📹' : '📞';
            await insertMessage({
              conversationId: conversation.id,
              senderId: getCurrentUserId(),
              clientId: `call_${Date.now()}`,
              content: `${icon} ${type === 'video' ? 'Video' : 'Voice'} call · missed`,
              messageType: 'call',
            });
          } catch {
            // ignore
          }
        }, 30000);
        missedTimerRef.current = missedTimer;

        // Listen for callee-side status changes to terminate cleanly.
        const unsub = onValue(
          ref(getRtdb(), `calls/${conversation.id}/${handle.callId}/status`),
          (snap) => {
            const st = snap.val() as string;
            if (st === 'accepted') {
              acceptedRef.current = true;
              clearMissedTimer();
              callStartRef.current = Date.now();
              return;
            }
            if (st === 'rejected' || st === 'busy' || st === 'cancelled' || st === 'ended' || st === 'missed') {
              clearMissedTimer();
              if (terminatingRef.current) return;
              terminatingRef.current = true;
              const type = handle.type;
              try {
                cleanup(handle);
              } catch {
                // ignore
              }
              setActiveCall(null);
              setIncomingCall(null);
              setIsIncoming(false);
              setCallModalOpen(false);
              if (statusUnsubRef.current) {
                statusUnsubRef.current();
                statusUnsubRef.current = null;
              }
              if (st === 'rejected' || st === 'busy') {
                const icon = type === 'video' ? '📹' : '📞';
                insertMessage({
                  conversationId: conversation.id,
                  senderId: getCurrentUserId(),
                  clientId: `call_${Date.now()}`,
                  content: `${icon} ${type === 'video' ? 'Video' : 'Voice'} call · ${st === 'busy' ? 'busy' : 'declined'}`,
                  messageType: 'call',
                }).catch(() => {});
              }
            }
          },
        );
        statusUnsubRef.current = unsub;
      } catch (err) {
        console.error('Failed to start call:', err);
        toast.error(mediaPermissionMessage(err));
      }
    },
    [conversation, clearMissedTimer],
  );

  const acceptIncoming = useCallback(async () => {
    if ((window as { __stopRingtone?: () => void }).__stopRingtone) {
      (window as { __stopRingtone?: () => void }).__stopRingtone!();
      delete (window as { __stopRingtone?: () => void }).__stopRingtone;
    }
    const convId = incomingCall?.conversationId || conversation?.id;
    if (!incomingCall || !convId) return;
    terminatingRef.current = false;
    try {
      const handle = await acceptCall(convId, incomingCall.callId, incomingCall.type, {
        onConnectionState: (phase) => setConnectionPhase(phase),
      });
      setActiveCall(handle);
      setIsIncoming(false);
      acceptedRef.current = true;
      callStartRef.current = Date.now();
      // Keep modal open, now in active call mode
      const unsub = onValue(
        ref(getRtdb(), `calls/${convId}/${incomingCall.callId}/status`),
        (snap) => {
          const st = snap.val() as string;
          if (st === 'ended' || st === 'rejected' || st === 'busy' || st === 'cancelled' || st === 'missed') {
            if (terminatingRef.current) return;
            terminatingRef.current = true;
            try {
              cleanup(handle);
            } catch {
              // ignore
            }
            setActiveCall(null);
            setIncomingCall(null);
            setIsIncoming(false);
            setCallModalOpen(false);
            setConnectionPhase('ringing');
            if (statusUnsubRef.current) {
              statusUnsubRef.current();
              statusUnsubRef.current = null;
            }
          }
        },
      );
      statusUnsubRef.current = unsub;
    } catch (err) {
      console.error('Failed to accept call:', err);
      toast.error(mediaPermissionMessage(err));
      setCallModalOpen(false);
      setIncomingCall(null);
      ringingCallIdRef.current = null;
    }
  }, [incomingCall, conversation]);

  const rejectIncoming = useCallback(async () => {
    if ((window as { __stopRingtone?: () => void }).__stopRingtone) {
      (window as { __stopRingtone?: () => void }).__stopRingtone!();
      delete (window as { __stopRingtone?: () => void }).__stopRingtone;
    }
    const convId = incomingCall?.conversationId || conversation?.id;
    if (!incomingCall || !convId) return;
    try {
      await rejectCall(convId, incomingCall.callId);
      await removeCall(convId, incomingCall.callId);
    } catch {
      // ignore
    }
    ringingCallIdRef.current = null;
    setIncomingCall(null);
    setIsIncoming(false);
    setCallModalOpen(false);
  }, [incomingCall, conversation]);

  const endActiveCall = useCallback(async () => {
    clearMissedTimer();
    const handle = activeCallRef.current;
    if (handle) {
      terminatingRef.current = true;
      const isCaller = handle.isCaller;
      const type = handle.type;
      const wasAccepted = acceptedRef.current;
      const startedAt = callStartRef.current;
      try {
        if (wasAccepted) {
          await endCall(handle.conversationId, handle.callId);
        } else {
          await setCallStatus(handle.conversationId, handle.callId, 'cancelled');
        }
        await removeCall(handle.conversationId, handle.callId);
      } catch {
        // ignore
      }
      cleanup(handle);
      setActiveCall(null);
      if (statusUnsubRef.current) {
        statusUnsubRef.current();
        statusUnsubRef.current = null;
      }
      // Caller writes a call-log message with duration.
      if (isCaller && handle.conversationId) {
        try {
          const durationSec = startedAt ? Math.max(0, Math.round((Date.now() - startedAt) / 1000)) : 0;
          const m = Math.floor(durationSec / 60);
          const sec = durationSec % 60;
          const icon = type === 'video' ? '📹' : '📞';
          const label = wasAccepted
            ? `${icon} ${type === 'video' ? 'Video' : 'Voice'} call · ${m}:${sec.toString().padStart(2, '0')}`
            : `${icon} ${type === 'video' ? 'Video' : 'Voice'} call · cancelled`;
          await insertMessage({
            conversationId: handle.conversationId,
            senderId: getCurrentUserId(),
            clientId: `call_${Date.now()}`,
            content: label,
            messageType: 'call',
          });
        } catch {
          // ignore
        }
      }
    }
    callStartRef.current = null;
    acceptedRef.current = false;
    ringingCallIdRef.current = null;
    setIncomingCall(null);
    setIsIncoming(false);
    setCallModalOpen(false);
    setConnectionPhase('ringing');
  }, [clearMissedTimer]);

  // Close incoming modal if the caller cancels/misses/ends before accept.
  useEffect(() => {
    const watchedConvId = incomingCall?.conversationId || conversation?.id;
    if (!incomingCall || !watchedConvId) return;
    const unsub = onValue(
      ref(getRtdb(), `calls/${watchedConvId}/${incomingCall.callId}/status`),
      (snap) => {
        const st = snap.val() as string;
        if (st === 'cancelled' || st === 'missed' || st === 'ended' || st === 'rejected' || st === 'busy') {
          if ((window as { __stopRingtone?: () => void }).__stopRingtone) {
            (window as { __stopRingtone?: () => void }).__stopRingtone!();
            delete (window as { __stopRingtone?: () => void }).__stopRingtone;
          }
          setIncomingCall(null);
          setIsIncoming(false);
          setCallModalOpen(false);
        }
      },
    );
    return () => unsub();
  }, [incomingCall, conversation]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      terminatingRef.current = true;
      clearMissedTimer();
      if (statusUnsubRef.current) {
        try {
          statusUnsubRef.current();
        } catch {
          // ignore
        }
        statusUnsubRef.current = null;
      }
      if (activeCallRef.current) {
        cleanup(activeCallRef.current);
      }
    };
  }, [clearMissedTimer]);

  return {
    activeCall,
    incomingCall,
    callModalOpen,
    isIncoming,
    connectionPhase,
    startCall,
    acceptIncoming,
    rejectIncoming,
    endActiveCall,
    setCallModalOpen,
  };
}