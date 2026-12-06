import type { DictionaryLookup } from './dictionary';
import { isInGrade } from './grade-band';
import { normalizeSurface } from './lemma';
import { isStopword } from './stopwords';
import type { Token } from './tokenize';

export interface VocabCandidate {
    surface: string;
    lemma: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    tags: string[];
    occurrences: number;
    inGrade: boolean;
    exampleEn: string | null;
    exampleZh: string | null;
    sourceText: string | null;
}

export interface CandidateInput {
    text: string;
    tokens: Token[];
    lookups: Map<string, DictionaryLookup>;
    knownLemmas: Set<string>;
    existingLemmas: Set<string>;
    stage: string;
    limit?: number;
}

const SENTENCE_BREAK = /[.!?。！？\n]/;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 50;

function isSentenceStart(text: string, start: number): boolean {
    let index = start - 1;
    while (index >= 0 && /[\s"'“”‘’()[\]{}]/.test(text[index])) index -= 1;
    return index < 0 || SENTENCE_BREAK.test(text[index]);
}

function isAllCapsAbbreviation(surface: string): boolean {
    return surface.length > 1 && /^[A-Z]+$/.test(surface);
}

function isProperNoun(surface: string, text: string, start: number): boolean {
    if (!/^[A-Z]/.test(surface)) return false;
    return !isSentenceStart(text, start);
}

function sentenceAround(text: string, start: number, end: number): string | null {
    let left = start;
    while (left > 0 && !SENTENCE_BREAK.test(text[left - 1])) left -= 1;
    let right = end;
    while (right < text.length && !SENTENCE_BREAK.test(text[right])) right += 1;
    const sentence = text.slice(left, right).replace(/\s+/g, ' ').trim();
    if (!sentence) return null;
    return sentence.length > 300 ? `${sentence.slice(0, 300)}…` : sentence;
}

function frqRank(frq: number | null): number {
    return frq && frq > 0 ? frq : Number.MAX_SAFE_INTEGER;
}

/**
 * 把分词结果整理成可勾选的生词候选：
 * 过滤停用词/专有名词/缩写/已会词/已知词，按 lemma 归并，按出现次数与词频排序。
 */
export function buildCandidates(input: CandidateInput): VocabCandidate[] {
    const limit = Math.min(input.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const byLemma = new Map<string, VocabCandidate>();

    for (const token of input.tokens) {
        const normalized = normalizeSurface(token.surface);
        if (normalized.length < 3 || isStopword(normalized)) continue;
        if (isAllCapsAbbreviation(token.surface)) continue;
        if (isProperNoun(token.surface, input.text, token.start)) continue;
        const lookup = input.lookups.get(normalized);
        if (!lookup) continue;
        if (isInGrade(lookup, input.stage)) continue;
        if (input.knownLemmas.has(lookup.lemma) || input.existingLemmas.has(lookup.lemma)) continue;

        const existing = byLemma.get(lookup.lemma);
        if (existing) {
            existing.occurrences += 1;
            continue;
        }
        byLemma.set(lookup.lemma, {
            surface: token.surface,
            lemma: lookup.lemma,
            phonetic: lookup.phonetic,
            pos: lookup.pos,
            meaningZh: lookup.meaningZh,
            tags: lookup.tags,
            occurrences: 1,
            inGrade: false,
            exampleEn: null,
            exampleZh: null,
            sourceText: sentenceAround(input.text, token.start, token.end),
        });
    }

    return [...byLemma.values()]
        .sort((left, right) => (
            right.occurrences - left.occurrences
            || frqRank(input.lookups.get(normalizeSurface(left.surface))?.frq ?? null)
                - frqRank(input.lookups.get(normalizeSurface(right.surface))?.frq ?? null)
            || left.lemma.localeCompare(right.lemma)
        ))
        .slice(0, limit);
}
