import { z } from 'zod';
import { MAX_PAGE_SIZE } from '@/lib/constants/pagination';

const VOCAB_PAGE_SIZE = 20;

const bookName = z.string().trim().min(1).max(50);
const stage = z.string().trim().min(1).max(30);
const subjectKey = z.string().trim().min(1).max(30);

export const createVocabBookSchema = z.object({
    name: bookName,
    stage: stage.optional(),
    subjectKey: subjectKey.optional(),
    gradeSemester: z.string().trim().max(50).nullish(),
    newPerDay: z.number().int().min(1).max(100).optional(),
    desiredRetention: z.number().min(0.7).max(0.99).optional(),
});

export const updateVocabBookSchema = createVocabBookSchema.partial().refine(
    (value) => Object.keys(value).length > 0,
    { message: '至少提供一个字段' },
);

export const listVocabWordsQuerySchema = z.object({
    bookId: z.string().trim().min(1).optional(),
    status: z.enum(['new', 'learning', 'review', 'mastered', 'suspended']).optional(),
    q: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(MAX_PAGE_SIZE).default(VOCAB_PAGE_SIZE),
});

export const createVocabWordSchema = z.object({
    bookId: z.string().trim().min(1),
    lemma: z.string().trim().toLowerCase().min(1).max(64).regex(/^[a-z][a-z' -]*$/),
    surface: z.string().trim().min(1).max(64),
    phonetic: z.string().trim().max(100).nullish(),
    pos: z.string().trim().max(30).nullish(),
    meaningZh: z.string().trim().min(1).max(4000),
    meaningEn: z.string().trim().max(4000).nullish(),
    exampleEn: z.string().trim().max(2000).nullish(),
    exampleZh: z.string().trim().max(2000).nullish(),
    sourceErrorItemId: z.string().trim().min(1).nullish(),
    sourceText: z.string().trim().max(2000).nullish(),
    tagIds: z.array(z.string().trim().min(1)).max(20).optional(),
});

export const updateVocabWordSchema = z.object({
    phonetic: z.string().trim().max(100).nullish(),
    pos: z.string().trim().max(30).nullish(),
    meaningZh: z.string().trim().min(1).max(4000).optional(),
    meaningEn: z.string().trim().max(4000).nullish(),
    exampleEn: z.string().trim().max(2000).nullish(),
    exampleZh: z.string().trim().max(2000).nullish(),
    status: z.enum(['new', 'learning', 'review', 'mastered', 'suspended']).optional(),
}).refine((value) => Object.keys(value).length > 0, { message: '至少提供一个字段' });
