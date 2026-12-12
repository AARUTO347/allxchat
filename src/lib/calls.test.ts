import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createIceQueue,
  drainIceQueue,
  isTerminalCallStatus,
  mapConnectionPhase,
  mediaPermissionMessage,
  nextFacingMode,
} from './calls';

describe('nextFacingMode', () => {
  it('toggles user <-> environment', () => {
    expect(nextFacingMode('user')).toBe('environment');
    expect(nextFacingMode('environment')).toBe('user');
  });
});

describe('isTerminalCallStatus', () => {
  it('marks terminal statuses', () => {
    for (const s of ['rejected', 'busy', 'cancelled', 'ended', 'missed']) {
      expect(isTerminalCallStatus(s)).toBe(true);
    }
  });
  it('does not mark live statuses', () => {
    for (const s of ['ringing', 'accepted', null, undefined, '']) {
      expect(isTerminalCallStatus(s)).toBe(false);
    }
  });
});

describe('mapConnectionPhase', () => {
  it('maps connected', () => {
    expect(mapConnectionPhase('connected', 'completed')).toBe('connected');
  });
  it('maps failed from either signal', () => {
    expect(mapConnectionPhase('failed', 'checking')).toBe('failed');
    expect(mapConnectionPhase('connecting', 'failed')).toBe('failed');
  });
  it('maps disconnected to reconnecting', () => {
    expect(mapConnectionPhase('disconnected', 'disconnected')).toBe('reconnecting');
    expect(mapConnectionPhase('connecting', 'disconnected')).toBe('reconnecting');
  });
  it('maps closed', () => {
    expect(mapConnectionPhase('closed', 'closed')).toBe('closed');
  });
  it('maps new/checking to connecting', () => {
    expect(mapConnectionPhase('new', 'new')).toBe('connecting');
    expect(mapConnectionPhase('connecting', 'checking')).toBe('connecting');
  });
});

describe('mediaPermissionMessage', () => {
  const err = (name: string) => Object.assign(new Error('x'), { name });
  it('maps permission denial', () => {
    expect(mediaPermissionMessage(err('NotAllowedError'))).toContain('permission denied');
    expect(mediaPermissionMessage(err('SecurityError'))).toContain('permission denied');
  });
  it('maps missing device', () => {
    expect(mediaPermissionMessage(err('NotFoundError'))).toContain('No camera');
  });
  it('maps busy device', () => {
    expect(mediaPermissionMessage(err('NotReadableError'))).toContain('busy');
  });
  it('falls back generically', () => {
    expect(mediaPermissionMessage(new Error('boom'))).toContain('Unable to start the call');
    expect(mediaPermissionMessage(null)).toContain('Unable to start the call');
  });
});

describe('ICE queue', () => {
  beforeEach(() => {
    (globalThis as unknown as { RTCIceCandidate: unknown }).RTCIceCandidate = class {
      candidate: string;
      sdpMid: string | null;
      sdpMLineIndex: number | null;
      constructor(init: { candidate: string; sdpMid?: string | null; sdpMLineIndex?: number | null }) {
        this.candidate = init.candidate;
        this.sdpMid = init.sdpMid ?? null;
        this.sdpMLineIndex = init.sdpMLineIndex ?? null;
      }
    };
  });

  it('drains queued candidates in order after remote description', async () => {
    const added: unknown[] = [];
    const pc = {
      addIceCandidate: vi.fn(async (c: unknown) => {
        added.push(c);
      }),
    } as unknown as RTCPeerConnection;
    const queue = createIceQueue();
    queue.candidates.push(
      { candidate: 'candidate:1 1 udp 1 1.1.1.1 1 typ host', sdpMid: '0', sdpMLineIndex: 0 },
      { candidate: 'candidate:2 1 udp 1 1.1.1.2 2 typ host', sdpMid: '0', sdpMLineIndex: 0 },
    );
    await drainIceQueue(pc, queue);
    expect(queue.remoteSet).toBe(true);
    expect(queue.candidates).toEqual([]);
    expect(added).toHaveLength(2);
    expect(pc.addIceCandidate).toHaveBeenCalledTimes(2);
  });

  it('tolerates invalid candidates and still empties the queue', async () => {
    const pc = {
      addIceCandidate: vi.fn(async () => {
        throw new Error('bad candidate');
      }),
    } as unknown as RTCPeerConnection;
    const queue = createIceQueue();
    queue.candidates.push({ candidate: 'garbage' });
    await drainIceQueue(pc, queue);
    expect(queue.remoteSet).toBe(true);
    expect(queue.candidates).toEqual([]);
  });
});
