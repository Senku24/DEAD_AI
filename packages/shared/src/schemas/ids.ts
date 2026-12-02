import { z } from 'zod';
import { CHARACTER_IDS, CLUE_IDS } from '../constants/ids';

/**
 * Id schemas live apart from the server-only scenario schema so client code importing contracts
 * never pulls scenario field names into the web bundle (checked by scripts/check-client-leaks.ts).
 */
export const CharacterIdSchema = z.enum(CHARACTER_IDS);
export const ClueIdSchema = z.enum(CLUE_IDS);
