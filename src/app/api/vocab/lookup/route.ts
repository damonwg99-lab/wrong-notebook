import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { lookupWord } from '@/lib/vocab/dictionary';

const logger = createLogger('api:vocab:lookup');

export const GET = withUser(async (req: Request) => {
    try {
        const url = new URL(req.url);
        const word = url.searchParams.get('word')?.trim() ?? '';
        if (!word) return badRequest('INVALID_LOOKUP_WORD');
        const found = await lookupWord(word);
        if (!found) return NextResponse.json({ found: false });
        return NextResponse.json({ found: true, lookup: found });
    } catch (error) {
        logger.error({ error }, 'Error looking up vocab word');
        return internalError('Failed to look up vocab word');
    }
});
