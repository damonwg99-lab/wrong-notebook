/** 在 textarea 光标/选区插入 Markdown 片段，返回新值与光标位置。 */
export function insertAtCursor(
    value: string,
    start: number,
    end: number,
    snippet: string,
): { value: string; cursor: number } {
    const safeStart = Math.max(0, Math.min(start, value.length));
    const safeEnd = Math.max(safeStart, Math.min(end, value.length));
    return {
        value: value.slice(0, safeStart) + snippet + value.slice(safeEnd),
        cursor: safeStart + snippet.length,
    };
}
