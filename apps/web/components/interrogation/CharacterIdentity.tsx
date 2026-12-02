import type { PublicCharacter } from '@dead-air/shared';
import type { Emotion } from '@/lib/game-store';

/** Demeanour wording for the model-reported emotion; shown only once a validated reply exists. */
const DEMEANOUR: Record<Emotion, string> = {
  calm: 'Composed',
  nervous: 'Uneasy',
  angry: 'Bristling',
  defensive: 'Guarded',
  sad: 'Subdued',
  curious: 'Watchful',
};

/** Name, role, location and (only when grounded in the last reply) current demeanour. */
export function CharacterIdentity({
  character,
  emotion,
}: {
  character: PublicCharacter;
  emotion: Emotion | undefined;
}) {
  return (
    <div className="min-w-0">
      <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-brass-500">
        {character.location}
      </p>
      <h2 className="mt-1 font-display text-3xl font-medium leading-tight tracking-tight text-bone-100 sm:text-4xl desk:text-5xl">
        {character.name}
      </h2>
      <p className="mt-1 text-sm text-bone-200">{character.role}</p>
      {emotion ? (
        <p className="mt-2 font-mono text-[11px] uppercase tracking-[0.12em] text-bone-400">
          Demeanour <span className="text-storm-500">/</span>{' '}
          <span className="text-bone-200">{DEMEANOUR[emotion]}</span>
        </p>
      ) : null}
    </div>
  );
}
