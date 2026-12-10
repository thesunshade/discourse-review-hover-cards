import { ajax } from "discourse/lib/ajax";

export default {
  name: "review-hover-cards",

  initialize() {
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

    function positionTooltip(rect) {
      const tt = ensureTooltip();
      tt.style.display = "block";
      tt.style.left = "0px";
      tt.style.top = "0px";

      requestAnimationFrame(() => {
        const ttW = tt.offsetWidth;
        const ttH = tt.offsetHeight;
        let left = rect.left;
        let top = rect.bottom + 8;

        if (left + ttW > window.innerWidth - 8) {
          left = window.innerWidth - ttW - 8;
        }
        if (top + ttH > window.innerHeight - 8) {
          top = rect.top - ttH - 8;
        }

        tt.style.left = `${left}px`;
        tt.style.top = `${top}px`;
      });
    }

    function getReviewId(el) {
      const a = el?.closest?.("a");
      if (!a) return null;
      const href = a.getAttribute("href") || "";
      const match = href.match(/\/review\/(\d+)/);
      return match ? match[1] : null;
    }

    async function fetchReviewable(id) {
      if (cache.has(id)) return cache.get(id);
      const result = await ajax(`/review/${id}.json`);
      const item = result.reviewable;
      if (item) cache.set(id, item);
      return item;
    }

    function esc(s) {
      const d = document.createElement("div");
      d.textContent = s || "";
      return d.innerHTML;
    }

    function renderCard(item, rect) {
      const tt = ensureTooltip();

      const type = (item.type || "Review")
        .replace("Reviewable", "")
        .replace(/([A-Z])/g, " $1")
        .trim();

      const reasons = (item.reviewable_scores || [])
        .map(s => (s.reason || "").replace(/_/g, " "))
        .filter(Boolean)
        .join(", ");

      const statusMap = { 0: "pending", 1: "approved", 2: "rejected", 3: "ignored", 4: "deleted" };
      const status = statusMap[item.status] || String(item.status ?? "");

      const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";

      const title = item.topic?.title || "(no title)";

      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">${esc(type)}</span>
          <span class="rhc-id">#${item.id}</span>
        </div>
        <div class="rhc-title">${esc(title)}</div>
        ${reasons ? `<div class="rhc-reason">${esc(reasons)}</div>` : ""}
        <div class="rhc-meta">
          <span>${esc(date)}</span>
          <span>${esc(status)}</span>
        </div>
      `;

      positionTooltip(rect);
    }

    function hide() {
      if (tooltip) tooltip.style.display = "none";
    }

    document.addEventListener("mouseover", e => {
      const id = getReviewId(e.target);
      if (!id) return;

      clearTimeout(hideTimer);
      clearTimeout(showTimer);
      const rect = e.target.closest("a").getBoundingClientRect();

      showTimer = setTimeout(async () => {
        try {
          const item = await fetchReviewable(id);
          if (item) {
            console.log("[review-hover]", JSON.stringify(item, null, 2));
            renderCard(item, rect);
          }
        } catch (err) {
          console.error("[review-hover]", err);
        }
      }, delay);
    });

    document.addEventListener("mouseout", e => {
      if (!getReviewId(e.target)) return;
      clearTimeout(showTimer);
      hideTimer = setTimeout(hide, 200);
    });

    window.addEventListener("scroll", hide, { passive: true });
  },
};
