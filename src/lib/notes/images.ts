import "server-only";

import { prisma } from '@/lib/prisma';
import { compressImageForArchive } from '@/lib/media/archive-compress';
import { getMediaStorage } from '@/lib/media/storage';
import { isDataUrl, isMediaRef, normalizeAllowedMimeType, parseDataUrl } from '@/lib/media/refs';
import { NoteNotFoundError, NoteValidationError } from './errors';

export const MAX_NOTE_IMAGES = 9;
export const MAX_NOTE_IMAGE_BYTES = 1.5 * 1024 * 1024;
export const MAX_NOTE_IMAGES_TOTAL_BYTES = 12 * 1024 * 1024;

export interface NoteImageInput {
    id?: string;
    clientKey?: string;
    dataUrl?: string;
    inline: boolean;
    order: number;
}

export function buildInlineImageToken(imageId: string): string {
    return `note-image:${imageId}`;
}

export function buildTempImageToken(clientKey: string): string {
    return `note-image-temp:${clientKey}`;
}

export function rewriteTempImageTokens(content: string, idByClientKey: ReadonlyMap<string, string>): string {
    return content.replace(/note-image-temp:([A-Za-z0-9_-]+)/g, (match, key: string) => {
        const id = idByClientKey.get(key);
        return id ? buildInlineImageToken(id) : match;
    });
}

async function persistImage(dataUrl: string): Promise<{ ref: string; mimeType: string; bytes: number }> {
    if (!isDataUrl(dataUrl)) throw new NoteValidationError('图片格式不正确');
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) throw new NoteValidationError('图片格式不正确');
    const mimeType = normalizeAllowedMimeType(parsed.mimeType);
    if (!mimeType) throw new NoteValidationError('当前仅支持图片');
    const original = Buffer.from(parsed.base64, 'base64');
    if (original.byteLength === 0) throw new NoteValidationError('图片为空');
    const compressed = await compressImageForArchive(original, mimeType);
    if (compressed.buffer.byteLength > MAX_NOTE_IMAGE_BYTES) {
        throw new NoteValidationError('单张图片压缩后不能超过 1.5MB');
    }
    const storage = getMediaStorage();
    const ref = storage.kind === 'inline'
        ? `data:${compressed.mimeType};base64,${compressed.buffer.toString('base64')}`
        : (await storage.put(compressed.buffer, compressed.mimeType)).ref;
    return { ref, mimeType: compressed.mimeType, bytes: compressed.buffer.byteLength };
}

/** 保存笔记图片；带 clientKey 的新图会同时把正文里的临时 token 换成真实 id。 */
export async function saveNoteImages(
    userId: string,
    noteId: string,
    images: NoteImageInput[],
): Promise<void> {
    const note = await prisma.note.findFirst({ where: { id: noteId, userId }, select: { id: true, content: true } });
    if (!note) throw new NoteNotFoundError('笔记不存在');
    const existing = await prisma.noteImage.findMany({ where: { noteId }, select: { id: true, order: true } });
    const existingIds = new Set(existing.map((image) => image.id));
    const newImages = images.filter((image) => !!image.dataUrl);
    if (existing.length + newImages.length > MAX_NOTE_IMAGES) {
        throw new NoteValidationError(`单条笔记最多 ${MAX_NOTE_IMAGES} 张图片`);
    }

    const idByClientKey = new Map<string, string>();
    let totalBytes = 0;
    for (const image of images) {
        if (image.id) {
            if (!existingIds.has(image.id)) throw new NoteValidationError('图片不属于当前笔记');
            await prisma.noteImage.update({
                where: { id: image.id },
                data: { inline: image.inline, order: image.order },
            });
            continue;
        }
        if (!image.dataUrl) continue;
        const persisted = await persistImage(image.dataUrl);
        totalBytes += persisted.bytes;
        if (totalBytes > MAX_NOTE_IMAGES_TOTAL_BYTES) {
            throw new NoteValidationError('单条笔记图片总量不能超过 12MB');
        }
        const created = await prisma.noteImage.create({
            data: {
                noteId,
                ref: persisted.ref,
                mimeType: persisted.mimeType,
                inline: image.inline,
                order: image.order,
            },
        });
        existingIds.add(created.id);
        if (image.clientKey) idByClientKey.set(image.clientKey, created.id);
    }

    if (idByClientKey.size > 0) {
        const content = rewriteTempImageTokens(note.content, idByClientKey);
        if (content !== note.content) {
            await prisma.note.update({ where: { id: noteId }, data: { content } });
        }
    }
}

export async function getNoteImage(
    userId: string,
    imageId: string,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
    const image = await prisma.noteImage.findFirst({
        where: { id: imageId, note: { userId } },
        select: { ref: true, mimeType: true },
    });
    if (!image) return null;
    if (isMediaRef(image.ref)) {
        const loaded = await getMediaStorage().get(image.ref);
        if (!loaded) return null;
        const mimeType = normalizeAllowedMimeType(loaded.mimeType);
        return mimeType ? { buffer: loaded.buffer, mimeType } : null;
    }
    if (isDataUrl(image.ref)) {
        const parsed = parseDataUrl(image.ref);
        if (!parsed) return null;
        const mimeType = normalizeAllowedMimeType(parsed.mimeType);
        return mimeType
            ? { buffer: Buffer.from(parsed.base64, 'base64'), mimeType }
            : null;
    }
    return null;
}

export async function deleteNoteImage(userId: string, imageId: string): Promise<void> {
    const image = await prisma.noteImage.findFirst({
        where: { id: imageId, note: { userId } },
        select: { id: true },
    });
    if (!image) throw new NoteNotFoundError('图片不存在');
    await prisma.noteImage.delete({ where: { id: imageId } });
}
