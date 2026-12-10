import { ajax } from "discourse/lib/ajax";

export default {
  name: "review-hover-cards",

  initialize() {
    let tooltip = null;
    let showTimer = null;
    let hideTimer = null;
    const itemCache = new Map();
    const topicCache = new Map();
    const userCache = new Map();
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
        if (left + ttW > window.innerWidth - 8) left = window.innerWidth - ttW - 8;
        if (top + ttH > window.innerHeight - 8) top = rect.top - ttH - 8;
        tt.style.left = `${left}px`;
        tt.style.top = `${top}px`;
      });
    }

    function getReviewId(el) {
      const a = el?.closest?.("a");
      if (!a) return null;
      const match = (a.getAttribute("href") || "").match(/\/review\/(\d+)/);
      return match ? match[1] : null;
    }

    function esc(s) {
      const d = document.createElement("div");
      d.textContent = s || "";
      return d.innerHTML;
    }

    function excerpt(raw, max) {
      max = max || 200;
      const text = raw
        .replace(/>[^\n]*\n/g, " ") // blockquotes
        .replace(/[#*_~`\[\]()>-]/g, " ") // markdown chars
        .replace(/:[a-z_]+:/g, "") // emoji shortcodes
        .replace(/\s+/g, " ")
        .trim();
      return text.length > max ? text.slice(0, max).trim() + "…" : text;
    }

    async function fetchItem(id) {
      if (itemCache.has(id)) return itemCache.get(id);
      const r = await ajax(`/review/${id}.json`);
      if (r.reviewable) itemCache.set(id, r.reviewable);
      return r.reviewable;
    }

    async function fetchTopic(topicId) {
      if (topicCache.has(topicId)) return topicCache.get(topicId);
      const r = await ajax(`/t/${topicId}.json`);
      topicCache.set(topicId, r.title || "");
      return r.title || "";
    }

    async function fetchUser(userId) {
      if (!userId) return null;
      if (userCache.has(userId)) return userCache.get(userId);
      try {
        const r = await ajax(`/users/${userId}.json`);
        const name = r.user?.username || null;
        userCache.set(userId, name);
        return name;
      } catch {
        return null;
      }
    }

    function renderCard(item, topicTitle, author, flagger, rect) {
      const tt = ensureTooltip();

      const type = (item.type || "Review")
        .replace("Reviewable", "")
        .replace(/([A-Z])/g, " $1")
        .trim();

      const statusMap = {
        0: "pending",
        1: "approved",
        2: "rejected",
        3: "ignored",
        4: "deleted",
      };
      const status = statusMap[item.status] || String(item.status ?? "");

      const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";

      const rawExcerpt = item.raw ? excerpt(item.raw) : "";

      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">${esc(type)}</span>
          <span class="rhc-id">#${item.id}</span>
        </div>
        ${topicTitle ? `<div class="rhc-title">${esc(topicTitle)}</div>` : ""}
        ${flagger ? `<div class="rhc-row"><strong>Flagged by</strong> ${esc(flagger)}</div>` : ""}
        ${author ? `<div class="rhc-row"><strong>Post by</strong> ${esc(author)}</div>` : ""}
        ${rawExcerpt ? `<div class="rhc-excerpt">${esc(rawExcerpt)}</div>` : ""}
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
          const item = await fetchItem(id);
          if (!item) return;

          const [title, author, flagger] = await Promise.all([fetchTopic(item.topic_id), fetchUser(item.target_created_by_id), fetchUser(item.created_by_id)]);

          renderCard(item, title, author, flagger, rect);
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
