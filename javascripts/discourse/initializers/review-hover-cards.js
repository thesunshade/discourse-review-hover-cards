import { ajax } from "discourse/lib/ajax";

export default {
  name: "review-hover-cards",

  initialize() {
    let tooltip = null;
    let showTimer = null;
    let hideTimer = null;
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

    // ---------- STEP 1: hardcoded popup (no API) ----------
    // This proves the CSS + positioning work before we debug the data
    function showTestCard(id, rect) {
      const tt = ensureTooltip();
      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">TEST</span>
          <span class="rhc-id">#${id}</span>
        </div>
        <div class="rhc-title">This is a hardcoded popup</div>
        <div class="rhc-reason">If you can see this, the card works.</div>
      `;
      positionTooltip(rect);
    }

    // ---------- STEP 2: real data ----------
    async function showRealCard(id, rect) {
      try {
        const result = await ajax(`/review/${id}.json`);
        console.log("[review-hover] API response:", JSON.stringify(result, null, 2));

        const item = result.reviewable;
        if (!item) {
          console.log("[review-hover] no .reviewable key in response");
          return;
        }

        const tt = ensureTooltip();
        tt.innerHTML = `
          <div class="rhc-header">
            <span class="rhc-type">${item.type || "Review"}</span>
            <span class="rhc-id">#${item.id}</span>
          </div>
          <div class="rhc-title">${item.topic?.title || "(no title found)"}</div>
          <div class="rhc-reason">status: ${item.status}</div>
        `;
        positionTooltip(rect);
      } catch (err) {
        console.error("[review-hover] API call failed:", err);
      }
    }

    document.addEventListener("mouseover", e => {
      const id = getReviewId(e.target);
      if (!id) return;

      clearTimeout(hideTimer);
      clearTimeout(showTimer);
      const rect = e.target.closest("a").getBoundingClientRect();

      showTimer = setTimeout(() => {
        // Flip between these two lines:
        showTestCard(id, rect);
        // showRealCard(id, rect);
      }, delay);
    });

    document.addEventListener("mouseout", e => {
      if (!getReviewId(e.target)) return;
      clearTimeout(showTimer);
      hideTimer = setTimeout(() => {
        if (tooltip) tooltip.style.display = "none";
      }, 200);
    });

    window.addEventListener(
      "scroll",
      () => {
        if (tooltip) tooltip.style.display = "none";
      },
      { passive: true },
    );
  },
};
