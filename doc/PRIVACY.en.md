# Privacy

This build is for local deployment. It contains no anonymous telemetry, error reporting or any logic that sends data to the project maintainers.

## Where data lives

| Data | Location |
| --- | --- |
| Accounts, mistakes, tags, practice, exams, statistics | Instance database (default `prisma/dev.db`) |
| AI keys and instance settings | `config/app-config.json` |
| Question images | Data URLs in the database by default; your object storage when `MEDIA_S3_*` is configured |
| Runtime logs | Local log files on the instance |
| Exports and backups | Wherever you save them |

## What leaves the machine

Only these two, both triggered by you:

1. **AI features**: when you use recognition, re-answer, grading, figures or exam generation, the question text, images, answers and explanations needed for the task are sent to the AI provider you configured. You choose the provider, endpoint and key.
2. **GeoGebra demo**: when enabled, the browser loads a third-party script and applet from `www.geogebra.org`; question content is not uploaded.

Everything else:

- No telemetry SDK; nothing is sent to the project maintainers or any analytics service.
- The shared question bank only downloads bank files; it defaults to the local `public/banks/index.json` and can be pointed at your own URL through `NEXT_PUBLIC_QUESTION_BANK_INDEX_URL`.
- KaTeX styles used by print/export are served locally instead of from a CDN.
- Next.js and Prisma telemetry can be disabled with `NEXT_TELEMETRY_DISABLED=1` and `CHECKPOINT_DISABLE=1` in `.env` (already set in `.env.example`).

## Administrator responsibilities

The administrator is responsible for deployment, access control, backups and compliance, including keeping accounts and AI keys safe, informing users which AI provider receives data, and backing up the database and configuration regularly.
