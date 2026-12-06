import { z } from 'zod';
import { MAX_PAGE_SIZE } from '@/lib/constants/pagination';
import { NOTE_KINDS, NOTE_SOURCE_TYPES } from './note-kind';

const notePageSize = 20;
const noteDate = z.coerce.date();

export const noteImageInputSchema = z.object({
    id: z.string().trim().min(1).optional(),
    clientKey: z.string().trim().min(1).max(64).optional(),
    dataUrl: z.string().max(20 * 1024 * 1024).optional(),
    inline: z.boolean().default(false),
    order: z.number().int().min(0).max(9).default(0),
});

export const createNoteSchema = z.object({
    kind: z.enum(NOTE_KINDS),
    title: z.string().trim().max(200).optional(),
    content: z.string().max(200000).optional(),
    ocrText: z.string().max(50000).nullish(),
    subjectId: z.string().trim().min(1).nullish(),
    subjectKey: z.string().trim().max(30).nullish(),
    stage: z.string().trim().max(30).optional(),
    gradeSemester: z.string().trim().max(50).nullish(),
    sourceType: z.enum(NOTE_SOURCE_TYPES).nullish(),
    sourceLabel: z.string().trim().max(200).nullish(),
    sourceDate: noteDate.nullish(),
    sourceErrorItemId: z.string().trim().min(1).nullish(),
    noteDate: noteDate.optional(),
    tagIds: z.array(z.string().trim().min(1)).max(20).optional(),
    tagNames: z.array(z.string().trim().min(1).max(100)).max(20).optional(),
    images: z.array(noteImageInputSchema).max(9).optional(),
});

export const updateNoteSchema = createNoteSchema.partial().refine(
    (value) => Object.keys(value).length > 0,
    { message: '至少提供一个字段' },
);

export const noteListQuerySchema = z.object({    q: z.string().trim().max(100).optional(),
    kind: z.enum(NOTE_KINDS).optional(),
    sourceType: z.enum(NOTE_SOURCE_TYPES).optional(),
    subjectKey: z.string().trim().max(30).optional(),
    tagId: z.string().trim().min(1).optional(),
    createdByUserId: z.string().trim().min(1).optional(),
    from: noteDate.optional(),
    to: noteDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(notePageSize),
});

export const noteImageUploadSchema = z.object({
    noteId: z.string().trim().min(1),
    dataUrl: z.string().min(1).max(20 * 1024 * 1024),
    clientKey: z.string().trim().min(1).max(64).optional(),
    inline: z.boolean().default(false),
    order: z.number().int().min(0).max(9).default(0),
});

export const analyzeNoteSchema = z.object({
    imageBase64: z.string().min(1).max(20 * 1024 * 1024),
    mimeType: z.string().regex(/^image\/(?:png|jpe?g|webp|gif)$/i),
    language: z.enum(['zh', 'en']).optional(),
    subject: z.string().trim().max(30).nullish(),
    candidateTags: z.array(z.string().trim().min(1).max(100)).max(100).optional(),
});

export const recognizeTextSchema = z.object({
    imageBase64: z.string().min(1).max(20 * 1024 * 1024),
    mimeType: z.string().regex(/^image\/(?:png|jpe?g|webp|gif)$/i),
    language: z.enum(['zh', 'en']).optional(),
});
