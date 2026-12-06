"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { getErrorMessage } from "@/lib/error-message";
import { toast } from "@/lib/feedback";
import { frontendLogger } from "@/lib/frontend-logger";
import { ImageDecodeError, prepareImage } from "@/lib/image-pipeline";
import type { PreparedImage } from "@/lib/image-pipeline";
import { createAsyncJob } from "@/lib/jobs/client";
import type { AsyncJobSummary } from "@/lib/jobs/types";
import { renderRegions } from "@/lib/import/question-import-flow";
import type { ImageRegion } from "@/lib/image-crop";

export interface CapturedImage {
    dataUrl: string;
    mimeType: string;
}

interface UseImageCaptureOptions {
    kind: string;
    /** 把裁剪后的图片转成任务输入（不包含图片本身以外的字段可在此补充） */
    buildInput: (image: CapturedImage) => Record<string, unknown>;
    onCreated?: (job: AsyncJobSummary) => void;
    logPrefix?: string;
}

function createRequestId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
    }
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 拍照 → 本地解码 → 单区域框选 → 压缩 → 创建后台任务。
 * 上传成功后立即返回，识别在服务端后台执行；页面不等待。
 */
export function useImageCapture({ kind, buildInput, onCreated, logPrefix = "[ImageCapture]" }: UseImageCaptureOptions) {
    const { t } = useLanguage();
    const [croppingImage, setCroppingImage] = useState<string | null>(null);
    const [processing, setProcessing] = useState(false);
    const preparedRef = useRef<PreparedImage | null>(null);
    const requestIdRef = useRef<string | null>(null);

    useEffect(() => () => preparedRef.current?.dispose(), []);

    const selectImage = async (file: File) => {
        setProcessing(true);
        try {
            const prepared = await prepareImage(file);
            preparedRef.current?.dispose();
            preparedRef.current = prepared;
            requestIdRef.current = createRequestId();
            setCroppingImage(prepared.previewUrl);
        } catch (error) {
            const message = error instanceof ImageDecodeError
                ? t.upload.decodeErrors[error.code].replace("{format}", error.format.toUpperCase())
                : getErrorMessage(error);
            frontendLogger.warn(logPrefix, "Image decode failed", { error });
            toast.error(message);
        } finally {
            setProcessing(false);
        }
    };

    const commitRegions = async (regions: ImageRegion[]) => {
        const prepared = preparedRef.current;
        if (!prepared || regions.length === 0) return;
        setCroppingImage(null);
        setProcessing(true);
        try {
            const [image] = await renderRegions(prepared, [regions[0]]);
            const mimeType = /^data:([^;]+);/.exec(image.dataUrl)?.[1] ?? "image/jpeg";
            const job = await createAsyncJob({
                kind,
                input: buildInput({ dataUrl: image.dataUrl, mimeType }),
                clientRequestId: requestIdRef.current ?? undefined,
            });
            requestIdRef.current = null;
            frontendLogger.info(logPrefix, "Async job created", { jobId: job.id, kind });
            onCreated?.(job);
        } catch (error) {
            frontendLogger.error(logPrefix, "Failed to create async job", { error: getErrorMessage(error) });
            toast.error(getErrorMessage(error));
        } finally {
            setProcessing(false);
        }
    };

    const closeCropper = () => {
        setCroppingImage(null);
        requestIdRef.current = null;
    };

    return {
        croppingImage,
        isCropperOpen: croppingImage !== null,
        processing,
        selectImage,
        commitRegions,
        closeCropper,
    };
}
