/** 采集生词时排除的高频功能词；不追求完整，覆盖小学/初中阅读中最常见的词即可。 */
export const STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'but', 'if', 'then', 'than', 'so', 'because', 'as', 'while',
    'of', 'to', 'in', 'on', 'at', 'by', 'for', 'with', 'about', 'into', 'from', 'up', 'down',
    'out', 'over', 'under', 'again', 'further', 'once', 'here', 'there', 'when', 'where', 'why',
    'how', 'all', 'any', 'both', 'each', 'few', 'more', 'most', 'other', 'some', 'such', 'no',
    'nor', 'not', 'only', 'own', 'same', 'too', 'very', 'can', 'will', 'just', 'should', 'now',
    'i', 'me', 'my', 'we', 'our', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its',
    'they', 'them', 'their', 'this', 'that', 'these', 'those', 'am', 'is', 'are', 'was', 'were',
    'be', 'been', 'being', 'have', 'has', 'had', 'having', 'do', 'does', 'did', 'doing', 'would',
    'could', 'ought', 'im', 'youre', 'hes', 'shes', 'its', 'were', 'theyre', 'ive', 'youve',
    'weve', 'theyve', 'id', 'youll', 'hell', 'shell', 'well', 'theyll', 'dont', 'doesnt', 'didnt',
    'isnt', 'arent', 'wasnt', 'werent', 'cant', 'couldnt', 'wont', 'wouldnt', 'shouldnt', 'lets',
]);

export function isStopword(word: string): boolean {
    const lower = word.toLowerCase();
    return STOPWORDS.has(lower) || STOPWORDS.has(lower.replace(/'/g, ''));
}
