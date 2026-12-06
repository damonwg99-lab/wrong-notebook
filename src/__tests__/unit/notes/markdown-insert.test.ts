import { describe, expect, it } from 'vitest';
import { insertAtCursor } from '@/lib/notes/markdown-insert';

describe('Markdown 插入', () => {
    it('在光标处插入并移动光标', () => {
        expect(insertAtCursor('ab', 1, 1, 'X')).toEqual({ value: 'aXb', cursor: 2 });
    });

    it('替换选区', () => {
        expect(insertAtCursor('hello world', 6, 11, 'there')).toEqual({ value: 'hello there', cursor: 11 });
    });

    it('越界位置会被夹紧', () => {
        expect(insertAtCursor('abc', 99, 99, '!')).toEqual({ value: 'abc!', cursor: 4 });
        expect(insertAtCursor('abc', -5, -1, '!')).toEqual({ value: '!abc', cursor: 1 });
    });
});
