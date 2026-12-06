/** 图片 OCR：只提取文字，不总结、不改写。 */
export function generateRecognizeTextPrompt(language: 'zh' | 'en' = 'zh'): { system: string; user: string } {
    return {
        system: `你是 OCR 文字提取助手。请提取图片中的全部文字。
- 保留原始换行、标题、编号、列表和段落结构。
- 不总结、不改写、不翻译、不补写看不清的内容。
- 数学/化学公式尽量输出 LaTeX（行内用 $...$，块级用 $$...$$），不确定时保留原样。
- 只输出提取出的文字，不要输出 JSON、解释或 Markdown 代码块。`,
        user: language === 'en'
            ? 'Extract all text from this image. Return plain text only.'
            : '请提取这张图片中的全部文字，只输出文字本身。',
    };
}
