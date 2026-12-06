import { randomUUID } from "node:crypto";

/** 是否指向 OpenCode Go 的推理端点 */
export function isOpenCodeGoBaseUrl(baseUrl: string): boolean {
    try {
        return new URL(baseUrl).hostname.endsWith("opencode.ai");
    } catch {
        return baseUrl.includes("opencode.ai");
    }
}

/**
 * OpenCode Go 要求每次对话带上稳定的会话标识，否则返回 400。
 * 这里按请求生成一个 ID；同一提供商实例内的多次重试复用同一个值。
 */
export function openCodeGoSessionHeaders(baseUrl: string, sessionId: string = randomUUID()): Record<string, string> {
    return isOpenCodeGoBaseUrl(baseUrl) ? { "x-opencode-session": sessionId } : {};
}
