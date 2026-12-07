import { badRequest } from "@/lib/api-errors";
import { confirmVocabTask } from "@/lib/import/import-tasks";
import { withUser } from "@/lib/api-handler";
import type { AuthenticatedContext } from "@/lib/api-handler";

/**
 * POST /api/import-tasks/:id/vocab
 * 生词任务完成后提交勾选的候选词，写入目标生词本并把任务置为已保存。
 * 重复提交由任务状态抢占挡住，同一单词不会重复写入。
 */
async function handlePost(req: Request, { user, params }: { params: Promise<{ id: string }> } & AuthenticatedContext) {
    const { id } = await params;
    let body: unknown;
    try {
        body = await req.json();
    } catch {
        return badRequest("IMPORT_TASK_INVALID_JSON");
    }
    return confirmVocabTask(user, id, body);
}

export const POST = withUser(handlePost);
