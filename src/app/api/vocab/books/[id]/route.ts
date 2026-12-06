import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { updateVocabBookSchema } from '@/lib/vocab/schemas';
import { deleteBook, updateBook } from '@/lib/vocab/service';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:book');

type RouteContext = { params: Promise<{ id: string }> };

export const PATCH = withUser(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const parsed = updateVocabBookSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_VOCAB_BOOK', parsed.error.flatten());
        return NextResponse.json(await updateBook(user.id, id, parsed.data));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error updating vocab book');
        return internalError('Failed to update vocab book');
    }
});

export const DELETE = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        await deleteBook(user.id, id);
        return NextResponse.json({ ok: true });
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error deleting vocab book');
        return internalError('Failed to delete vocab book');
    }
});
