import { ajax } from "discourse/lib/ajax";

const FLAG_REASONS = {
  3: "Off-Topic",
  4: "Inappropriate",
  8: "Spam",
  9: "Something else",
};

const STATUS_MAP = {
  0: "pending",
  1: "approved",
  2: "rejected",
  3: "ignored",
  4: "deleted",
};

function getLabel(item, postNumber) {
  const type = item.type || "Review";

  if (type === "ReviewableReviewedUser") {
    return "Flagged 👤 User";
  }

  if (type === "ReviewableQueuedPost") {
    const noun = postNumber === 1 ? "💡 Topic" : "📄 Post";
    return `Queued ${noun}`;
  }

  if (type === "ReviewableFlaggedPost") {
    const noun = postNumber === 1 ? "💡 Topic" : "📄 Post";
    return `Flagged ${noun}`;
  }

  // Fallback for any other reviewable type
  return type
    .replace("Reviewable", "")
    .replace(/([A-Z])/g, " $1")
    .trim();
}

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
      max = max || 250;
      const text = (raw || "")
        .replace(/>[^\n]*\n/g, " ")
        .replace(/[#*_~`\[\]()>-]/g, " ")
        .replace(/:[a-z_]+:/g, "")
        .replace(/\s+/g, " ")
        .trim();
      return text.length > max ? text.slice(0, max).trim() + "…" : text;
    }

    async function fetchAll(id) {
      if (cache.has(id)) return cache.get(id);

      const item = (await ajax(`/review/${id}.json`)).reviewable;
      if (!item) return null;
      console.log("[review-hover] item:", JSON.stringify(item, null, 2));

      let topic = "";
      let postAuthor = "";
      let flagger = "";
      let flagReason = "";
      let postNumber = null;
      let targetUsername = "";

      const isUserType = item.target_type === "User";

      if (isUserType) {
        // For user reviewables, target_id is the user being reviewed
        targetUsername = await fetchUser(item.target_id);
        flagger = await fetchUser(item.created_by_id);
      } else {
        // Post/topic reviewables
        if (item.topic_id) {
          topic = await fetchTopic(item.topic_id);
        }
        postAuthor = await fetchUser(item.target_created_by_id);
        flagger = await fetchUser(item.created_by_id);

        if (item.target_id) {
          try {
            const post = await ajax(`/posts/${item.target_id}.json`);
            postNumber = post.post_number;
            console.log("[review-hover] post_number:", postNumber);
            console.log("[review-hover] actions:", JSON.stringify(post.actions_summary, null, 2));
            const actedFlags = (post.actions_summary || []).filter(a => a.acted && FLAG_REASONS[a.id]);
            if (actedFlags.length) {
              flagReason = actedFlags.map(a => FLAG_REASONS[a.id]).join(", ");
            }
          } catch (err) {
            console.log("[review-hover] post fetch failed:", err);
          }
        }
      }

      const data = {
        item,
        topic,
        postAuthor,
        flagger,
        flagReason,
        postNumber,
        targetUsername,
        isUserType,
      };
      cache.set(id, data);
      return data;
    }

    async function fetchTopic(topicId) {
      if (!topicId) return "";
      try {
        const r = await ajax(`/t/${topicId}.json`);
        return r.title || "";
      } catch {
        return "";
      }
    }

    async function fetchUser(userId) {
      if (!userId) return "";
      try {
        const r = await ajax(`/users/by-id/${userId}.json`);
        return r.user?.username || "";
      } catch {
        return "";
      }
    }

    function render(data, rect) {
      const { item, topic, postAuthor, flagger, flagReason, postNumber, targetUsername, isUserType } = data;
      const tt = ensureTooltip();

      const label = getLabel(item, postNumber);
      const status = STATUS_MAP[item.status] || String(item.status ?? "");
      const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";
      const rawExcerpt = isUserType ? "" : excerpt(item.raw);

      // "Post by" line differs depending on target type
      const peopleRow = isUserType ? (targetUsername ? `<span class="rhc-row"><strong>User:</strong> ${esc(targetUsername)}</span>` : "") : `${postAuthor ? `<span class="rhc-row"><strong>Post:</strong> ${esc(postAuthor)}</span>` : ""}`;

      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">${esc(label)}</span>
          <span class="rhc-id">#${item.id}</span>
        </div>
        ${topic ? `<div class="rhc-title">${esc(topic)}</div>` : ""}
        ${flagReason ? `<div class="rhc-reason">Flagged as: <span class="rhc-type">${esc(flagReason)}</span></div>` : ""}
        <div class="rhc-people">
          ${peopleRow}
          ${flagger ? `<span class="rhc-row"><strong>Flagged by:</strong> ${esc(flagger)}</span>` : ""}
        </div>
        ${rawExcerpt ? `<div class="rhc-excerpt">${esc(rawExcerpt)}</div>` : ""}
        <div class="rhc-meta">
          <span>${esc(date)}</span>
          <span class="rhc-type">${esc(status)}</span>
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
          const data = await fetchAll(id);
          if (data) render(data, rect);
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
