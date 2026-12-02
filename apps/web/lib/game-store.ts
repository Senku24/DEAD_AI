import { create } from 'zustand';
import {
  CHARACTER_IDS,
  COPY,
  MAX_PRESENTED_CLUES,
  type CharacterId,
  type ClueId,
  type ConversationMessage,
  type PublicClue,
  type SessionEvent,
  type SessionState,
  type TurnResponse,
} from '@dead-air/shared';
import { api, ApiClientError } from './api-client';
import { audioEngine } from './audio-engine';
import { serverOffset } from './clock';

export const MAX_PINNED = 3;
export const MAX_NOTES = 3;
export const MAX_NOTE_CHARS = 180;

export interface Toast {
  id: string;
  kind: 'info' | 'clue' | 'error';
  message: string;
}

export type ClueLink = readonly [ClueId, ClueId];

export type Emotion = TurnResponse['emotion'];
export type ClockEvent = Extract<SessionEvent, { type: 'session.clock' }>;
export type HistoryStatus = 'idle' | 'loading' | 'ready' | 'error';

/**
 * One line of a suspect's transcript. Server messages are USER/CHARACTER; SYSTEM lines are
 * client-only notices (fallback replies, rate limits, phase errors) and are never sent anywhere.
 */
export interface TranscriptMessage {
  id: string;
  role: ConversationMessage['role'] | 'SYSTEM';
  content: string;
  createdAt: string;
  mode: ConversationMessage['mode'];
  /** SYSTEM only: an unvalidated in-character line quoted under the notice (fallback replies). */
  quote?: string;
  /** CHARACTER only: received during this visit and not yet progressively revealed. */
  fresh?: boolean;
  /** USER only: evidence presented with this question. */
  presentedClueIds?: ClueId[];
}

export interface SubmitTurnOptions {
  text?: string;
  mode?: 'TEXT' | 'VOICE';
  transcriptToken?: string;
}

export interface SubmittedTurn {
  turnId: string;
  fallback: boolean;
}

export interface GameValues {
  state: SessionState | null;
  /** Milliseconds to add to the client clock to read server time. */
  clockOffset: number;
  messages: Record<CharacterId, TranscriptMessage[]>;
  history: Record<CharacterId, HistoryStatus>;
  /** Suspects whose authored introduction has been shown (client-side only). */
  introduced: CharacterId[];
  /** Demeanour from each suspect's most recent validated reply. */
  emotions: Partial<Record<CharacterId, Emotion>>;
  selected: CharacterId | null;
  drafts: Record<CharacterId, string>;
  pendingTurn: CharacterId | null;
  attachedClues: ClueId[];
  pinned: ClueId[];
  /** Pairs of pinned clues the player explicitly linked on the board (local only). */
  linked: ClueLink[];
  /** True once the player dismissed the evidence-review nudge. */
  nudgeDismissed: boolean;
  notes: string[];
  toasts: Toast[];
  /** True while the accusation scene is open over the interrogation. */
  accusationOpen: boolean;
  /** How the player is questioning suspects: typing, or push-to-talk (PRD §6.2). */
  inputMode: 'TEXT' | 'VOICE';
  /** Stops any character speech that is playing; the voice layer registers the real handler. */
  stopVoice: () => void;
}

