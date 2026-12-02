'use client';

import type { ClueId } from '@dead-air/shared';
import { AnimatePresence, motion } from 'motion/react';
import Image from 'next/image';
import { useCallback, type ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { CHARACTER_BACKGROUND, IMAGE_ASSETS } from '@/lib/asset-manifest';
import { useGame } from '@/lib/game-store';
import { CharacterIdentity } from './CharacterIdentity';
import { CharacterPortrait } from './CharacterPortrait';
import { ConversationTranscript } from './ConversationTranscript';
import { MessageComposer } from './MessageComposer';

export interface CharacterStageProps {
  /** Suspect carousel shown under the portrait header on mobile only (PRD §7.4 mobile layout). */
  suspectsSlot?: ReactNode;
  /** Passed through to the composer (Task 28 voice controls). */
  modeSlot?: ReactNode;
  voiceSlot?: ReactNode;
}

/** Main interrogation column: scene backdrop, portrait + identity, transcript and composer. */
export function CharacterStage({ suspectsSlot, modeSlot, voiceSlot }: CharacterStageProps) {
  const reducedMotion = useReducedMotion();
  const selected = useGame((s) => s.selected);
  const character = useGame((s) => s.state?.characters.find((c) => c.id === s.selected) ?? null);
  const clues = useGame((s) => s.state?.clues);
  const messages = useGame((s) => (s.selected ? s.messages[s.selected] : null));
  const history = useGame((s) => (s.selected ? s.history[s.selected] : 'idle'));
  const draft = useGame((s) => (s.selected ? s.drafts[s.selected] : ''));
  const introduced = useGame((s) => (s.selected ? s.introduced.includes(s.selected) : false));
  const emotion = useGame((s) => (s.selected ? s.emotions[s.selected] : undefined));
  const pendingTurn = useGame((s) => s.pendingTurn);
  const attachedClues = useGame((s) => s.attachedClues);
  const { setDraft, submitTurn, loadHistory, markRevealed, detachClue } = useGame.getState();

  const onRevealed = useCallback(
    (messageId: string) => {
      if (selected) markRevealed(selected, messageId);
    },
    [selected, markRevealed],
  );

  const background = selected ? CHARACTER_BACKGROUND[selected] : IMAGE_ASSETS.backgrounds.grandHall;
  const chips = attachedClues.map((id: ClueId) => ({
    id,
    title: clues?.find((c) => c.id === id)?.title ?? id,
  }));

  return (
    <section aria-label="Interrogation" className="relative isolate flex min-h-0 flex-1 flex-col overflow-hidden">
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink-950">
        <AnimatePresence initial={false}>
          <motion.div
            key={background}
            className="absolute inset-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reducedMotion ? 0 : 0.75, ease: [0.22, 0.61, 0.36, 1] }}
          >
            <Image src={background} alt="" fill sizes="(min-width: 1100px) 60vw, 100vw" className="object-cover" />
          </motion.div>
        </AnimatePresence>
        <div className="absolute inset-0 bg-ink-950/80" />
        <div className="absolute inset-0 bg-gradient-to-b from-ink-950/40 via-ink-950/60 to-ink-950" />
        <div className="landing-vignette absolute inset-0" />
      </div>

      {character && messages ? (
        <>
          <header className="flex items-end gap-4 px-4 pb-3 pt-4 sm:gap-6 sm:px-6 sm:pt-6">
            <CharacterPortrait
              characterId={character.id}
              name={character.name}
              reducedMotion={reducedMotion}
              className="h-28 w-20 sm:h-48 sm:w-36 desk:h-64 desk:w-48"
            />
            <CharacterIdentity character={character} emotion={emotion} />
          </header>
          {suspectsSlot ? <div className="px-4 sm:hidden">{suspectsSlot}</div> : null}
          <ConversationTranscript
            character={character}
            messages={messages}
            showIntro={introduced}
            pending={pendingTurn === character.id}
            history={history}
            onRetryHistory={() => void loadHistory(character.id)}
            reducedMotion={reducedMotion}
            onRevealed={onRevealed}
            className="min-h-0 flex-1"
          />
          <MessageComposer
            value={draft}
            onChange={(text) => setDraft(character.id, text)}
            onSubmit={() => void submitTurn(character.id)}
            attachedClues={chips}
            onDetachClue={detachClue}
            disabled={pendingTurn !== null || history !== 'ready'}
            modeSlot={modeSlot}
            voiceSlot={voiceSlot}
            className="pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          />
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col px-4 pt-8 sm:px-6 sm:pt-16">
          <div className="mx-auto w-full max-w-[640px]">
            <p className="font-mono text-xs uppercase tracking-[0.12em] text-brass-500">Interrogation</p>
            <h2 className="mt-2 font-display text-4xl font-medium leading-tight text-bone-100 sm:text-5xl">
              Five people heard him alive.
            </h2>
            <p className="mt-3 max-w-md text-[15px] leading-relaxed text-bone-200">
              Choose who to question first. The clock does not stop while you decide.
            </p>
          </div>
          {suspectsSlot ? <div className="mt-6 sm:hidden">{suspectsSlot}</div> : null}
        </div>
      )}
    </section>
  );
}
