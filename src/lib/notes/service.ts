import "server-only";

import { startOfMonth } from 'date-fns';
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { errorItemAccessSelect, resolveErrorItemRole } from '@/lib/notebook-access';
import { NoteNotFoundError, NoteValidationError } from './errors';
import { saveNoteImages } from './images';
import type { NoteImageInput } from './images';
import { NOTE_KIND_META } from './note-kind';
import type { NoteKind } from './note-kind';
import { buildNoteWhere } from './search';
import type { NoteListFilter } from './search';
import { defaultNoteTitle } from './title';

export interface NoteImageDto {
    id: string;
    mimeType: string | null;
    width: number | null;
    height: number | null;
    order: number;
    inline: boolean;
    url: string;
}

export interface NoteListItem {
    id: string;
    title: string;
    kind: string;
    sourceType: string | null;
    sourceLabel: string | null;
    subjectKey: string | null;
    noteDate: Date;
    createdByUserId: string | null;
    createdByName: string | null;
    tags: Array<{ id: string; name: string }>;
    thumbnailUrl: string | null;
}

export interface NoteDetail extends NoteListItem {
    content: string;
    ocrText: string | null;
    sourceDate: Date | null;
    sourceErrorItemId: string | null;
    subjectId: string | null;
    stage: string;
    gradeSemester: string | null;
    images: NoteImageDto[];
    updatedAt: Date;
}

interface NoteRowForDto {
    id: string;
    title: string;
    kind: string;
    sourceType: string | null;
    sourceLabel: string | null;
    subjectKey: string | null;
    noteDate: Date;
    createdByUserId: string | null;
    tags: Array<{ id: string; name: string }>;
    images: Array<{ id: string; mimeType: string | null; width: number | null; height: number | null; order: number; inline: boolean }>;
    createdBy: { name: string | null; email: string } | null;
    user: { name: string | null; email: string };
}

interface NoteDetailRow extends NoteRowForDto {
    content: string;
    ocrText: string | null;
    sourceDate: Date | null;
    sourceErrorItemId: string | null;
    subjectId: string | null;
    stage: string;
    gradeSemester: string | null;
    updatedAt: Date;
}

const noteRelations = {
    tags: { select: { id: true, name: true } },
    images: {
        select: { id: true, mimeType: true, width: true, height: true, order: true, inline: true },
        orderBy: { order: 'asc' as const },
    },
    createdBy: { select: { name: true, email: true } },
    user: { select: { name: true, email: true } },
} satisfies Prisma.NoteSelect;

const noteListSelect = {
    id: true,
    title: true,
    kind: true,
    sourceType: true,
    sourceLabel: true,
    subjectKey: true,
    noteDate: true,
    createdByUserId: true,
    ...noteRelations,
} satisfies Prisma.NoteSelect;

const noteDetailSelect = {
    ...noteListSelect,
    content: true,
    ocrText: true,
    sourceDate: true,
    sourceErrorItemId: true,
    subjectId: true,
    stage: true,
    gradeSemester: true,
    updatedAt: true,
} satisfies Prisma.NoteSelect;

function imageUrl(id: string): string {
    return `/api/notes/images/${id}`;
}

function toListItem(row: NoteRowForDto): NoteListItem {
    return {
        id: row.id,
        title: row.title,
        kind: row.kind,
        sourceType: row.sourceType,
        sourceLabel: row.sourceLabel,
        subjectKey: row.subjectKey,
        noteDate: row.noteDate,
        createdByUserId: row.createdByUserId,
        createdByName: row.createdBy?.name || row.createdBy?.email || row.user.name || row.user.email || null,
        tags: row.tags,
        thumbnailUrl: row.images[0] ? imageUrl(row.images[0].id) : null,
    };
}

function toDetail(row: NoteDetailRow): NoteDetail {
    return {
        ...toListItem(row),
        content: row.content,
        ocrText: row.ocrText,
        sourceDate: row.sourceDate,
        sourceErrorItemId: row.sourceErrorItemId,
        subjectId: row.subjectId,
        stage: row.stage,
        gradeSemester: row.gradeSemester,
        images: row.images.map((image) => ({ ...image, url: imageUrl(image.id) })),
        updatedAt: row.updatedAt,
    };
}

