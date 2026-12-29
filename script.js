(() => {
  const CACHE_KEY = "blueward_live_v2";
  const CACHE_TTL_MS = 30 * 60 * 1000;
  const RELEASES_API =
    "https://api.github.com/repos/nightfun-pixel/ap-launcher/releases?per_page=100";
  const PATCH_TAG_RE = /^patch-(\d+)$/;
  const LAUNCHER_TAG_RE = /^launcher-v(\d+\.\d+\.\d+)$/;
  const STATS_COMMENT_RE = /<!--\s*blueward-stats:(\{[\s\S]*?\})\s*-->/;
  const MSK_TZ = "Europe/Moscow";
  const MONTHS_GEN = [
    "января", "февраля", "марта", "апреля", "мая", "июня",
    "июля", "августа", "сентября", "октября", "ноября", "декабря",
  ];

  const hasHttp = /^https?:$/.test(location.protocol);
  if (hasHttp && (document.querySelector("[data-download-total]") || document.querySelector("[data-stat-rev]"))) {
    updateSiteData();
  }

  function pluralRu(n, one, few, many) {
    const mod10 = Math.abs(n) % 10;
    const mod100 = Math.abs(n) % 100;
    if (mod10 === 1 && mod100 !== 11) return one;
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
    return many;
  }

  function mskParts(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    try {
      const fmt = new Intl.DateTimeFormat("ru-RU", {
        timeZone: MSK_TZ,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      const out = {};
      for (const p of fmt.formatToParts(d)) {
        if (p.type !== "literal") out[p.type] = p.value;
      }
      const monthIdx = Number(out.month) - 1;
      const day = Number(out.day);
      const hour = out.hour === "24" ? "00" : out.hour;
      if (!Number.isInteger(monthIdx) || monthIdx < 0 || monthIdx > 11 || !Number.isInteger(day)) {
        return null;
      }
      return { day, monthName: MONTHS_GEN[monthIdx], year: out.year, time: `${hour}:${out.minute}` };
    } catch {
      return null;
    }
  }

  function formatMskDate(iso) {
    const p = mskParts(iso);
    return p ? `${p.day} ${p.monthName} ${p.year}` : "";
  }

  function formatMskDayMonth(iso) {
    const p = mskParts(iso);
    return p ? `${p.day} ${p.monthName}` : "";
  }

  function formatMskTime(iso) {
    const p = mskParts(iso);
    return p ? p.time : "";
  }

  function formatMb(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    return `${Math.round(bytes / (1000 * 1000))}\u00a0МБ`;
  }

  function formatInt(n) {
    return Number(n).toLocaleString("ru-RU");
  }

  function parseRev(rev) {
    if (typeof rev === "number" && Number.isSafeInteger(rev) && rev >= 0) return rev;
    if (typeof rev === "string" && /^\d+$/.test(rev)) return Number(rev);
    return -1;
  }

  function compareSemver(a, b) {
    const pa = String(a || "").split(".").map(Number);
    const pb = String(b || "").split(".").map(Number);
    if (pa.length !== 3 || pb.length !== 3 || pa.some(Number.isNaN) || pb.some(Number.isNaN)) return 0;
    for (let i = 0; i < 3; i += 1) {
      if (pa[i] !== pb[i]) return pa[i] - pb[i];
    }
    return 0;
  }

  function parseStatsComment(body) {
    if (typeof body !== "string") return null;
    const match = STATS_COMMENT_RE.exec(body);
    if (!match) return null;
    try {
      const parsed = JSON.parse(match[1]);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }

  function setTimeEl(el, iso, text) {
    if (!el || !text) return;
    if (iso) el.setAttribute("datetime", iso);
    el.textContent = text;
  }

  function renderDownloadCount(total) {
    if (!Number.isSafeInteger(total) || total < 0) return;
    const el = document.querySelector("[data-download-total]");
    if (!el) return;
    const form = new Intl.PluralRules("ru").select(total) === "few" ? "раза" : "раз";
    el.textContent = `${formatInt(total)} ${form}`;
    const dateEl = document.querySelector("[data-download-date]");
    if (dateEl) dateEl.hidden = true;
  }

  function renderSiteData(data) {
    if (!data || typeof data !== "object") return;

    if (Number.isSafeInteger(data.downloads) && data.downloads >= 0) {
      renderDownloadCount(data.downloads);
    }

    if (data.launcher && data.launcher.version) {
      const lvEl = document.querySelector("[data-launcher-version]");
      if (lvEl && compareSemver(data.launcher.version, lvEl.textContent.trim()) >= 0) {
        lvEl.textContent = data.launcher.version;
      }
    }

    const patch = data.patch;
    const tr = data.translation;
    if (!patch || !patch.revision) return;

    const rev = String(patch.revision);
    const pubIso = patch.published_utc || "";
    const dateText = pubIso ? formatMskDate(pubIso) : "";
    const dayMonth = pubIso ? formatMskDayMonth(pubIso) : "";
    const timeText = pubIso ? formatMskTime(pubIso) : "";
    const dateTimeLabel = dateText && timeText ? `${dateText}, ${timeText}\u00a0МСК` : dateText;

    const heroRev = document.querySelector("[data-patch-rev]");
    if (heroRev) heroRev.textContent = rev;
    setTimeEl(document.querySelector("[data-patch-date-short]"), pubIso, dateTimeLabel);

    const statRev = document.querySelector("[data-stat-rev]");
    if (statRev) statRev.textContent = rev;

    const deltaLabel = formatMb(patch.delta_size);
    const fullLabel = formatMb(patch.full_size);
    const statDelta = document.querySelector("[data-stat-delta]");
    if (statDelta && deltaLabel) statDelta.textContent = `дельта ~${deltaLabel}`;

    const statPayloads = document.querySelector("[data-stat-payloads]");
    if (statPayloads && Number.isSafeInteger(patch.payloads) && patch.payloads > 0) {
      statPayloads.textContent = String(patch.payloads);
    }
    const statArt = document.querySelector("[data-stat-art]");
    if (statArt && Number.isSafeInteger(patch.art) && patch.art > 0) {
      statArt.textContent = `и ${formatInt(patch.art)} ${pluralRu(patch.art, "картинка", "картинки", "картинок")} интерфейса`;
    }

    const pubDateContainer = document.querySelector("[data-stat-published-date]");
    if (pubDateContainer && dateText) {
      const timeChild = pubDateContainer.querySelector("time");
      if (timeChild) {
        setTimeEl(timeChild, pubIso, dateText);
      } else {
        pubDateContainer.textContent = dateText;
      }
    }
    const pubTimeEl = document.querySelector("[data-stat-published-time]");
    if (pubTimeEl && timeText) {
      pubTimeEl.textContent = `выложен в ${timeText}\u00a0МСК`;
    }

    if (tr && Number.isSafeInteger(tr.exported_rows) && tr.exported_rows > 0) {
      const rowsEl = document.querySelector("[data-stat-rows]");
      if (rowsEl) rowsEl.textContent = formatInt(tr.exported_rows);
      const pctEl = document.querySelector("[data-stat-percent]");
      if (pctEl && Number.isFinite(tr.percent) && tr.percent > 0 && Number.isSafeInteger(tr.total_active) && tr.total_active > 0) {
        const pctStr = tr.percent.toFixed(1).replace(".", ",");
        pctEl.textContent = `${pctStr}\u00a0% из ${formatInt(tr.total_active)}`;
      }
    }

    setTimeEl(document.querySelector("[data-release-date]"), pubIso, dateTimeLabel);

    const headlineEl = document.querySelector("[data-release-headline]");
    if (headlineEl) headlineEl.textContent = `Вышел перевод под ревизию ${rev}`;

    const newsPatchEl = document.querySelector("[data-news-patch]");
    if (newsPatchEl) {
      const parts = [];
      const diffBits = [];
      if (Number.isSafeInteger(patch.added) && patch.added > 0) {
        diffBits.push(`добавлено ${formatInt(patch.added)} ${pluralRu(patch.added, "новая строка", "новые строки", "новых строк")}`);
      }
      if (Number.isSafeInteger(patch.changed) && patch.changed > 0) {
        diffBits.push(`обновлено ${formatInt(patch.changed)} ${pluralRu(patch.changed, "строка", "строки", "строк")}`);
      }
      if (diffBits.length) parts.push(diffBits.join(", "));
      const pkgBits = [];
      if (Number.isSafeInteger(patch.payloads) && patch.payloads > 0) {
        pkgBits.push(`${formatInt(patch.payloads)} ${pluralRu(patch.payloads, "файл", "файла", "файлов")}`);
      }
      if (Number.isSafeInteger(patch.art) && patch.art > 0) {
        pkgBits.push(`${formatInt(patch.art)} ${pluralRu(patch.art, "картинка", "картинки", "картинок")}`);
      }
      if (pkgBits.length) parts.push(`обновлено ${pkgBits.join(" и ")}`);

      const sizeBits = [];
      if (deltaLabel) sizeBits.push(`дельта ~${deltaLabel}`);
      if (fullLabel) sizeBits.push(`полный архив ~${fullLabel}`);

      let summary = parts.length ? ` — ${parts.join(", ")}` : "";
      if (sizeBits.length) summary += ` (${sizeBits.join(" · ")})`;
      summary += ".";
      if (dateText && timeText) summary += ` Выложен ${dateText} в ${timeText}\u00a0МСК.`;

      const strong = document.createElement("strong");
      strong.textContent = `Свежий перевод под ${rev}`;
      newsPatchEl.textContent = "";
      newsPatchEl.appendChild(strong);
      newsPatchEl.appendChild(document.createTextNode(summary));
    }

    const patchLink = document.querySelector("[data-patch-link]");
    if (patchLink) {
      if (typeof patch.url === "string" && patch.url.startsWith("https://github.com/")) {
        patchLink.setAttribute("href", patch.url);
      } else {
        patchLink.setAttribute("href", `https://github.com/nightfun-pixel/ap-launcher/releases/tag/patch-${rev}`);
      }
      if (dayMonth) patchLink.textContent = `Патч перевода от ${dayMonth}`;
    }
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && Number.isFinite(parsed.ts)) {
        return parsed;
      }
    } catch {
      // Ignore storage access errors.
    }
    return null;
  }

  function writeCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ ...data, ts: Date.now() }));
    } catch {
      // Ignore storage quota or access errors.
    }
  }

  function mergeData(base, incoming) {
    const out = {
      downloads: base && Number.isSafeInteger(base.downloads) ? base.downloads : null,
      launcher: base && base.launcher ? { ...base.launcher } : null,
      patch: base && base.patch ? { ...base.patch } : null,
      translation: base && base.translation ? { ...base.translation } : null,
    };
    if (!incoming) return out;

    if (Number.isSafeInteger(incoming.downloads) && incoming.downloads >= 0) {
      if (out.downloads === null || incoming.downloads > out.downloads) {
        out.downloads = incoming.downloads;
      }
    }
    if (incoming.launcher && incoming.launcher.version) {
      if (!out.launcher || compareSemver(incoming.launcher.version, out.launcher.version) >= 0) {
        out.launcher = { ...(out.launcher || {}), ...incoming.launcher };
      }
    }
    if (incoming.patch && incoming.patch.revision) {
      const baseRev = out.patch ? parseRev(out.patch.revision) : -1;
      const nextRev = parseRev(incoming.patch.revision);
      if (!out.patch || nextRev > baseRev) {
        out.patch = { ...incoming.patch };
      } else if (nextRev === baseRev) {
        const merged = { ...out.patch };
        for (const [k, v] of Object.entries(incoming.patch)) {
          if (v !== null && v !== undefined && v !== "" && (v !== 0 || merged[k] === undefined || merged[k] === 0)) {
            merged[k] = v;
          }
        }
        out.patch = merged;
      }
    }
    if (incoming.translation && Number.isSafeInteger(incoming.translation.exported_rows) && incoming.translation.exported_rows > 0) {
      if (!out.translation || !Number.isSafeInteger(out.translation.exported_rows) || incoming.translation.exported_rows >= out.translation.exported_rows) {
        out.translation = { ...(out.translation || {}), ...incoming.translation };
      }
    }
    return out;
  }

  async function fetchLocalStatus() {
    try {
      const res = await fetch("api/status.json", { cache: "no-store" });
      if (!res.ok) return null;
      const doc = await res.json();
      if (!doc || typeof doc !== "object") return null;
      return {
        downloads: doc.downloads && Number.isSafeInteger(doc.downloads.total) ? doc.downloads.total : null,
        launcher: doc.launcher && typeof doc.launcher === "object" ? doc.launcher : null,
        patch: doc.patch && typeof doc.patch === "object" ? doc.patch : null,
        translation: doc.translation && typeof doc.translation === "object" ? doc.translation : null,
      };
    } catch {
      return null;
    }
  }

  async function fetchLocalDownloads() {
    try {
      const res = await fetch("api/downloads.json");
      if (!res.ok) return null;
      const doc = await res.json();
      return doc && Number.isSafeInteger(doc.total) && doc.total >= 0 ? doc.total : null;
    } catch {
      return null;
    }
  }

  async function fetchGitHubData(fallbackTranslation) {
    let total = 0;
    let bestPatch = null;
    let bestPatchRev = -1;
    let bestLauncher = null;
    let bestTranslation = fallbackTranslation || null;

    for (let page = 1; page <= 5; page += 1) {
      const response = await fetch(`${RELEASES_API}&page=${page}`, {
        headers: { Accept: "application/vnd.github+json" },
      });
      if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
      const releases = await response.json();
      if (!Array.isArray(releases)) throw new Error("Unexpected GitHub API payload");

      for (const rel of releases) {
        if (!rel || rel.draft || !Array.isArray(rel.assets)) continue;
        const tag = String(rel.tag_name || "");

        for (const asset of rel.assets) {
          if (asset && asset.name === "BLUEWARD.exe" && Number.isSafeInteger(asset.download_count)) {
            total += asset.download_count;
          }
        }

        const lMatch = LAUNCHER_TAG_RE.exec(tag);
        if (lMatch) {
          const ver = lMatch[1];
          if (!bestLauncher || compareSemver(ver, bestLauncher.version) > 0) {
            bestLauncher = { version: ver, published_utc: rel.published_at || "" };
          }
        }

        const pMatch = PATCH_TAG_RE.exec(tag);
        if (pMatch) {
          const revNum = Number(pMatch[1]);
          if (revNum > bestPatchRev) {
            bestPatchRev = revNum;
            const stats = parseStatsComment(rel.body || "");
            let deltaSize = 0;
            let fullSize = 0;
            for (const asset of rel.assets) {
              if (!asset || !Number.isSafeInteger(asset.size)) continue;
              if (asset.name === `${tag}-delta.zip`) deltaSize = asset.size;
              else if (asset.name === `${tag}.zip`) fullSize = asset.size;
            }
            bestPatch = {
              revision: pMatch[1],
              tag,
              url: rel.html_url || `https://github.com/nightfun-pixel/ap-launcher/releases/tag/${tag}`,
              published_utc: rel.published_at || "",
              payloads: stats && Number.isSafeInteger(stats.payloads) ? stats.payloads : 0,
              art: stats && Number.isSafeInteger(stats.art) ? stats.art : 0,
              added: stats && Number.isSafeInteger(stats.added) ? stats.added : 0,
              changed: stats && Number.isSafeInteger(stats.changed) ? stats.changed : 0,
              removed: stats && Number.isSafeInteger(stats.removed) ? stats.removed : 0,
              delta_size: (stats && Number.isSafeInteger(stats.delta_size) && stats.delta_size > 0) ? stats.delta_size : deltaSize,
              full_size: (stats && Number.isSafeInteger(stats.full_size) && stats.full_size > 0) ? stats.full_size : fullSize,
            };
            if (stats && Number.isSafeInteger(stats.exported_rows) && stats.exported_rows > 0) {
              bestTranslation = {
                exported_rows: stats.exported_rows,
                total_active: Number.isSafeInteger(stats.total_active) ? stats.total_active : 0,
                percent: Number.isFinite(stats.percent) ? stats.percent : 0,
              };
            }
          }
        }
      }

      if (releases.length < 100) break;
    }

    return {
      downloads: total,
      launcher: bestLauncher,
      patch: bestPatch,
      translation: bestTranslation,
    };
  }

  async function updateSiteData() {
    const cached = readCache();
    let current = cached ? mergeData(null, cached) : null;
    if (current) renderSiteData(current);

    const status = await fetchLocalStatus();
    if (status) {
      current = mergeData(current, status);
      renderSiteData(current);
    }

    if (cached && Date.now() - cached.ts < CACHE_TTL_MS && cached.patch && cached.patch.revision) {
      return;
    }

    try {
      const live = await fetchGitHubData(current ? current.translation : null);
      const merged = mergeData(current, live);
      writeCache(merged);
      renderSiteData(merged);
      return;
    } catch {
      // Fall back to static snapshots or stale cache below.
    }

    const fallbackDownloads = await fetchLocalDownloads();
    if (fallbackDownloads !== null) {
      current = mergeData(current, { downloads: fallbackDownloads });
      renderSiteData(current);
    }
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
