// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { IMPORT_TASK_KINDS, isImportTaskKind } from '@/lib/import/import-task-types';

describe('识别导入任务类型', () => {
    it('常量包含三种任务类型', () => {
        expect(IMPORT_TASK_KINDS).toEqual(['question', 'vocab', 'note']);
    });

    it('isImportTaskKind 只接受已知类型', () => {
        expect(isImportTaskKind('vocab')).toBe(true);
        expect(isImportTaskKind('note')).toBe(true);
        expect(isImportTaskKind('question')).toBe(true);
        expect(isImportTaskKind('other')).toBe(false);
        expect(isImportTaskKind(null)).toBe(false);
        expect(isImportTaskKind(1)).toBe(false);
    });
});
