import { useEffect, useRef } from 'react';
import { Room, RoomEvent, Track } from 'livekit-client';
import { getAuthInstance } from '../../lib/firebase';
import type { Conversation, Profile } from '../../types/chat';

interface GroupCallRoomProps {
  conversation: Conversation;
  profile: Profile;
  onError?: (message: string) => void;
}

// Group calling via LiveKit SFU — rendered ONLY when configured.
// Server: netlify/functions/livekit-token.js (membership-checked JWT).
// Client config: VITE_LIVEKIT_URL must be set at build time to the same
// wss:// URL the server env LIVEKIT_URL points at. Without it, ChatPage
// never mounts this component (no fake UI).
export function isGroupCallConfigured(): boolean {
  return Boolean((import.meta.env.VITE_LIVEKIT_URL as string | undefined)?.trim());
}

export function GroupCallRoom({ conversation, profile, onError }: GroupCallRoomProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const roomRef = useRef<Room | null>(null);

  useEffect(() => {
    let disposed = false;
    const container = containerRef.current;
    if (!container) return;

    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;

    const renderParticipant = (
      identity: string,
      pub: { track?: { attach: (el: HTMLElement) => void; detach: (el: HTMLElement) => void } | null },
    ) => {
      const existing = container.querySelector(`[data-identity="${CSS.escape(identity)}"]`);
      if (existing) return;
      const tile = document.createElement('div');
      tile.className =
        'relative aspect-video w-full overflow-hidden rounded-xl bg-[#111b21]';
      tile.dataset.identity = identity;
      const label = document.createElement('div');
      label.className =
        'absolute bottom-2 left-2 z-10 rounded-full bg-black/60 px-2 py-0.5 text-[11px] text-white';
      label.textContent = identity === profile.id ? 'You' : identity;
      tile.appendChild(label);
      container.appendChild(tile);
      const track = pub.track;
      if (track) {
        const el = document.createElement('video');
        el.className = 'h-full w-full object-cover';
        el.autoplay = true;
        el.playsInline = true;
        track.attach(el);
        tile.prepend(el);
      }
    };

    room.on(RoomEvent.TrackSubscribed, (track, _publication, participant) => {
      if (track.kind === Track.Kind.Video) {
        renderParticipant(participant.identity, { track });
      }
    });
    room.on(RoomEvent.TrackUnsubscribed, (_track, _pub, participant) => {
      const tile = container.querySelector(`[data-identity="${CSS.escape(participant.identity)}"]`);
      tile?.remove();
    });
    room.on(RoomEvent.ParticipantDisconnected, (participant) => {
      const tile = container.querySelector(`[data-identity="${CSS.escape(participant.identity)}"]`);
      tile?.remove();
    });
    room.on(RoomEvent.Disconnected, () => {
      container.innerHTML = '';
    });

    (async () => {
      try {
        const user = getAuthInstance().currentUser;
        if (!user) throw new Error('Sign in to join the group call.');
        const idToken = await user.getIdToken();
        const res = await fetch('/.netlify/functions/livekit-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            conversationId: conversation.id,
            displayName: profile.display_name,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          token?: string;
          url?: string;
          error?: string;
        };
        if (!res.ok || !data.token || !data.url) {
          throw new Error(data.error || 'Group calling is unavailable right now.');
        }
        if (disposed) return;
        await room.connect(data.url, data.token);
        if (disposed) return;
        await room.localParticipant.setCameraEnabled(true);
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch (err) {
        if (!disposed) {
          onError?.(err instanceof Error ? err.message : 'Unable to join group call.');
        }
      }
    })();

    return () => {
      disposed = true;
      void room.disconnect().catch(() => undefined);
      roomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, profile.id]);

  return (
    <div
      ref={containerRef}
      className="grid max-h-[60dvh] grid-cols-2 gap-2 overflow-y-auto p-2 sm:grid-cols-3"
      aria-label="Group call"
    />
  );
}
