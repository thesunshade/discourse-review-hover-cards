# Review Hover Cards — Project Context

## What it does

Discourse theme component. When a staff member hovers over a `/review/{id}` link in a post or chat, a popup card appears showing the review item details (type, topic title, flag reason, post author, flagger, content excerpt, status).

## Current status

**Working:**

- Hover card appears, is positioned, and is styled
- Review type, item ID, date, status show correctly
- Topic title (fetched from `/t/{topic_id}.json`)
- Content excerpt (from `item.raw` on the reviewable response)
- Flag reason for "Off-Topic" (3) and "Inappropriate" (4)

**Not working / to debug:**

- Usernames (post author + flagger) are not showing. The `/users/by-id/{id}.json` endpoint was tried — needs verification that it works on their instance, or the response shape differs.
- Flag reasons "Spam" (8) and "Something else" (9) are not displaying. Console log of `actions_summary` was requested but not yet provided.
- The `actions_summary` approach only shows flags acted by the **current user**. It won't show what reason a _different_ user flagged with. This is a fundamental limitation of the available JSON endpoints — there is no `/reviewable_scores/{id}.json` endpoint.

## File structure

```
discourse-review-hover-cards/
├── about.json
├── settings.yml
├── common/
│   └── common.scss
└── javascripts/
    └── discourse/
        └── initializers/
            └── review-hover-cards.js
```

**Important:** SCSS goes in `common/common.scss`, NOT `assets/stylesheets/`. The `assets/` folder is for images/fonts only.

## Files

### about.json

```json
{
  "name": "Review Hover Cards",
  "component": true,
  "about_url": null,
  "license_url": null,
  "theme_version": "0.1.0",
  "color_schemes": {}
}
```

### settings.yml

```yaml
hover_delay_ms:
  default: 300
  description: "Delay in ms before showing the hover card"

max_excerpt_length:
  default: 300
  description: "Max characters of the flagged content to show in the preview"
```

### common/common.scss

```scss
.review-hover-card {
  position: fixed;
  z-index: 9999;
  max-width: 380px;
  padding: 12px 14px;
  background: var(--secondary);
  border: 1px solid var(--primary-low);
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  font-size: var(--font-down-1);
  line-height: 1.4;
  color: var(--primary);
  pointer-events: none;
}

.review-hover-card .rhc-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.review-hover-card .rhc-type {
  font-weight: 600;
  font-size: var(--font-down-2);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  color: var(--danger);
}

.review-hover-card .rhc-id {
  font-size: var(--font-down-2);
  color: var(--primary-medium);
}

.review-hover-card .rhc-title {
  font-weight: 500;
  margin-bottom: 4px;
}

.review-hover-card .rhc-reason {
  color: var(--primary-high);
  margin-bottom: 4px;
}

.review-hover-card .rhc-people {
  margin-bottom: 4px;
}

.review-hover-card .rhc-row {
  color: var(--primary-high);
  font-size: var(--font-down-2);
}

.review-hover-card .rhc-excerpt {
  margin-top: 6px;
  padding: 6px 8px;
  background: var(--primary-very-low);
  border-left: 3px solid var(--primary-low);
  border-radius: 0 4px 4px 0;
  font-size: var(--font-down-2);
  color: var(--primary-high);
  max-height: 6rem;
  overflow: hidden;
}

.review-hover-card .rhc-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 6px;
  color: var(--primary-medium);
  font-size: var(--font-down-2);
}
```

### javascripts/discourse/initializers/review-hover-cards.js

