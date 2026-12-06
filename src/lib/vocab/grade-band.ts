import type { DictionaryLookup } from './dictionary';

/**
 * 词语是否属于当前学段的“已会”范围。低于/等于该范围的词默认不出现在提取候选里。
 *
 * - 小学：ECDICT 没有小学词表，用词频近似（frq 越小越常用）。
 * - 初中：中考考纲词（zk）视为已会。
 * - 高中：高考考纲词（gk）视为已会。
 * - 大学：没有统一考纲，不做学段过滤。
 */
export function isInGrade(lookup: Pick<DictionaryLookup, 'tags' | 'frq'>, stage: string): boolean {
    switch (stage) {
        case 'primary':
            return lookup.frq !== null && lookup.frq > 0 && lookup.frq <= 3000;
        case 'junior_high':
            return lookup.tags.includes('zk');
        case 'senior_high':
            return lookup.tags.includes('gk');
        default:
            return false;
    }
}
