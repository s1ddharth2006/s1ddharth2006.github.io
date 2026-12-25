/* Navigation, page transitions and scroll reveals shared by every page. */
(function () {
    const menuButton = document.getElementById("menuButton");
    const navLinks = document.getElementById("navLinks");

    function setMenu(open) {
        navLinks.classList.toggle("open", open);
        menuButton.setAttribute("aria-expanded", String(open));
        menuButton.textContent = open ? "Close" : "Menu";
    }

    menuButton.addEventListener("click", () => setMenu(!navLinks.classList.contains("open")));
    navLinks.addEventListener("click", (event) => {
        if (event.target.closest("a")) setMenu(false);
    });
    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && navLinks.classList.contains("open")) {
            setMenu(false);
            menuButton.focus();
        }
    });
    document.addEventListener("click", (event) => {
        if (!event.target.closest(".nav")) setMenu(false);
    });

    document.getElementById("year").textContent = new Date().getFullYear();

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!reducedMotion) {
        document.addEventListener("click", (event) => {
            const link = event.target.closest("a[href]");
            if (
                !link ||
                event.defaultPrevented ||
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                link.target ||
                link.hasAttribute("download") ||
                link.origin !== location.origin ||
                link.protocol !== location.protocol ||
                link.pathname === location.pathname ||
                !/(\.html|\/)$/.test(link.pathname)
            ) {
                return;
            }
            event.preventDefault();
            sessionStorage.setItem("pageTransition", "true");
            document.body.classList.add("page-exit");
            window.setTimeout(() => {
                window.location.href = link.href;
            }, 340);
        });
    }

    /* Uncover the page after a transition, including when restored by the back button. */
    function uncover() {
        requestAnimationFrame(() => {
            document.body.classList.remove("page-exit");
            document.documentElement.classList.remove("page-entering");
        });
    }
    uncover();
    window.addEventListener("pageshow", uncover);

    const revealItems = document.querySelectorAll(".reveal");
    const observer = new IntersectionObserver(
        (entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add("visible");
                    observer.unobserve(entry.target);
                }
            });
        },
        { threshold: 0.08 },
    );
    revealItems.forEach((item) => observer.observe(item));

    /* Highlight the section being read in the navigation. */
    const sectionLinks = new Map();
    navLinks.querySelectorAll('a[href^="#"]').forEach((link) => {
        const section = document.getElementById(link.hash.slice(1));
        if (section) sectionLinks.set(section, link);
    });
    if (sectionLinks.size) {
        const spy = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    sectionLinks.get(entry.target).classList.toggle("active", entry.isIntersecting);
                });
            },
            { rootMargin: "-45% 0px -55% 0px" },
        );
        sectionLinks.forEach((link, section) => spy.observe(section));
    }
})();
