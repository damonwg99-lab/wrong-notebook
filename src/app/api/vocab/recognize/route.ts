import { NextResponse } from 'next/server';
import { withUser } from '@/lib/api-handler';
import type { AuthenticatedContext } from '@/lib/api-handler';
import { badRequest, internalError } from '@/lib/api-errors';
import { createLogger } from '@/lib/logger';
import { consumeAiQuota } from '@/lib/ai-quota';
import { getAIService } from '@/lib/ai';
import { recognizeTextSchema } from '@/lib/notes/schemas';

const logger = createLogger('api:vocab:recognize');

export const POST = withUser(async (req: Request, { user }: AuthenticatedContext) => {
    try {
        const parsed = recognizeTextSchema.safeParse(await req.json().catch(() => null));
        if (!parsed.success) return badRequest('INVALID_RECOGNIZE_IMAGE', parsed.error.flatten());
        const quota = await consumeAiQuota(user, 'note');
        if (quota) return quota;
        const ai = await getAIService({ userId: user.id, kind: 'note' });
        return NextResponse.json(await ai.recognizeText(parsed.data));
    } catch (error) {
        logger.error({ error }, 'Error recognizing image text');
        return internalError('Failed to recognize image text');
    }
});
