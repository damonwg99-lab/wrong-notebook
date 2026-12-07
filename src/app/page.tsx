"use client";

import { useState, Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { BookOpen, Camera, FileText, FileUp, PenLine, Sparkles } from "lucide-react";
import { BatchImportPanel } from "@/components/batch-import-panel";
import { CorrectionEditor } from "@/components/correction-editor";
import { DirectTextEditor } from "@/components/direct-text-editor";
import { FileImportPanel } from "@/components/file-import/file-import-panel";
import { HomeHero } from "@/components/home-hero";
import { QuickCapture } from "@/components/home/quick-capture";
import { RecentNotes } from "@/components/home/recent-notes";
import { TodayTasks } from "@/components/home/today-tasks";
import { ImageCropper } from "@/components/image-cropper";
import { ImportResultBanner } from "@/components/import-result-banner";
import { NotebookSelector } from "@/components/notebook-selector";
import { PendingImportTask } from "@/components/import-tasks/pending-import-task";
import { QuestionPartsBar } from "@/components/question-parts-bar";
import { QuestionSaveError } from "@/components/question-save-error";
import { TextInputZone } from "@/components/text-input-zone";
import { UploadZone } from "@/components/upload-zone";
import { Label } from "@/components/ui/label";
import { PageLoading } from "@/components/ui/page-loading";
import { ProgressFeedback } from "@/components/ui/progress-feedback";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiClient } from "@/lib/api-client";
import { frontendLogger } from "@/lib/frontend-logger";
import { useKindImport } from "@/lib/hooks/use-kind-import";
import { KindImportPanel } from "@/components/home/kind-import-panel";
import { useImportTask } from "@/lib/hooks/use-import-tasks";
import { NOTE_KINDS, NOTE_KIND_META } from "@/lib/notes/note-kind";
import type { NoteKind } from "@/lib/notes/note-kind";
import { usePageTitle } from "@/lib/page-title";
import { MAX_QUESTION_PARTS, useQuestionImport } from "@/lib/hooks/use-question-import";
import { useStoredChoice } from "@/lib/hooks/use-stored-choice";
import { HOME_IMPORT_KINDS, HOME_INPUT_MODES, IMPORT_KIND_STORAGE_KEY, INPUT_MODE_STORAGE_KEY } from "@/lib/ui-preferences";
import type { HomeImportKind, HomeInputMode } from "@/lib/ui-preferences";
import type { Notebook, PaginatedResponse } from "@/types/api";

/** 直接录入（不经 AI）提交的内容 */
interface DirectEntry {
    questionText: string;
    answerText: string;
    analysis: string;
    wrongAnswerText: string;
    mistakeAnalysis: string;
    mistakeStatus: string;
    knowledgePoints: string[];
    subjectId: string;
    gradeSemester?: string;
    paperLevel?: string;
}

