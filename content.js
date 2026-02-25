/**
 * content.js — Google Drive Clipboard Extension (v2)
 *
 * Injected into Google Drive pages. Two responsibilities:
 *   1. Detect file clicks, extract name/ID from DOM, copy to clipboard.
 *   2. Render a persistent floating panel (Shadow DOM isolated) with
 *      mode selection and drag-and-drop repositioning.
 *
 * No Google Drive API — pure DOM inspection and URL parsing.
 */

(() => {
    "use strict";

    // ===========================================================================
    // Constants
    // ===========================================================================

    const SHARE_LINK_TEMPLATE = "https://drive.google.com/file/d/{fileId}/view";
    const DEFAULT_MODE = "link";
    const STORAGE_KEYS = { mode: "mode", panelPos: "panelPos", panelVisible: "panelVisible" };
    const PANEL_ID = "gdrive-clipboard-panel-host";

    let currentMode = DEFAULT_MODE;

    // ===========================================================================
    // 1. Floating Panel — UI Injection
    // ===========================================================================

    /**
     * Creates and injects the floating panel into the Google Drive page.
     * Uses Shadow DOM to prevent Google Drive's CSS from leaking in.
     */
    function createPanel() {
        // Prevent duplicate injection
        if (document.getElementById(PANEL_ID)) return;

        // Host element
        const host = document.createElement("div");
        host.id = PANEL_ID;
        host.style.cssText = `
      position: fixed;
      top: 80px;
      right: 24px;
      z-index: 2147483647;
      font-family: system-ui, -apple-system, sans-serif;
    `;
        document.body.appendChild(host);

        // Shadow root for style isolation
        const shadow = host.attachShadow({ mode: "open" });

        shadow.innerHTML = `
      <style>
        :host {
          all: initial;
        }

        .panel {
          width: 240px;
          background: #1e1e2e;
          color: #cdd6f4;
          border: 1px solid #45475a;
          border-radius: 10px;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
          overflow: hidden;
          user-select: none;
        }

        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 8px 12px;
          background: #313244;
          cursor: grab;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.3px;
          color: #a6adc8;
          text-transform: uppercase;
        }

        .header:active {
          cursor: grabbing;
        }

        .close-btn {
          background: none;
          border: none;
          color: #6c7086;
          cursor: pointer;
          font-size: 16px;
          line-height: 1;
          padding: 0 2px;
        }

        .close-btn:hover {
          color: #f38ba8;
        }

        .body {
          padding: 10px 12px;
        }

        label {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 6px 8px;
          margin-bottom: 2px;
          border-radius: 6px;
          cursor: pointer;
          font-size: 13px;
          transition: background 0.15s;
        }

        label:hover {
          background: #313244;
        }

        input[type="radio"] {
          accent-color: #89b4fa;
          margin: 0;
        }

        .status {
          margin-top: 8px;
          padding: 6px 8px;
          background: #313244;
          border-radius: 6px;
          font-size: 11px;
          color: #a6adc8;
          text-align: center;
          min-height: 16px;
          transition: color 0.2s;
        }

        .status.copied {
          color: #a6e3a1;
        }

        .search-section {
          margin-top: 10px;
          padding-top: 10px;
          border-top: 1px solid #45475a;
        }

        .search-input {
          width: 100%;
          box-sizing: border-box;
          padding: 6px 8px;
          background: #181825;
          border: 1px solid #45475a;
          border-radius: 6px;
          color: #cdd6f4;
          font-size: 13px;
          font-family: inherit;
          outline: none;
          transition: border-color 0.15s;
        }

        .search-input:focus {
          border-color: #89b4fa;
        }

        .search-input::placeholder {
          color: #6c7086;
        }

        .search-results {
          margin-top: 6px;
          font-size: 11px;
          color: #6c7086;
          min-height: 14px;
        }

        .search-results.has-results {
          color: #a6e3a1;
        }

        .search-results.no-results {
          color: #f38ba8;
        }

        .search-nav {
          display: flex;
          gap: 4px;
          margin-top: 4px;
        }

        .search-nav button {
          flex: 1;
          padding: 4px 0;
          background: #313244;
          border: 1px solid #45475a;
          border-radius: 4px;
          color: #cdd6f4;
          font-size: 11px;
          cursor: pointer;
          transition: background 0.15s;
        }

        .search-nav button:hover {
          background: #45475a;
        }
      </style>

      <div class="panel">
        <div class="header">
          <span>📋 Drive Clipboard</span>
          <button class="close-btn" title="Hide panel">✕</button>
        </div>
        <div class="body">
          <label>
            <input type="radio" name="mode" value="link">
            Share link only
          </label>
          <label>
            <input type="radio" name="mode" value="name">
            File name only
          </label>
          <label>
            <input type="radio" name="mode" value="both">
            Name + link
          </label>
          <div class="status">Ready</div>
          <div class="search-section">
            <input class="search-input" type="text" placeholder="🔍 Search files...">
            <div class="search-results"></div>
            <div class="search-nav" style="display:none">
              <button class="prev-btn">▲ Prev</button>
              <button class="next-btn">▼ Next</button>
            </div>
          </div>
        </div>
      </div>
    `;

        // Refs
        const panel = shadow.querySelector(".panel");
        const header = shadow.querySelector(".header");
        const closeBtn = shadow.querySelector(".close-btn");
        const statusEl = shadow.querySelector(".status");
        const radios = shadow.querySelectorAll('input[name="mode"]');

        // -------------------------------------------------------------------------
        // Mode handling
        // -------------------------------------------------------------------------

        chrome.storage.local.get({ [STORAGE_KEYS.mode]: DEFAULT_MODE }, (result) => {
            currentMode = result[STORAGE_KEYS.mode];
            const radio = shadow.querySelector(`input[value="${currentMode}"]`);
            if (radio) radio.checked = true;
        });

        radios.forEach((radio) => {
            radio.addEventListener("change", (e) => {
                e.stopPropagation();
                currentMode = e.target.value;
                chrome.storage.local.set({ [STORAGE_KEYS.mode]: currentMode });
                showStatus(`Mode: ${modeLabel(currentMode)}`);
            });
        });

        // Prevent all clicks inside the panel from propagating to Drive
        host.addEventListener("click", (e) => e.stopPropagation(), true);
        host.addEventListener("mousedown", (e) => e.stopPropagation(), true);

        // -------------------------------------------------------------------------
        // Search functionality
        // -------------------------------------------------------------------------

        const searchInput = shadow.querySelector(".search-input");
        const searchResultsEl = shadow.querySelector(".search-results");
        const searchNavEl = shadow.querySelector(".search-nav");
        const prevBtn = shadow.querySelector(".prev-btn");
        const nextBtn = shadow.querySelector(".next-btn");

        // Inject highlight style into the main page (outside shadow DOM)
        const highlightStyle = document.createElement("style");
        highlightStyle.textContent = `
            [data-gdclip-highlight] {
                outline: 2px solid #f9e2af !important;
                outline-offset: -2px;
                background-color: rgba(249, 226, 175, 0.08) !important;
                transition: outline-color 0.2s, background-color 0.2s;
            }
            [data-gdclip-highlight-active] {
                outline: 2px solid #a6e3a1 !important;
                background-color: rgba(166, 227, 161, 0.12) !important;
            }
        `;
        document.head.appendChild(highlightStyle);

        let searchMatches = [];
        let activeMatchIndex = -1;
        let searchDebounce = null;

        function searchFiles(query) {
            clearHighlights();
            searchMatches = [];
            activeMatchIndex = -1;

            if (!query.trim()) {
                searchResultsEl.textContent = "";
                searchResultsEl.className = "search-results";
                searchNavEl.style.display = "none";
                return;
            }

            const lowerQuery = query.toLowerCase();
            const rows = document.querySelectorAll("[data-id]");

            rows.forEach((row) => {
                const id = row.getAttribute("data-id");
                if (!id || id.length <= 5) return;

                const name = getSearchFileName(row);
                if (name && name.toLowerCase().includes(lowerQuery)) {
                    searchMatches.push({ row, name });
                    row.setAttribute("data-gdclip-highlight", "");
                }
            });

            if (searchMatches.length > 0) {
                searchResultsEl.textContent = `${searchMatches.length} file(s) found`;
                searchResultsEl.className = "search-results has-results";
                searchNavEl.style.display = searchMatches.length > 1 ? "flex" : "none";
                navigateMatch(0);
            } else {
                searchResultsEl.textContent = "No files found";
                searchResultsEl.className = "search-results no-results";
                searchNavEl.style.display = "none";
            }
        }

        function getSearchFileName(rowEl) {
            const tooltipEl = rowEl.querySelector("[data-tooltip]");
            if (tooltipEl) {
                const name = tooltipEl.getAttribute("data-tooltip");
                if (name && name.trim()) return name.trim();
            }
            const ariaLabel = rowEl.getAttribute("aria-label");
            if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();
            return null;
        }

        function navigateMatch(index) {
            if (activeMatchIndex >= 0 && searchMatches[activeMatchIndex]) {
                searchMatches[activeMatchIndex].row.removeAttribute("data-gdclip-highlight-active");
            }
            activeMatchIndex = index;
            const match = searchMatches[activeMatchIndex];
            if (!match) return;
            match.row.setAttribute("data-gdclip-highlight-active", "");
            match.row.scrollIntoView({ behavior: "smooth", block: "center" });
            searchResultsEl.textContent = `${activeMatchIndex + 1} / ${searchMatches.length} — ${match.name}`;
        }

        function clearHighlights() {
            document.querySelectorAll("[data-gdclip-highlight]").forEach((el) => {
                el.removeAttribute("data-gdclip-highlight");
                el.removeAttribute("data-gdclip-highlight-active");
            });
        }

        searchInput.addEventListener("input", (e) => {
            if (searchDebounce) clearTimeout(searchDebounce);
            searchDebounce = setTimeout(() => searchFiles(e.target.value), 250);
        });

        searchInput.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (e.key === "Enter") {
                e.preventDefault();
                if (searchMatches.length > 1) {
                    navigateMatch((activeMatchIndex + 1) % searchMatches.length);
                }
            } else if (e.key === "Escape") {
                searchInput.value = "";
                searchFiles("");
                searchInput.blur();
            }
        });

        prevBtn.addEventListener("click", () => {
            if (searchMatches.length > 0) {
                navigateMatch((activeMatchIndex - 1 + searchMatches.length) % searchMatches.length);
            }
        });

        nextBtn.addEventListener("click", () => {
            if (searchMatches.length > 0) {
                navigateMatch((activeMatchIndex + 1) % searchMatches.length);
            }
        });

        // -------------------------------------------------------------------------
        // Close button
        // -------------------------------------------------------------------------

        closeBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            togglePanel(false);
        });

        // -------------------------------------------------------------------------
        // Drag & drop
        // -------------------------------------------------------------------------

        let isDragging = false;
        let dragOffsetX = 0;
        let dragOffsetY = 0;

        header.addEventListener("mousedown", (e) => {
            if (e.target === closeBtn) return;
            isDragging = true;
            dragOffsetX = e.clientX - host.getBoundingClientRect().left;
            dragOffsetY = e.clientY - host.getBoundingClientRect().top;
            e.preventDefault();
        });

        document.addEventListener("mousemove", (e) => {
            if (!isDragging) return;

            let newX = e.clientX - dragOffsetX;
            let newY = e.clientY - dragOffsetY;

            // Constrain to viewport
            const maxX = window.innerWidth - host.offsetWidth;
            const maxY = window.innerHeight - host.offsetHeight;
            newX = Math.max(0, Math.min(newX, maxX));
            newY = Math.max(0, Math.min(newY, maxY));

            host.style.left = newX + "px";
            host.style.top = newY + "px";
            host.style.right = "auto";
        });

        document.addEventListener("mouseup", () => {
            if (!isDragging) return;
            isDragging = false;

            // Persist position
            chrome.storage.local.set({
                [STORAGE_KEYS.panelPos]: {
                    left: host.style.left,
                    top: host.style.top,
                },
            });
        });

        // Restore saved position
        chrome.storage.local.get({ [STORAGE_KEYS.panelPos]: null }, (result) => {
            const pos = result[STORAGE_KEYS.panelPos];
            if (pos) {
                host.style.left = pos.left;
                host.style.top = pos.top;
                host.style.right = "auto";
            }
        });

        // -------------------------------------------------------------------------
        // Status display helper (exposed globally for clipboard feedback)
        // -------------------------------------------------------------------------

        window.__driveClipboardShowStatus = (text, isCopied = false) => {
            statusEl.textContent = text;
            statusEl.classList.toggle("copied", isCopied);

            if (isCopied) {
                setTimeout(() => {
                    statusEl.textContent = "Ready";
                    statusEl.classList.remove("copied");
                }, 2000);
            }
        };

        function showStatus(text, isCopied = false) {
            window.__driveClipboardShowStatus(text, isCopied);
        }

        return host;
    }

    // ===========================================================================
    // 2. Panel Visibility Toggle
    // ===========================================================================

    function togglePanel(forceState) {
        const host = document.getElementById(PANEL_ID);
        if (!host) return;

        const visible = forceState !== undefined
            ? forceState
            : host.style.display === "none";

        host.style.display = visible ? "block" : "none";
        chrome.storage.local.set({ [STORAGE_KEYS.panelVisible]: visible });
    }

    // ===========================================================================
    // 3. File Detection (unchanged core logic from v1)
    // ===========================================================================

    /**
     * Extracts file info from a clicked element by traversing up the DOM
     * to find the row container with data-id.
     */
    function extractFileInfo(target) {
        let el = target;
        const maxDepth = 15;
        let depth = 0;

        while (el && depth < maxDepth) {
            const fileId = el.getAttribute("data-id");
            if (fileId && fileId.length > 5) {
                const fileName = getFileName(el);
                if (fileName) {
                    return { fileId, fileName };
                }
            }
            el = el.parentElement;
            depth++;
        }

        return null;
    }

    /**
     * Attempts multiple strategies to extract the file name from a row element.
     */
    function getFileName(rowEl) {
        // Strategy 1: data-tooltip
        const tooltipEl = rowEl.querySelector("[data-tooltip]");
        if (tooltipEl) {
            const name = tooltipEl.getAttribute("data-tooltip");
            if (name && name.trim()) return name.trim();
        }

        // Strategy 2: aria-label
        const ariaLabel = rowEl.getAttribute("aria-label");
        if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

        // Strategy 3: data-column="name"
        const nameDiv = rowEl.querySelector('[data-column="name"]');
        if (nameDiv) {
            const text = nameDiv.textContent?.trim();
            if (text) return text;
        }

        // Strategy 4: first meaningful text
        const allText = rowEl.textContent?.trim();
        if (allText) {
            const firstLine = allText.split("\n")[0]?.trim();
            if (firstLine && firstLine.length < 260) return firstLine;
        }

        return null;
    }

    function buildShareLink(fileId) {
        return SHARE_LINK_TEMPLATE.replace("{fileId}", fileId);
    }

    function modeLabel(mode) {
        return { link: "Link only", name: "Name only", both: "Name + Link" }[mode] || mode;
    }

    // ===========================================================================
    // 4. Clipboard Copy
    // ===========================================================================

    /**
     * Removes the file extension (and any Drive file-type suffix) from a filename.
     * "video.mp4 Video" → "video"
     * "document.pdf" → "document"
     * ".gitignore" → ".gitignore"
     */
    function stripExtension(fileName) {
        return fileName
            // First: handle "filename.mp4 Video" / "filename.docx Document" etc.
            .replace(/\.[a-zA-Z][a-zA-Z0-9]{0,9}\s+[A-Za-z]+$/, "")
            // Then: handle plain "filename.mp4"
            .replace(/\.[a-zA-Z][a-zA-Z0-9]{0,9}$/, "");
    }

    /** Promise-based sleep. */
    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    /** Writes text to clipboard with execCommand fallback. */
    async function writeClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            const textarea = document.createElement("textarea");
            textarea.value = text;
            textarea.style.position = "fixed";
            textarea.style.opacity = "0";
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand("copy");
            textarea.remove();
        }
    }

    function showCopyFeedback(text) {
        const preview = text.length > 40 ? text.substring(0, 37) + "..." : text;
        if (window.__driveClipboardShowStatus) {
            window.__driveClipboardShowStatus(`✓ ${preview}`, true);
        }
    }

    async function copyToClipboard(fileInfo) {
        const { fileId, fileName } = fileInfo;
        const shareLink = buildShareLink(fileId);
        const nameOnly = stripExtension(fileName);

        switch (currentMode) {
            case "name":
                await writeClipboard(nameOnly);
                showCopyFeedback(nameOnly);
                break;

            case "both":
                // Write 1: file name without extension
                await writeClipboard(nameOnly);
                showCopyFeedback(`1/2: ${nameOnly}`);
                // Delay so clipboard history registers both entries
                await sleep(200);
                // Write 2: share link
                await writeClipboard(shareLink);
                showCopyFeedback(`2/2: ${shareLink}`);
                break;

            case "link":
            default:
                await writeClipboard(shareLink);
                showCopyFeedback(shareLink);
                break;
        }

        console.log("[Drive Clipboard] Copied (mode=%s):", currentMode, nameOnly, shareLink);
    }

    // ===========================================================================
    // 5. Event Handling
    // ===========================================================================

    let debounceTimer = null;

    document.addEventListener(
        "click",
        (e) => {
            // Ignore clicks on the panel itself
            const panelHost = document.getElementById(PANEL_ID);
            if (panelHost && panelHost.contains(e.target)) return;

            if (debounceTimer) clearTimeout(debounceTimer);

            debounceTimer = setTimeout(() => {
                const fileInfo = extractFileInfo(e.target);
                if (fileInfo) {
                    copyToClipboard(fileInfo);
                }
            }, 150);
        },
        true
    );

    // ===========================================================================
    // 6. Message Handling (from background.js toolbar click)
    // ===========================================================================

    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === "TOGGLE_PANEL") {
            const host = document.getElementById(PANEL_ID);
            if (host) {
                togglePanel();
            } else {
                // Panel was somehow removed, recreate it
                init();
            }
        }
    });

    // ===========================================================================
    // 7. Initialization
    // ===========================================================================

    function init() {
        createPanel();

        // Restore visibility state
        chrome.storage.local.get(
            { [STORAGE_KEYS.panelVisible]: true },
            (result) => {
                const host = document.getElementById(PANEL_ID);
                if (host) {
                    host.style.display = result[STORAGE_KEYS.panelVisible] ? "block" : "none";
                }
            }
        );

        console.log("[Drive Clipboard] Content script loaded (v2 — floating panel).");
    }

    init();
})();
