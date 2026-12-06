import type { NoteAnalysisInput } from '../types';

const NOTE_ANALYSIS_CONTRACT = `【输出协议】
只输出一个 JSON 对象，不要输出其他文字：
{"title":"简短标题","text":"OCR 原文","summary":"一句话摘要","tags":["候选知识点"]}
- title：不超过 30 字，概括这张笔记的内容。
- text：保留图片中的换行、标题、编号和列表；公式尽量用 LaTeX；看不清的内容保留原样，不要猜测。
- summary：一句话，不超过 80 字。
- tags：只能从给定的候选知识点中选择；没有合适的就输出空数组。`;

export function generateNoteAnalysisPrompt(input: NoteAnalysisInput): { system: string; user: string } {
    const language = input.language === 'en' ? '英文' : '中文';
    const subject = input.subject?.trim() || '未指定';
    const tags = input.candidateTags?.length ? input.candidateTags.join('、') : '（无候选，输出空数组）';
    return {
        system: `你是学生笔记整理助手。请识别图片中的笔记内容，输出 ${language} 的标题、OCR 原文、摘要和知识点。
- 面向学生，不超纲，不编造图片中没有的内容。
- 化学式可用 \\ce{}，数学公式用 LaTeX。
- 学科：${subject}
- 候选知识点：${tags}

${NOTE_ANALYSIS_CONTRACT}`,
        user: '请分析这张笔记图片。',
    };
}
