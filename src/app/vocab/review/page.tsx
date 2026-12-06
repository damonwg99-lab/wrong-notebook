"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { PageLoading } from "@/components/ui/page-loading";
import { VocabReviewSession } from "@/components/vocab/vocab-review-session";
import { useLanguage } from "@/contexts/LanguageContext";
import { usePageTitle } from "@/lib/page-title";

function ReviewContent() {
    const { t } = useLanguage();
    usePageTitle(t.vocab.reviewTitle);
    const searchParams = useSearchParams();
    const bookId = searchParams.get("bookId") ?? undefined;
    return (
        <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-6">
            <PageHeader title={t.vocab.reviewTitle} backHref="/vocab" />
            <VocabReviewSession bookId={bookId} />
        </div>
    );
}

export default function VocabReviewPage() {
    return (
        <Suspense fallback={<PageLoading />}>
            <ReviewContent />
        </Suspense>
    );
}