function HomeContent() {
    const { t, language } = useLanguage();
    usePageTitle(t.pageTitle.home);
    const searchParams = useSearchParams();
    const initialNotebookId = searchParams.get("notebook");
    const initialInput = searchParams.get("input");
    const initialKind = searchParams.get("kind");
    const [notebooks, setNotebooks] = useState<Notebook[]>([]);
    const [dueCount, setDueCount] = useState<number | null>(null);
    const [vocabDueCount, setVocabDueCount] = useState<number | null>(null);
    // Input mode: "image" for photo upload, "text" for AI solve, "direct" for manual entry, "file" for question bank files
    // 记住上次的录入方式
    const [inputMode, setInputMode] = useStoredChoice<HomeInputMode>(INPUT_MODE_STORAGE_KEY, HOME_INPUT_MODES, "image");
    // 首页录入类型：错题 / 生词 / 笔记
    const [importKind, setImportKind] = useStoredChoice<HomeImportKind>(IMPORT_KIND_STORAGE_KEY, HOME_IMPORT_KINDS, "question");
    const [vocabBooks, setVocabBooks] = useState<Array<{ id: string; name: string }>>([]);
    const [vocabBookId, setVocabBookId] = useState("");
    const [noteKind, setNoteKind] = useState<NoteKind>("classroom");
    const [kindInputMode, setKindInputMode] = useState<"image" | "text" | "file" | "direct">("image");
    useEffect(() => {
        if (initialInput && HOME_INPUT_MODES.includes(initialInput as HomeInputMode)) {
            setInputMode(initialInput as HomeInputMode);
        }
    }, [initialInput, setInputMode]);
    useEffect(() => {
        if (initialKind && (HOME_IMPORT_KINDS as readonly string[]).includes(initialKind)) {
            setImportKind(initialKind as HomeImportKind);
        }
    }, [initialKind, setImportKind]);
    // 拍照录入的错题来源，随任务保存
    const [photoSource, setPhotoSource] = useState("");
    // 拍照与文字录入的目标错题本；空值表示按学科自动归档，URL 带 notebook 时预选
    const [targetNotebookId, setTargetNotebookId] = useState<string | null>(initialNotebookId);
    const targetNotebook = targetNotebookId ? notebooks.find(n => n.id === targetNotebookId) : undefined;

    const flow = useQuestionImport({
        logPrefix: '[Home]',
        analyzeSubjectId: targetNotebookId,
        importSubjectId: targetNotebookId,
        textNotebook: targetNotebook && { id: targetNotebook.id, name: targetNotebook.name },
        source: photoSource.trim() || null,
    });

    useEffect(() => {
        if (importKind !== "vocab") return;
        apiClient.get<{ items: Array<{ id: string; name: string }> }>("/api/vocab/books")
            .then((data) => {
                setVocabBooks(data.items);
                setVocabBookId((prev) => prev || data.items[0]?.id || "");
            })
            .catch((err) => frontendLogger.error("[Home]", "Failed to fetch vocab books", { error: err }));
    }, [importKind]);

    const kindFlow = useKindImport({
        kind: importKind === "question" ? "vocab" : importKind,
        language,
        targetVocabBookId: importKind === "vocab" ? vocabBookId : null,
        noteKind: importKind === "note" ? noteKind : null,
    });
    const kindTask = useImportTask(kindFlow.pendingTask?.id ?? null);

    const importKindOptions = [
        { value: "question" as const, icon: Camera, label: t.home.importKinds.question },
        { value: "vocab" as const, icon: BookOpen, label: t.home.importKinds.vocab },
        { value: "note" as const, icon: FileText, label: t.home.importKinds.note },
    ];

    const kindInputModes = [
        { value: "image" as const, icon: Camera, label: t.home.kindInputs.image },
        { value: "text" as const, icon: Sparkles, label: t.home.kindInputs.text },
        { value: "file" as const, icon: FileUp, label: t.home.kindInputs.file },
        { value: "direct" as const, icon: PenLine, label: t.home.kindInputs.direct },
    ];

    useEffect(() => {
        // Fetch notebooks for auto-selection
        apiClient.get<Notebook[]>("/api/notebooks")            .then(data => setNotebooks(data))
            .catch(err => frontendLogger.error('[Home]', 'Failed to fetch notebooks', { error: err }));
        apiClient.get<PaginatedResponse<unknown>>("/api/review/due?countOnly=true")
            .then(data => setDueCount(data.total))
            .catch(err => frontendLogger.error('[Home]', 'Failed to fetch due reviews', { error: err }));
        apiClient.get<{ total: number }>("/api/vocab/due?countOnly=true")
            .then(data => setVocabDueCount(data.total))
            .catch(err => frontendLogger.error('[Home]', 'Failed to fetch due vocabulary', { error: err }));
    }, []);

    const handleDirectSave = async (data: DirectEntry): Promise<void> => {
        flow.setAnalysisStep('saving');
        await flow.saveQuestion({
            ...data,
            wrongAnswerText: data.wrongAnswerText || null,
            mistakeAnalysis: data.mistakeAnalysis || null,
            mistakeStatus: data.mistakeStatus || "unknown",
            originalImageUrl: "",
        });
        flow.setAnalysisStep('idle');
    };

    const totalItems = notebooks.reduce((sum, n) => sum + (n._count?.errorItems || 0), 0);
    const inputModes = [
        { value: "image" as const, icon: Camera, label: t.app?.uploadImage || "Take Photo" },
        { value: "text" as const, icon: Sparkles, label: t.app?.manualInput || "Manual Input" },
        { value: "file" as const, icon: FileUp, label: t.app?.fileImport || "Import File" },
        { value: "direct" as const, icon: PenLine, label: t.app?.directInput || "Manual Entry" },
    ];

    return (
        <main className="min-h-screen">
            <ProgressFeedback status={flow.analysisStep} completed={flow.completedStages} />

            <div className={`mx-auto space-y-6 px-4 py-6 md:px-8 md:py-8 ${flow.step === "review" ? "max-w-6xl" : "max-w-4xl"}`}>
                <QuestionSaveError message={flow.saveError} onDismiss={flow.dismissSaveError} />
                {flow.step === "upload" && (
                    <>
                        <HomeHero
                            notebookCount={notebooks.length}
                            itemCount={totalItems}
                            dueCount={dueCount}
                            vocabDueCount={vocabDueCount}
                            targetNotebook={targetNotebook?.name}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                            <TodayTasks dueCount={dueCount} vocabDueCount={vocabDueCount} />
                            <QuickCapture />
                        </div>
                        <RecentNotes />

                        <div className="space-y-4">
                            <SegmentedControl options={importKindOptions} value={importKind} onChange={setImportKind} />

                            {importKind !== "question" ? (
                                <div className="space-y-3" data-testid="home-kind-import">
                                    <div className="space-y-2">
                                        <Label>{importKind === "vocab" ? t.home.vocabTarget : t.home.noteKindLabel}</Label>
                                        {importKind === "vocab" ? (
                                            <Select value={vocabBookId} onValueChange={setVocabBookId}>
                                                <SelectTrigger className="w-full sm:w-64"><SelectValue placeholder={t.home.chooseVocabBook} /></SelectTrigger>
                                                <SelectContent>
                                                    {vocabBooks.map((book) => <SelectItem key={book.id} value={book.id}>{book.name}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                        ) : (
                                            <Select value={noteKind} onValueChange={(value) => setNoteKind(value as NoteKind)}>
                                                <SelectTrigger className="w-full sm:w-64"><SelectValue /></SelectTrigger>
                                                <SelectContent>
                                                    {NOTE_KINDS.map((kind) => <SelectItem key={kind} value={kind}>{NOTE_KIND_META[kind].titlePrefix}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                        )}
                                    </div>
                                    {(kindTask.task ?? kindFlow.pendingTask) && (
                                        <PendingImportTask
                                            task={(kindTask.task ?? kindFlow.pendingTask)!}
                                            onRefresh={kindTask.refresh}
                                            onDismiss={kindFlow.dismissTask}
                                        />
                                    )}
                                    <SegmentedControl options={kindInputModes} value={kindInputMode} onChange={setKindInputMode} />
                                    {kindInputMode === "image" ? (
                                        importKind === "vocab" && !vocabBookId ? (
                                            <p className="py-6 text-center text-sm text-muted-foreground" data-testid="vocab-book-required">
                                                {t.vocab.emptyBooks}
                                            </p>
                                        ) : (
                                            <UploadZone onImageSelect={kindFlow.selectImage} isAnalyzing={kindFlow.analysisStep !== "idle"} />
                                        )
                                    ) : (
                                        <KindImportPanel
                                            kind={importKind}
                                            inputMode={kindInputMode}
                                            vocabBookId={vocabBookId}
                                            noteKind={noteKind}
                                        />
                                    )}
                                </div>
                            ) : (
                                <>
                            <SegmentedControl options={inputModes} value={inputMode} onChange={setInputMode} />

                            {flow.pendingTask && (
                                <PendingImportTask task={flow.pendingTask} onRefresh={flow.refreshPendingTask} onDismiss={flow.dismissPendingTask} />
                            )}

                            {flow.lastImported && (
                                <ImportResultBanner imported={flow.lastImported} onDismiss={flow.dismissImported} />
                            )}

                            {(inputMode === "image" || inputMode === "text") && (
                                <div className="space-y-2" data-testid="home-target-notebook">
                                    <Label>{t.notebooks?.selector?.targetLabel || "Target notebook"}</Label>
                                    <NotebookSelector
                                        value={targetNotebookId ?? "auto"}
                                        onChange={(value) => setTargetNotebookId(value === "auto" ? null : value)}
                                        allowAuto
                                        className="w-full sm:w-64"
                                    />
                                </div>
                            )}

                            {flow.batchImages ? (
                                <BatchImportPanel
                                    images={flow.batchImages}
                                    subjectId={targetNotebookId}
                                    source={photoSource}
                                    onClose={flow.closeBatch}
                                />
                            ) : inputMode === "image" ? (
                                <>
                                {flow.parts.length > 0 && (
                                    <QuestionPartsBar
                                        parts={flow.parts.map((part) => part.dataUrl)}
                                        busy={flow.isBusy}
                                        onFinish={() => void flow.finishParts()}
                                        onDiscard={flow.discardParts}
                                    />
                                )}
                                <UploadZone onImageSelect={flow.selectImage} onImagesSelect={flow.selectImages} isAnalyzing={flow.isBusy} source={photoSource} onSourceChange={setPhotoSource} />
                            </>
                            ) : inputMode === "text" ? (
                                <TextInputZone
                                    onSubmit={flow.submitText}
                                    isAnalyzing={flow.isBusy}
                                    defaultNotebookName={targetNotebook?.name}
                                    onCreateBatch={flow.createTextBatch}
                                    creatingBatch={flow.creatingBatch}
                                    onSwitchToFileImport={() => setInputMode("file")}
                                />
                            ) : inputMode === "file" ? (
                                <FileImportPanel defaultNotebookId={targetNotebookId || undefined} />
                            ) : (
                                <DirectTextEditor
                                    onSubmit={handleDirectSave}
                                    defaultNotebookId={targetNotebookId || undefined}
                                    defaultNotebookName={targetNotebook?.name}
                                    isSaving={flow.analysisStep === 'saving'}
                                />
                            )}
                                </>
                            )}
                        </div>
                    </>
                )}

                {flow.croppingImage && (
                    <ImageCropper
                        imageSrc={flow.croppingImage}
                        open={flow.isCropperOpen}
                        onClose={flow.closeCropper}
                        onRegionsSelected={flow.cropRegions}
                        allowMulti={flow.parts.length === 0}
                        onAutoSplit={flow.parts.length === 0 ? flow.autoSplitImage : undefined}
                        onAddPart={flow.parts.length < MAX_QUESTION_PARTS - 1 ? flow.addPart : undefined}
                        partCount={flow.parts.length}
                    />
                )}

                {kindFlow.croppingImage && (
                    <ImageCropper
                        imageSrc={kindFlow.croppingImage}
                        open={kindFlow.isCropperOpen}
                        onClose={kindFlow.closeCropper}
                        onRegionsSelected={(regions) => void kindFlow.commitRegions(regions)}
                        allowMulti={false}
                        eraseEnabled={false}
                    />
                )}

                {flow.step === "review" && flow.parsedData && (
                    <CorrectionEditor
                        initialData={flow.parsedData}
                        onSave={flow.saveReviewed}
                        onCancel={flow.cancelReview}
                        imagePreview={flow.currentImage}
                        initialSubjectId={targetNotebookId || undefined}
                        aiTimeout={flow.aiTimeout}
                    />
                )}
            </div>
        </main>
    );
}

export default function Home() {
    return (
        <Suspense fallback={<PageLoading />}>
            <HomeContent />
        </Suspense>
    );
}
