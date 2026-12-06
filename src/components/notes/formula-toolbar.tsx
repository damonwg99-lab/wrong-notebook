"use client";

import { useState } from "react";
import { MarkdownRenderer } from "@/components/markdown-renderer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/LanguageContext";

interface FormulaToolbarProps {
    onInsert: (snippet: string) => void;
}

const TEMPLATES = [
    { label: '分式', value: '\\frac{a}{b}' },
    { label: '根号', value: '\\sqrt{x}' },
    { label: '上下标', value: 'x^{2}_{1}' },
    { label: '求和', value: '\\sum_{i=1}^{n} a_i' },
    { label: '积分', value: '\\int_{a}^{b} f(x)\\,dx' },
    { label: '矩阵', value: '\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}' },
    { label: '化学', value: '\\ce{2H2 + O2 -> 2H2O}' },
];

export function FormulaToolbar({ onInsert }: FormulaToolbarProps) {
    const { t } = useLanguage();
    const [latex, setLatex] = useState('');
    const [block, setBlock] = useState(false);
    const snippet = block ? `$$\n${latex}\n$$` : `$${latex}$`;

    return (
        <div className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap gap-1">
                {TEMPLATES.map((template) => (
                    <Button key={template.label} type="button" size="sm" variant="ghost" onClick={() => setLatex(template.value)}>
                        {template.label}
                    </Button>
                ))}
                <Button type="button" size="sm" variant={block ? "default" : "outline"} onClick={() => setBlock((value) => !value)}>
                    {block ? '$$…$$' : '$…$'}
                </Button>
            </div>
            <Input value={latex} onChange={(event) => setLatex(event.target.value)} placeholder="LaTeX" className="font-mono" />
            <div className="min-h-12 rounded border bg-muted/30 p-2 text-sm">
                <MarkdownRenderer content={snippet} />
            </div>
            <div className="flex justify-end gap-2">
                <Button type="button" size="sm" onClick={() => { onInsert(snippet); setLatex(''); }}>
                    {t.notes.formula}
                </Button>
            </div>
        </div>
    );
}
