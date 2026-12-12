import { useEffect, useRef, useState } from 'react';
import {
  Maximize,
  Mic,
  MicOff,
  MonitorOff,
  MonitorUp,
  Phone,
  PhoneOff,
  PictureInPicture2,
  RotateCw,
  Video,
  VideoOff,
} from 'lucide-react';
import { Modal } from '../ui/Primitives';
import {
  listAudioInputDevices,
  startScreenShare,
  stopScreenShare,
  switchAudioDevice,
  switchCamera,
  type CallHandle,
  type CallType,
  type ConnectionPhase,
  type MediaDeviceOption,
} from '../../lib/calls';
import toast from 'react-hot-toast';

interface CallModalProps {
  open: boolean;
  callHandle: CallHandle | null;
  remoteName: string;
  onEnd: () => void;
  onAccept?: () => void;
  onReject?: () => void;
  isIncoming?: boolean;
  callType?: CallType;
  connectionPhase?: ConnectionPhase;
}

function phaseLabel(phase: ConnectionPhase): string {
  switch (phase) {
    case 'ringing':
      return 'Calling…';
    case 'connecting':
      return 'Connecting…';
    case 'reconnecting':
      return 'Reconnecting…';
    case 'connected':
      return 'Connected';
    case 'failed':
      return 'Connection failed';
    case 'closed':
      return 'Call ended';
    default:
      return 'Connecting…';
  }
}

