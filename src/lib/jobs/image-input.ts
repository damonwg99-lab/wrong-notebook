import { z } from 'zod';

/** 与识别导入任务保持一致：单张图片 data URL 上限 15MB */
export const MAX_JOB_IMAGE_DATA_LENGTH = 15 * 1024 * 1024;

/** 后台任务图片输入：只接受位图 data URL，拒绝 SVG/PDF 与外部 URL */
export const jobImageDataUrlSchema = z.string()
    .min(1)
    .max(MAX_JOB_IMAGE_DATA_LENGTH)
    .regex(/^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/i, '图片格式不支持');
