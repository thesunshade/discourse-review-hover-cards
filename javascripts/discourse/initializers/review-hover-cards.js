import { withPluginApi } from "discourse/lib/plugin-api";
import { ajax } from "discourse/lib/ajax";

export default {
  name: "review-hover-cards",

  initialize(container) {
    const siteSettings = container.lookup("service:site-settings");

    // Only staff can see review items, no point loading this for everyone
    const currentUser = container.lookup("service:current-user");
    if (!currentUser?.staff) return;

    withPluginApi("1.26.0", api => {
      const delay = siteSettings.review_hover_cards_hover_delay_ms || 300;
      const maxLen = siteSettings.review_hover_cards_max_excerpt_length || 300;

      let tooltip = null;
      let showTimer = null;
      let hideTimer = null;
      const cache = new Map();

      function ensureTooltip() {
        if (tooltip) return tooltip;
        tooltip = document.createElement("div");
        tooltip.classList.add("review-hover-card");
        tooltip.style.display = "none";
        document.body.appendChild(tooltip);
        return tooltip;
      }

      function positionTooltip(rect) {
        const tt = ensureTooltip();
        const margin = 8;
        let top = rect.bottom + margin;
        let left = rect.left;

        // keep within viewport
        requestAnimationFrame(() => {
          const ttRect = tt.getBoundingClientRect();
          if (left + ttRect.width > window.innerWidth - margin) {
            left = window.innerWidth - ttRect.width - margin;
          }
          if (top + ttRect.height > window.innerHeight - margin) {
            top = rect.top - ttRect.height - margin;
          }
          tt.style.left = `${left}px`;
          tt.style.top = `${top}px`;
        });

        tt.style.display = "block";
      }

      function hideTooltip() {
        if (tooltip) tooltip.style.display = "none";
      }

      function renderCard(item, linkRect) {
        const tt = ensureTooltip();
        const created = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";

        const excerpt = item.reviewable_scores?.[0]?.reviewed_by ? "" : "";

        let flaggedContent = "";
        if (item.updated_at) {
          // The API returns the associated post/topic under different keys
          // depending on reviewable type — grab what we can
          flaggedContent = item.reviewable_content?.path ? "" : "";
        }

        // Try to get a text preview from the topic/post info
        let previewText = "";
        if (item.topic) {
          previewText = item.topic.title || "";
        }

        let reason = "";
        if (item.reviewable_scores?.length) {
          const reasons = item.reviewable_scores.map(s => s.reason?.replace(/_/g, " ")).filter(Boolean);
          if (reasons.length) reason = reasons.join(", ");
        }

        const typeLabel = item.type
          ? item.type
              .replace("Reviewable", "")
              .replace(/([A-Z])/g, " $1")
              .trim()
          : "Review Item";

        tt.innerHTML = `
          <div class="rhc-header">
            <span class="rhc-type">${escapeHtml(typeLabel)}</span>
            <span class="rhc-id">#${item.id}</span>
          </div>
          ${previewText ? `<div class="rhc-title">${escapeHtml(previewText)}</div>` : ""}
          ${reason ? `<div class="rhc-reason">Reason: ${escapeHtml(reason)}</div>` : ""}
          ${item.category ? `<div class="rhc-category">${escapeHtml(item.category.name || "")}</div>` : ""}
          <div class="rhc-meta">
            ${created ? `<span>${created}</span>` : ""}
            <span class="rhc-status">${escapeHtml(item.status?.toString() || "")}</span>
          </div>
        `;

        positionTooltip(linkRect);
      }

      function escapeHtml(str) {
        const d = document.createElement("div");
        d.textContent = str || "";
        return d.innerHTML;
      }

      async function fetchReviewable(id) {
        if (cache.has(id)) return cache.get(id);
        try {
          const result = await ajax(`/review/${id}.json`);
          cache.set(id, result.reviewable);
          return result.reviewable;
        } catch {
          return null;
        }
      }

      // Use event delegation so we catch dynamically rendered links too
      function getReviewId(link) {
        const match = link?.href?.match(/\/review\/(\d+)/);
        return match ? parseInt(match[1], 10) : null;
      }

      document.addEventListener(
        "mouseenter",
        async e => {
          const link = e.target.closest?.("a");
          if (!link) return;
          const id = getReviewId(link);
          if (!id) return;

          clearTimeout(hideTimer);
          showTimer = setTimeout(async () => {
            const item = await fetchReviewable(id);
            if (item && tooltip?.style.display !== "none") {
              renderCard(item, link.getBoundingClientRect());
            } else if (item) {
              renderCard(item, link.getBoundingClientRect());
            }
          }, delay);
        },
        true,
      );

      document.addEventListener(
        "mouseleave",
        e => {
          const link = e.target.closest?.("a");
          if (!link) return;
          if (!getReviewId(link)) return;

          clearTimeout(showTimer);
          hideTimer = setTimeout(hideTooltip, 200);
        },
        true,
      );

      // Keep tooltip visible when hovering into it
      api.onAppEvent("document:click", () => hideTooltip());

      // Also hide on scroll so it doesn't float in a weird spot
      window.addEventListener("scroll", hideTooltip, { passive: true });
    });
  },
};
