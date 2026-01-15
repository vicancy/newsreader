# Read Buddy (Chrome/Edge MV3 Extension)

Read Buddy is a side-panel helper for reading English news and articles. Select text, ask for an explanation, and get translation, vocab, syntax notes, and a deep-dive list you can save for later review.

## Features

- Side panel experience (Explain + Saved tabs); no in-page overlays.
- Translation plus inline vocab, syntax, and deep-dive notes rendered from a strict JSON response.
- Save/unsave words inline or from the Saved tab; scores for spaced review.
- Saved vocab syncs via `chrome.storage.sync` and is mirrored to `chrome.storage.local` for fast reads.
- Mock mode (`?mock=1`) to preview the UI without hitting an API.

## How it works

- Manifest V3 extension using plain JavaScript (no bundler).
- Context menu and side panel trigger a background request to your Azure OpenAI Responses endpoint.
- System prompt enforces structured JSON (translation, vocab array, grammar list, background/further dive notes).
- The side panel renders the JSON, hides sections while loading, and re-shows per-section only when content exists.

## Setup (load unpacked)

Chrome:
- Go to `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, select this folder.

Edge:
- Go to `edge://extensions`, enable **Developer mode**, click **Load unpacked**, select this folder.

## Configuration

Open the Options page (Extensions → Read Buddy → Details → Extension options) and supply:
- **TOML config** (stored in sync): includes `base_url`, deployment name, and any request defaults for your Azure OpenAI endpoint (see `TASK_PLAN.md` for shape).
- **API key** (stored locally by default; session-only if “remember” is unchecked).

## Usage

1. Load the extension and configure it once in Options.
2. On any page, select English text, right-click → **ESL Explain (Chinese)** (context menu) or open the side panel button if provided by the browser.
3. The side panel opens and shows translation, vocab, syntax, and deep dive sections when available.
4. Click stars to save/unsave words inline; use the **Saved words** tab to review, rescore, or remove items.
5. Use the **Copy** button to copy the rendered result.

## Development

- No build step: edit files in `src/`, `sidebar/`, and `options/` directly.
- Mock the panel UI by opening the side panel URL with `?mock=1` (loads sample data, bypasses Chrome APIs).
- Background logs: `chrome://extensions` → enable Developer mode → **Service worker** (Inspect).
- Content script logs: open DevTools on the active page.

## Packaging

- Zip the entire folder (must include `manifest.json`, `src/`, `sidebar/`, `options/`) to distribute as an unpacked package.

## Screenshots

![Read Buddy side panel](docs/images/screenshot.png)

## Privacy and security

- API keys are stored locally (or session-only if you uncheck “remember”) and are never synced.
- LLM config (TOML) is stored in `chrome.storage.sync` for portability.
- Requests go only to the configured Azure/OpenAI endpoint; no third-party telemetry is added.
- Saved vocab is synced via `chrome.storage.sync` and mirrored locally for speed.

## Status and roadmap

- Current: manual testing only; focused on side-panel UX and synced saved vocab.
- Next ideas: automated tests, keyboard shortcuts, and richer saved-word metadata.

## License

MIT — see [LICENSE](LICENSE).
