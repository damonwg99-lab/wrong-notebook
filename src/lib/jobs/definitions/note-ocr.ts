import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAIService } from '@/lib/ai';
import { getErrorMessage } from '@/lib/error-message';
import { resolveImageToDataUrl, persistImageValue } from '@/lib/media/persist';
import { createNote, getNote, updateNote } from '@/lib/notes/service';
import { NOTE_KINDS } from '@/lib/notes/note-kind';
import type { NoteKind } from '@/lib/notes/note-kind';
import { registerJob } from '@/lib/jobs/registry';
import { AsyncJobValidationError } from '@/lib/jobs/errors';
import { jobImageDataUrlSchema } from '@/lib/jobs/image-input';
import type { JobDefinition } from '@/lib/jobs/types';

const inputSchema = z.object({
    imageBase64: jobImageDataUrlSchema,
    mimeType: z.string().regex(/^image\/(?:png|jpe?g|webp|gif)$/i),
    kind: z.enum(NOTE_KINDS).optional(),
    subjectId: z.string().trim().min(1).nullish(),
    language: z.enum(['zh', 'en']).optional(),
});

interface NoteOcrPayload {
    imageRef: string;
    mimeType: string;
    kind: NoteKind;
    subjectId?: string | null;
    subjectName?: string | null;
    language?: 'zh' | 'en';
    createdByUserId: string;
}

export const noteOcrJob: JobDefinition = {
    kind: 'note.ocr',
    input: inputSchema,
    quotaKind: 'note',
    async prepare(user, raw, sessionUserId) {
        const input = inputSchema.parse(raw);
        let subjectName: string | null = null;
        if (input.subjectId) {
            const subject = await prisma.subject.findFirst({ where: { id: input.subjectId, userId: user.id }, select: { id: true, name: true } });
            if (!subject) throw new AsyncJobValidationError('学科不存在或不可用');
            subjectName = subject.name;
        }
        const imageRef = await persistImageValue(input.imageBase64);
        return {
            imageRef,
            mimeType: /^data:([^;]+);/.exec(input.imageBase64)?.[1] ?? input.mimeType,
            kind: input.kind ?? 'classroom',
            subjectId: input.subjectId ?? null,
            subjectName,
            language: input.language,
            createdByUserId: sessionUserId,
        } satisfies NoteOcrPayload;
    },
    async run(payload, ctx) {
        const data = payload as NoteOcrPayload;
        const image = await resolveImageToDataUrl(data.imageRef);
        if (!image) throw new Error('图片读取失败');

        const existing = ctx.job.entityId ? await getNote(ctx.job.userId, ctx.job.entityId).catch(() => null) : null;
        try {
            const ai = await getAIService({ userId: ctx.job.userId, kind: 'note' });
            const analyzed = await ai.analyzeNote({
                imageBase64: image,
                mimeType: data.mimeType,
                language: data.language,
                subject: data.subjectName ?? null,
            });
            const tags = analyzed.tags;
            let noteId: string;
            if (existing) {
                const updated = await updateNote(ctx.job.userId, existing.id, {
                    title: analyzed.title || existing.title,
                    content: analyzed.text || existing.content,
                    ocrText: analyzed.text || null,
                    tagNames: tags,
                });
                noteId = updated.id;
            } else {
                const created = await createNote(ctx.job.userId, data.createdByUserId, {
                    kind: data.kind,
                    title: analyzed.title,
                    content: analyzed.text,
                    ocrText: analyzed.text,
                    subjectId: data.subjectId,
                    tagNames: tags,
                    images: [{ dataUrl: image, inline: false, order: 0 }],
                });
                noteId = created.id;
            }
            return {
                result: { noteId, title: analyzed.title, text: analyzed.text, summary: analyzed.summary, tags },
                entityType: 'note',
                entityId: noteId,
                link: `/notes/${noteId}?edit=1`,
            };
        } catch (error) {
            const message = getErrorMessage(error);
            let noteId = existing?.id;
            if (!noteId) {
                try {
                    const fallback = await createNote(ctx.job.userId, data.createdByUserId, {
                        kind: data.kind,
                        images: [{ dataUrl: image, inline: false, order: 0 }],
                    });
                    noteId = fallback.id;
                } catch {
                    noteId = undefined;
                }
            }
            return {
                status: 'failed',
                error: `OCR_FAILED:${message}`,
                result: { noteId, ocrFailed: true },
                ...(noteId ? { entityType: 'note', entityId: noteId, link: `/notes/${noteId}?edit=1` } : {}),
            };
        }
    },
};

registerJob(noteOcrJob);
