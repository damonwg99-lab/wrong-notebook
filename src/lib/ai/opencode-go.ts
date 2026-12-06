import { createHash, randomUUID } from "node:crypto";

/** 是否指向 OpenCode Go 的推理端点 */
export function isOpenCodeGoBaseUrl(baseUrl: string): boolean {
    try {
        return new URL(baseUrl).hostname.endsWith("opencode.ai");
    } catch {
        return baseUrl.includes("opencode.ai");
    }
}

/**
 * 按端点、凭据与会话标识生成稳定 ID：
 * 有 sessionKey 时不同任务彼此隔离，同一任务的重试复用会话；没有时回退到账号级会话。
 */
export function openCodeGoSessionId(baseUrl: string, credential: string, sessionKey?: string): string {
    const scope = sessionKey?.trim();
    return createHash("sha256").update(`${baseUrl}\n${credential}${scope ? `\n${scope}` : ""}`).digest("hex").slice(0, 32);
}

/**
 * OpenCode Go 要求每次对话带上稳定的会话标识，否则返回 400。
 * 未传入时按请求生成一个 ID；业务请求应传入 openCodeGoSessionId 的结果。
 */
export function openCodeGoSessionHeaders(baseUrl: string, sessionId: string = randomUUID()): Record<string, string> {
    return isOpenCodeGoBaseUrl(baseUrl) ? { "x-opencode-session": sessionId } : {};
}
