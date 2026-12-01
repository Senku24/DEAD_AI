import { SCENARIO_ID, SCENARIO_VERSION, type ScenarioDefinition } from '@dead-air/shared';
import { celia } from './characters/celia';
import { evelyn } from './characters/evelyn';
import { jonah } from './characters/jonah';
import { mara } from './characters/mara';
import { soren } from './characters/soren';
import { clues } from './clues';
import { facts } from './facts';
import { nudge, recap, revealCorrect, revealIncorrect } from './reveal';
import { phases, timeline } from './timeline';
import { topics } from './topics';

/**
 * Case 001 — "The Last Recording". SERVER ONLY: contains the full solution.
 * Spoiler map of routes and gates: docs/scenario-case-001.md.
 */
export const case001: ScenarioDefinition = {
  id: SCENARIO_ID,
  version: SCENARIO_VERSION,
  title: 'The Last Recording',
  location: 'Vesper House',
  durationSeconds: 570,
  phases,
  publicFacts: facts,
  characters: [evelyn, soren, jonah, celia, mara],
  clues,
  timeline,
  topics,
  nudge,
  recap,
  solution: {
    murdererId: 'mara',
    revealCorrect,
    revealIncorrect,
  },
};
