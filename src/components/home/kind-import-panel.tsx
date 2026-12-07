"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, FileUp, PenLine } from "lucide-react";
import { NoteEditor } from "@/components/notes/note-editor";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { VocabExtractDialog } from "@/components/vocab/vocab-extract-dialog";
import { VocabLookupSheet } from "@/components/vocab/vocab-lookup-sheet";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "@/lib/feedback";
import { extractFileText, FileTextError } from "@/lib/import/file-text";
import type { NoteDetail } from "@/types/note";
import type { NoteKind } from "@/lib/notes/note-kind";

interface KindImportPanelProps {
    kind: "vocab" | "note";
    inputMode: "text" | "file" | "direct";
    vocabBookId: string;
    noteKind: NoteKind;
}

/**
 * 生词 / 笔记的非拍照录入：
 * - 生词：粘贴文字或上传文件后提取候选；「直接录入」按单词查词。
 * - 笔记：「文字 / 直接录入」使用笔记编辑器；文件解析后填入编辑器。
 */
export function KindImportPanel({ kind, inputMode, vocabBookId, noteKind }: KindImportPanelProps) {
    const { t } = useLanguage();
    const router = useRouter();
    const fileRef = useRef<HTMLInputElement>(null);
    const [text, setText] = useState("");
    const [busy, setBusy] = useState(false);
    const [extractOpen, setExtractOpen] = useState(false);
    const [lookupOpen, setLookupOpen] = useState(false);
    const [noteContent, setNoteContent] = useState("");

    const fileErrorMessage = (error: unknown): string => {
        if (error instanceof FileTextError) {
            if (error.code === "UNSUPPORTED_FILE_TEXT") return "暂不支持该文件格式，请使用 txt / md / pdf / docx";
            if (error.code === "EMPTY_FILE_TEXT") return "文件没有可提取的文字，请改用拍照";
        }
        return "文件解析失败，请重试或改用拍照";
    };

    const readFile = async (file: File) => {
        setBusy(true);
        try {
            const parsed = await extractFileText(file);
            if (!parsed) {
                toast.info("文件没有可提取的文字，请改用拍照");
                return;
            }
            setText(parsed);
            if (kind === "vocab") setExtractOpen(true);
            else setNoteContent(parsed);
        } catch (error) {
            toast.error(fileErrorMessage(error));
        } finally {
            setBusy(false);
        }
    };

    const fileInput = (
        <>
            <input
                ref={fileRef}
                type="file"
                accept={kind === "vocab" ? ".txt,.md,.pdf,.docx" : ".txt,.md,.docx"}
                className="hidden"
                onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void readFile(file);
                }}
            />
            <Button type="button" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
                <FileUp className="mr-2 h-4 w-4" />{t.app?.fileImport || "选择文件"}
            </Button>
        </>
    );

    if (kind === "vocab") {
        if (inputMode === "direct") {
            return (
                <>
                    <Button type="button" onClick={() => setLookupOpen(true)}>
                        <BookOpen className="mr-2 h-4 w-4" />{t.vocab.manualAdd}
                    </Button>
                    <VocabLookupSheet open={lookupOpen} onOpenChange={setLookupOpen} bookId={vocabBookId} />
                </>
            );
        }
        return (
            <div className="space-y-3" data-testid="vocab-text-import">
                {inputMode === "text" ? (
                    <Textarea
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                        placeholder={t.vocab.pasteText}
                        className="min-h-32"
                    />
                ) : fileInput}
                <div className="flex flex-wrap gap-2">
                    <Button type="button" disabled={!vocabBookId || !text.trim()} onClick={() => setExtractOpen(true)}>
                        <PenLine className="mr-2 h-4 w-4" />{t.vocab.extract}
                    </Button>
                    {inputMode === "text" && fileInput}
                </div>
                <VocabExtractDialog
                    open={extractOpen}
                    onOpenChange={setExtractOpen}
                    bookId={vocabBookId}
                    source={{ text }}
                    onAdded={() => router.push(`/vocab/${vocabBookId}`)}
                />
            </div>
        );
    }

    return (
        <div className="space-y-3" data-testid="note-import">
            {(inputMode === "text" || inputMode === "direct") && (
                <NoteEditor
                    key={noteContent ? noteContent.slice(0, 24) : "empty"}
                    initialKind={noteKind}
                    initialContent={noteContent || undefined}
                    onSaved={(note: NoteDetail) => router.push(`/notes/${note.id}`)}
                />
            )}
            {inputMode === "file" && (
                <div className="space-y-3">
                    {fileInput}
                    {noteContent && (
                        <NoteEditor
                            key={noteContent.slice(0, 24)}
                            initialKind={noteKind}
                            initialContent={noteContent}
                            onSaved={(note: NoteDetail) => router.push(`/notes/${note.id}`)}
                        />
                    )}
                </div>
            )}
        </div>
    );
}
