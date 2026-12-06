# Wrong Notebook

Capture mistakes by photo or text, let AI recognize and explain them, and organize everything into notebooks with practice, statistics, exam papers and printable exports.

This is a personal fork with anonymous telemetry and all reporting removed. All data stays on your instance.

## Features

- Photo / image / text input with AI recognition, answers and explanations
- Knowledge tags, stage/subject filters, notebooks and sharing
- English vocabulary: local ECDICT lookup, extraction from mistakes/reading, background photo OCR, FSRS review and printable dictation sheets
- Lightweight notes: six note kinds, photo-to-note OCR, Markdown + LaTeX (including chemistry `\ce{}`), search and print
- Practice, re-answer and mastery tracking
- Exam generation, print preview and HTML/Word export
- Figures default to the original photo crop (faster and faithful), with optional AI vector redraw
- Import, export and full backup
- Desktop app (Windows / macOS / Linux), Docker and source

## Quick start

### From source

Requires Node.js 22+ (24 recommended).

```bash
npm ci --registry=https://registry.npmjs.org
cp .env.example .env
npx prisma migrate dev
npx prisma db seed
npm run seed:dictionary
npm run dev
```

Open `http://localhost:3100`. On first start the log prints a one-time setup link (also stored in `config/setup-token`); open it to create the administrator account.

### Docker

```bash
docker compose up -d
```

Image: `ghcr.io/damonwg99-lab/wrong-notebook:latest`.

### Desktop

Download the Windows / macOS / Linux installers from this repository's Releases, or build locally:

```bash
node scripts/package/build.mjs bundle
node scripts/package/build.mjs desktop --win --x64
```

## Configuration

Everything can also be configured under Settings after signing in, or through `.env`:

| Variable | Description |
| --- | --- |
| `DATABASE_URL` | SQLite path, default `file:./dev.db` |
| `NEXTAUTH_SECRET` | Session secret; change it before deploying |
| `NEXTAUTH_URL` | Public URL, e.g. `http://localhost:3100` |
| `AI_PROVIDER` | AI provider, default `minimax` |
| `<PROVIDER>_API_KEY` | API key for that provider |
| `ECDICT_MODE` | Vocabulary dictionary mode: `core` (default, ~20–30k entries) or `full` (requires your own full NDJSON) |

For an OpenAI-compatible service:

```env
AI_PROVIDER="openai"
OPENAI_BASE_URL="https://<endpoint>/v1"
OPENAI_API_KEY="<your key>"
OPENAI_MODEL="<model>"
```

OpenCode Go is built in; copy the API key from its console:

```env
AI_PROVIDER="opencode-go"
OPENCODE_GO_API_KEY="sk-..."
OPENCODE_GO_MODEL="deepseek-v4.1-flash"
```

You can also pick "OpenCode Go" under Settings → AI and paste the key there.

## Data and privacy

- Database: `prisma/dev.db` (source) or `dev.db` in the data directory
- Config and keys: `config/app-config.json`
- Images: stored as data URLs in SQLite by default; set `MEDIA_S3_*` to use object storage
- Logs: local files
- This fork has **no anonymous telemetry or reporting**. Question content is sent only to the AI provider you configure
- The GeoGebra demo loads a third-party script from geogebra.org (off by default)
- Shared question banks default to the local `public/banks/index.json`; override with `NEXT_PUBLIC_QUESTION_BANK_INDEX_URL`
- Vocabulary data comes from [ECDICT](https://github.com/skywind3000/ECDICT) (MIT). Only the core list is imported by default; dictionary data is not included in user backups
- Full dictionary: generate `data/ecdict-full.ndjson.gz` with `node scripts/build-ecdict-min.mjs --full`, then import via `ECDICT_MODE=full` or `npm run seed:dictionary -- --full --file ...`; Android builds ship the core list only

## Development

```bash
npm run lint
npm run test:unit
npm run test:integration
npm run test:e2e
```

Commit format: `<type>: <description>`.

## License

MIT License, see [LICENSE](LICENSE). Based on [wttwins/wrong-notebook](https://github.com/wttwins/wrong-notebook). Third-party notices for the vocabulary dictionary and `ts-fsrs` are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
