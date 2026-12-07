// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildKindTaskInput } from '@/lib/import/kind-task-input';

const image = { dataUrl: 'data:image/jpeg;base64,AAAA' };

describe('生词与笔记拍照任务的请求参数', () => {
    it('生词任务只带目标生词本，不带笔记字段', () => {
        expect(buildKindTaskInput({
            kind: 'vocab', image, language: 'zh',
            targetVocabBookId: 'vb1', noteKind: 'classroom', targetSubjectId: 'math',
        })).toEqual({
            kind: 'vocab', imageBase64: image.dataUrl, language: 'zh',
            targetVocabBookId: 'vb1', noteKind: null, targetSubjectId: null,
        });
    });

    it('笔记任务只带笔记类型与学科', () => {
        expect(buildKindTaskInput({
            kind: 'note', image, language: 'en',
            targetVocabBookId: 'vb1', noteKind: 'reading', targetSubjectId: 'math',
        })).toEqual({
            kind: 'note', imageBase64: image.dataUrl, language: 'en',
            targetVocabBookId: null, noteKind: 'reading', targetSubjectId: 'math',
        });
    });

    it('缺省目标时写 null', () => {
        expect(buildKindTaskInput({ kind: 'vocab', image, language: 'zh' })).toMatchObject({
            targetVocabBookId: null, noteKind: null, targetSubjectId: null,
        });
    });
});
