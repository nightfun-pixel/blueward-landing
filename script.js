(() => {
  const counter = document.querySelector("[data-download-total]");
  if (counter && /^https?:$/.test(location.protocol)) updateDownloadCount(counter);

  async function updateDownloadCount(element) {
    try {
      const response = await fetch("api/downloads.json");
      if (!response.ok) return;
      const { total } = await response.json();
      if (!Number.isSafeInteger(total) || total < 0) return;

      const form = new Intl.PluralRules("ru").select(total) === "few" ? "раза" : "раз";
      element.textContent = total.toLocaleString("ru-RU") + " " + form;
      document.querySelector("[data-download-date]").hidden = true;
    } catch {
      // The dated count in the HTML remains visible when the API is unavailable.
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
