import "server-only";

import { BACKUP_EXTENSIONS } from '@/lib/backup-extensions';
import { notesBackupExtension } from './notes-extension';
import { vocabBackupExtension } from './vocab-extension';

if (!BACKUP_EXTENSIONS.some((extension) => extension.key === 'vocab')) {
    BACKUP_EXTENSIONS.push(vocabBackupExtension);
}
if (!BACKUP_EXTENSIONS.some((extension) => extension.key === 'notes')) {
    BACKUP_EXTENSIONS.push(notesBackupExtension);
}
