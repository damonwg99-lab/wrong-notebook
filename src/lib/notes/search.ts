import type { Prisma } from '@prisma/client';
import type { NoteKind, NoteSourceType } from './note-kind';

export interface NoteListFilter {
    q?: string;
    kind?: NoteKind;
    sourceType?: NoteSourceType;
    subjectKey?: string;
    tagId?: string;
    createdByUserId?: string;
    from?: Date;
    to?: Date;
}

/** 笔记列表/搜索的 Prisma where；v1 用 contains，数据量大再换 FTS5。 */
export function buildNoteWhere(userId: string, filter: NoteListFilter): Prisma.NoteWhereInput {
    return {
        userId,
        ...(filter.kind ? { kind: filter.kind } : {}),
        ...(filter.sourceType ? { sourceType: filter.sourceType } : {}),
        ...(filter.subjectKey ? { subjectKey: filter.subjectKey } : {}),
        ...(filter.tagId ? { tags: { some: { id: filter.tagId } } } : {}),
        ...(filter.createdByUserId ? { createdByUserId: filter.createdByUserId } : {}),
        ...(filter.from || filter.to ? {
            noteDate: {
                ...(filter.from ? { gte: filter.from } : {}),
                ...(filter.to ? { lte: filter.to } : {}),
            },
        } : {}),
        ...(filter.q ? {
            OR: [
                { title: { contains: filter.q } },
                { ocrText: { contains: filter.q } },
                { content: { contains: filter.q } },
                { sourceLabel: { contains: filter.q } },
            ],
        } : {}),
    };
}
