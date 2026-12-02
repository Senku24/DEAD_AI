import { act, fireEvent, render, screen } from '@testing-library/react';
import { COPY } from '@dead-air/shared';
import type { SessionState, TurnResponse } from '@dead-air/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audioEngine } from '@/lib/audio-engine';
import { useGame } from '@/lib/game-store';
import { DEFAULT_SETTINGS, useSettings } from '@/lib/settings-store';
import { VoiceComposer } from './VoiceComposer';

const mocks = vi.hoisted(() => ({
  transcribe: vi.fn(),
  speech: vi.fn(),
  turn: vi.fn(),
  messages: vi.fn(),
}));

vi.mock('@/lib/api-client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api-client')>();
  return { ...actual, api: { ...mocks, state: vi.fn() } };
});

class FakeRecorder {
  static isTypeSupported = () => true;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['x']) });
    this.onstop?.();
  }
}

const turnResponse: TurnResponse = {
  turnId: 't1',
  characterId: 'soren',
  dialogue: 'I heard nothing.',
  emotion: 'calm',
  delivery: 'quiet',
  newClues: [],
  remainingSeconds: 200,
  fallback: false,
  demo: false,
};

function seed(voice: Partial<SessionState['voice']> = {}) {
  useGame.setState({
    state: {
      sessionId: 's1',
      interrogatedCharacterIds: [],
      clues: [],
      evidenceSourceCharacterIds: [],
      voice: {
        enabled: true,
        sttAvailable: true,
        ttsAvailable: true,
        narratorAvailable: true,
        turnsRemaining: 5,
        ...voice,
      },
    } as unknown as SessionState,
    history: { ...useGame.getState().history, soren: 'ready' },
    selected: 'soren',
  });
}

function renderComposer() {
  return render(
    <VoiceComposer
      characterId="soren"
      speakerName="Soren"
      value=""
      onChange={() => undefined}
      onSubmit={() => undefined}
      attachedClues={[]}
      onDetachClue={() => undefined}
    />,
  );
}

async function recordOnce() {
  const mic = screen.getByRole('button', { name: COPY.voiceIdle });
  await act(async () => {
    fireEvent.pointerDown(mic, { button: 0, pointerId: 1 });
  });
  await act(async () => {
    fireEvent.pointerUp(mic, { pointerId: 1 });
    await vi.advanceTimersByTimeAsync(1000);
  });
  await act(async () => {
    fireEvent.pointerDown(screen.getByRole('button', { name: COPY.voiceListening }), {
      button: 0,
      pointerId: 2,
    });
  });
}

describe('VoiceComposer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useGame.getState().reset();
    useSettings.setState({ ...DEFAULT_SETTINGS, voiceNoticeAccepted: true });
    Object.values(mocks).forEach((m) => m.mockReset());
    mocks.messages.mockResolvedValue([]);
    mocks.turn.mockResolvedValue(turnResponse);
    mocks.speech.mockResolvedValue(new Response('audio'));
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: () => Promise.resolve({ getTracks: () => [{ stop: vi.fn() }] }) },
    });
    seed();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('shows the privacy notice on the first switch to voice and only then enables it', () => {
    useSettings.setState({ voiceNoticeAccepted: false });
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    expect(screen.getByRole('dialog')).toHaveTextContent(/AI-generated/);
    expect(useGame.getState().inputMode).toBe('TEXT');
    fireEvent.click(screen.getByRole('button', { name: 'Use voice' }));
    expect(useSettings.getState().voiceNoticeAccepted).toBe(true);
    expect(useGame.getState().inputMode).toBe('VOICE');
  });

  it('records, transcribes, submits the transcript as a VOICE turn and plays the reply', async () => {
    mocks.transcribe.mockResolvedValue({ transcript: 'Where were you?', transcriptToken: 'tok', expiresAt: 'x' });
    const stream = { stop: vi.fn(), ended: Promise.resolve() };
    const play = vi.spyOn(audioEngine, 'playStream').mockReturnValue(stream);
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });

    expect(mocks.transcribe).toHaveBeenCalledWith('s1', expect.any(Blob), 'audio/webm', expect.any(Number));
    expect(mocks.turn).toHaveBeenCalledWith('s1', 'soren', {
      text: 'Where were you?',
      mode: 'VOICE',
      presentedClueIds: [],
      transcriptToken: 'tok',
    });
    expect(mocks.speech).toHaveBeenCalledWith('s1', 'soren', 't1');
    expect(play).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Where were you?')).toBeInTheDocument();
    expect(screen.getByText(/4 voice turns left/)).toBeInTheDocument();
  });

  it('Edit moves the transcript into the composer and switches to text', async () => {
    mocks.transcribe.mockResolvedValue({ transcript: 'Where were you?', transcriptToken: 'tok', expiresAt: 'x' });
    vi.spyOn(audioEngine, 'playStream').mockReturnValue({ stop: vi.fn(), ended: new Promise(() => undefined) });
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(useGame.getState().drafts.soren).toBe('Where were you?');
    expect(useGame.getState().inputMode).toBe('TEXT');
  });

  it('a stop on the speaking controls stops playback', async () => {
    mocks.transcribe.mockResolvedValue({ transcript: 'Hello', transcriptToken: 'tok', expiresAt: 'x' });
    const stop = vi.fn();
    vi.spyOn(audioEngine, 'playStream').mockReturnValue({ stop, ended: new Promise(() => undefined) });
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(stop).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('falls back to text with the unstable-line copy when transcription fails', async () => {
    mocks.transcribe.mockRejectedValue(new Error('boom'));
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(COPY.voiceFallback);
    expect(useGame.getState().inputMode).toBe('TEXT');
    expect(mocks.turn).not.toHaveBeenCalled();
  });

  it('falls back to text when speech playback fails but keeps the reply text', async () => {
    mocks.transcribe.mockResolvedValue({ transcript: 'Hello', transcriptToken: 'tok', expiresAt: 'x' });
    mocks.speech.mockRejectedValue(new Error('tts down'));
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByRole('alert')).toHaveTextContent(COPY.voiceFallback);
    expect(useGame.getState().messages.soren.some((m) => m.role === 'CHARACTER')).toBe(true);
  });

  it('disables the voice mode with the fallback copy when speech-to-text is unavailable', () => {
    seed({ sttAvailable: false });
    renderComposer();
    expect(screen.getByRole('button', { name: 'VOICE' })).toBeDisabled();
    expect(screen.getByText(COPY.voiceFallback)).toBeInTheDocument();
  });

  it('disables voice at zero turns remaining', () => {
    seed({ turnsRemaining: 0 });
    renderComposer();
    expect(screen.getByRole('button', { name: 'VOICE' })).toBeDisabled();
  });

  it('switching suspects stops playback through the store handle', async () => {
    mocks.transcribe.mockResolvedValue({ transcript: 'Hello', transcriptToken: 'tok', expiresAt: 'x' });
    const stop = vi.fn();
    vi.spyOn(audioEngine, 'playStream').mockReturnValue({ stop, ended: new Promise(() => undefined) });
    renderComposer();
    fireEvent.click(screen.getByRole('button', { name: 'VOICE' }));
    await recordOnce();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    act(() => useGame.getState().selectCharacter('mara'));
    expect(stop).toHaveBeenCalled();
  });
});
