import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { markKnownWord } from '@/lib/vocab/extract';
import { knownWordSchema } from '@/lib/vocab/schemas';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:known');

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = knownWordSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_KNOWN_WORD', parsed.error.flatten());
        return NextResponse.json(await markKnownWord(user.id, parsed.data.lemma));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error marking known word');
        return internalError('Failed to mark known word');
    }
});
