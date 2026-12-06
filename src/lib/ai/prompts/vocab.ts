import type { VocabularyExplanationInput } from '../types';

const VOCAB_CONTRACT = `【输出协议】
只输出一个 JSON 对象，不要输出其他文字：
{"meaningZh":"结合语境的中文释义","usage":"词性、搭配或用法说明","exampleEn":"一个简单英文例句","exampleZh":"例句中文翻译"}`;

export function generateVocabularyExplanationPrompt(input: VocabularyExplanationInput): { system: string; user: string } {
    const language = input.language === 'en' ? '英文' : '中文';
    const sentence = input.sentence?.trim() || '（无原句）';
    const grade = input.gradeSemester?.trim() || '未指定';
    return {
        system: `你是英语老师，正在帮助 ${grade} 的学生理解一个生词。
- 结合原句解释词义，释义用 ${language}，面向该年级学生，不超纲。
- 给出词性、常见搭配或用法，再给一个简单英文例句和中文翻译。
- 不要展开词源、不要列过多义项，除非原句确实需要。

原句：${sentence}
生词：${input.word}

${VOCAB_CONTRACT}`,
        user: `请解释生词 "${input.word}"。`,
    };
}
