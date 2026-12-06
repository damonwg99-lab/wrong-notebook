import "server-only";

import { getAppConfig, updateAppConfig } from "@/lib/config";
import { EULA_CHANGES, EULA_VERSION } from "@/lib/eula";
import { createLogger } from "@/lib/logger";
import type { EulaConfig } from "@/lib/config";
import type { EulaStatus } from "@/lib/eula/types";

const logger = createLogger("eula");

/** 曾同意过协议、但版本低于当前版本 */
export function isEulaPending(eula: EulaConfig | undefined = getAppConfig().eula): boolean {
    return !!eula?.acceptedVersion && eula.acceptedVersion !== EULA_VERSION;
}

export function getEulaStatus(isAdmin: boolean): EulaStatus {
    const eula = getAppConfig().eula;
    return {
        pending: isAdmin && isEulaPending(eula),
        current: EULA_VERSION,
        accepted: eula?.acceptedVersion ?? null,
        acceptedAt: eula?.acceptedAt ?? null,
        changes: EULA_CHANGES[EULA_VERSION] ?? { zh: [], en: [] },
    };
}

/**
 * 写入同意状态（实例级，不记录是哪位管理员）
 */
export async function acceptEula(options: {
    acceptedBy: NonNullable<EulaConfig["acceptedBy"]>;
    trigger: "install" | "upgrade" | "settings";
    version?: string;
}): Promise<void> {
    const version = options.version ?? EULA_VERSION;
    updateAppConfig({
        eula: { acceptedVersion: version, acceptedAt: new Date().toISOString(), acceptedBy: options.acceptedBy },
    });
    logger.info({ version, acceptedBy: options.acceptedBy }, "EULA accepted");
}
