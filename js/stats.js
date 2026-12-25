/*
 * Keeps every [data-stat] element and [data-heatmap] grid in sync with live data.
 * Each tracker applies three sources in order, so the page is never empty:
 *   1. data/*-data.js  - bundled snapshot, works offline and over file://
 *   2. data/*.json     - snapshot refreshed daily by GitHub Actions
 *   3. a public API    - live numbers at the moment of the visit
 */
(function () {
    const base = new URL("../", document.currentScript.src);

    function setStat(name, value) {
        document.querySelectorAll(`[data-stat="${name}"]`).forEach((node) => {
            node.textContent = value;
        });
    }

    async function fetchJson(url) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(url, { signal: controller.signal, cache: "no-cache" });
            return res.ok ? await res.json() : null;
        } catch (e) {
            return null; // Offline, blocked or timed out: keep what is already shown.
        } finally {
            clearTimeout(timer);
        }
    }

    function heatmapFor(name, noun) {
        const root = document.querySelector(`[data-heatmap="${name}"]`);
        return root ? window.Heatmap.create(root, noun) : null;
    }

    function track(name, noun, { bundled, file, live, normalize, apply }) {
        const heatmap = heatmapFor(name, noun);
        let shown = null;

        function update(raw) {
            const data = raw && normalize(raw, shown);
            if (!data) return;
            shown = data;
            const stats = heatmap ? heatmap.render(data.days) : window.Heatmap.summarize(data.days);
            apply(data, stats);
        }

        update(bundled);
        (async () => {
            update(await fetchJson(new URL(file, base)));
            update(await fetchJson(live));
        })();
    }

    const { plural } = window.Heatmap;
    const year = new Date().getFullYear();

    track("github", "contribution", {
        bundled: window.GITHUB_STATIC_DATA,
        file: "data/github.json",
        // Whole calendar years, because "y=last" stops at the UTC date and misses the morning in India.
        live: `https://github-contributions-api.jogruber.de/v4/s1ddharth2006?y=${year - 1}&y=${year}`,
        normalize(raw) {
            if (!Array.isArray(raw.contributions) || !raw.contributions.length) return null;
            const days = {};
            raw.contributions.forEach(({ date, count, level }) => {
                days[date] = { count, level };
            });
            return { days };
        },
        apply(data, stats) {
            setStat("gh-total", stats.total);
            setStat("gh-active", stats.activeDays);
            setStat("gh-streak", stats.longestStreak);
            setStat("gh-best", stats.bestDay);
            setStat("gh-active-label", plural(stats.activeDays, "active day"));
            setStat("gh-total-label", plural(stats.total, "contribution"));
        },
    });

    track("leetcode", "submission", {
        bundled: window.LEETCODE_STATIC_DATA,
        file: "data/leetcode.json",
        live: "https://leetcode-api-faisalshohag.vercel.app/Programmer_Sid",
        normalize(raw, shown) {
            // Solved counts only ever go up, so a lower number is a stale cache.
            if (!raw.totalSolved || (shown && raw.totalSolved < shown.totalSolved)) return null;
            const calendar =
                typeof raw.submissionCalendar === "string"
                    ? JSON.parse(raw.submissionCalendar)
                    : raw.submissionCalendar || {};
            const days = {};
            Object.entries(calendar).forEach(([seconds, count]) => {
                const ymd = new Date(seconds * 1000).toISOString().slice(0, 10);
                days[ymd] = { count: (days[ymd] ? days[ymd].count : 0) + count };
            });
            return { ...raw, days };
        },
        apply(data, stats) {
            setStat("lc-total", data.totalSolved);
            setStat("lc-active", stats.activeDays);
            setStat("lc-submissions", stats.total);
            setStat("lc-streak", stats.longestStreak);
            setStat("lc-active-label", plural(stats.activeDays, "active day"));
            setStat("lc-submissions-label", plural(stats.total, "submission"));
            ["easy", "medium", "hard"].forEach((level) => {
                const solved = data[`${level}Solved`];
                setStat(`lc-${level}`, solved);
                const bar = document.querySelector(`[data-bar="lc-${level}"]`);
                if (bar) bar.style.width = `${(solved / data.totalSolved) * 100}%`;
            });
        },
    });
})();
