(() => {
  const CACHE_KEY = "blueward_downloads_v1";
  const CACHE_TTL_MS = 30 * 60 * 1000;
  const RELEASES_API =
    "https://api.github.com/repos/nightfun-pixel/AZUR-PROMILIA-launcher/releases?per_page=100";

  const counter = document.querySelector("[data-download-total]");
  if (counter && /^https?:$/.test(location.protocol)) updateDownloadCount(counter);

  function renderCount(element, total) {
    if (!Number.isSafeInteger(total) || total < 0) return;
    const form = new Intl.PluralRules("ru").select(total) === "few" ? "раза" : "раз";
    element.textContent = total.toLocaleString("ru-RU") + " " + form;
    const dateEl = document.querySelector("[data-download-date]");
    if (dateEl) dateEl.hidden = true;
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        Number.isSafeInteger(parsed.total) &&
        parsed.total >= 0 &&
        Number.isFinite(parsed.ts)
      ) {
        return parsed;
      }
    } catch {
      // Ignore storage access errors (private browsing / disabled storage).
    }
    return null;
  }

  function writeCache(total) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ total, ts: Date.now() }));
    } catch {
      // Ignore storage quota or access errors.
    }
  }

  async function fetchGitHubTotal() {
    let total = 0;
    for (let page = 1; page <= 5; page += 1) {
      const response = await fetch(`${RELEASES_API}&page=${page}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
      const releases = await response.json();
      if (!Array.isArray(releases)) throw new Error("Unexpected GitHub API payload");
      for (const rel of releases) {
        if (!rel || !Array.isArray(rel.assets)) continue;
        for (const asset of rel.assets) {
          if (asset && asset.name === "BLUEWARD.exe" && Number.isSafeInteger(asset.download_count)) {
            total += asset.download_count;
          }
        }
      }
      if (releases.length < 100) break;
    }
    return total;
  }

  async function updateDownloadCount(element) {
    const cached = readCache();
    if (cached) {
      renderCount(element, cached.total);
      if (Date.now() - cached.ts < CACHE_TTL_MS) return;
    }

    try {
      const liveTotal = await fetchGitHubTotal();
      if (Number.isSafeInteger(liveTotal) && liveTotal >= 0) {
        writeCache(liveTotal);
        renderCount(element, liveTotal);
        return;
      }
    } catch {
      // Fall back to the static snapshot or stale cache below.
    }

    let fallback = cached ? cached.total : null;
    try {
      const response = await fetch("api/downloads.json");
      if (response.ok) {
        const { total } = await response.json();
        if (Number.isSafeInteger(total) && total >= 0 && (fallback === null || total > fallback)) {
          fallback = total;
        }
      }
    } catch {
      // Keep stale cache or dated HTML count when offline.
    }

    if (fallback !== null) renderCount(element, fallback);
  }

  const copyButton = document.querySelector("[data-hash]");

  if (copyButton) {
    const status = document.querySelector("[data-copy-status]");
    const action = copyButton.querySelector(".hash-action");
    const hashText = document.querySelector("[data-hash-text]");
    const hash = hashText.textContent.trim();
    const defaultLabel = action ? action.textContent : "";
    let timer = 0;
    copyButton.hidden = false;

    copyButton.addEventListener("click", async () => {
      window.clearTimeout(timer);

      try {
        if (!navigator.clipboard || !window.isSecureContext) {
          throw new Error("clipboard unavailable");
        }

        await navigator.clipboard.writeText(hash);

        if (action) action.textContent = "Скопировано";
        if (status) status.textContent = "SHA-256 скопирован.";

        timer = window.setTimeout(() => {
          if (action) action.textContent = defaultLabel;
          if (status) status.textContent = "";
        }, 2000);
      } catch {
        if (action) action.textContent = defaultLabel;
        if (status) status.textContent = "Выделите и скопируйте хеш";

        if (hashText && window.getSelection) {
          const range = document.createRange();
          range.selectNodeContents(hashText);
          const selection = window.getSelection();
          selection.removeAllRanges();
          selection.addRange(range);
        }
      }
    });
  }

  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;

    const link = event.target.closest('a[href^="#"]');
    if (!link) return;

    const href = link.getAttribute("href");
    if (!href || href === "#") return;

    const target = document.getElementById(href.slice(1));
    if (!target) return;

    if (event.detail === 0) {
      if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");

      window.setTimeout(() => {
        target.focus({ preventScroll: true });
      }, 0);
    }
  });
})();
