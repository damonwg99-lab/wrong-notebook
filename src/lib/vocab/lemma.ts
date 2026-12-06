/** 词形归一化与后缀兜底（不依赖数据库，供单元测试与词典查询使用）。 */

export function normalizeSurface(surface: string): string {
    return surface
        .trim()
        .toLowerCase()
        .replace(/[’‘`]/g, "'")
        .replace(/^[^a-z]+/, "")
        .replace(/[^a-z']+$/, "")
        .replace(/'s$/, "");
}

function addCandidate(set: Set<string>, surface: string, candidate: string) {
    if (candidate.length >= 2 && candidate !== surface) set.add(candidate);
}

/**
 * 常见屈折变化的后缀兜底。真正的词形优先走 DictionaryForm（lemma.en.txt），
 * 这里只处理词形表漏掉的规则变化。
 */
export function stripSuffixCandidates(surface: string): string[] {
    const word = normalizeSurface(surface);
    const result = new Set<string>();
    if (!word) return [];
    const add = (candidate: string) => addCandidate(result, word, candidate);

    if (word.endsWith('ies')) add(word.slice(0, -3) + 'y');
    if (word.endsWith('ied')) add(word.slice(0, -3) + 'y');
    if (word.endsWith('es')) {
        add(word.slice(0, -2));
        add(word.slice(0, -1));
    }
    if (word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('ies')) add(word.slice(0, -1));
    if (word.endsWith('ed')) {
        add(word.slice(0, -2));
        add(word.slice(0, -1));
    }
    if (word.endsWith('ing')) {
        const base = word.slice(0, -3);
        add(base);
        add(base + 'e');
        if (base.length >= 3 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
    }
    if (word.endsWith('est')) {
        const base = word.slice(0, -3);
        add(base);
        add(word.slice(0, -2));
        if (base.length >= 3 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
    } else if (word.endsWith('er')) {
        const base = word.slice(0, -2);
        add(base);
        add(word.slice(0, -1));
        if (base.length >= 3 && base.at(-1) === base.at(-2)) add(base.slice(0, -1));
    }
    if (word.endsWith('ly')) add(word.slice(0, -2));

    return [...result];
}
