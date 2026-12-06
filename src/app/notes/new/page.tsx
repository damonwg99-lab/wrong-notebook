"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NoteEditor } from "@/components/notes/note-editor";
import { PageHeader } from "@/components/ui/page-header";
import { PageLoading } from "@/components/ui/page-loading";
import { useLanguage } from "@/contexts/LanguageContext";
import { isNoteKind } from "@/lib/notes/note-kind";
import type { NoteKind } from "@/lib/notes/note-kind";
import { usePageTitle } from "@/lib/page-title";

function NewNoteContent() {
    const { t } = useLanguage();
    usePageTitle(t.notes.newNote);
    const router = useRouter();
    const searchParams = useSearchParams();
    const kindParam = searchParams.get("kind");
    const kind: NoteKind = isNoteKind(kindParam) ? kindParam : "classroom";
    return (
        <div className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-6">
            <PageHeader title={t.notes.newNote} backHref="/notes" />
            <NoteEditor
                initialKind={kind}
                onSaved={(note) => router.replace(`/notes/${note.id}`)}
                onCancel={() => router.push("/notes")}
            />
        </div>
    );
}

export default function NewNotePage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <NewNoteContent />
        </Suspense>
    );
}
