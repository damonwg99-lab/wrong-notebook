import { describe, expect, it } from 'vitest';
import { buildCandidates } from '@/lib/vocab/candidates';
import type { DictionaryLookup } from '@/lib/vocab/dictionary';
import { normalizeSurface } from '@/lib/vocab/lemma';
import { tokenize } from '@/lib/vocab/tokenize';

function lookup(partial: Partial<DictionaryLookup> & Pick<DictionaryLookup, 'word' | 'lemma'>): DictionaryLookup {
    return {
        word: partial.word,
        lemma: partial.lemma,
        phonetic: partial.phonetic ?? null,
        pos: partial.pos ?? null,
        meaningZh: partial.meaningZh ?? `${partial.lemma} 的释义`,
        tags: partial.tags ?? [],
        frq: partial.frq ?? 5000,
        isCore: partial.isCore ?? true,
    };
}

function lookupsFor(entries: DictionaryLookup[]): Map<string, DictionaryLookup> {
    return new Map(entries.map((entry) => [normalizeSurface(entry.word), entry]));
}

describe('英文分词', () => {
    it('保留撇号、连字符，不把数字当单词', () => {
        const text = "Don't stop—well-known. It’s 2026.";
        const tokens = tokenize(text);
        expect(tokens.map((token) => token.surface)).toEqual(["Don't", 'stop', 'well-known', 'It’s']);
        const well = tokens.find((token) => token.surface === 'well-known')!;
        expect(text.slice(well.start, well.end)).toBe('well-known');
    });

    it('中文混排时只取英文词', () => {
        expect(tokenize('他 said hello，然后 left').map((token) => token.surface)).toEqual(['said', 'hello', 'left']);
    });
});

describe('生词候选', () => {
    const text = 'I saw Tom running quickly. They ran and run every day. USA is big.';
    const entries = [
        lookup({ word: 'running', lemma: 'run', tags: ['gk'], frq: 500 }),
        lookup({ word: 'ran', lemma: 'run', tags: ['gk'], frq: 500 }),
        lookup({ word: 'run', lemma: 'run', tags: ['gk'], frq: 500 }),
        lookup({ word: 'quickly', lemma: 'quick', tags: ['gk'], frq: 600 }),
        lookup({ word: 'and', lemma: 'and', tags: [], frq: 10 }),
        lookup({ word: 'they', lemma: 'they', tags: [], frq: 20 }),
        lookup({ word: 'is', lemma: 'is', tags: [], frq: 30 }),
        lookup({ word: 'USA', lemma: 'usa', tags: [], frq: 100 }),
        lookup({ word: 'Tom', lemma: 'tom', tags: [], frq: 100 }),
        lookup({ word: 'big', lemma: 'big', tags: ['gk'], frq: 700 }),
        lookup({ word: 'every', lemma: 'every', tags: ['gk'], frq: 800 }),
        lookup({ word: 'day', lemma: 'day', tags: ['gk'], frq: 900 }),
    ];

    it('按 lemma 归并，过滤停用词、专有名词、缩写和已知词', () => {
        const result = buildCandidates({
            text,
            tokens: tokenize(text),
            lookups: lookupsFor(entries),
            knownLemmas: new Set(['quick']),
            existingLemmas: new Set(['big']),
            stage: 'junior_high',
        });
        const lemmas = result.map((candidate) => candidate.lemma);
        expect(lemmas).toContain('run');
        expect(lemmas).not.toContain('and');
        expect(lemmas).not.toContain('they');
        expect(lemmas).not.toContain('is');
        expect(lemmas).not.toContain('usa');
        expect(lemmas).not.toContain('tom');
        expect(lemmas).not.toContain('quick');
        expect(lemmas).not.toContain('big');
        const run = result.find((candidate) => candidate.lemma === 'run')!;
        expect(run.occurrences).toBe(3);
        expect(run.surface).toBe('running');
        expect(run.sourceText).toContain('running');
    });

    it('低于当前学段的词默认不出现', () => {
        const junior = 'The student reads a book.';
        const juniorEntries = [
            lookup({ word: 'student', lemma: 'student', tags: ['zk'], frq: 1000 }),
            lookup({ word: 'the', lemma: 'the', tags: [], frq: 1 }),
            lookup({ word: 'a', lemma: 'a', tags: [], frq: 2 }),
        ];
        expect(buildCandidates({
            text: junior, tokens: tokenize(junior), lookups: lookupsFor(juniorEntries),
            knownLemmas: new Set(), existingLemmas: new Set(), stage: 'junior_high',
        })).toHaveLength(0);

        const senior = 'The student reads a book.';
        const seniorEntries = [
            lookup({ word: 'reads', lemma: 'read', tags: ['gk'], frq: 2000 }),
            lookup({ word: 'the', lemma: 'the', tags: [], frq: 1 }),
            lookup({ word: 'a', lemma: 'a', tags: [], frq: 2 }),
        ];
        expect(buildCandidates({
            text: senior, tokens: tokenize(senior), lookups: lookupsFor(seniorEntries),
            knownLemmas: new Set(), existingLemmas: new Set(), stage: 'senior_high',
        })).toHaveLength(0);

        const primary = 'The book is here.';
        const primaryEntries = [
            lookup({ word: 'book', lemma: 'book', tags: [], frq: 1000 }),
            lookup({ word: 'here', lemma: 'here', tags: [], frq: 2000 }),
            lookup({ word: 'the', lemma: 'the', tags: [], frq: 1 }),
            lookup({ word: 'is', lemma: 'is', tags: [], frq: 2 }),
        ];
        expect(buildCandidates({
            text: primary, tokens: tokenize(primary), lookups: lookupsFor(primaryEntries),
            knownLemmas: new Set(), existingLemmas: new Set(), stage: 'primary',
        })).toHaveLength(0);
    });

    it('排序按出现次数、词频、字母序，并限制 50 个', () => {
        const words = Array.from({ length: 60 }, (_, index) => `w${String.fromCharCode(97 + Math.floor(index / 26))}${String.fromCharCode(97 + (index % 26))}`);
        const text = words.join(' ');
        const entries = words.map((word, index) => lookup({ word, lemma: word, tags: ['gk'], frq: index + 1 }));
        const result = buildCandidates({
            text,
            tokens: tokenize(text),
            lookups: lookupsFor(entries),
            knownLemmas: new Set(),
            existingLemmas: new Set(),
            stage: 'junior_high',
        });
        expect(result).toHaveLength(50);
        expect(result[0].lemma).toBe('waa');
    });
});
