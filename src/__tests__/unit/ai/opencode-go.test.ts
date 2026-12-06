import { describe, expect, it } from 'vitest';
import { isOpenCodeGoBaseUrl, openCodeGoSessionHeaders, openCodeGoSessionId } from '@/lib/ai/opencode-go';

describe('OpenCode Go 会话头', () => {
    it('识别 OpenCode Go 端点', () => {
        expect(isOpenCodeGoBaseUrl('https://opencode.ai/zen/go/v1')).toBe(true);
        expect(isOpenCodeGoBaseUrl('https://api.openai.com/v1')).toBe(false);
    });

    it('同一端点与凭据生成稳定会话 ID，换凭据后变化', () => {
        const base = 'https://opencode.ai/zen/go/v1';
        const first = openCodeGoSessionId(base, 'sk-a');
        expect(first).toHaveLength(32);
        expect(openCodeGoSessionId(base, 'sk-a')).toBe(first);
        expect(openCodeGoSessionId(base, 'sk-b')).not.toBe(first);
    });

    it('同一任务复用会话，不同任务隔离', () => {
        const base = 'https://opencode.ai/zen/go/v1';
        const first = openCodeGoSessionId(base, 'sk-a', 'task-1');
        expect(openCodeGoSessionId(base, 'sk-a', 'task-1')).toBe(first);
        expect(openCodeGoSessionId(base, 'sk-a', 'task-2')).not.toBe(first);
    });

    it('只对 OpenCode Go 端点附加 x-opencode-session', () => {
        expect(openCodeGoSessionHeaders('https://api.openai.com/v1', 'session')).toEqual({});
        expect(openCodeGoSessionHeaders('https://opencode.ai/zen/go/v1', 'session')).toEqual({ 'x-opencode-session': 'session' });
    });
});
