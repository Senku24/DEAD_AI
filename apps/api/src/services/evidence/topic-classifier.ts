import type { TopicDefinition } from '@dead-air/shared';

const NINE_SEVENTEEN = /(?<![\d.:])(?:9\.17|nine[\s-]+seventeen|917)(?![\d:]|\.\d)/g;

/** NFKC, lowercase, strip control characters, canonicalise "9:17" spellings, collapse whitespace. */
export function normalizeForTopics(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\p{Cf}/gu, '')
    .replace(/\p{Cc}/gu, ' ')
    .replace(NINE_SEVENTEEN, '9:17')
    .replace(/\s+/g, ' ')
    .trim();
}

interface CompiledTopic {
  id: string;
  regexes: RegExp[];
}

const cache = new WeakMap<TopicDefinition[], CompiledTopic[]>();

function compile(topics: TopicDefinition[]): CompiledTopic[] {
  let compiled = cache.get(topics);
  if (!compiled) {
    compiled = topics.map((t) => ({
      id: t.id,
      regexes: t.patterns.map((p) => new RegExp(p, 'i')),
    }));
    cache.set(topics, compiled);
  }
  return compiled;
}

/** Deterministic topic classification: ids of every topic with at least one matching pattern. */
export function classifyTopics(text: string, topics: TopicDefinition[]): string[] {
  const normalized = normalizeForTopics(text);
  return compile(topics)
    .filter((t) => t.regexes.some((r) => r.test(normalized)))
    .map((t) => t.id);
}
