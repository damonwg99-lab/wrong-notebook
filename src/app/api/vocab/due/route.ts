import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { getDueQueue } from '@/lib/vocab/review';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:due');

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const url = new URL(req.url);
        const bookId = url.searchParams.get('bookId')?.trim() || undefined;
        const countOnly = ['1', 'true'].includes(url.searchParams.get('countOnly') ?? '');
        return NextResponse.json(await getDueQueue(user.id, { bookId, countOnly }));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error loading due vocab queue');
        return internalError('Failed to load due vocab queue');
    }
});
