"use client";

import { useRef } from "react";
import type { ComponentProps, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { ImageCropper } from "@/components/image-cropper";
import { Button } from "@/components/ui/button";
import { useImageCapture } from "@/lib/hooks/use-image-capture";
import type { CapturedImage } from "@/lib/hooks/use-image-capture";
import type { AsyncJobSummary } from "@/lib/jobs/types";

interface ImageCaptureButtonProps {
    kind: string;
    label: string;
    icon: ReactNode;
    buildInput: (image: CapturedImage) => Record<string, unknown>;
    onCreated?: (job: AsyncJobSummary) => void;
    variant?: ComponentProps<typeof Button>["variant"];
    size?: ComponentProps<typeof Button>["size"];
    className?: string;
}

/**
 * 拍照/选图按钮 + 单区域裁剪弹窗，裁剪后直接创建后台任务。
 * 用于生词提取、笔记 OCR 等不需要校对流程的图片识别。
 */
export function ImageCaptureButton({
    kind,
    label,
    icon,
    buildInput,
    onCreated,
    variant,
    size,
    className,
}: ImageCaptureButtonProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const { croppingImage, isCropperOpen, processing, selectImage, commitRegions, closeCropper } = useImageCapture({
        kind,
        buildInput,
        onCreated,
    });

    return (
        <>
            <input
                ref={inputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                disabled={processing}
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void selectImage(file);
                }}
            />
            <Button
                type="button"
                variant={variant}
                size={size}
                className={className}
                disabled={processing}
                onClick={() => inputRef.current?.click()}
            >
                {processing && !isCropperOpen ? <Loader2 className="animate-spin" /> : icon}
                {label}
            </Button>
            {croppingImage && (
                <ImageCropper
                    imageSrc={croppingImage}
                    open={isCropperOpen}
                    onClose={closeCropper}
                    onRegionsSelected={(regions) => void commitRegions(regions)}
                    allowMulti={false}
                    eraseEnabled={false}
                />
            )}
        </>
    );
}
