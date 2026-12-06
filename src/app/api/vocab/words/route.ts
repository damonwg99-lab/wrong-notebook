import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { createVocabWordSchema, listVocabWordsQuerySchema } from '@/lib/vocab/schemas';
import { createWord, listWords } from '@/lib/vocab/service';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:words');

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const url = new URL(req.url);
        const parsed = listVocabWordsQuerySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) return badRequest('INVALID_VOCAB_QUERY', parsed.error.flatten());
        return NextResponse.json(await listWords(user.id, parsed.data));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error listing vocab words');
        return internalError('Failed to list vocab words');
    }
});

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = createVocabWordSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_VOCAB_WORD', parsed.error.flatten());
        return NextResponse.json(await createWord(user.id, parsed.data), { status: 201 });
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error creating vocab word');
        return internalError('Failed to create vocab word');
    }
});