export interface GameActions {
  setState: (state: SessionState) => void;
  /** Re-reads the authoritative session state. Failures are swallowed (the SSE stream retries). */
  refreshState: () => Promise<void>;
  applyClock: (event: ClockEvent) => void;
  setMessages: (characterId: CharacterId, messages: TranscriptMessage[]) => void;
  appendMessages: (characterId: CharacterId, messages: TranscriptMessage[]) => void;
  /** Selects a suspect: stops speech, marks the intro as shown and lazily loads their history. */
  selectCharacter: (characterId: CharacterId) => void;
  loadHistory: (characterId: CharacterId) => Promise<void>;
  setDraft: (characterId: CharacterId, text: string) => void;
  /**
   * Sends the suspect's draft (plus attached clues) as a turn. A voice turn passes the transcript and
   * its token instead. No-op while a turn is pending. Resolves with the validated reply, or null when
   * nothing was recorded (blocked, or the turn failed and the text went back to the composer).
   */
  submitTurn: (characterId: CharacterId, options?: SubmitTurnOptions) => Promise<SubmittedTurn | null>;
  markRevealed: (characterId: CharacterId, messageId: string) => void;
  setPendingTurn: (characterId: CharacterId | null) => void;
  attachClue: (clueId: ClueId) => void;
  detachClue: (clueId: ClueId) => void;
  clearAttachedClues: () => void;
  togglePin: (clueId: ClueId) => void;
  /** Links or unlinks two pinned clues; ignored unless both are pinned. */
  toggleLink: (a: ClueId, b: ClueId) => void;
  dismissNudge: () => void;
  addNote: (text: string) => void;
  updateNote: (index: number, text: string) => void;
  removeNote: (index: number) => void;
  /**
   * Enters clues into evidence, ignoring ids already held. Announces each new clue with a toast and
   * the evidence sound; returns only the clues that were new.
   */
  addClues: (clues: PublicClue[]) => PublicClue[];
  pushToast: (toast: Omit<Toast, 'id'>) => string;
  dismissToast: (id: string) => void;
  openAccusation: () => void;
  closeAccusation: () => void;
  setStopVoice: (stop: () => void) => void;
  setInputMode: (mode: 'TEXT' | 'VOICE') => void;
  reset: () => void;
}

const byCharacter = <T>(make: () => T): Record<CharacterId, T> =>
  Object.fromEntries(CHARACTER_IDS.map((id) => [id, make()])) as Record<CharacterId, T>;

const noop = () => undefined;

const initial = (): GameValues => ({
  state: null,
  clockOffset: 0,
  messages: byCharacter<TranscriptMessage[]>(() => []),
  history: byCharacter<HistoryStatus>(() => 'idle'),
  introduced: [],
  emotions: {},
  selected: null,
  drafts: byCharacter(() => ''),
  pendingTurn: null,
  attachedClues: [],
  pinned: [],
  linked: [],
  nudgeDismissed: false,
  notes: [],
  toasts: [],
  accusationOpen: false,
  inputMode: 'TEXT',
  stopVoice: noop,
});

/** In-world wording for turn failures (PRD §19 tone). */
function turnErrorLine(err: unknown): string {
  if (err instanceof ApiClientError) {
    switch (err.code) {
      case 'RATE_LIMITED':
        return 'They need a moment before the next question. Let the silence work.';
      case 'INVALID_PHASE':
        return 'The questioning has closed. The case has moved on.';
      case 'SESSION_EXPIRED':
        return COPY.expired;
      default:
        break;
    }
  }
  return COPY.connectionError;
}

let toastSeq = 0;
let localSeq = 0;

const systemLine = (content: string, quote?: string): TranscriptMessage => ({
  id: `local-system-${++localSeq}`,
  role: 'SYSTEM',
  content,
  createdAt: new Date().toISOString(),
  mode: 'TEXT',
  ...(quote === undefined ? {} : { quote }),
});

