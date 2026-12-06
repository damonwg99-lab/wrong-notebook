import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { updateVocabWordSchema } from '@/lib/vocab/schemas';
import { deleteWord, updateWord } from '@/lib/vocab/service';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:word');

type RouteContext = { params: Promise<{ id: string }> };

export const PATCH = withUser(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const parsed = updateVocabWordSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_VOCAB_WORD', parsed.error.flatten());
        return NextResponse.json(await updateWord(user.id, id, parsed.data));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error updating vocab word');
        return internalError('Failed to update vocab word');
    }
});

export const DELETE = withUser(async (_req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        await deleteWord(user.id, id);
        return NextResponse.json({ ok: true });
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error deleting vocab word');
        return internalError('Failed to delete vocab word');
    }
});
