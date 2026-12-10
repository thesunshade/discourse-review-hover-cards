export default {
  name: "review-hover-cards",

  initialize() {
    if (!document.querySelector("#main-outlet")) {
      // Defer until the DOM is ready
      document.addEventListener("DOMContentLoaded", () => this._setup());
    } else {
      this._setup();
    }
  },

  _setup() {
    const currentPath = document.querySelector("meta[name='discourse-current-user-staff']");
    // If we can't confirm staff, just bail — non-staff can't hit the endpoint anyway
    // We'll let the 403 handle it instead of hard-blocking

    let tooltip = null;
    let showTimer = null;
    let hideTimer = null;
    const cache = new Map();
    const delay = 300;

    function ensureTooltip() {
      if (tooltip && document.body.contains(tooltip)) return tooltip;
      tooltip = document.createElement("div");
      tooltip.className = "review-hover-card";
      tooltip.style.display = "none";
      document.body.appendChild(tooltip);
      return tooltip;
    }

    function getReviewId(el) {
      const a = el?.closest?.("a");
      if (!a) return null;
      const match = a.getAttribute("href")?.match(/\/review\/(\d+)/);
      return match ? match[1] : null;
    }

    async function fetchReviewable(id) {
      if (cache.has(id)) return cache.get(id);
      try {
        const resp = await fetch(`/review/${id}.json`, {
          headers: { Accept: "application/json" },
          credentials: "same-origin",
        });
        if (!resp.ok) return null;
        const data = await resp.json();
        const item = data.reviewable;
        if (item) cache.set(id, item);
        return item || null;
      } catch {
        return null;
      }
    }

    function esc(s) {
      const d = document.createElement("div");
      d.textContent = s || "";
      return d.innerHTML;
    }

    function renderCard(item, rect) {
      const tt = ensureTooltip();

      let title = item.topic?.title || "";
      let reason = "";
      if (item.reviewable_scores?.length) {
        reason = item.reviewable_scores
          .map(s => (s.reason || "").replace(/_/g, " "))
          .filter(Boolean)
          .join(", ");
      }

      const type = (item.type || "Review")
        .replace("Reviewable", "")
        .replace(/([A-Z])/g, " $1")
        .trim();

      const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";

      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">${esc(type)}</span>
          <span class="rhc-id">#${esc(String(item.id))}</span>
        </div>
        ${title ? `<div class="rhc-title">${esc(title)}</div>` : ""}
        ${reason ? `<div class="rhc-reason">${esc(reason)}</div>` : ""}
        <div class="rhc-meta">
          <span>${esc(date)}</span>
          <span>${esc(String(item.status ?? ""))}</span>
        </div>
      `;

      // position
      tt.style.display = "block";
      tt.style.left = "0px";
      tt.style.top = "0px";

      requestAnimationFrame(() => {
        const ttW = tt.offsetWidth;
        const ttH = tt.offsetHeight;
        let left = rect.left;
        let top = rect.bottom + 8;

        if (left + ttW > window.innerWidth - 8) left = window.innerWidth - ttW - 8;
        if (top + ttH > window.innerHeight - 8) top = rect.top - ttH - 8;

        tt.style.left = `${left}px`;
        tt.style.top = `${top}px`;
      });
    }

    function hide() {
      if (tooltip) tooltip.style.display = "none";
    }

    // mouseover bubbles, mouseenter doesn't — use mouseover for delegation
    document.addEventListener("mouseover", e => {
      const id = getReviewId(e.target);
      if (!id) return;

      clearTimeout(hideTimer);
      clearTimeout(showTimer);
      const rect = e.target.closest("a").getBoundingClientRect();

      showTimer = setTimeout(async () => {
        const item = await fetchReviewable(id);
        if (item) renderCard(item, rect);
      }, delay);
    });

    document.addEventListener("mouseout", e => {
      const id = getReviewId(e.target);
      if (!id) return;

      clearTimeout(showTimer);
      hideTimer = setTimeout(hide, 200);
    });

    window.addEventListener("scroll", hide, { passive: true });
  },
};
