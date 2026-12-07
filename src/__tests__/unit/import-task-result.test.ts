// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseTaskResult, taskExcerpt } from '@/lib/import/import-tasks';

describe('按 kind 解析任务结果', () => {
    it('生词结果解析为候选与文本长度', () => {
        const raw = JSON.stringify({ candidates: [{ lemma: 'run' }], textLength: 10 });
        expect(parseTaskResult('vocab', raw)).toEqual({ candidates: [{ lemma: 'run' }], textLength: 10 });
        expect(taskExcerpt('vocab', parseTaskResult('vocab', raw))).toBe('提取到 1 个生词');
    });

    it('生词候选为空时返回零个', () => {
        const raw = JSON.stringify({ candidates: [], textLength: 0 });
        expect(taskExcerpt('vocab', parseTaskResult('vocab', raw))).toBe('提取到 0 个生词');
    });

    it('笔记结果解析为笔记摘要', () => {
        const raw = JSON.stringify({ noteId: 'n1', title: '课堂笔记', text: '正文', summary: '摘要', tags: [] });
        expect(parseTaskResult('note', raw)).toEqual({ noteId: 'n1', title: '课堂笔记', text: '正文', summary: '摘要', tags: [] });
        expect(taskExcerpt('note', parseTaskResult('note', raw))).toBe('课堂笔记');
    });

    it('笔记没有标题时用正文首行', () => {
        const raw = JSON.stringify({ noteId: 'n1', title: '', text: '第一行\n第二行', summary: '', tags: [] });
        expect(taskExcerpt('note', parseTaskResult('note', raw))).toBe('第一行');
    });

    it('错题结果仍按 ParsedQuestion 解析', () => {
        const raw = JSON.stringify({
            questionText: '求 x', answerText: '1', analysis: '略', subject: '数学', knowledgePoints: [],
        });
        expect(parseTaskResult('question', raw)).toMatchObject({ questionText: '求 x' });
        expect(taskExcerpt('question', parseTaskResult('question', raw))).toBe('求 x');
    });

    it('非法 JSON 与结构不符时返回 null', () => {
        expect(parseTaskResult('vocab', 'not-json')).toBeNull();
        expect(parseTaskResult('vocab', JSON.stringify({ foo: 1 }))).toBeNull();
        expect(parseTaskResult('note', JSON.stringify({ noteId: 1 }))).toBeNull();
        expect(parseTaskResult('question', null)).toBeNull();
        expect(taskExcerpt('vocab', null)).toBeNull();
    });
});
