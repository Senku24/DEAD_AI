import { create } from 'zustand';
import {
  CHARACTER_IDS,
  MAX_PRESENTED_CLUES,
  type CharacterId,
  type ClueId,
  type ConversationMessage,
  type PublicClue,
  type SessionState,
} from '@dead-air/shared';

export const MAX_PINNED = 3;
export const MAX_NOTES = 3;
export const MAX_NOTE_CHARS = 180;

export interface Toast {
  id: string;
  kind: 'info' | 'clue' | 'error';
  message: string;
}

export interface GameValues {
  state: SessionState | null;
  messages: Record<CharacterId, ConversationMessage[]>;
  selected: CharacterId | null;
  drafts: Record<CharacterId, string>;
  pendingTurn: CharacterId | null;
  attachedClues: ClueId[];
  pinned: ClueId[];
  notes: string[];
  toasts: Toast[];
}

export interface GameActions {
  setState: (state: SessionState) => void;
  setMessages: (characterId: CharacterId, messages: ConversationMessage[]) => void;
  appendMessages: (characterId: CharacterId, messages: ConversationMessage[]) => void;
  select: (characterId: CharacterId | null) => void;
  setDraft: (characterId: CharacterId, text: string) => void;
  setPendingTurn: (characterId: CharacterId | null) => void;
  attachClue: (clueId: ClueId) => void;
  detachClue: (clueId: ClueId) => void;
  clearAttachedClues: () => void;
  togglePin: (clueId: ClueId) => void;
  addNote: (text: string) => void;
  updateNote: (index: number, text: string) => void;
  removeNote: (index: number) => void;
  /** Merge newly discovered clues into `state.clues`. */
  discoverClues: (clues: PublicClue[]) => void;
  pushToast: (toast: Omit<Toast, 'id'>) => string;
  dismissToast: (id: string) => void;
  reset: () => void;
}

const byCharacter = <T>(make: () => T): Record<CharacterId, T> =>
  Object.fromEntries(CHARACTER_IDS.map((id) => [id, make()])) as Record<CharacterId, T>;

const initial = (): GameValues => ({
  state: null,
  messages: byCharacter<ConversationMessage[]>(() => []),
  selected: null,
  drafts: byCharacter(() => ''),
  pendingTurn: null,
  attachedClues: [],
  pinned: [],
  notes: [],
  toasts: [],
});

let toastSeq = 0;

export const useGame = create<GameValues & GameActions>()((set) => ({
  ...initial(),

  setState: (state) => set({ state }),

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

  select: (selected) => set({ selected }),

  setDraft: (characterId, text) => set((s) => ({ drafts: { ...s.drafts, [characterId]: text } })),

  setPendingTurn: (pendingTurn) => set({ pendingTurn }),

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
      if (s.pinned.includes(clueId)) return { pinned: s.pinned.filter((c) => c !== clueId) };
      return s.pinned.length >= MAX_PINNED ? s : { pinned: [...s.pinned, clueId] };
    }),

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

  discoverClues: (clues) =>
    set((s) => {
      if (!s.state || clues.length === 0) return s;
      const incoming = new Map(clues.map((c) => [c.id, c]));
      const merged = s.state.clues.map((c) => incoming.get(c.id) ?? c);
      return { state: { ...s.state, clues: merged } };
    }),

  pushToast: (toast) => {
    const id = `toast-${++toastSeq}`;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    return id;
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  reset: () => set(initial()),
}));
