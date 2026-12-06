import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { extractCandidates } from '@/lib/vocab/extract';
import { extractVocabSchema } from '@/lib/vocab/schemas';
import { vocabErrorResponse } from '@/lib/vocab/route-errors';

const logger = createLogger('api:vocab:extract');

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = extractVocabSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_EXTRACT_SOURCE', parsed.error.flatten());
        const { errorItemId, noteId, text, bookId } = parsed.data;
        const source = errorItemId
            ? { kind: 'errorItem' as const, id: errorItemId }
            : noteId
                ? { kind: 'note' as const, id: noteId }
                : { kind: 'text' as const, text: text! };
        return NextResponse.json(await extractCandidates(user.id, source, { bookId }));
    } catch (error) {
        const known = vocabErrorResponse(error);
        if (known) return known;
        logger.error({ error }, 'Error extracting vocab candidates');
        return internalError('Failed to extract vocab candidates');
    }
});
