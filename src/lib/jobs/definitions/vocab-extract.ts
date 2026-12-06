import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAIService } from '@/lib/ai';
import { resolveImageToDataUrl, persistImageValue } from '@/lib/media/persist';
import { extractCandidates } from '@/lib/vocab/extract';
import { jobImageDataUrlSchema } from '@/lib/jobs/image-input';
import { registerJob } from '@/lib/jobs/registry';
import { AsyncJobValidationError } from '@/lib/jobs/errors';
import type { JobDefinition } from '@/lib/jobs/types';

const inputSchema = z.object({
    imageBase64: jobImageDataUrlSchema,
    mimeType: z.string().regex(/^image\/(?:png|jpe?g|webp|gif)$/i),
    bookId: z.string().trim().min(1).optional(),
    language: z.enum(['zh', 'en']).optional(),
});

interface VocabExtractPayload {
    imageRef: string;
    mimeType: string;
    bookId?: string;
    language?: 'zh' | 'en';
}

export const vocabExtractJob: JobDefinition = {
    kind: 'vocab.extract',
    input: inputSchema,
    quotaKind: 'vocab',
    async prepare(user, raw) {
        const input = inputSchema.parse(raw);
        if (input.bookId) {
            const book = await prisma.vocabBook.findFirst({ where: { id: input.bookId, userId: user.id }, select: { id: true } });
            if (!book) throw new AsyncJobValidationError('生词本不存在');
        }
        const imageRef = await persistImageValue(input.imageBase64);
        return {
            imageRef,
            mimeType: /^data:([^;]+);/.exec(input.imageBase64)?.[1] ?? input.mimeType,
            bookId: input.bookId,
            language: input.language,
        } satisfies VocabExtractPayload;
    },
    async run(payload, ctx) {
        const data = payload as VocabExtractPayload;
        const image = await resolveImageToDataUrl(data.imageRef);
        if (!image) throw new Error('图片读取失败');
        const ai = await getAIService({ userId: ctx.job.userId, kind: 'vocab' });
        const recognized = await ai.recognizeText({
            imageBase64: image,
            mimeType: data.mimeType,
            language: data.language,
        });
        const extracted = await extractCandidates(
            ctx.job.userId,
            { kind: 'text', text: recognized.text },
            { bookId: data.bookId },
        );
        return {
            result: { candidates: extracted.candidates, textLength: extracted.textLength },
            entityType: data.bookId ? 'vocabBook' : undefined,
            entityId: data.bookId,
        };
    },
};

registerJob(vocabExtractJob);
