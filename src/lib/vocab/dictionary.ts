import "server-only";

import type { DictionaryEntry } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizeSurface, stripSuffixCandidates } from "./lemma";

export interface DictionaryLookup {
    word: string;
    lemma: string;
    phonetic: string | null;
    pos: string | null;
    meaningZh: string;
    tags: string[];
    frq: number | null;
    isCore: boolean;
}

const BATCH_SIZE = 400;

function parseTags(tags: string | null): string[] {
    return (tags ?? '')
        .split(',')
        .map((tag) => tag.trim())
        .filter(Boolean);
}

function toLookup(entry: DictionaryEntry): DictionaryLookup {
    return {
        word: entry.word,
        lemma: entry.lemma || entry.word,
        phonetic: entry.phonetic,
        pos: entry.pos,
        meaningZh: entry.translation,
        tags: parseTags(entry.tags),
        frq: entry.frq,
        isCore: entry.isCore,
    };
}

async function loadEntries(words: string[]): Promise<Map<string, DictionaryEntry>> {
    const result = new Map<string, DictionaryEntry>();
    const unique = [...new Set(words)];
    for (let index = 0; index < unique.length; index += BATCH_SIZE) {
        const rows = await prisma.dictionaryEntry.findMany({
            where: { word: { in: unique.slice(index, index + BATCH_SIZE) } },
        });
        for (const row of rows) result.set(row.word, row);
    }
    return result;
}

async function loadForms(forms: string[]): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    const unique = [...new Set(forms)];
    for (let index = 0; index < unique.length; index += BATCH_SIZE) {
        const rows = await prisma.dictionaryForm.findMany({
            where: { form: { in: unique.slice(index, index + BATCH_SIZE) } },
            select: { form: true, lemma: true },
        });
        for (const row of rows) result.set(row.form, row.lemma);
    }
    return result;
}

/**
 * 批量查词：精确词条 → 词形表 → 后缀兜底。
 * 返回值 key 为 normalizeSurface 后的形式；查不到的词不出现在 Map 中。
 */
export async function lookupWords(surfaces: string[]): Promise<Map<string, DictionaryLookup>> {
    const normalized = [...new Set(surfaces.map(normalizeSurface).filter(Boolean))];
    const result = new Map<string, DictionaryLookup>();
    if (normalized.length === 0) return result;

    const entryByWord = await loadEntries(normalized);
    const formByForm = await loadForms(normalized);
    const missing: string[] = [];

    for (const word of normalized) {
        const direct = entryByWord.get(word);
        if (direct) {
            result.set(word, toLookup(direct));
            continue;
        }
        const lemma = formByForm.get(word);
        if (lemma) {
            const entry = entryByWord.get(lemma);
            if (entry) {
                result.set(word, toLookup(entry));
                continue;
            }
        }
        missing.push(word);
    }
    if (missing.length === 0) return result;

    // 只在精确查询失败时才做后缀兜底，避免全量词表上的无谓查询。
    const missingForms = await loadForms(missing);
    const neededLemmas = new Set<string>();
    for (const lemma of missingForms.values()) neededLemmas.add(lemma);
    const directLemmaEntries = await loadEntries([...neededLemmas]);

    for (const word of missing) {
        const lemma = missingForms.get(word);
        const entry = lemma ? directLemmaEntries.get(lemma) : undefined;
        if (entry) result.set(word, toLookup(entry));
    }

    const candidatesByWord = new Map<string, string[]>();
    const allCandidates = new Set<string>();
    for (const word of missing) {
        if (result.has(word)) continue;
        const candidates = stripSuffixCandidates(word);
        candidatesByWord.set(word, candidates);
        for (const candidate of candidates) allCandidates.add(candidate);
    }
    if (allCandidates.size === 0) return result;

    const candidateList = [...allCandidates];
    const candidateEntries = await loadEntries(candidateList);
    const candidateForms = await loadForms(candidateList);
    const candidateFormLemmas = new Set<string>();
    for (const lemma of candidateForms.values()) candidateFormLemmas.add(lemma);
    const candidateLemmaEntries = await loadEntries([...candidateFormLemmas]);

    for (const [word, candidates] of candidatesByWord) {
        for (const candidate of candidates) {
            const direct = candidateEntries.get(candidate);
            if (direct) {
                result.set(word, toLookup(direct));
                break;
            }
            const lemma = candidateForms.get(candidate);
            if (!lemma) continue;
            const entry = candidateEntries.get(lemma) ?? candidateLemmaEntries.get(lemma);
            if (entry) {
                result.set(word, toLookup(entry));
                break;
            }
        }
    }

    return result;
}

/** 单字查词；查不到返回 null。 */
export async function lookupWord(surface: string): Promise<DictionaryLookup | null> {
    const key = normalizeSurface(surface);
    if (!key) return null;
    const result = await lookupWords([key]);
    return result.get(key) ?? null;
}
