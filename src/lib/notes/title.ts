import { NOTE_KIND_META } from './note-kind';
import type { NoteKind } from './note-kind';

function dateLabel(date: Date): string {
    return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
        .format(date)
        .replace(/\//g, '-');
}

/** 标题为空时生成默认标题：错题复盘优先用原题标题，资料归档用「资料 + 日期」。 */
export function defaultNoteTitle(
    kind: NoteKind,
    date: Date,
    subjectName?: string | null,
    errorItemTitle?: string | null,
): string {
    if (kind === 'mistake' && errorItemTitle?.trim()) return errorItemTitle.trim();
    const prefix = NOTE_KIND_META[kind].titlePrefix;
    const subject = subjectName?.trim();
    return [subject, prefix, dateLabel(date)].filter(Boolean).join(' · ');
}
