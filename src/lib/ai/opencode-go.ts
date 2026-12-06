import { createHash, randomUUID } from "node:crypto";

/** 是否指向 OpenCode Go 的推理端点 */
export function isOpenCodeGoBaseUrl(baseUrl: string): boolean {
    try {
        return new URL(baseUrl).hostname.endsWith("opencode.ai");
    } catch {
        return baseUrl.includes("opencode.ai");
    }
}

/** 按端点与凭据生成稳定的会话 ID：同一账号重复调用可复用提示词缓存，不再每次都是新会话 */
export function openCodeGoSessionId(baseUrl: string, credential: string): string {
    return createHash("sha256").update(`${baseUrl}\n${credential}`).digest("hex").slice(0, 32);
}

/**
 * OpenCode Go 要求每次对话带上稳定的会话标识，否则返回 400。
 * 未传入时按请求生成一个 ID；业务请求应传入 openCodeGoSessionId 的结果。
 */
export function openCodeGoSessionHeaders(baseUrl: string, sessionId: string = randomUUID()): Record<string, string> {
    return isOpenCodeGoBaseUrl(baseUrl) ? { "x-opencode-session": sessionId } : {};
}