export function CallModal({
  open,
  callHandle,
  remoteName,
  onEnd,
  onAccept,
  onReject,
  isIncoming = false,
  callType = 'voice',
  connectionPhase = 'ringing',
}: CallModalProps) {
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [muted, setMuted] = useState(false);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceOption[]>([]);
  const [selectedAudioDevice, setSelectedAudioDevice] = useState<string>('');
  const [videoOff, setVideoOff] = useState(false);
  const [duration, setDuration] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Reset per-call UI state when the call changes.
  useEffect(() => {
    setMuted(false);
    setVideoOff(false);
    setDuration(0);
    setSharing(false);
  }, [callHandle?.callId]);

  useEffect(() => {
    if (!callHandle) return;
    const setupStreams = () => {
      // Assign only when changed: reassigning srcObject resets playback of
      // the remote element (verified live — remote video froze at 0x0).
      // Tracks added later to the same MediaStream are picked up automatically.
      const localEl = localVideoRef.current;
      if (localEl && callHandle.localStream && localEl.srcObject !== callHandle.localStream) {
        localEl.srcObject = callHandle.localStream;
        localEl.play().catch(() => {});
      }
      const remoteEl = remoteVideoRef.current;
      if (remoteEl && callHandle.remoteStream && remoteEl.srcObject !== callHandle.remoteStream) {
        remoteEl.srcObject = callHandle.remoteStream;
        remoteEl.play().catch(() => {});
      }
    };
    setupStreams();
    const interval = setInterval(setupStreams, 500);
    return () => clearInterval(interval);
  }, [callHandle]);

  // Duration counts only once the WebRTC connection is actually established.
  useEffect(() => {
    if (!open || isIncoming || connectionPhase !== 'connected') return;
    const timer = setInterval(() => setDuration((d) => d + 1), 1000);
    return () => clearInterval(timer);
  }, [open, isIncoming, connectionPhase]);

  useEffect(() => {
    if (!open || isIncoming) return;
    let active = true;
    void listAudioInputDevices().then((devices) => {
      if (active) setAudioDevices(devices);
    });
    return () => {
      active = false;
    };
  }, [open, isIncoming, callHandle?.callId]);

  const handleSelectAudioDevice = async (deviceId: string) => {
    setSelectedAudioDevice(deviceId);
    if (!callHandle || !deviceId || busyAction) return;
    setBusyAction(true);
    try {
      await switchAudioDevice(callHandle, deviceId);
      toast.success('Microphone switched.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to switch microphone.');
    } finally {
      setBusyAction(false);
    }
  };

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, '0')}`;
  };

  const toggleMute = () => {
    if (!callHandle) return;
    callHandle.localStream.getAudioTracks().forEach((t) => {
      t.enabled = muted;
    });
    setMuted(!muted);
  };

  const toggleVideo = () => {
    if (!callHandle) return;
    callHandle.localStream.getVideoTracks().forEach((t) => {
      t.enabled = videoOff;
    });
    setVideoOff(!videoOff);
  };

  const handleSwitchCamera = async () => {
    if (!callHandle || busyAction) return;
    setBusyAction(true);
    try {
      await switchCamera(callHandle);
      setSharing(false);
      setVideoOff(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to switch camera.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleToggleShare = async () => {
    if (!callHandle || busyAction) return;
    setBusyAction(true);
    try {
      if (sharing) {
        await stopScreenShare(callHandle);
        setSharing(false);
      } else {
        await startScreenShare(callHandle);
        setSharing(true);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Unable to share screen.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await containerRef.current?.requestFullscreen();
      }
    } catch {
      toast.error('Fullscreen is not available.');
    }
  };

  const handlePiP = async () => {
    const video = remoteVideoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (document.pictureInPictureEnabled) {
        await video.requestPictureInPicture();
      } else {
        toast.error('Picture-in-picture is not supported here.');
      }
    } catch {
      toast.error('Picture-in-picture is not available.');
    }
  };

  const statusText =
    connectionPhase === 'connected'
      ? formatDuration(duration)
      : phaseLabel(connectionPhase);

  if (isIncoming) {
    return (
      <Modal open={open} onClose={() => onReject?.()} title={`Incoming ${callType} call`} size="sm">
        <div className="flex flex-col items-center gap-6 p-6">
          <div className="flex h-20 w-20 items-center justify-center rounded-full bg-brand-100 text-brand-600 dark:bg-brand-500/20 dark:text-brand-300">
            {callType === 'video' ? <Video size={32} /> : <Phone size={32} />}
          </div>
          <div className="text-center">
            <p className="text-lg font-semibold text-[#111b21] dark:text-[#e9edef]">{remoteName}</p>
            <p className="text-sm text-[#667781] dark:text-[#8696a0]">
              Incoming {callType} call…
            </p>
          </div>
          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => onReject?.()}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
              aria-label="Reject call"
            >
              <PhoneOff size={24} />
            </button>
            <button
              type="button"
              onClick={() => onAccept?.()}
              className="flex h-14 w-14 items-center justify-center rounded-full bg-green-500 text-white shadow-lg transition hover:bg-green-600"
              aria-label="Accept call"
            >
              <Phone size={24} />
            </button>
          </div>
        </div>
      </Modal>
    );
  }

  const btnBase =
    'flex h-12 w-12 items-center justify-center rounded-full transition disabled:opacity-50';

  return (
    <Modal open={open} onClose={onEnd} title={`${callType === 'video' ? 'Video' : 'Voice'} call`} size="lg">
      <div className="flex flex-col gap-4 p-4" ref={containerRef}>
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl bg-[#111b21]">
          {callType === 'video' ? (
            <>
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="absolute bottom-3 right-3 h-24 w-32 rounded-xl border-2 border-white/20 object-cover shadow-lg"
              />
              <div className="absolute left-3 top-3 flex items-center gap-2">
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium text-white ${
                    connectionPhase === 'connected'
                      ? 'bg-green-600/90'
                      : connectionPhase === 'failed' || connectionPhase === 'reconnecting'
                        ? 'bg-red-600/90'
                        : 'bg-black/60'
                  }`}
                >
                  {statusText}
                </span>
                {sharing && (
                  <span className="rounded-full bg-brand-600/90 px-2.5 py-1 text-[11px] font-medium text-white">
                    Sharing screen
                  </span>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-600 text-white">
                  <Phone size={40} />
                </div>
                <p className="text-lg font-semibold text-white">{remoteName}</p>
                <p className="text-sm text-white/70">{statusText}</p>
                {sharing && (
                  <span className="rounded-full bg-brand-600/90 px-2.5 py-1 text-[11px] font-medium text-white">
                    Sharing screen
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {callType === 'video' && (
          <div className="text-center text-sm text-[#667781] dark:text-[#8696a0]">{statusText}</div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={toggleMute}
            className={`${btnBase} ${
              muted ? 'bg-red-500 text-white' : 'bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]'
            }`}
            aria-label={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
          {audioDevices.length > 1 && (
            <select
              value={selectedAudioDevice}
              onChange={(e) => void handleSelectAudioDevice(e.target.value)}
              disabled={busyAction}
              className="h-12 max-w-[180px] rounded-full bg-[#f0f2f5] px-3 text-sm text-[#111b21] outline-none dark:bg-[#2a3942] dark:text-[#e9edef]"
              aria-label="Microphone"
              title="Microphone"
            >
              <option value="">Microphone (default)</option>
              {audioDevices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          )}
          {callType === 'video' && (
            <>
              <button
                type="button"
                onClick={toggleVideo}
                className={`${btnBase} ${
                  videoOff ? 'bg-red-500 text-white' : 'bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]'
                }`}
                aria-label={videoOff ? 'Turn on camera' : 'Turn off camera'}
              >
                {videoOff ? <VideoOff size={20} /> : <Video size={20} />}
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchCamera()}
                disabled={busyAction}
                className={`${btnBase} bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]`}
                aria-label="Switch camera"
                title="Switch camera"
              >
                <RotateCw size={20} />
              </button>
              <button
                type="button"
                onClick={() => void handlePiP()}
                className={`${btnBase} bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]`}
                aria-label="Picture in picture"
                title="Picture in picture"
              >
                <PictureInPicture2 size={20} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleToggleShare()}
            disabled={busyAction}
            className={`${btnBase} ${
              sharing ? 'bg-brand-600 text-white' : 'bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]'
            }`}
            aria-label={sharing ? 'Stop sharing screen' : 'Share screen'}
            title={sharing ? 'Stop sharing screen' : 'Share screen'}
          >
            {sharing ? <MonitorOff size={20} /> : <MonitorUp size={20} />}
          </button>
          <button
            type="button"
            onClick={() => void handleFullscreen()}
            className={`${btnBase} bg-[#f0f2f5] text-[#111b21] dark:bg-[#2a3942] dark:text-[#e9edef]`}
            aria-label="Fullscreen"
            title="Fullscreen"
          >
            <Maximize size={20} />
          </button>
          <button
            type="button"
            onClick={onEnd}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-red-500 text-white shadow-lg transition hover:bg-red-600"
            aria-label="End call"
          >
            <PhoneOff size={24} />
          </button>
        </div>
      </div>
    </Modal>
  );
}
