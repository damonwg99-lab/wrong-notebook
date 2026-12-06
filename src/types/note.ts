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
    noteDate: string;
    createdByUserId: string | null;
    createdByName: string | null;
    tags: Array<{ id: string; name: string }>;
    thumbnailUrl: string | null;
}

export interface NoteDetail extends NoteListItem {
    content: string;
    ocrText: string | null;
    sourceDate: string | null;
    sourceErrorItemId: string | null;
    subjectId: string | null;
    stage: string;
    gradeSemester: string | null;
    images: NoteImageDto[];
    updatedAt: string;
}

export interface NoteListResponse {
    items: NoteListItem[];
    total: number;
    page: number;
    pageSize: number;
}

export interface NoteStats {
    total: number;
    byKind: Array<{ kind: string; count: number }>;
    addedThisMonth: number;
}
