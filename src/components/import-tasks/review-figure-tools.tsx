"use client";

import { Trash2 } from "lucide-react";
import { RegenerateFigureButton } from "@/components/regenerate-figure-button";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";

interface ReviewFigureToolsProps {
    /** 任务原图；框选配图区域后交给 AI */
    originalImageUrl?: string | null;
    /** 重绘配图的接口地址 */
    endpoint: string;
    /** 后台任务防重复 target */
    target: string;
    /** 任务结束后读取已保存的配图 */
    reload: () => Promise<{ hasFigure: boolean; figureSvg: string | null; figureImage?: string | null; figureSource?: "svg" | "image" }>;
    /** 当前草稿是否已有配图；决定是否显示「去掉配图」 */
    hasFigure: boolean;
    /** 当前显示的配图来源 */
    figureSource?: string | null;
    /** 是否已有 AI 重绘的 SVG */
    hasSvg: boolean;
    /** 是否已有裁剪原图 */
    hasImage: boolean;
    /** 重新生成、重新裁剪或切换来源后更新草稿 */
    onChange: (figure: {
        hasFigure?: boolean;
        figureSvg?: string | null;
        figureImage?: string | null;
        figureSource?: "svg" | "image";
    }) => void;
}

/** 校对页的配图工具：切换原图/矢量图、重新裁剪、AI 重绘与去掉配图 */
export function ReviewFigureTools({
    originalImageUrl,
    endpoint,
    target,
    reload,
    hasFigure,
    figureSource,
    hasSvg,
    hasImage,
    onChange,
}: ReviewFigureToolsProps) {
    const { t } = useLanguage();
    const effectiveSource = figureSource === "image" && hasImage ? "image" : hasSvg ? "svg" : hasImage ? "image" : "svg";
    return (
        <div className="mt-3 flex flex-wrap items-center gap-2">
            {hasSvg && hasImage && (
                <div className="flex items-center gap-0.5 rounded-md border bg-muted/30 p-0.5">
                    <Button
                        type="button"
                        size="sm"
                        variant={effectiveSource === "image" ? "secondary" : "ghost"}
                        onClick={() => onChange({ figureSource: "image" })}
                    >
                        {t.figure.sourceImage}
                    </Button>
                    <Button
                        type="button"
                        size="sm"
                        variant={effectiveSource === "svg" ? "secondary" : "ghost"}
                        onClick={() => onChange({ figureSource: "svg" })}
                    >
                        {t.figure.sourceSvg}
                    </Button>
                </div>
            )}
            <RegenerateFigureButton
                endpoint={endpoint}
                target={target}
                reload={reload}
                originalImageUrl={originalImageUrl}
                onDone={(figure) => onChange({ ...figure, figureSource: figure.figureSvg ? "svg" : "image" })}
            />
            {originalImageUrl && (
                <RegenerateFigureButton
                    endpoint={endpoint}
                    target={`${target}:crop`}
                    reload={reload}
                    originalImageUrl={originalImageUrl}
                    mode="crop"
                    onDone={(figure) => onChange({ ...figure, figureSource: "image" })}
                />
            )}
            {hasFigure && (
                <Button variant="outline" size="sm" onClick={() => onChange({ hasFigure: false, figureSvg: null, figureImage: null, figureSource: undefined })} className="flex items-center gap-2">
                    <Trash2 className="h-4 w-4" />
                    {t.figure.remove}
                </Button>
            )}
        </div>
    );
}
