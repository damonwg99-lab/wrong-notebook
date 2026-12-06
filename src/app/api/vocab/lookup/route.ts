import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { getAIService } from '@/lib/ai';
import { consumeAiQuota } from '@/lib/ai-quota';
import { lookupWord } from '@/lib/vocab/dictionary';

const logger = createLogger('api:vocab:lookup');

export const GET = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const url = new URL(req.url);
        const word = url.searchParams.get('word')?.trim() ?? '';
        if (!word) return badRequest('INVALID_LOOKUP_WORD');
        const found = await lookupWord(word);
        if (!found) return NextResponse.json({ found: false });

        const explain = ['1', 'true'].includes(url.searchParams.get('explain') ?? '');
        if (!explain) return NextResponse.json({ found: true, lookup: found });

        const sentence = url.searchParams.get('sentence')?.trim().slice(0, 2000) || null;
        const language = url.searchParams.get('language') === 'en' ? 'en' : 'zh';
        const quota = await consumeAiQuota(user, 'vocab');
        if (quota) return NextResponse.json({ found: true, lookup: found, explainDisabled: true, explainError: 'AI_UNAVAILABLE' });
        try {
            const ai = await getAIService({ userId: user.id, kind: 'vocab' });
            const explanation = await ai.explainVocabulary({ word: found.lemma, sentence, language });
            return NextResponse.json({
                found: true,
                lookup: { ...found, meaningZh: explanation.meaningZh || found.meaningZh },
                explain: explanation,
            });
        } catch (error) {
            logger.warn({ error, word: found.lemma }, 'Vocabulary explanation failed; returning dictionary meaning');
            return NextResponse.json({ found: true, lookup: found, explainError: 'AI_UNAVAILABLE' });
        }
    } catch (error) {
        logger.error({ error }, 'Error looking up vocab word');
        return internalError('Failed to look up vocab word');
    }
});
