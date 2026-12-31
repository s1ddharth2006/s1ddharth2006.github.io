/* Smooth layer: scrolling, headings, navigation and the Model Lab signal. No libraries. */
(function () {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const on = () => root.classList.contains("smooth");

    /* ---- Scrolling ---- */
    const SETTLE = 105; // ms; larger glides for longer
    const NAV_GAP = 36; // same as scroll-padding-top
    const limit = () => root.scrollHeight - window.innerHeight;
    const clamp = (y) => Math.max(0, Math.min(limit(), y));
    let pos = window.scrollY;
    let target = pos;
    let frame = 0;
    let last = 0;
    let glide = null;
    let fade = null;

    function stop() {
        cancelAnimationFrame(frame);
        frame = 0;
        glide = null;
        if (fade) fade.cancel();
        fade = null;
    }

    function step(now) {
        // Someone else moved the page (scrollbar, keyboard, find in page): let them.
        if (Math.abs(window.scrollY - pos) > 3) return stop();
        // A frame's timestamp can be slightly older than the event that started the scroll.
        const dt = Math.max(0, Math.min(now - last, 50));
        last = now;
        let done;
        if (glide) {
            const t = Math.max(0, Math.min(1, (now - glide.start) / glide.time));
            const eased = 1 - (1 - t ** 1.6) ** 3.2; // Moves at once, then settles gently
            pos = glide.from + (target - glide.from) * eased;
            done = t === 1;
        } else {
            pos += (target - pos) * (1 - Math.exp(-dt / SETTLE));
            done = Math.abs(target - pos) < 0.4;
        }
        if (done) pos = target;
        window.scrollTo({ top: pos, behavior: "instant" });
        if (!done) {
            frame = requestAnimationFrame(step);
            return;
        }
        const after = glide && glide.after;
        stop();
        if (after) after();
    }

    function run() {
        if (frame) return;
        last = performance.now();
        frame = requestAnimationFrame(step);
    }

    /* A long trip would have to draw every section it flies past, which stutters. So fade out,
       move while nothing shows, and slide in at the other end. Both fades run off the main thread. */
    const main = document.getElementById("main");
    async function leap(after) {
        const way = Math.sign(target - pos);
        const play = (frames, options) => {
            fade = main.animate(frames, { fill: "both", ...options });
            return fade.finished;
        };
        try {
            await play(
                [{ opacity: 1 }, { opacity: 0, transform: `translateY(${way * -20}px)` }],
                { duration: 140, easing: "ease-in" },
            );
            const out = fade;
            window.scrollTo({ top: target, behavior: "instant" });
            pos = target;
            after();
            // Let the new section draw while it is still invisible.
            await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
            if (fade !== out) return;
            const arrival = play(
                [{ opacity: 0, transform: `translateY(${way * 36}px)` }, { opacity: 1, transform: "none" }],
                { duration: 520, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
            );
            out.cancel();
            await arrival;
            stop();
        } catch (e) {
            /* Interrupted by the reader: stop() has already put the page back. */
        }
    }

    /* Only a notched mouse wheel needs help. Trackpads start gently and are already smooth. */
    let lastWheel = 0;
    let isWheel = false;
    window.addEventListener(
        "wheel",
        (event) => {
            const fresh = event.timeStamp - lastWheel > 180;
            lastWheel = event.timeStamp;
            if (fresh) isWheel = event.deltaMode === 1 || Math.abs(event.deltaY) >= 50;
            if (
                !on() ||
                !isWheel ||
                event.defaultPrevented ||
                event.ctrlKey ||
                event.shiftKey ||
                Math.abs(event.deltaX) > Math.abs(event.deltaY) ||
                document.querySelector("dialog[open]")
            ) {
                if (frame || fade) stop();
                return;
            }
            event.preventDefault();
            if (glide || fade) stop();
            if (!frame) target = pos = window.scrollY;
            target = clamp(target + event.deltaY * (event.deltaMode === 1 ? 33 : 1));
            run();
        },
        { passive: false },
    );
    ["touchstart", "pointerdown", "keydown"].forEach((type) =>
        window.addEventListener(type, () => (frame || fade) && stop(), { passive: true }),
    );

    /* In-page links ease away, travel and settle. */
    document.addEventListener("click", (event) => {
        const link = event.target.closest('a[href^="#"]:not(.skip-link)');
        if (!link || !on() || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const id = link.hash.slice(1);
        const section = id ? document.getElementById(id) : document.body;
        if (!section) return;
        event.preventDefault();
        stop();
        pos = window.scrollY;
        target = id ? clamp(pos + section.getBoundingClientRect().top - NAV_GAP) : 0;
        const distance = Math.abs(target - pos);
        const after = () => {
            if (!id) return;
            section.tabIndex = -1;
            section.focus({ preventScroll: true });
        };
        try {
            history.pushState(null, "", id ? `#${id}` : location.pathname + location.search);
        } catch (e) {
            /* Some embedded frames refuse this; scrolling still works. */
        }
        if (distance > window.innerHeight * 1.5) return leap(after);
        glide = { from: pos, start: performance.now(), time: 420 + distance * 0.25, after };
        run();
    });

    /* ---- Headings, split into words. The text itself is unchanged. ---- */
    // A note's headings stand alone, so each one reveals itself (site.js runs next and watches them).
    document.querySelectorAll(".article > h1, .article-body h2").forEach((heading) => heading.classList.add("reveal"));
    const headings =
        ".hero h1, .section-heading h2, .contact-card h2, .blog-hero h1, .featured-card h2, " +
        ".section-top h2, .newsletter-card h2, .article > h1, .article-body h2";
    document.querySelectorAll(headings).forEach((heading) => {
        let index = 0;
        const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
        const texts = [];
        while (walker.nextNode()) texts.push(walker.currentNode);
        texts.forEach((text) => {
            const parts = document.createDocumentFragment();
            text.data.split(/(\s+)/).forEach((part) => {
                if (!part.trim()) return parts.append(part);
                const outer = document.createElement("span");
                const inner = document.createElement("span");
                outer.className = "w";
                outer.style.setProperty("--i", index++);
                inner.textContent = part;
                outer.append(inner);
                parts.append(outer);
            });
            text.replaceWith(parts);
        });
        heading.classList.add("split");
    });

    /* Once a block has arrived, drop its entrance delay so hovering feels immediate. */
    document.querySelectorAll(".reveal").forEach((item) => {
        item.addEventListener("transitionend", (event) => {
            if (event.target === item && event.propertyName === "transform" && item.classList.contains("visible")) {
                item.classList.add("settled");
            }
        });
    });

    /* ---- Cursor light on project cards ---- */
    document.querySelectorAll(".project-card").forEach((card) => {
        let queued = false;
        let x = 0;
        let y = 0;
        card.addEventListener("pointermove", (event) => {
            x = event.clientX;
            y = event.clientY;
            if (queued) return;
            queued = true;
            requestAnimationFrame(() => {
                queued = false;
                const box = card.getBoundingClientRect();
                card.style.setProperty("--mx", `${x - box.left}px`);
                card.style.setProperty("--my", `${y - box.top}px`);
            });
        });
    });

    /* ---- Navigation highlight ---- */
    const list = document.getElementById("navLinks");
    const pill = document.createElement("li");
    pill.className = "nav-pill";
    pill.setAttribute("aria-hidden", "true");
    list.append(pill);
    let hovered = null;
    function movePill() {
        const link = hovered || list.querySelector("a.active");
        pill.style.opacity = link ? 1 : 0;
        if (!link) return;
        pill.style.width = `${link.offsetWidth}px`;
        pill.style.transform = `translateX(${link.parentElement.offsetLeft}px)`;
    }
    list.addEventListener("pointerover", (event) => {
        hovered = event.target.closest("a") || hovered;
        movePill();
    });
    list.addEventListener("pointerleave", () => {
        hovered = null;
        movePill();
    });
    new MutationObserver(movePill).observe(list, { subtree: true, attributeFilter: ["class"] });
    window.addEventListener("resize", movePill);
    movePill(); // On the blog the active link never changes, so place it now and again once fonts settle
    if (document.fonts) document.fonts.ready.then(movePill);

    /* ---- Model Lab signal ---- */
    const lab = document.querySelector(".signal-window");
    if (lab) {
        lab.querySelectorAll("path").forEach((path, i) => {
            const pulse = path.cloneNode();
            ["stroke", "stroke-width", "stroke-dasharray", "opacity"].forEach((name) => pulse.removeAttribute(name));
            pulse.setAttribute("pathLength", "100");
            pulse.setAttribute("class", i ? "pulse two" : "pulse");
            path.after(pulse);
        });
        new IntersectionObserver(([entry]) => lab.classList.toggle("live", entry.isIntersecting)).observe(lab);
    }
})();
