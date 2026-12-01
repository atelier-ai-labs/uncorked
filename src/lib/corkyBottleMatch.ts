import { WineLog } from '../types/database';

const MAX_CARDS = 4;
const MIN_TERM_LENGTH = 4;
const WORD_CHAR_RE = /[a-z0-9\u00c0-\u024f]/i;

interface MatchCandidate {
  log: WineLog;
  producerKey: string;
  tier: 1 | 2 | 3;
  index: number;
}

function normalizeTerm(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Finds `term` in `text` only at word/token boundaries so short wine words
 * (e.g. "port", "reserve") cannot match inside unrelated prose ("important").
 */
function findWholeTermIndex(text: string, term: string): number {
  if (!term || term.length < MIN_TERM_LENGTH) return -1;
  let searchFrom = 0;

  while (searchFrom <= text.length - term.length) {
    const idx = text.indexOf(term, searchFrom);
    if (idx === -1) return -1;

    const prevChar = idx > 0 ? text[idx - 1] : '';
    const nextChar =
      idx + term.length < text.length ? text[idx + term.length] : '';
    const leftBoundary = !prevChar || !WORD_CHAR_RE.test(prevChar);
    const rightBoundary = !nextChar || !WORD_CHAR_RE.test(nextChar);

    if (leftBoundary && rightBoundary) {
      return idx;
    }
    searchFrom = idx + 1;
  }

  return -1;
}

/**
 * Finds the cellar bottles a Corky reply mentions, using word-boundary matching
 * and prioritizing `producer + name` / `name` matches before bare `producer`
 * matches to prevent fan-out across unrelated bottles from the same winery.
 */
export function findMentionedLogs(content: string, logs: WineLog[]): WineLog[] {
  const text = content.replace(/\s+/g, ' ').toLowerCase();
  const candidates: MatchCandidate[] = [];
  const producersWithSpecificMatch = new Set<string>();

  for (const log of logs) {
    const wine = log.wines;
    if (!wine) continue;

    const producer = normalizeTerm(wine.producer);
    const name = normalizeTerm(wine.name);
    const fullName =
      producer && name && !name.startsWith(producer)
        ? `${producer} ${name}`
        : name || producer;

    const fullIdx = fullName ? findWholeTermIndex(text, fullName) : -1;
    const nameIdx = name ? findWholeTermIndex(text, name) : -1;
    const producerIdx = producer ? findWholeTermIndex(text, producer) : -1;

    if (fullIdx !== -1 && producer && name) {
      producersWithSpecificMatch.add(producer);
      candidates.push({
        log,
        producerKey: producer,
        tier: 3,
        index: fullIdx,
      });
    } else if (nameIdx !== -1) {
      if (producer) producersWithSpecificMatch.add(producer);
      candidates.push({
        log,
        producerKey: producer,
        tier: 2,
        index: nameIdx,
      });
    } else if (producerIdx !== -1) {
      candidates.push({
        log,
        producerKey: producer,
        tier: 1,
        index: producerIdx,
      });
    }
  }

  return candidates
    .filter(
      (item) =>
        item.tier > 1 || !producersWithSpecificMatch.has(item.producerKey)
    )
    .sort((a, b) => b.tier - a.tier || a.index - b.index)
    .slice(0, MAX_CARDS)
    .map((h) => h.log);
}
