export const NOTE_KINDS = ['classroom', 'summary', 'mistake', 'reading', 'handout', 'other'] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

export const NOTE_SOURCE_TYPES = ['classroom', 'textbook', 'handout', 'exam', 'reading', 'mistake', 'other'] as const;
export type NoteSourceType = (typeof NOTE_SOURCE_TYPES)[number];

export interface NoteKindMeta {
    labelKey: string;
    titlePrefix: string;
    sourceType: NoteSourceType;
    template: string;
}

/** 六类笔记的默认模板；模板只是预填，用户可删改。 */
export const NOTE_KIND_META: Record<NoteKind, NoteKindMeta> = {
    classroom: {
        labelKey: 'notes.kinds.classroom',
        titlePrefix: '课堂笔记',
        sourceType: 'classroom',
        template: '## 重点\n\n## 疑问\n\n## 作业\n',
    },
    summary: {
        labelKey: 'notes.kinds.summary',
        titlePrefix: '知识点总结',
        sourceType: 'textbook',
        template: '## 概念\n\n## 公式\n\n## 例题\n\n## 易错\n',
    },
    mistake: {
        labelKey: 'notes.kinds.mistake',
        titlePrefix: '错题复盘',
        sourceType: 'mistake',
        template: '## 错因\n\n## 正确思路\n\n## 变式\n',
    },
    reading: {
        labelKey: 'notes.kinds.reading',
        titlePrefix: '阅读摘抄',
        sourceType: 'reading',
        template: '## 原文\n\n## 生词\n\n## 好句\n',
    },
    handout: {
        labelKey: 'notes.kinds.handout',
        titlePrefix: '资料',
        sourceType: 'handout',
        template: '',
    },
    other: {
        labelKey: 'notes.kinds.other',
        titlePrefix: '笔记',
        sourceType: 'other',
        template: '',
    },
};

export function isNoteKind(value: unknown): value is NoteKind {
    return typeof value === 'string' && (NOTE_KINDS as readonly string[]).includes(value);
}

export function isNoteSourceType(value: unknown): value is NoteSourceType {
    return typeof value === 'string' && (NOTE_SOURCE_TYPES as readonly string[]).includes(value);
}
