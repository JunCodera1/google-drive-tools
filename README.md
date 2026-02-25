# Google Drive Clipboard

A minimal browser extension (Chrome & Firefox) that **automatically copies file data to your clipboard** when you click a file in Google Drive. No API keys required — works entirely via DOM inspection.

## Features

- **One-click copy** — Click any file in Google Drive and its data is instantly copied
- **3 copy modes:**
  - **Link only** — Copies the share link (`https://drive.google.com/file/d/{id}/view`)
  - **Name only** — Copies the file name without extension (`video.mp4` → `video`)
  - **Name + Link** — Copies both as two separate clipboard entries (for clipboard history)
- **File search** — Search files in the current Drive view, with highlight and scroll-to navigation
- **Floating panel** — Draggable, always-visible controller (not a browser popup that auto-closes)
- **Persistent settings** — Mode, panel position, and visibility survive page reloads

## Installation

### Chrome

1. Download or clone this repository
2. Open `chrome://extensions`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked**
5. Select the project folder
6. Navigate to [Google Drive](https://drive.google.com)

### Firefox

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select `manifest.json` from the project folder
4. Navigate to [Google Drive](https://drive.google.com)

## Usage

### Copy Mode

A floating panel appears in the top-right corner of Google Drive. Select your copy mode:

| Mode | What gets copied |
|---|---|
| **Share link only** | `https://drive.google.com/file/d/{fileId}/view` |
| **File name only** | File name without extension |
| **Name + link** | Two separate clipboard entries: name (no ext), then link |

Click any file — data is copied automatically. The status bar shows a green confirmation.

### Search Files

Type in the search box at the bottom of the panel:

- Matching files are highlighted with a **yellow outline**
- The active match has a **green outline** and auto-scrolls into view
- Use **▲ Prev / ▼ Next** buttons or press **Enter** to cycle through matches
- Press **Escape** to clear the search

> **Note:** Search only finds files currently loaded in the DOM. In large folders, scroll down first to load more files.

### Panel Controls

- **Drag** the header to reposition the panel anywhere on screen
- **✕** button hides the panel
- **Click the extension toolbar icon** to toggle panel visibility
- Position and visibility persist across page reloads

## File Structure

```
├── manifest.json   # Manifest V3 — permissions, content script config
├── background.js   # Service worker — handles toolbar icon clicks
├── content.js      # Core logic — DOM inspection, clipboard, floating panel
└── README.md
```

## Technical Details

- **Manifest V3** with `activeTab`, `storage`, `clipboardWrite` permissions
- **No external libraries** — pure vanilla JavaScript
- **Shadow DOM** isolates panel styles from Google Drive's CSS
- **Cross-browser** — `background.service_worker` (Chrome) + `background.scripts` (Firefox)
- File ID extracted from `data-id` DOM attribute
- File name extracted via `data-tooltip` → `aria-label` → `data-column` → text content (priority order)
- Clipboard fallback: `document.execCommand("copy")` when `navigator.clipboard` is restricted

## License

MIT