async function validateTags(userId: string, tagIds: string[] | undefined): Promise<string[]> {
    if (!tagIds?.length) return [];
    const unique = [...new Set(tagIds)];
    const rows = await prisma.knowledgeTag.findMany({
        where: { id: { in: unique }, OR: [{ isSystem: true }, { userId }] },
        select: { id: true },
    });
    if (rows.length !== unique.length) throw new NoteValidationError('包含不可用的知识点标签');
    return unique;
}

async function resolveTagIds(
    userId: string,
    tagIds: string[] | undefined,
    tagNames: string[] | undefined,
): Promise<string[]> {
    if (tagIds?.length) return validateTags(userId, tagIds);
    if (!tagNames?.length) return [];
    const names = [...new Set(tagNames)];
    const rows = await prisma.knowledgeTag.findMany({
        where: { name: { in: names }, OR: [{ isSystem: true }, { userId }] },
        select: { id: true },
    });
    return rows.map((row) => row.id);
}

async function validateSubject(userId: string, subjectId: string | null | undefined) {
    if (!subjectId) return null;
    const subject = await prisma.subject.findFirst({ where: { id: subjectId, userId } });
    if (!subject) throw new NoteValidationError('学科不存在或不可用');
    return subject;
}

async function validateSource(userId: string, errorItemId: string | null | undefined) {
    if (!errorItemId) return null;
    const item = await prisma.errorItem.findUnique({
        where: { id: errorItemId },
        select: { id: true, questionText: true, ...errorItemAccessSelect(userId) },
    });
    if (!item || !resolveErrorItemRole(userId, item)) throw new NoteValidationError('来源错题不存在');
    return item;
}

export async function listNotes(
    userId: string,
    input: NoteListFilter & { page: number; pageSize: number },
): Promise<{ items: NoteListItem[]; total: number; page: number; pageSize: number }> {
    const where = buildNoteWhere(userId, input);
    const [rows, total] = await Promise.all([
        prisma.note.findMany({
            where,
            select: noteListSelect,
            orderBy: [{ noteDate: 'desc' }, { createdAt: 'desc' }],
            skip: (input.page - 1) * input.pageSize,
            take: input.pageSize,
        }),
        prisma.note.count({ where }),
    ]);
    return { items: rows.map(toListItem), total, page: input.page, pageSize: input.pageSize };
}

export async function getNote(userId: string, noteId: string): Promise<NoteDetail> {
    const row = await prisma.note.findFirst({ where: { id: noteId, userId }, select: noteDetailSelect });
    if (!row) throw new NoteNotFoundError('笔记不存在');
    return toDetail(row);
}

export async function createNote(
    userId: string,
    sessionUserId: string,
    input: {
        kind: NoteKind;
        title?: string;
        content?: string;
        ocrText?: string | null;
        subjectId?: string | null;
        subjectKey?: string | null;
        stage?: string;
        gradeSemester?: string | null;
        sourceType?: string | null;
        sourceLabel?: string | null;
        sourceDate?: Date | null;
        sourceErrorItemId?: string | null;
        noteDate?: Date;
        tagIds?: string[];
        tagNames?: string[];
        images?: NoteImageInput[];
    },
): Promise<NoteDetail> {
    const [user, subject, sourceItem, tagIds] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId }, select: { educationStage: true } }),
        validateSubject(userId, input.subjectId),
        validateSource(userId, input.sourceErrorItemId),
        resolveTagIds(userId, input.tagIds, input.tagNames),
    ]);
    const noteDate = input.noteDate ?? new Date();
    const content = input.content?.trim() ? input.content : NOTE_KIND_META[input.kind].template;
    const title = (input.title?.trim() || defaultNoteTitle(
        input.kind,
        noteDate,
        subject?.name,
        sourceItem?.questionText?.slice(0, 160),
    )).slice(0, 200);
    const note = await prisma.note.create({
        data: {
            userId,
            createdByUserId: sessionUserId,
            stage: input.stage || subject?.stage || user?.educationStage || 'primary',
            subjectId: subject?.id ?? null,
            subjectKey: input.subjectKey ?? subject?.subjectKey ?? null,
            gradeSemester: input.gradeSemester ?? null,
            kind: input.kind,
            sourceType: input.sourceType ?? NOTE_KIND_META[input.kind].sourceType,
            sourceLabel: input.sourceLabel ?? null,
            sourceDate: input.sourceDate ?? null,
            sourceErrorItemId: sourceItem?.id ?? null,
            title,
            content,
            ocrText: input.ocrText ?? null,
            noteDate,
            ...(tagIds.length ? { tags: { connect: tagIds.map((id) => ({ id })) } } : {}),
        },
    });
    if (input.images?.length) {
        try {
            await saveNoteImages(userId, note.id, input.images);
        } catch (error) {
            await prisma.note.delete({ where: { id: note.id } }).catch(() => undefined);
            throw error;
        }
    }
    return getNote(userId, note.id);
}

