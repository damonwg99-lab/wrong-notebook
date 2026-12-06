import "server-only";

import { prisma } from '@/lib/prisma';
import { errorItemAccessSelect, resolveErrorItemRole } from '@/lib/notebook-access';
import { buildCandidates } from './candidates';
import type { VocabCandidate } from './candidates';
import { lookupWords } from './dictionary';
import { VocabNotFoundError, VocabValidationError } from './errors';
import { tokenize } from './tokenize';
import { validateTags } from './service';

const MAX_TEXT_LENGTH = 20000;
const MAX_BULK_WORDS = 100;

export type ExtractSource =
    | { kind: 'errorItem'; id: string }
    | { kind: 'note'; id: string }
    | { kind: 'text'; text: string };

async function readSourceText(userId: string, source: ExtractSource): Promise<string> {
    if (source.kind === 'text') return source.text;
    if (source.kind === 'errorItem') {
        const item = await prisma.errorItem.findUnique({
            where: { id: source.id },
            select: { questionText: true, ocrText: true, ...errorItemAccessSelect(userId) },
        });
        if (!item || !resolveErrorItemRole(userId, item)) throw new VocabNotFoundError('来源错题不存在');
        return item.questionText || item.ocrText || '';
    }
    const note = await prisma.note.findFirst({
        where: { id: source.id, userId },
        select: { content: true, ocrText: true },
    });
    if (!note) throw new VocabNotFoundError('来源笔记不存在');
    return note.content || note.ocrText || '';
}

/**
 * 从错题/笔记/纯文本提取候选词。全程本地词典，不调用 AI。
 */
export async function extractCandidates(
    userId: string,
    source: ExtractSource,
    options: { bookId?: string } = {},
): Promise<{ candidates: VocabCandidate[]; textLength: number }> {
    if (options.bookId) {
        const book = await prisma.vocabBook.findFirst({
            where: { id: options.bookId, userId },
            select: { id: true },
        });
        if (!book) throw new VocabNotFoundError('生词本不存在');
    }

    const rawText = (await readSourceText(userId, source)).slice(0, MAX_TEXT_LENGTH);
    if (!rawText.trim()) return { candidates: [], textLength: 0 };

    const tokens = tokenize(rawText);
    const [lookups, user, known, existing] = await Promise.all([
        lookupWords(tokens.map((token) => token.surface)),
        prisma.user.findUnique({ where: { id: userId }, select: { educationStage: true } }),
        prisma.knownWord.findMany({ where: { userId }, select: { lemma: true } }),
        prisma.vocabWord.findMany({
            where: { userId, ...(options.bookId ? { bookId: options.bookId } : {}) },
            select: { lemma: true },
        }),
    ]);

    const candidates = buildCandidates({
        text: rawText,
        tokens,
        lookups: new Map([...lookups].filter(([, lookup]) => lookup.isCore)),
        knownLemmas: new Set(known.map((row) => row.lemma)),
        existingLemmas: new Set(existing.map((row) => row.lemma)),
        stage: user?.educationStage || 'primary',
    });
    return { candidates, textLength: rawText.length };
}

export type BulkVocabWordInput = Omit<VocabCandidate, 'phonetic' | 'pos' | 'exampleEn' | 'exampleZh' | 'sourceText'> & {
    phonetic?: string | null;
    pos?: string | null;
    exampleEn?: string | null;
    exampleZh?: string | null;
    sourceText?: string | null;
};

export async function bulkAddWords(
    userId: string,
    input: { bookId: string; words: BulkVocabWordInput[]; tagIds?: string[]; sourceErrorItemId?: string | null },
): Promise<{ added: number; skipped: number }> {
    if (input.words.length === 0) return { added: 0, skipped: 0 };
    if (input.words.length > MAX_BULK_WORDS) throw new VocabValidationError(`一次最多加入 ${MAX_BULK_WORDS} 个生词`);

    const book = await prisma.vocabBook.findFirst({
        where: { id: input.bookId, userId },
        select: { id: true },
    });
    if (!book) throw new VocabNotFoundError('生词本不存在');
    const tagIds = await validateTags(userId, input.tagIds);
    if (input.sourceErrorItemId) {
        const item = await prisma.errorItem.findUnique({
            where: { id: input.sourceErrorItemId },
            select: errorItemAccessSelect(userId),
        });
        if (!item || !resolveErrorItemRole(userId, item)) throw new VocabNotFoundError('来源错题不存在');
    }

    const unique = new Map<string, BulkVocabWordInput>();
    for (const word of input.words) {
        if (!unique.has(word.lemma)) unique.set(word.lemma, word);
    }

    let added = 0;
    let skipped = input.words.length - unique.size;
    await prisma.$transaction(async (tx) => {
        for (const word of unique.values()) {
            const existing = await tx.vocabWord.findUnique({
                where: { bookId_lemma: { bookId: input.bookId, lemma: word.lemma } },
                select: { id: true },
            });
            if (existing) {
                await tx.vocabWord.update({
                    where: { id: existing.id },
                    data: { encounterCount: { increment: 1 } },
                });
                skipped += 1;
                continue;
            }
            await tx.vocabWord.create({
                data: {
                    bookId: input.bookId,
                    userId,
                    lemma: word.lemma,
                    surface: word.surface,
                    phonetic: word.phonetic ?? null,
                    pos: word.pos ?? null,
                    meaningZh: word.meaningZh,
                    exampleEn: word.exampleEn ?? null,
                    exampleZh: word.exampleZh ?? null,
                    sourceText: word.sourceText ?? null,
                    sourceErrorItemId: input.sourceErrorItemId ?? null,
                    status: 'new',
                    dueAt: new Date(),
                    ...(tagIds.length ? { tags: { connect: tagIds.map((id) => ({ id })) } } : {}),
                },
            });
            added += 1;
        }
    });
    return { added, skipped };
}

/** 标记已知词：之后提取不再出现，并把已有生词置为已掌握。 */
export async function markKnownWord(userId: string, lemma: string): Promise<{ updated: number }> {
    const now = new Date();
    const [, updated] = await prisma.$transaction([
        prisma.knownWord.upsert({
            where: { userId_lemma: { userId, lemma } },
            update: {},
            create: { userId, lemma },
        }),
        prisma.vocabWord.updateMany({
            where: { userId, lemma },
            data: { status: 'mastered', masteredAt: now },
        }),
    ]);
    return { updated: updated.count };
}