```javascript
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

      const [topic, postAuthor, flagger] = await Promise.all([fetchTopic(item.topic_id), fetchUser(item.target_created_by_id), fetchUser(item.created_by_id)]);

      let flagReason = "";
      if (item.target_id) {
        try {
          const post = await ajax(`/posts/${item.target_id}.json`);
          console.log("[review-hover] actions:", JSON.stringify(post.actions_summary, null, 2));
          const actedFlags = (post.actions_summary || []).filter(a => a.acted && FLAG_REASONS[a.id]);
          if (actedFlags.length) {
            flagReason = actedFlags.map(a => FLAG_REASONS[a.id]).join(", ");
          }
        } catch {
          // non-critical
        }
      }

      const data = { item, topic, postAuthor, flagger, flagReason };
      cache.set(id, data);
      return data;
    }

    async function fetchTopic(topicId) {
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
      const { item, topic, postAuthor, flagger, flagReason } = data;
      const tt = ensureTooltip();

      const type = (item.type || "Review")
        .replace("Reviewable", "")
        .replace(/([A-Z])/g, " $1")
        .trim();

      const status = STATUS_MAP[item.status] || String(item.status ?? "");
      const date = item.created_at ? new Date(item.created_at).toLocaleDateString() : "";
      const rawExcerpt = excerpt(item.raw);

      tt.innerHTML = `
        <div class="rhc-header">
          <span class="rhc-type">${esc(type)}</span>
          <span class="rhc-id">#${item.id}</span>
        </div>
        ${topic ? `<div class="rhc-title">${esc(topic)}</div>` : ""}
        ${flagReason ? `<div class="rhc-reason">Flagged as: ${esc(flagReason)}</div>` : ""}
        <div class="rhc-people">
          ${postAuthor ? `<span class="rhc-row"><strong>Post:</strong> ${esc(postAuthor)}</span>` : ""}
          ${flagger ? `<span class="rhc-row"><strong>Flagged by:</strong> ${esc(flagger)}</span>` : ""}
        </div>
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
```

## API response shape

From `/review/{id}.json` (for `ReviewableFlaggedPost`):

```json
{
  "id": 11,
  "type": "ReviewableFlaggedPost",
  "topic_id": 221,
  "topic_url": "https://...",
  "target_type": "Post",
  "target_id": 1120,
  "target_url": "/t/slug/221/3",
  "target_created_by_id": 5,
  "created_by_id": 354,
  "created_at": "2026-12-10T02:42:14.910Z",
  "raw": "post markdown content...",
  "cooked": "post HTML content...",
  "score": 6,
  "status": 0,
  "created_from_flag": true,
  "reviewable_score_ids": [13],
  "category_id": 6,
  "post_id": 1120
}
```

Key observations:

- `target_created_by_id` = post author
- `created_by_id` = the user who flagged
- `raw` = the flagged post's content in markdown
- `reviewable_score_ids` exists but no `/reviewable_scores/{id}.json` endpoint
- Topic title is **not** in the response, requires fetching `/t/{topic_id}.json`
- Flag reason is **not** in the response

From `/posts/{id}.json` — `actions_summary` looks like:

```json
[
  { "id": 2, "can_act": true },
  { "id": 3, "count": 1, "acted": true }
]
```

- `acted: true` = the current user used this flag
- `id` maps to flag type (3=off_topic, 4=inappropriate, 8=spam, 9=other)
- No `reason_text` field visible for "something else" yet (needs debugging)

## Debugging next steps

1. **Usernames not showing** — verify `/users/by-id/{id}.json` returns data. Try it directly in the browser. It may need to be a different endpoint, or the response may be nested differently.

2. **Spam / Something Else not showing** — hover over a spam-flagged and something-else item, check the `[review-hover] actions:` console output. The `actions_summary` may show a different structure (or the flag ID may differ). For "something else", there may be a `reason` field alongside `id`.

3. **Fundamental limitation** — `actions_summary` only shows flags the _current user_ acted with. A mod hovering over an item flagged by someone else will see no reason. No known workaround via JSON endpoints.

## Decisions made

- User rejected HTML scraping of the review page
- `about.json` needs `"component": true` or it installs as a theme
- SCSS must be in `common/common.scss` not `assets/stylesheets/`
- `import { ajax } from "discourse/lib/ajax"` works fine in theme components
- `import { withPluginApi }` and container/service injection caused issues and were removed
- `document.addEventListener("mouseover")` (bubbling) works, `mouseenter` (non-bubbling) did not

## Instance details

- Staging site: `staging-discourse.suttacentral.net`
- Installed via GitHub repo, component activated on all themes
- Windows 11, PowerShell, git-managed repo
- User is admin, not a developer — needs full file contents, not partial patches