export const useGame = create<GameValues & GameActions>()((set, get) => ({
  ...initial(),

  setState: (state) => set({ state, clockOffset: serverOffset(state.serverNow, Date.now()) }),

  refreshState: async () => {
    const sessionId = get().state?.sessionId;
    if (!sessionId) return;
    try {
      get().setState(await api.state(sessionId));
    } catch {
      // keep the last known state; the event stream reconnect triggers another refresh
    }
  },

  applyClock: (event) =>
    set((s) =>
      s.state
        ? {
            clockOffset: serverOffset(event.serverNow, Date.now()),
            state: {
              ...s.state,
              serverNow: event.serverNow,
              phase: event.phase,
              phaseEndsAt: event.phaseEndsAt,
              deadlineAt: event.deadlineAt,
              remainingSeconds: event.remainingSeconds,
            },
          }
        : s,
    ),

  setMessages: (characterId, messages) =>
    set((s) => ({ messages: { ...s.messages, [characterId]: messages } })),

  appendMessages: (characterId, messages) =>
    set((s) => {
      const known = new Set(s.messages[characterId].map((m) => m.id));
      const fresh = messages.filter((m) => !known.has(m.id));
      return fresh.length === 0
        ? s
        : { messages: { ...s.messages, [characterId]: [...s.messages[characterId], ...fresh] } };
    }),

  selectCharacter: (characterId) => {
    const s = get();
    s.stopVoice();
    set({
      selected: characterId,
      introduced: s.introduced.includes(characterId) ? s.introduced : [...s.introduced, characterId],
    });
    if (s.history[characterId] === 'idle' || s.history[characterId] === 'error') {
      void get().loadHistory(characterId);
    }
  },

  loadHistory: async (characterId) => {
    const sessionId = get().state?.sessionId;
    if (!sessionId || get().history[characterId] === 'loading') return;
    set((s) => ({ history: { ...s.history, [characterId]: 'loading' } }));
    try {
      const history = await api.messages(sessionId, characterId);
      set((s) => ({
        messages: { ...s.messages, [characterId]: history },
        history: { ...s.history, [characterId]: 'ready' },
      }));
    } catch {
      set((s) => ({ history: { ...s.history, [characterId]: 'error' } }));
    }
  },

  setDraft: (characterId, text) => set((s) => ({ drafts: { ...s.drafts, [characterId]: text } })),

  setPendingTurn: (pendingTurn) => set({ pendingTurn }),

  submitTurn: async (characterId, options = {}) => {
    const s = get();
    const mode = options.mode ?? 'TEXT';
    const text = (options.text ?? s.drafts[characterId]).trim();
    if (s.pendingTurn || !s.state || s.history[characterId] !== 'ready' || text === '') return null;
    const sessionId = s.state.sessionId;
    const presentedClueIds = s.attachedClues;
    const draft = options.text ?? s.drafts[characterId];
    const optimistic: TranscriptMessage = {
      id: `local-user-${++localSeq}`,
      role: 'USER',
      content: text,
      createdAt: new Date().toISOString(),
      mode,
      ...(presentedClueIds.length > 0 ? { presentedClueIds } : {}),
    };
    set((cur) => ({
      pendingTurn: characterId,
      drafts: options.text === undefined ? { ...cur.drafts, [characterId]: '' } : cur.drafts,
      attachedClues: [],
      messages: { ...cur.messages, [characterId]: [...cur.messages[characterId], optimistic] },
    }));

    try {
      const res = await api.turn(sessionId, characterId, {
        text,
        mode,
        presentedClueIds,
        ...(options.transcriptToken ? { transcriptToken: options.transcriptToken } : {}),
      });
      const reply: TranscriptMessage = res.fallback
        ? systemLine('The line is unstable. Put the question to them again.', res.dialogue)
        : {
            id: res.turnId,
            role: 'CHARACTER',
            content: res.dialogue,
            createdAt: new Date().toISOString(),
            mode,
            fresh: true,
          };
      set((cur) => ({
        messages: { ...cur.messages, [characterId]: [...cur.messages[characterId], reply] },
        emotions: res.fallback ? cur.emotions : { ...cur.emotions, [characterId]: res.emotion },
        state: cur.state
          ? {
              ...cur.state,
              interrogatedCharacterIds: cur.state.interrogatedCharacterIds.includes(characterId)
                ? cur.state.interrogatedCharacterIds
                : [...cur.state.interrogatedCharacterIds, characterId],
              voice:
                mode === 'VOICE'
                  ? {
                      ...cur.state.voice,
                      turnsRemaining: Math.max(0, cur.state.voice.turnsRemaining - 1),
                    }
                  : cur.state.voice,
            }
          : cur.state,
      }));
      if (res.newClues.length > 0) get().addClues(res.newClues);
      return { turnId: res.turnId, fallback: res.fallback };
    } catch (err) {
      // The turn was not recorded: withdraw the question and hand it back to the composer.
      set((cur) => ({
        messages: {
          ...cur.messages,
          [characterId]: [
            ...cur.messages[characterId].filter((m) => m.id !== optimistic.id),
            systemLine(turnErrorLine(err)),
          ],
        },
        drafts:
          cur.drafts[characterId] === '' ? { ...cur.drafts, [characterId]: draft } : cur.drafts,
        attachedClues: cur.attachedClues.length === 0 ? presentedClueIds : cur.attachedClues,
      }));
      if (
        err instanceof ApiClientError &&
        (err.code === 'SESSION_EXPIRED' || err.code === 'INVALID_PHASE')
      ) {
        await get().refreshState();
      }
      return null;
    } finally {
      set({ pendingTurn: null });
    }
  },

  markRevealed: (characterId, messageId) =>
    set((s) => ({
      messages: {
        ...s.messages,
        [characterId]: s.messages[characterId].map((m) =>
          m.id === messageId && m.fresh ? { ...m, fresh: false } : m,
        ),
      },
    })),

  attachClue: (clueId) =>
    set((s) =>
      s.attachedClues.includes(clueId) || s.attachedClues.length >= MAX_PRESENTED_CLUES
        ? s
        : { attachedClues: [...s.attachedClues, clueId] },
    ),

  detachClue: (clueId) => set((s) => ({ attachedClues: s.attachedClues.filter((c) => c !== clueId) })),

  clearAttachedClues: () => set({ attachedClues: [] }),

  togglePin: (clueId) =>
    set((s) => {
      if (s.pinned.includes(clueId)) {
        return {
          pinned: s.pinned.filter((c) => c !== clueId),
          linked: s.linked.filter(([a, b]) => a !== clueId && b !== clueId),
        };
      }
      return s.pinned.length >= MAX_PINNED ? s : { pinned: [...s.pinned, clueId] };
    }),

  toggleLink: (a, b) =>
    set((s) => {
      if (a === b || !s.pinned.includes(a) || !s.pinned.includes(b)) return s;
      const same = ([x, y]: ClueLink) => (x === a && y === b) || (x === b && y === a);
      return s.linked.some(same)
        ? { linked: s.linked.filter((l) => !same(l)) }
        : { linked: [...s.linked, [a, b] as const] };
    }),

  dismissNudge: () => set({ nudgeDismissed: true }),

  addNote: (text) =>
    set((s) => {
      const note = text.slice(0, MAX_NOTE_CHARS);
      return note.trim() === '' || s.notes.length >= MAX_NOTES ? s : { notes: [...s.notes, note] };
    }),

  updateNote: (index, text) =>
    set((s) =>
      index < 0 || index >= s.notes.length
        ? s
        : { notes: s.notes.map((n, i) => (i === index ? text.slice(0, MAX_NOTE_CHARS) : n)) },
    ),

  removeNote: (index) => set((s) => ({ notes: s.notes.filter((_, i) => i !== index) })),

  addClues: (clues) => {
    const current = get().state;
    if (!current) return [];
    const held = new Set(current.clues.map((c) => c.id));
    const fresh: PublicClue[] = [];
    for (const clue of clues) {
      if (held.has(clue.id)) continue;
      held.add(clue.id);
      fresh.push(clue);
    }
    if (fresh.length === 0) return [];
    const sources = new Set(current.evidenceSourceCharacterIds);
    for (const clue of fresh) if (clue.sourceCharacterId) sources.add(clue.sourceCharacterId);
    set({
      state: {
        ...current,
        clues: [...current.clues, ...fresh],
        evidenceSourceCharacterIds: CHARACTER_IDS.filter((id) => sources.has(id)),
      },
    });
    for (const clue of fresh) {
      get().pushToast({ kind: 'clue', message: `Entered into evidence: ${clue.title}` });
    }
    void audioEngine.playSfx('sfx-evidence-added');
    return fresh;
  },

  pushToast: (toast) => {
    const id = `toast-${++toastSeq}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    return id;
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  openAccusation: () => set({ accusationOpen: true }),

  closeAccusation: () => set({ accusationOpen: false }),

  setStopVoice: (stopVoice) => set({ stopVoice }),

  setInputMode: (inputMode) => set({ inputMode }),

  reset: () => set(initial()),
}));
