import "server-only";

import type { BackupExtension, BackupImportContext } from '@/lib/backup-extensions';
import { prisma } from '@/lib/prisma';
import { persistImageValue, resolveImageToDataUrl } from '@/lib/media/persist';
import { isDataUrl, isMediaRef, normalizeAllowedMimeType, parseDataUrl } from '@/lib/media/refs';
import { createLogger } from '@/lib/logger';

const logger = createLogger('backup:notes');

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
    imagesOmitted?: boolean;
}

/** 单次备份里笔记图片的 data URL 预算，避免导出文件超过导入上限。 */
const MAX_EXPORT_IMAGE_BYTES = 64 * 1024 * 1024;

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

/** 备份里的图片引用必须是受支持的位图；拒绝 SVG/PDF 等可执行或非图片内容。 */
function isSafeImageRef(ref: unknown): ref is string {
    if (typeof ref !== 'string' || !ref) return false;
    if (isMediaRef(ref)) return true;
    if (!isDataUrl(ref)) return false;
    const parsed = parseDataUrl(ref);
    return Boolean(parsed && normalizeAllowedMimeType(parsed.mimeType));
}

function safeMimeType(ref: string, mimeType: string | null): string | null {
    if (isDataUrl(ref)) {
        const parsed = parseDataUrl(ref);
        return parsed ? normalizeAllowedMimeType(parsed.mimeType) : null;
    }
    return mimeType ? normalizeAllowedMimeType(mimeType) : null;
}

async function resolveTags(ctx: BackupImportContext, userId: string, tagIds: string[], tagNames: string[]): Promise<string[]> {
    const mapped = tagIds.map((id) => ctx.tagIdMap.get(id)).filter((id): id is string => Boolean(id));
    if (mapped.length === tagIds.length || tagNames.length === 0) return [...new Set(mapped)];
    const rows = await ctx.tx.knowledgeTag.findMany({
        where: { name: { in: tagNames }, OR: [{ isSystem: true }, { userId }] },
        select: { id: true },
    });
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
        let imageBytes = 0;
        const exported: NoteExport[] = [];
        for (const { tags, images, ...note } of notes) {
            const exportedImages: NoteImageExport[] = [];
            let imagesOmitted = false;
            for (const image of images) {
                const ref = (await resolveImageToDataUrl(image.ref)) ?? image.ref;
                if (imageBytes + ref.length > MAX_EXPORT_IMAGE_BYTES) {
                    imagesOmitted = true;
                    continue;
                }
                imageBytes += ref.length;
                exportedImages.push({
                    id: image.id,
                    ref,
                    mimeType: image.mimeType,
                    width: image.width,
                    height: image.height,
                    order: image.order,
                    inline: image.inline,
                });
            }
            exported.push({
                ...note,
                tagIds: tags.map((tag) => tag.id),
                tagNames: tags.map((tag) => tag.name),
                images: exportedImages,
                ...(imagesOmitted ? { imagesOmitted: true } : {}),
            });
        }
        return { notes: exported } satisfies NotesExportData;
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
            const tagIds = await resolveTags(ctx, userId, old.tagIds ?? [], old.tagNames ?? []);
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
            for (const image of (old.images ?? []).slice(0, 9)) {
                if (!isSafeImageRef(image.ref)) {
                    logger.warn({ noteId: old.id }, 'Skipping unsupported backup note image');
                    continue;
                }
                try {
                    const ref = await persistImageValue(image.ref);
                    const saved = await ctx.tx.noteImage.create({
                        data: {
                            noteId: created.id,
                            ref,
                            mimeType: safeMimeType(image.ref, image.mimeType),
                            width: image.width,
                            height: image.height,
                            order: image.order ?? 0,
                            inline: image.inline ?? false,
                        },
                    });
                    imageIdMap.set(image.id, saved.id);
                } catch (error) {
                    logger.warn({ error, noteId: old.id }, 'Skipping failed backup note image');
                }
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
