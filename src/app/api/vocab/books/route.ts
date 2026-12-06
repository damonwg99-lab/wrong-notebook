import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { createVocabBookSchema } from '@/lib/vocab/schemas';
import { createBook, listBooks } from '@/lib/vocab/service';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:books');

export const GET = withUser(async (_req: Request, { user }: AuthenticatedContext) => {
    try {
        return NextResponse.json({ items: await listBooks(user.id) });
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error listing vocab books');
        return internalError('Failed to list vocab books');
    }
});

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = createVocabBookSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_VOCAB_BOOK', parsed.error.flatten());
        return NextResponse.json(await createBook(user.id, parsed.data), { status: 201 });
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error creating vocab book');
        return internalError('Failed to create vocab book');
    }
});
