;(() => {
    // Spatial gamepad navigation for Discord inside the Steam client.
    // The D-pad moves a clearly visible highlight to the nearest element in
    // that direction (like the Steam UI), A activates it.

    const CANDIDATES = [
        "a[href]",
        "button",
        "input",
        "textarea",
        "[role='button']",
        "[role='link']",
        "[role='treeitem']",
        "[role='tab']",
        "[role='menuitem']",
        "[role='menuitemradio']",
        "[role='menuitemcheckbox']",
        "[role='option']",
        "[role='switch']",
        "[role='checkbox']",
        "[role='radio']",
        "[role='textbox']",
        "[data-list-item-id]",
        "li[id^='chat-messages-']",
        "[tabindex]:not([tabindex='-1'])",
    ].join(",");

    // Layers that should trap navigation while open (topmost wins).
    const LAYERS = "[role='dialog'], [role='menu'], [role='listbox'], [class*='popout'], [class*='layer_'] [class*='focusLock']";

    let current = null;
    let highlight = null;

    function ensureHighlight() {
        if (highlight && highlight.isConnected) return highlight;
        highlight = document.createElement("div");
        highlight.id = "deckcord-gamepad-highlight";
        Object.assign(highlight.style, {
            position: "fixed",
            pointerEvents: "none",
            zIndex: "2147483647",
            border: "3px solid #ffffff",
            borderRadius: "8px",
            boxShadow: "0 0 0 3px #5865f2, 0 0 18px 4px rgba(88, 101, 242, 0.85)",
            transition: "top 80ms ease-out, left 80ms ease-out, width 80ms ease-out, height 80ms ease-out",
            display: "none",
        });
        document.body.appendChild(highlight);
        return highlight;
    }

    function isVisible(el) {
        const r = el.getBoundingClientRect();
        if (r.width < 4 || r.height < 4) return false;
        if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return false;
        if (el.closest("[aria-hidden='true']")) return false;
        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") return false;
        if (el.disabled || el.getAttribute("aria-disabled") === "true") return false;
        return true;
    }

    function scope() {
        const layers = [...document.querySelectorAll(LAYERS)].filter(isVisible);
        return layers.length ? layers[layers.length - 1] : document;
    }

    function candidates() {
        const root = scope();
        const all = [...root.querySelectorAll(CANDIDATES)].filter(isVisible);
        // Prefer the outermost interactive element: drop elements nested in
        // another candidate of (almost) the same size, e.g. an icon in a button.
        return all.filter(el => {
            const parent = el.parentElement && el.parentElement.closest(CANDIDATES);
            if (!parent || !all.includes(parent)) return true;
            const a = el.getBoundingClientRect(), b = parent.getBoundingClientRect();
            return a.width * a.height < 0.6 * b.width * b.height;
        });
    }

    function center(r) {
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }

    function draw() {
        const h = ensureHighlight();
        if (!current || !current.isConnected || !isVisible(current)) {
            h.style.display = "none";
            return;
        }
        const r = current.getBoundingClientRect();
        Object.assign(h.style, {
            display: "block",
            top: `${r.top - 3}px`,
            left: `${r.left - 3}px`,
            width: `${r.width + 6}px`,
            height: `${r.height + 6}px`,
        });
    }

    function select(el) {
        current = el;
        if (!el) return draw();
        el.scrollIntoView({ block: "nearest", inline: "nearest" });
        try { el.focus({ preventScroll: true }); } catch (_) { }
        draw();
    }

    function pickStart(list) {
        // Start with the message box if it is there, else what is closest to
        // the middle of the screen.
        const box = list.find(el => el.getAttribute("role") === "textbox");
        if (box) return box;
        const mid = { x: innerWidth / 2, y: innerHeight / 2 };
        let best = null, bestDist = Infinity;
        for (const el of list) {
            const c = center(el.getBoundingClientRect());
            const d = Math.hypot(c.x - mid.x, c.y - mid.y);
            if (d < bestDist) { best = el; bestDist = d; }
        }
        return best;
    }

    function move(dir) {
        const list = candidates();
        if (!list.length) return;

        if (!current || !current.isConnected || !list.includes(current)) {
            select(pickStart(list));
            return;
        }

        const from = current.getBoundingClientRect();
        const fc = center(from);
        let best = null, bestScore = Infinity;

        for (const el of list) {
            if (el === current || el.contains(current) || current.contains(el)) continue;
            const r = el.getBoundingClientRect();
            const c = center(r);
            let primary, ortho, overlap;

            if (dir === "up" || dir === "down") {
                primary = dir === "up" ? from.top - r.bottom : r.top - from.bottom;
                if ((dir === "up" ? fc.y - c.y : c.y - fc.y) <= 1) continue;
                overlap = Math.min(from.right, r.right) - Math.max(from.left, r.left);
                ortho = overlap > 0 ? 0 : Math.abs(c.x - fc.x);
            } else {
                primary = dir === "left" ? from.left - r.right : r.left - from.right;
                if ((dir === "left" ? fc.x - c.x : c.x - fc.x) <= 1) continue;
                overlap = Math.min(from.bottom, r.bottom) - Math.max(from.top, r.top);
                ortho = overlap > 0 ? 0 : Math.abs(c.y - fc.y);
            }

            const score = Math.max(primary, 0) + 3 * ortho;
            if (score < bestScore) { best = el; bestScore = score; }
        }

        if (best) {
            select(best);
        } else if (dir === "up" || dir === "down") {
            // nothing further in view: scroll the surrounding list and retry
            const scroller = scrollParent(current);
            if (scroller) {
                scroller.scrollBy({ top: dir === "up" ? -200 : 200 });
                requestAnimationFrame(draw);
            }
        }
    }

    function scrollParent(el) {
        for (let p = el && el.parentElement; p; p = p.parentElement) {
            const s = getComputedStyle(p);
            if (/(auto|scroll)/.test(s.overflowY) && p.scrollHeight > p.clientHeight) return p;
        }
        return null;
    }

    function isTextInput(el) {
        return el.getAttribute("role") === "textbox" || el.tagName === "TEXTAREA" ||
            (el.tagName === "INPUT" && !["checkbox", "radio", "button", "submit"].includes(el.type));
    }

    function activate() {
        if (!current || !current.isConnected) {
            move("down");
            return;
        }
        if (isTextInput(current)) {
            current.focus();
            fetch("http://127.0.0.1:65123/openkb", { mode: "no-cors" });
            return;
        }
        current.click();
        // the click usually changes the page (popouts, new channel)
        setTimeout(() => {
            if (!current || !current.isConnected || !isVisible(current)) current = null;
            draw();
        }, 250);
    }

    // Touch or mouse input hides the highlight until the gamepad is used again.
    addEventListener("pointerdown", () => {
        current = null;
        draw();
    }, true);
    addEventListener("scroll", () => requestAnimationFrame(draw), true);
    addEventListener("resize", () => requestAnimationFrame(draw));

    window.DECKCORD_NAV = { move, activate, redraw: draw };
})();
