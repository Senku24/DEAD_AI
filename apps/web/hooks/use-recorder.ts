'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type RecorderStatus = 'idle' | 'requesting' | 'recording' | 'processing' | 'error';
export type RecorderError = 'permission_denied' | 'no_device' | 'unsupported' | 'no_audio';

export interface RecordedClip {
  blob: Blob;
  /** Container type without codec parameters, e.g. `audio/webm` (what the API accepts). */
  mime: string;
  durationMs: number;
}

export interface UseRecorderOptions {
  maxSeconds: number;
  deviceId?: string | null;
  /** Receives the clip (or null for an empty one) when the recorder stopped itself at `maxSeconds`. */
  onAutoStop?: (clip: RecordedClip | null) => void;
}

export interface UseRecorder {
  status: RecorderStatus;
  error: RecorderError | null;
  elapsedMs: number;
  start: () => Promise<void>;
  stop: () => Promise<RecordedClip | null>;
  cancel: () => void;
}

/** A clip shorter than this is treated as silence / an accidental tap. */
export const MIN_CLIP_MS = 400;

const MIME_PREFERENCE = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];

function pickMime(): string | undefined {
  const supports = (MediaRecorder as { isTypeSupported?: (type: string) => boolean }).isTypeSupported;
  if (typeof supports !== 'function') return undefined;
  return MIME_PREFERENCE.find((type) => supports.call(MediaRecorder, type));
}

function mapError(err: unknown): RecorderError {
  const name = err instanceof Error || (typeof err === 'object' && err !== null) ? String((err as { name?: unknown }).name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'permission_denied';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return 'no_device';
  }
  return 'unsupported';
}

interface Active {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  startedAt: number;
  mime: string;
  stopping: Promise<RecordedClip | null> | null;
}

/**
 * Push-to-talk microphone capture via MediaRecorder. Auto-stops at `maxSeconds`; clips under
 * {@link MIN_CLIP_MS} resolve to null with error `no_audio`. Audio never leaves memory except via the
 * caller. Tracks are always released.
 */
export function useRecorder({ maxSeconds, deviceId, onAutoStop }: UseRecorderOptions): UseRecorder {
  const [status, setStatus] = useState<RecorderStatus>('idle');
  const [error, setError] = useState<RecorderError | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const active = useRef<Active | null>(null);
  const tick = useRef<ReturnType<typeof setInterval> | null>(null);
  const limit = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestId = useRef(0);
  const autoStopRef = useRef(onAutoStop);
  useEffect(() => {
    autoStopRef.current = onAutoStop;
  }, [onAutoStop]);

  const clearTimers = useCallback(() => {
    if (tick.current) clearInterval(tick.current);
    if (limit.current) clearTimeout(limit.current);
    tick.current = null;
    limit.current = null;
  }, []);

  const release = useCallback((session: Active | null) => {
    session?.stream.getTracks().forEach((track) => track.stop());
  }, []);

  const fail = useCallback((code: RecorderError) => {
    setError(code);
    setStatus('error');
    setElapsedMs(0);
  }, []);

  const finish = useCallback(
    (session: Active): Promise<RecordedClip | null> => {
      if (session.stopping) return session.stopping;
      clearTimers();
      setStatus('processing');
      const durationMs = Math.min(Date.now() - session.startedAt, maxSeconds * 1000);
      session.stopping = new Promise<RecordedClip | null>((resolve) => {
        const done = () => {
          release(session);
          if (active.current === session) active.current = null;
          setElapsedMs(0);
          if (durationMs < MIN_CLIP_MS || session.chunks.length === 0) {
            fail('no_audio');
            resolve(null);
            return;
          }
          setStatus('idle');
          resolve({
            blob: new Blob(session.chunks, { type: session.mime }),
            mime: session.mime,
            durationMs,
          });
        };
        if (session.recorder.state === 'inactive') {
          done();
          return;
        }
        session.recorder.onstop = done;
        try {
          session.recorder.stop();
        } catch {
          done();
        }
      });
      return session.stopping;
    },
    [clearTimers, fail, maxSeconds, release],
  );

  const start = useCallback(async () => {
    if (active.current || status === 'requesting') return;
    setError(null);
    if (
      typeof MediaRecorder === 'undefined' ||
      typeof navigator === 'undefined' ||
      typeof navigator.mediaDevices?.getUserMedia !== 'function'
    ) {
      fail('unsupported');
      return;
    }
    const id = ++requestId.current;
    setStatus('requesting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { ideal: deviceId } } : true,
      });
    } catch (err) {
      if (id === requestId.current) fail(mapError(err));
      return;
    }
    if (id !== requestId.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }

    let recorder: MediaRecorder;
    const preferred = pickMime();
    try {
      recorder = preferred ? new MediaRecorder(stream, { mimeType: preferred }) : new MediaRecorder(stream);
    } catch {
      stream.getTracks().forEach((track) => track.stop());
      fail('unsupported');
      return;
    }
    const mime = (recorder.mimeType || preferred || 'audio/webm').split(';')[0] ?? 'audio/webm';
    const session: Active = { stream, recorder, chunks: [], startedAt: Date.now(), mime, stopping: null };
    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) session.chunks.push(event.data);
    };
    active.current = session;
    try {
      recorder.start();
    } catch {
      active.current = null;
      release(session);
      fail('unsupported');
      return;
    }
    setStatus('recording');
    setElapsedMs(0);
    tick.current = setInterval(() => {
      setElapsedMs(Math.min(Date.now() - session.startedAt, maxSeconds * 1000));
    }, 100);
    limit.current = setTimeout(() => {
      void finish(session).then((clip) => autoStopRef.current?.(clip));
    }, maxSeconds * 1000);
  }, [deviceId, fail, finish, maxSeconds, release, status]);

  const stop = useCallback(async (): Promise<RecordedClip | null> => {
    const session = active.current;
    if (!session) return null;
    return finish(session);
  }, [finish]);

  const cancel = useCallback(() => {
    requestId.current += 1;
    clearTimers();
    const session = active.current;
    active.current = null;
    if (session) {
      session.recorder.ondataavailable = null;
      session.recorder.onstop = null;
      try {
        if (session.recorder.state !== 'inactive') session.recorder.stop();
      } catch {
        // already stopped
      }
      release(session);
    }
    setElapsedMs(0);
    setError(null);
    setStatus('idle');
  }, [clearTimers, release]);

  useEffect(
    () => () => {
      requestId.current += 1;
      clearTimers();
      const session = active.current;
      active.current = null;
      if (session) {
        session.recorder.ondataavailable = null;
        session.recorder.onstop = null;
        try {
          if (session.recorder.state !== 'inactive') session.recorder.stop();
        } catch {
          // already stopped
        }
        release(session);
      }
    },
    [clearTimers, release],
  );

  return { status, error, elapsedMs, start, stop, cancel };
}
