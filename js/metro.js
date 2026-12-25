// Metro motion library, shared by index.html and guides.html.
//
// Values come from Microsoft's own sources:
//   Windows Phone Toolkit: https://github.com/microsoftarchive/WindowsPhoneToolkit
//     (Transitions/Storyboards/Turnstile*.xaml, TurnstileFeatherEffect, TiltEffect,
//      SlideInEffect, HubTile, HubTileService)
//   WinJS: https://github.com/winjs/winjs (Animations.js: showPanel, hidePanel)
//
// Silverlight's PlaneProjection rotates the opposite way to CSS, so angles here have
// the opposite sign to the XAML. WinJS uses the same signs as this file.

const Metro = (() => {
    // ExponentialEase, Exponent=6, fitted to a bezier (max error 0.06%)
    const EASE_OUT = 'cubic-bezier(0.168, 0.999, 0.396, 0.984)';
    const EASE_IN = 'cubic-bezier(0.604, 0.016, 0.832, 0.001)';
    // WinJS panel curve
    const EASE_PANEL = 'cubic-bezier(0.1, 0.9, 0.2, 1)';
    // HubTile: CubicEase, EaseOut
    const EASE_TILE = 'cubic-bezier(0.215, 0.61, 0.355, 1)';

    // Turnstile*.xaml
    const IN_MS = 350;
    const OUT_MS = 250;
    const PANEL_MS = 550;
    const FLIP_MS = 850;
    // WinJS createPeekAnimation: how Windows 8 tiles swap faces
    const PEEK_MS = 2000;

    // PlaneProjection's camera sits 999px from a 480px wide phone screen. Scaling it
    // with the page keeps the same perspective on any window size.
    const CAMERA_RATIO = 999 / 480;

    const TURNS = {
        forwardIn: { from: 80, to: 0, delay: 40, entering: true },
        forwardOut: { from: 0, to: -50, delay: 50, entering: false },
        backwardIn: { from: -50, to: 0, delay: 50, entering: true },
        backwardOut: { from: 0, to: 80, delay: 40, entering: false }
    };

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const running = new Set();

    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

    function play(element, keyframes, options) {
        const animation = element.animate(keyframes, { fill: 'both', ...options });
        running.add(animation);
        return animation;
    }

    // Resolves when the animations end. The timer covers background tabs, where the
    // browser can hold back the finished event.
    function finished(animations, longest) {
        return Promise.race([
            Promise.all(animations.map(a => a.finished.catch(() => { }))),
            wait(longest + 100)
        ]);
    }

    function release(animations) {
        animations.forEach(animation => {
            animation.cancel();
            running.delete(animation);
        });
    }

    // Stops page motion and puts elements back in their resting state. With `scope`, only
    // that element and what is inside it.
    function cancel(scope) {
        release([...running].filter(animation => !scope || scope.contains(animation.effect.target)));
    }

    function inView(element) {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight &&
            rect.right > 0 && rect.left < window.innerWidth;
    }

    // Turnstile: elements swing around one shared axis, 40px outside the left edge of `page`
    // at the middle of the screen, so they turn as parts of one sheet (WinJS turnstile).
    // With several elements they go one after another (feathering). The phone waits
    // 40 or 50ms between items; `spread` caps the total because a desktop window shows far
    // more tiles than a phone. Leaving elements stay hidden until cancel() is called.
    // With `rows`, items at the same height go together, and `last` goes after all others.
    async function turnstile(mode, elements, page, spread = 250, { rows = false, last } = {}) {
        const items = elements.filter(inView);
        if (reducedMotion.matches || !items.length) return;

        const { from, to, delay: gap, entering } = TURNS[mode];
        const pageRect = page.getBoundingClientRect();
        const camera = Math.round(pageRect.width * CAMERA_RATIO);
        const step = Math.min(gap, spread / items.length);
        const duration = entering ? IN_MS : OUT_MS;
        // A leaving item keeps its press tilt until its own turn comes.
        const fill = entering ? 'both' : 'forwards';

        // Measure everything before animating anything.
        const boxes = items.map(el => el.getBoundingClientRect());
        const tops = [...new Set(boxes.map(box => Math.round(box.top)))].sort((a, b) => a - b);
        const turnOf = (el, i) => !rows ? i : el === last ? tops.length : tops.indexOf(Math.round(boxes[i].top));
        const origins = boxes.map(box => {
            return `${pageRect.left - 40 - box.left}px ${window.innerHeight / 2 - box.top}px`;
        });
        const animations = items.flatMap((el, i) => {
            const delay = turnOf(el, i) * step;
            const transformOrigin = origins[i];
            return [
                play(el, [
                    { transform: `perspective(${camera}px) rotateY(${from}deg)`, transformOrigin },
                    { transform: `perspective(${camera}px) rotateY(${to}deg)`, transformOrigin }
                ], { duration, delay, fill, easing: entering ? EASE_OUT : EASE_IN }),
                // Opacity snaps on the first or last frame. Turnstiles never fade.
                play(el, entering
                    ? [{ opacity: 0 }, { opacity: 1, offset: 0.03 }, { opacity: 1 }]
                    : [{ opacity: 1 }, { opacity: 1, offset: 0.96 }, { opacity: 0 }],
                    { duration, delay, fill })
            ];
        });

        const total = duration + step * Math.max(...items.map(turnOf));
        await finished(animations, total);
        if (entering) release(animations);
    }

    // Pivot (WinJS slideLeftOut, slideLeftIn and their mirror images): the old content
    // leaves a full width to one side, then the new content follows from the other. Its
    // second, third and later lines each start another 200px further out. Nothing fades.
    // direction 1 moves to the next item (content travels left), -1 to the previous.
    const PIVOT_MS = 350;
    async function pivotOut(element, direction) {
        if (reducedMotion.matches) return;
        const animation = play(element, [
            { transform: 'none' },
            { transform: `translateX(${-direction * element.clientWidth}px)` }
        ], { duration: PIVOT_MS, easing: 'cubic-bezier(0.3825, 0.0025, 0.8775, -0.1075)' });
        await finished([animation], PIVOT_MS);
        release([animation]);
    }

    async function pivotIn(lines, direction) {
        const items = lines.filter(inView);
        if (reducedMotion.matches || !items.length) return;
        const width = items[0].parentElement.clientWidth;
        const animations = items.map((el, i) => play(el, [
            { transform: `translateX(${direction * (width + Math.min(i, 3) * 200)}px)` },
            { transform: 'none' }
        ], { duration: PIVOT_MS, easing: 'cubic-bezier(0.17, 0.79, 0.215, 1.0025)' }));
        await finished(animations, PIVOT_MS);
        release(animations);
    }

    // Scrolls a header strip until `item` is at its left edge.
    function scrollStripTo(strip, item) {
        const start = strip.scrollLeft;
        const max = strip.scrollWidth - strip.clientWidth;
        const offset = item.getBoundingClientRect().left - strip.getBoundingClientRect().left;
        const target = Math.max(0, Math.min(max, start + offset));
        if (reducedMotion.matches) {
            strip.scrollLeft = target;
            return;
        }
        const run = strip.metroScroll = {};
        const began = performance.now();
        const frame = now => {
            if (strip.metroScroll !== run) return;
            const t = Math.min(1, Math.max(0, (now - began) / 500));
            const eased = 1 - (Math.exp(6 * (1 - t)) - 1) / (Math.exp(6) - 1);
            strip.scrollLeft = start + (target - start) * eased;
            if (t < 1) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
        // The user's own scrolling wins.
        ['wheel', 'pointerdown', 'touchstart'].forEach(type =>
            strip.addEventListener(type, () => { strip.metroScroll = null; }, { once: true, passive: true }));
    }

    // Live tiles: one tile at a time flips over on its horizontal axis.
    function startLiveTiles(getTiles, isActive, { slides = () => false, beforeTurn } = {}) {
        const flipped = [];
        let recent = [];
        let turn = 0;

        // The new face pushes the old one out from below.
        function slide(inner, toBack) {
            const [front, back] = inner.children;
            const options = { duration: PEEK_MS, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' };
            inner.classList.add('is-sliding');
            inner.classList.toggle('is-flipped', toBack);
            (toBack ? front : back).animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], { ...options, fill: 'forwards' })
                .finished.then(leaving => { inner.classList.remove('is-sliding'); leaving.cancel(); }, () => inner.classList.remove('is-sliding'));
            (toBack ? back : front).animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], options);
        }

        function flip(tile) {
            const inner = tile.querySelector('.metro-tile-inner');
            const toBack = !inner.classList.contains('is-flipped');
            if (toBack) beforeTurn?.(tile);
            tile.metroTurn = turn;
            if (slides()) { slide(inner, toBack); return; }
            inner.classList.add('is-flipping');
            inner.classList.toggle('is-flipped', toBack);
            const animation = inner.animate([
                { transform: `rotateX(${toBack ? 0 : -180}deg)` },
                { transform: `rotateX(${toBack ? -180 : -360}deg)` }
            ], { duration: FLIP_MS, easing: EASE_TILE });
            animation.finished.catch(() => { }).then(() => inner.classList.remove('is-flipping'));
        }

        function tick() {
            turn++;
            if (!document.hidden && !reducedMotion.matches && !running.size && isActive()) {
                // HubTileService leaves a tile alone for three turns after it changed.
                const resting = tile => inView(tile) && !tile.matches(':hover, .is-tilting') &&
                    !(turn - tile.metroTurn <= 3) && !tile.querySelector('.is-flipping, .is-sliding');
                const visible = getTiles().filter(inView);
                // Up to three at once, fewer when a small screen shows only a few tiles.
                const limit = Math.max(1, Math.min(3, Math.floor(visible.length / 3)));
                if (flipped.length >= limit) {
                    // Turn the oldest one back so most tiles keep showing the phone.
                    if (resting(flipped[0]) || !inView(flipped[0])) flip(flipped.shift());
                } else {
                    const pool = visible.filter(t => resting(t) && !flipped.includes(t) && !recent.includes(t));
                    if (pool.length) {
                        const tile = pool[Math.floor(Math.random() * pool.length)];
                        flip(tile);
                        flipped.push(tile);
                        recent = [...recent, tile].slice(-6);
                    }
                }
            }
            // HubTileService: a random 0.1s to 3s between turns, which may overlap.
            setTimeout(tick, (slides() ? PEEK_MS : 0) + (1 + Math.floor(Math.random() * 30)) * 100);
        }
        setTimeout(tick, 2500);
    }

    // Tilt: a pressed element leans towards the pointer, or sinks if hit in the middle.
    function enableTilt() {
        const MAX_ANGLE = 0.3 * 180 / Math.PI;
        const MAX_DEPRESSION = 25;
        // A finger that starts a scroll should not make the item under it twitch.
        const TOUCH_DELAY = 60;
        const flat = window.matchMedia('(min-width: 900px) and (min-height: 500px)');
        let pressed = null;

        function lean(event) {
            const { element, rect } = pressed;
            // Windows 8 only tilts tiles. Everything else shrinks a little (WinJS pointerDown).
            if (flat.matches && document.documentElement.classList.contains('metro-ui') && !element.classList.contains('metro-tile')) {
                element.style.transform = 'scale(0.975)';
                return;
            }
            const x = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) - 0.5;
            const y = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)) - 0.5;
            if (flat.matches && document.documentElement.classList.contains('metro-ui')) {
                // Windows 8 tiles: 3% smaller and 2 degrees away from the finger (theme storyboard 60)
                const length = Math.hypot(x, y) || 1;
                element.style.transform = `perspective(999px) rotateX(${-2 * y / length}deg) rotateY(${2 * x / length}deg) scale(0.97)`;
                return;
            }
            const magnitude = Math.abs(x) + Math.abs(y);
            const share = magnitude > 0 ? Math.abs(x) / magnitude : 0;
            const angle = magnitude * MAX_ANGLE;
            const rotateY = angle * share * Math.sign(x);
            const rotateX = -angle * (1 - share) * Math.sign(y);
            const depth = (1 - magnitude) * MAX_DEPRESSION;
            // On the phone the camera looks at the middle of the screen, not of the element.
            const phone = document.documentElement.classList.contains('metro-ui') && !flat.matches;
            const cx = phone ? window.innerWidth / 2 - rect.left - rect.width / 2 : 0;
            const cy = phone ? window.innerHeight / 2 - rect.top - rect.height / 2 : 0;
            element.style.transform =
                `translate(${cx}px, ${cy}px) perspective(999px) translate(${-cx}px, ${-cy}px) translateZ(${-depth}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
        }

        function press() {
            const { element, event } = pressed;
            pressed.waiting = null;
            element.style.transition = 'none'; // TiltEffect tilts at once
            element.classList.add('is-tilting');
            lean(event);
            if (element.style.transform.startsWith('scale')) element.style.transition = `transform 167ms ${EASE_PANEL}`;
            else if (flat.matches && document.documentElement.classList.contains('metro-ui')) element.style.transition = 'transform 120ms linear';
        }

        function letGo(event) {
            if (!pressed) return;
            const { element, waiting } = pressed;
            const tapped = event?.type === 'pointerup';
            clearTimeout(waiting);
            if (waiting && tapped) press(); // quick tap: still show it
            pressed = null;
            element.classList.remove('is-tilting');
            if (waiting && !tapped) return;
            // TiltEffect holds a tap for 200ms so it shows, then returns in 100ms. A scroll
            // lets go at once. WinJS pointerUp has no hold and takes 167ms.
            const sinks = element.style.transform.startsWith('scale');
            element.metroTiltTimer = setTimeout(() => {
                element.style.transition = sinks ? `transform 167ms ${EASE_PANEL}` : 'transform 100ms linear';
                element.style.transform = '';
                element.metroTiltTimer = setTimeout(() => { element.style.transition = ''; }, 200);
            }, tapped && !sinks ? 200 : 0);
        }

        document.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !event.isPrimary || reducedMotion.matches) return;
            const element = event.target.closest('[data-tilt]');
            if (!element) return;
            letGo();
            clearTimeout(element.metroTiltTimer);
            element.style.transition = 'none';
            element.style.transform = '';
            pressed = { element, event, rect: element.getBoundingClientRect(), waiting: null };
            if (event.pointerType === 'mouse') press();
            else pressed.waiting = setTimeout(press, TOUCH_DELAY);
        });
        document.addEventListener('pointermove', event => {
            if (!pressed || !event.isPrimary) return;
            pressed.event = event;
            if (pressed.waiting) return;
            const { element, rect } = pressed;
            if (!element.style.transform.startsWith('scale')) {
                // Off the element the tilt lets go; back on it, it returns.
                const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
                element.style.transition = outside ? 'transform 100ms linear 200ms' : 'none';
                if (outside) { element.style.transform = ''; return; }
            }
            lean(event);
        });
        ['pointerup', 'pointercancel', 'dragstart', 'blur'].forEach(type =>
            window.addEventListener(type, letGo));
        return letGo;
    }

    // Slides an edge panel or toast in and out (WinJS showPanel / hidePanel).
    function slidePanel(element, show, distance) {
        const offstage = { transform: `translateX(${distance})` };
        const onstage = { transform: 'none' };
        element.metroSlide?.cancel();
        const animation = element.animate(show ? [offstage, onstage] : [onstage, offstage],
            { duration: reducedMotion.matches ? 0 : PANEL_MS, easing: EASE_PANEL, fill: 'both' });
        element.metroSlide = animation;
        return animation;
    }

    // Going to the other page turns this one away first.
    function enablePageLinks() {
        if (document.documentElement.classList.contains('metro-ui')) return; // metro-app.js navigates itself
        document.addEventListener('click', async event => {
            const link = event.target.closest('a[href]');
            if (!link || link.target || event.defaultPrevented || event.button !== 0 ||
                event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const url = new URL(link.href);
            if (url.origin !== location.origin || url.pathname === location.pathname) return;
            if (!/^\/(guides|index)?(\.html)?$/.test(url.pathname.slice(url.pathname.lastIndexOf('/')))) return;
            const page = document.querySelector('[data-metro-page]');
            if (!page || reducedMotion.matches) return;
            event.preventDefault();
            cancel();
            const toGuides = url.pathname.includes('guides');
            await turnstile(toGuides ? 'forwardOut' : 'backwardOut', [page], page);
            location.href = link.href;
        });
        // Coming back through the browser's page cache would show the turned-away page.
        window.addEventListener('pageshow', event => { if (event.persisted) cancel(); });
    }

    function finishLoading() {
        document.querySelectorAll('.metro-dots').forEach(el => el.remove());
        document.querySelectorAll('.metro-wait').forEach(el => el.classList.remove('metro-wait'));
    }

    const releaseTilt = enableTilt();
    enablePageLinks();

    return {
        easing: { EASE_OUT, EASE_IN }, reducedMotion, releaseTilt, inView,
        turnstile, pivotOut, pivotIn, scrollStripTo, startLiveTiles, slidePanel, finishLoading, cancel
    };
})();

// Shared page controls

const PANEL_DURATION = 550;
const OVERLAY_DURATION = 300;

// Runs `done` later unless the element is toggled again first.
function hideLater(element, ms, done) {
    clearTimeout(element.hideTimer);
    element.hideTimer = done ? setTimeout(done, ms) : null;
}

function toggleModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    const panel = modal.querySelector('.absolute');
    const open = modal.dataset.open !== 'true';
    modal.dataset.open = open;

    if (open) {
        hideLater(modal);
        modal.classList.remove('hidden');
        void modal.offsetWidth;
        modal.classList.remove('opacity-0');
        panel.classList.remove('translate-x-full');
    } else {
        modal.classList.add('opacity-0');
        panel.classList.add('translate-x-full');
        hideLater(modal, PANEL_DURATION, () => modal.classList.add('hidden'));
    }
}

function toggleMobileSidebar() {
    const sidebar = document.getElementById('main-sidebar');
    const overlay = document.getElementById('mobile-overlay');
    const isOpen = !sidebar.classList.contains('-translate-x-full');

    if (isOpen) {
        sidebar.classList.add('-translate-x-full');
        overlay.classList.remove('opacity-100');
        overlay.classList.add('opacity-0');
        hideLater(overlay, OVERLAY_DURATION, () => overlay.classList.add('hidden'));
    } else {
        hideLater(overlay);
        overlay.classList.remove('hidden');
        void overlay.offsetWidth;
        overlay.classList.add('opacity-100');
        overlay.classList.remove('opacity-0');
        sidebar.classList.remove('-translate-x-full');
    }
}

function closeMobileSidebar() {
    const sidebar = document.getElementById('main-sidebar');
    if (window.innerWidth < 768 && !sidebar.classList.contains('-translate-x-full')) toggleMobileSidebar();
}

// Closes the open side panel, if any. Returns whether there was one.
function closeOpenModal() {
    const modal = document.querySelector('[data-open="true"]');
    if (modal) toggleModal(modal.id);
    return Boolean(modal);
}
