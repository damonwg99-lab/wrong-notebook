import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { reviewVocabWordSchema } from '@/lib/vocab/schemas';
import { submitReview } from '@/lib/vocab/review';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:review');

type RouteContext = { params: Promise<{ id: string }> };

export const POST = withUser(async (req: Request, { user, params }: RouteContext & AuthenticatedContext) => {
    const { id } = await params;
    try {
        const parsed = reviewVocabWordSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_REVIEW_RATING', parsed.error.flatten());
        return NextResponse.json(await submitReview(user.id, id, parsed.data.rating));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error submitting vocab review');
        return internalError('Failed to submit vocab review');
    }
});
