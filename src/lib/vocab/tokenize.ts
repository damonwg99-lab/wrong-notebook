export interface Token {
    surface: string;
    start: number;
    end: number;
}

/** 英文单词/短语：允许词内连字符与撇号，不含数字。 */
const TOKEN_RE = /[A-Za-z]+(?:['’-][A-Za-z]+)*/g;

export function tokenize(text: string): Token[] {
    const tokens: Token[] = [];
    for (const match of text.matchAll(TOKEN_RE)) {
        const surface = match[0];
        const start = match.index ?? 0;
        tokens.push({ surface, start, end: start + surface.length });
    }
    return tokens;
}
