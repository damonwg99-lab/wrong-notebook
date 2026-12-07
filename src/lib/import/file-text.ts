import { getPdfjsDefaultParams, loadPdfjsBrowser } from "@/lib/import/file-parsers/pdf/load-pdfjs";
import { loadDocxParts } from "@/lib/import/file-parsers/docx/docx-xml";

export type FileTextErrorCode = "UNSUPPORTED_FILE_TEXT" | "EMPTY_FILE_TEXT" | "FILE_TEXT_FAILED";

export class FileTextError extends Error {
    readonly code: FileTextErrorCode;

    constructor(code: FileTextErrorCode, message?: string) {
        super(message ?? code);
        this.name = "FileTextError";
        this.code = code;
    }
}

const MAX_FILE_BYTES = 30 * 1024 * 1024;

async function extractPdfText(file: File): Promise<string> {
    const pdfjs = await loadPdfjsBrowser();
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await pdfjs.getDocument({ data, ...getPdfjsDefaultParams(), verbosity: 0 }).promise;
    const lines: string[] = [];
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
        const page = await doc.getPage(pageNumber);
        const content = await page.getTextContent();
        let line = "";
        for (const item of content.items) {
            if (!("str" in item)) continue;
            line += item.str;
            if ((item as { hasEOL?: boolean }).hasEOL) {
                lines.push(line);
                line = "";
            }
        }
        if (line) lines.push(line);
    }
    return lines.join("\n");
}

function extractDocxText(bytes: Uint8Array): string {
    const parts = loadDocxParts(bytes);
    const paragraphs = Array.from(parts.document.getElementsByTagName("w:p"));
    return paragraphs
        .map((paragraph) => Array.from(paragraph.getElementsByTagName("w:t")).map((node) => node.textContent ?? "").join(""))
        .join("\n");
}

/**
 * 从文件提取纯文本：txt / md 直接读取，PDF 取文字层，docx 取正文段落。
 * 扫描版 PDF（无文字层）得到空字符串，由调用方提示改用拍照。
 */
export async function extractFileText(file: File): Promise<string> {
    if (file.size > MAX_FILE_BYTES) throw new FileTextError("UNSUPPORTED_FILE_TEXT", "文件过大");
    const name = file.name.toLowerCase();
    let text: string;
    try {
        if (name.endsWith(".txt") || name.endsWith(".md") || file.type.startsWith("text/")) {
            text = await file.text();
        } else if (name.endsWith(".pdf")) {
            text = await extractPdfText(file);
        } else if (name.endsWith(".docx")) {
            text = extractDocxText(new Uint8Array(await file.arrayBuffer()));
        } else {
            throw new FileTextError("UNSUPPORTED_FILE_TEXT");
        }
    } catch (error) {
        if (error instanceof FileTextError) throw error;
        throw new FileTextError("FILE_TEXT_FAILED", error instanceof Error ? error.message : undefined);
    }
    return text.replace(/\r\n/g, "\n").trim();
}
