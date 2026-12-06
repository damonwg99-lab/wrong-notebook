import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { getVocabStats } from '@/lib/vocab/stats';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:stats');

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const bookId = new URL(req.url).searchParams.get('bookId')?.trim() || undefined;
        return NextResponse.json(await getVocabStats(user.id, bookId));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error loading vocab stats');
        return internalError('Failed to load vocab stats');
    }
});
