import "server-only";

import type { BackupExtension, BackupImportContext } from '@/lib/backup-extensions';
import { prisma } from '@/lib/prisma';
import { persistImageValue, resolveImageToDataUrl } from '@/lib/media/persist';

interface NoteImageExport {
    id: string;
    ref: string;
    mimeType: string | null;
    width: number | null;
    height: number | null;
    order: number;
    inline: boolean;
}

interface NoteExport {
    id: string;
    userId: string;
    createdByUserId: string | null;
    subjectId: string | null;
    stage: string;
    subjectKey: string | null;
    gradeSemester: string | null;
    kind: string;
    sourceType: string | null;
    sourceLabel: string | null;
    sourceDate: Date | string | null;
    sourceErrorItemId: string | null;
    title: string;
    content: string;
    ocrText: string | null;
    noteDate: Date | string;
    tagIds: string[];
    tagNames: string[];
    images: NoteImageExport[];
}

interface NotesExportData {
    notes: NoteExport[];
}

function userFilter(userIds: string[] | null): { userId?: { in: string[] } } {
    return userIds ? { userId: { in: userIds } } : {};
}

function toDate(value: unknown): Date | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? null : date;
}

function rewriteImageTokens(content: string, imageIdMap: ReadonlyMap<string, string>): string {
    return content.replace(/note-image:([A-Za-z0-9_-]+)/g, (match, oldId: string) => {
        const next = imageIdMap.get(oldId);
        return next ? `note-image:${next}` : match;
    });
}

async function resolveTags(ctx: BackupImportContext, tagIds: string[], tagNames: string[]): Promise<string[]> {
    const mapped = tagIds.map((id) => ctx.tagIdMap.get(id)).filter((id): id is string => Boolean(id));
    if (mapped.length === tagIds.length || tagNames.length === 0) return [...new Set(mapped)];
    const rows = await ctx.tx.knowledgeTag.findMany({ where: { name: { in: tagNames } }, select: { id: true } });
    return [...new Set([...mapped, ...rows.map((row) => row.id)])];
}

export const notesBackupExtension: BackupExtension = {
    key: 'notes',
    version: 1,
    async export(ctx) {
        const notes = await prisma.note.findMany({
            where: userFilter(ctx.userIds),
            include: {
                tags: { select: { id: true, name: true } },
                images: { orderBy: { order: 'asc' } },
            },
            orderBy: { noteDate: 'asc' },
        });
        return {
            notes: await Promise.all(notes.map(async ({ tags, images, ...note }) => ({
                ...note,
                tagIds: tags.map((tag) => tag.id),
                tagNames: tags.map((tag) => tag.name),
                images: await Promise.all(images.map(async (image) => ({
                    id: image.id,
                    ref: (await resolveImageToDataUrl(image.ref)) ?? image.ref,
                    mimeType: image.mimeType,
                    width: image.width,
                    height: image.height,
                    order: image.order,
                    inline: image.inline,
                }))),
            }))),
        } satisfies NotesExportData;
    },
    async import(ctx, payload) {
        const data = payload.data as NotesExportData;
        if (!data || !Array.isArray(data.notes)) return 0;
        let count = 0;
        for (const old of data.notes) {
            const userId = ctx.userIdMap(old.userId);
            if (!userId) continue;
            const subjectId = old.subjectId ? ctx.subjectIdMap.get(old.subjectId) ?? null : null;
            const sourceErrorItemId = old.sourceErrorItemId ? ctx.errorItemIdMap.get(old.sourceErrorItemId) ?? null : null;
            const createdByUserId = old.createdByUserId ? ctx.userIdMap(old.createdByUserId) ?? userId : userId;
            const tagIds = await resolveTags(ctx, old.tagIds ?? [], old.tagNames ?? []);
            const created = await ctx.tx.note.create({
                data: {
                    userId,
                    createdByUserId,
                    subjectId,
                    stage: old.stage ?? 'primary',
                    subjectKey: old.subjectKey,
                    gradeSemester: old.gradeSemester,
                    kind: old.kind ?? 'other',
                    sourceType: old.sourceType,
                    sourceLabel: old.sourceLabel,
                    sourceDate: toDate(old.sourceDate),
                    sourceErrorItemId,
                    title: old.title ?? '',
                    content: old.content ?? '',
                    ocrText: old.ocrText,
                    noteDate: toDate(old.noteDate) ?? new Date(),
                    ...(tagIds.length ? { tags: { connect: tagIds.map((id) => ({ id })) } } : {}),
                },
            });
            const imageIdMap = new Map<string, string>();
            for (const image of old.images ?? []) {
                const ref = await persistImageValue(image.ref);
                const saved = await ctx.tx.noteImage.create({
                    data: {
                        noteId: created.id,
                        ref,
                        mimeType: image.mimeType,
                        width: image.width,
                        height: image.height,
                        order: image.order ?? 0,
                        inline: image.inline ?? false,
                    },
                });
                imageIdMap.set(image.id, saved.id);
            }
            if (imageIdMap.size > 0 && old.content) {
                const content = rewriteImageTokens(old.content, imageIdMap);
                if (content !== old.content) {
                    await ctx.tx.note.update({ where: { id: created.id }, data: { content } });
                }
            }
            count += 1;
        }
        return count;
    },
};

export type { NotesExportData };
