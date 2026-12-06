import { describe, expect, it } from 'vitest';
import { defaultNoteTitle } from '@/lib/notes/title';
import { NOTE_KIND_META, NOTE_KINDS, NOTE_SOURCE_TYPES, isNoteKind } from '@/lib/notes/note-kind';

describe('笔记类型与模板', () => {
    it('六类笔记都有模板和默认来源', () => {
        expect(NOTE_KINDS).toHaveLength(6);
        for (const kind of NOTE_KINDS) {
            const meta = NOTE_KIND_META[kind];
            expect(meta.labelKey).toBe(`notes.kinds.${kind}`);
            expect(NOTE_SOURCE_TYPES).toContain(meta.sourceType);
        }
        expect(NOTE_KIND_META.classroom.template).toContain('## 重点');
        expect(NOTE_KIND_META.summary.template).toContain('## 公式');
        expect(NOTE_KIND_META.reading.template).toContain('## 生词');
        expect(NOTE_KIND_META.handout.template).toBe('');
    });

    it('识别合法 kind', () => {
        expect(isNoteKind('classroom')).toBe(true);
        expect(isNoteKind('bad')).toBe(false);
        expect(isNoteKind(null)).toBe(false);
    });

    it('默认标题按类型、学科和日期生成', () => {
        const date = new Date('2026-12-06T12:00:00');
        expect(defaultNoteTitle('classroom', date, '数学')).toContain('数学');
        expect(defaultNoteTitle('classroom', date, '数学')).toContain('课堂笔记');
        expect(defaultNoteTitle('mistake', date, '数学', '一元二次方程')).toBe('一元二次方程');
        expect(defaultNoteTitle('handout', date)).toContain('资料');
    });
});
