import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { bulkAddWords } from '@/lib/vocab/extract';
import { bulkVocabWordsSchema } from '@/lib/vocab/schemas';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:bulk');

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = bulkVocabWordsSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_BULK_WORDS', parsed.error.flatten());
        return NextResponse.json(await bulkAddWords(user.id, parsed.data));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error bulk adding vocab words');
        return internalError('Failed to add vocab words');
    }
});
