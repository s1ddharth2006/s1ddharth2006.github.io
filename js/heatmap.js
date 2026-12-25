/* Contribution heatmap shared by the GitHub and LeetCode trackers. */
(function () {
    const WEEKS = 53;
    const DAY_MS = 86400000;
    const toYmd = (date) => date.toISOString().slice(0, 10);

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function plural(count, noun) {
        return `${count} ${noun}${count === 1 ? "" : "s"}`;
    }

    function levelFor(count) {
        if (count >= 15) return 4;
        if (count >= 7) return 3;
        if (count >= 3) return 2;
        return count >= 1 ? 1 : 0;
    }

    /* Today on the visitor's own calendar, as a UTC midnight so day arithmetic stays exact. */
    function todayUtc() {
        const now = new Date();
        return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    }

    /* The grid covers 53 Sunday-to-Saturday weeks, ending with the current one. */
    function windowStart() {
        const today = todayUtc();
        return today - (new Date(today).getUTCDay() + (WEEKS - 1) * 7) * DAY_MS;
    }

    /* days: { "YYYY-MM-DD": { count, level? } } */
    function summarize(days) {
        const start = windowStart();
        const stats = { total: 0, activeDays: 0, longestStreak: 0, bestDay: 0 };
        let streak = 0;
        for (let i = 0; i < WEEKS * 7; i++) {
            const day = days[toYmd(new Date(start + i * DAY_MS))];
            const count = day ? day.count : 0;
            streak = count > 0 ? streak + 1 : 0;
            stats.total += count;
            stats.activeDays += count > 0 ? 1 : 0;
            stats.longestStreak = Math.max(stats.longestStreak, streak);
            stats.bestDay = Math.max(stats.bestDay, count);
        }
        return stats;
    }

    let tooltip;
    function hideTooltip() {
        if (tooltip) tooltip.classList.remove("visible");
    }
    function showTooltip(dot) {
        if (!tooltip) {
            tooltip = el("div", "hm-tooltip");
            document.body.appendChild(tooltip);
        }
        tooltip.textContent = dot.dataset.tip;
        const rect = dot.getBoundingClientRect();
        const half = tooltip.offsetWidth / 2 + 8;
        const center = rect.left + rect.width / 2;
        const maxLeft = document.documentElement.clientWidth - half;
        tooltip.style.left = `${Math.max(half, Math.min(maxLeft, center))}px`;
        tooltip.style.top = `${rect.top - 6}px`;
        tooltip.classList.add("visible");
    }

    /* Builds the scrollable heatmap inside root once; call render() for each data update. */
    function createHeatmap(root, noun) {
        const scroller = el("div", "hm-container");
        const inner = el("div", "hm-inner");
        const months = el("div", "hm-months");
        const grid = el("div", "hm-grid");
        months.setAttribute("aria-hidden", "true");
        grid.setAttribute("role", "img");
        inner.append(months, grid);
        scroller.append(inner);

        const legend = el("div", "hm-legend");
        legend.setAttribute("aria-hidden", "true");
        legend.append("Less");
        for (let level = 0; level <= 4; level++) legend.append(el("i", `hm-dot level-${level}`));
        legend.append("More");

        const bar = el("div", "hm-scroll-bar-wrap");
        const left = el("button", "hm-arrow-btn", "◀");
        const track = el("div", "hm-scroll-track");
        const thumb = el("div", "hm-scroll-thumb");
        const right = el("button", "hm-arrow-btn", "▶");
        left.type = right.type = "button";
        left.setAttribute("aria-label", "Scroll to earlier activity");
        right.setAttribute("aria-label", "Scroll to recent activity");
        track.append(thumb);
        bar.append(left, track, right);
        root.replaceChildren(scroller, bar, legend);

        const maxScroll = () => scroller.scrollWidth - scroller.clientWidth;

        function updateThumb() {
            const max = maxScroll();
            bar.hidden = max <= 2;
            if (bar.hidden) return;
            const width = Math.max(20, (scroller.clientWidth / scroller.scrollWidth) * 100);
            thumb.style.width = `${width}%`;
            thumb.style.left = `${(scroller.scrollLeft / max) * (100 - width)}%`;
        }

        scroller.addEventListener("scroll", () => {
            hideTooltip();
            updateThumb();
        });
        window.addEventListener("resize", updateThumb);
        window.addEventListener("scroll", hideTooltip, { passive: true });

        left.addEventListener("click", () => scroller.scrollBy({ left: -160, behavior: "smooth" }));
        right.addEventListener("click", () => scroller.scrollBy({ left: 160, behavior: "smooth" }));
        track.addEventListener("click", (event) => {
            if (event.target === thumb) return;
            const rect = track.getBoundingClientRect();
            const ratio = (event.clientX - rect.left) / rect.width;
            scroller.scrollTo({ left: ratio * maxScroll(), behavior: "smooth" });
        });

        /* Mouse dragging; touch devices already scroll the container natively. */
        let drag = null;
        function startDrag(event, pxToScroll) {
            if (event.button !== 0) return;
            event.preventDefault();
            hideTooltip();
            drag = { x: event.clientX, from: scroller.scrollLeft, pxToScroll };
        }
        scroller.addEventListener("mousedown", (event) => startDrag(event, -1));
        thumb.addEventListener("mousedown", (event) => {
            const travel = track.clientWidth - thumb.offsetWidth;
            startDrag(event, travel > 0 ? maxScroll() / travel : 0);
        });
        window.addEventListener("mousemove", (event) => {
            if (drag) scroller.scrollLeft = drag.from + (event.clientX - drag.x) * drag.pxToScroll;
        });
        window.addEventListener("mouseup", () => {
            drag = null;
        });

        const onDot = (event) => {
            const dot = event.target.closest("[data-tip]");
            if (dot && !drag) showTooltip(dot);
            else hideTooltip();
        };
        grid.addEventListener("mouseover", onDot);
        grid.addEventListener("click", onDot);
        grid.addEventListener("mouseleave", hideTooltip);

        let positioned = false;

        function render(days) {
            const start = windowStart();
            const today = toYmd(new Date(todayUtc()));
            const dots = document.createDocumentFragment();
            const monthStarts = [{ week: 0, date: new Date(start) }];

            for (let i = 0; i < WEEKS * 7; i++) {
                const date = new Date(start + i * DAY_MS);
                const ymd = toYmd(date);
                const day = days[ymd] || { count: 0 };
                if (date.getUTCDate() === 1) monthStarts.push({ week: Math.floor(i / 7), date });

                if (ymd > today && !day.count) {
                    dots.append(el("div", "hm-dot future"));
                    continue;
                }
                const level = day.level === undefined ? levelFor(day.count) : day.level;
                const dot = el("div", `hm-dot level-${level}`);
                const label = date.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                    timeZone: "UTC",
                });
                dot.dataset.tip = `${plural(day.count, noun)} on ${label}`;
                dots.append(dot);
            }
            grid.replaceChildren(dots);

            /* Skip labels that would collide with the next one or the right edge. */
            months.replaceChildren(
                ...monthStarts
                    .filter(({ week }, i) => {
                        const next = monthStarts[i + 1];
                        return week <= WEEKS - 2 && (!next || next.week - week >= 3);
                    })
                    .map(({ week, date }) => {
                        const name = date.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
                        const label = el("span", "", name);
                        label.style.gridColumn = `${week + 1} / span 2`;
                        return label;
                    }),
            );

            const stats = summarize(days);
            grid.setAttribute(
                "aria-label",
                `${plural(stats.total, noun)} across ${plural(stats.activeDays, "active day")} in the past year`,
            );

            /* Start at the most recent week, but never yank the user back on a data refresh. */
            if (!positioned) {
                scroller.scrollLeft = scroller.scrollWidth;
                positioned = true;
            }
            updateThumb();
            return stats;
        }

        return { render };
    }

    window.Heatmap = { create: createHeatmap, summarize, plural, levelFor };
})();
