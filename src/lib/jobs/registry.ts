import type { JobDefinition } from './types';

const definitions = new Map<string, JobDefinition>();

export function registerJob(definition: JobDefinition): void {
    definitions.set(definition.kind, definition);
}

export function getJobDefinition(kind: string): JobDefinition | undefined {
    return definitions.get(kind);
}

export function listJobDefinitions(): JobDefinition[] {
    return [...definitions.values()];
}
