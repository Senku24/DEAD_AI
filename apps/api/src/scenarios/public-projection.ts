import type {
  CharacterDefinition,
  ClueDefinition,
  ClueId,
  PublicCharacter,
  PublicClue,
  PublicTimelineEntry,
  ScenarioDefinition,
} from '@dead-air/shared';

/**
 * Spoiler-safe projections. Each function copies an explicit allowlist of fields; nothing is
 * spread from the definition, so new private fields can never leak by default.
 */
export function toPublicCharacter(c: CharacterDefinition): PublicCharacter {
  return {
    id: c.id,
    name: c.name,
    role: c.role,
    portrait: c.portrait,
    location: c.location,
    introduction: c.introduction,
  };
}

export function toPublicClue(c: ClueDefinition, discoveredAt: Date | null): PublicClue {
  return {
    id: c.id,
    title: c.title,
    description: c.description,
    sourceCharacterId: c.sourceCharacterId ?? null,
    annotation: c.annotation,
    image: c.image ?? null,
    alwaysAvailable: c.alwaysAvailable ?? false,
    discoveredAt: discoveredAt ? discoveredAt.toISOString() : null,
  };
}

/** Minutes since midnight for the start of a label such as "9:03–9:08 PM" or "8:50 PM". */
function minutesOf(time: string): number {
  const m = /^(\d{1,2}):(\d{2})(?:\s*[–-]\s*\d{1,2}:\d{2})?\s*(AM|PM)$/i.exec(time.trim());
  if (!m) throw new Error(`Unparseable timeline time: ${time}`);
  const hour = Number(m[1]) % 12;
  const pm = (m[3] ?? '').toUpperCase() === 'PM';
  return (hour + (pm ? 12 : 0)) * 60 + Number(m[2]);
}

export function publicTimeline(
  s: ScenarioDefinition,
  discoveredClueIds: ClueId[],
): PublicTimelineEntry[] {
  const discovered = new Set<ClueId>(discoveredClueIds);
  return s.timeline
    .filter(
      (e) =>
        e.publicFromStart ||
        (e.revealedByClueId !== undefined && discovered.has(e.revealedByClueId)),
    )
    .map((e, index) => ({ e, index, minutes: minutesOf(e.time) }))
    .sort((a, b) => a.minutes - b.minutes || a.index - b.index)
    .map(({ e }) => ({ id: e.id, time: e.time, label: e.label, range: e.range ?? false }));
}