export async function updateNote(
    userId: string,
    noteId: string,
    input: {
        kind?: NoteKind;
        title?: string;
        content?: string;
        ocrText?: string | null;
        subjectId?: string | null;
        subjectKey?: string | null;
        stage?: string;
        gradeSemester?: string | null;
        sourceType?: string | null;
        sourceLabel?: string | null;
        sourceDate?: Date | null;
        sourceErrorItemId?: string | null;
        noteDate?: Date;
        tagIds?: string[];
        tagNames?: string[];
        images?: NoteImageInput[];
    },
): Promise<NoteDetail> {
    const existing = await prisma.note.findFirst({ where: { id: noteId, userId }, select: { id: true } });
    if (!existing) throw new NoteNotFoundError('笔记不存在');
    const [subject, sourceItem, tagIds] = await Promise.all([
        input.subjectId !== undefined ? validateSubject(userId, input.subjectId) : Promise.resolve(null),
        input.sourceErrorItemId !== undefined ? validateSource(userId, input.sourceErrorItemId) : Promise.resolve(null),
        input.tagIds !== undefined || input.tagNames !== undefined
            ? resolveTagIds(userId, input.tagIds, input.tagNames)
            : Promise.resolve(null),
    ]);
    const data: Prisma.NoteUpdateInput = {};
    if (input.kind !== undefined) data.kind = input.kind;
    if (input.title !== undefined) data.title = input.title.slice(0, 200);
    if (input.content !== undefined) data.content = input.content;
    if (input.ocrText !== undefined) data.ocrText = input.ocrText;
    if (input.stage !== undefined) data.stage = input.stage;
    if (input.gradeSemester !== undefined) data.gradeSemester = input.gradeSemester;
    if (input.subjectKey !== undefined) data.subjectKey = input.subjectKey;
    if (input.sourceType !== undefined) data.sourceType = input.sourceType;
    if (input.sourceLabel !== undefined) data.sourceLabel = input.sourceLabel;
    if (input.sourceDate !== undefined) data.sourceDate = input.sourceDate;
    if (input.noteDate !== undefined) data.noteDate = input.noteDate;
    if (input.subjectId !== undefined) data.subject = subject ? { connect: { id: subject.id } } : { disconnect: true };
    if (input.sourceErrorItemId !== undefined) data.sourceErrorItem = sourceItem ? { connect: { id: sourceItem.id } } : { disconnect: true };
    if (tagIds !== null) data.tags = { set: tagIds.map((id) => ({ id })) };
    await prisma.note.update({ where: { id: noteId }, data });
    if (input.images?.length) await saveNoteImages(userId, noteId, input.images);
    return getNote(userId, noteId);
}

export async function deleteNote(userId: string, noteId: string): Promise<void> {
    const existing = await prisma.note.findFirst({ where: { id: noteId, userId }, select: { id: true } });
    if (!existing) throw new NoteNotFoundError('笔记不存在');
    await prisma.note.delete({ where: { id: noteId } });
}

export async function getNoteStats(userId: string): Promise<{
    total: number;
    byKind: Array<{ kind: string; count: number }>;
    addedThisMonth: number;
}> {
    const [total, groups, addedThisMonth] = await Promise.all([
        prisma.note.count({ where: { userId } }),
        prisma.note.groupBy({ by: ['kind'], where: { userId }, _count: { _all: true } }),
        prisma.note.count({ where: { userId, noteDate: { gte: startOfMonth(new Date()) } } }),
    ]);
    return {
        total,
        byKind: groups.map((row) => ({ kind: row.kind, count: row._count._all })),
        addedThisMonth,
    };
}
