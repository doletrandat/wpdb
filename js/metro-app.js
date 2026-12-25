// The Metro interface, the site's default: Windows Phone on small screens, Windows 8 on
// large ones. The <head> script on each page adds html.metro-ui when this should run;
// people can switch to the standard site and back (see switchInterface in shared.js).
//
// Phone sizes follow the Windows Phone 480px design grid scaled to 360px (x0.75):
// 72px pivot headers -> 54px, 72px app bar -> 54px, 24px margins -> 18px.

(() => {
    if (!document.documentElement.classList.contains('metro-ui')) return;

    const { EASE_OUT, EASE_IN } = Metro.easing;
    // Microsoft's app bar icons, from the symbol font that ships with WinJS
    const ICONS = {
        accept: 0xE10B, apps: 0xE179, back: 0xE112, backLarge: 0xE0D5, cancel: 0xE10A, copy: 0xE16F, download: 0xE118, find: 0xE11A,
        help: 0xE11B, left: 0xE0E2, library: 0xE1D3, link: 0xE167, lock: 0xE192, minus: 0xE0B8, open: 0xE143, phone: 0xE1C9, repair: 0xE15E, right: 0xE0E3, search: 0xE094, settings: 0xE115, up: 0xE110, web: 0xE12A, world: 0xE128
    };
    // Two charm symbols the font lacks
    const DRAWN = {
        share: '<path d="M26 9.5 12 16l14 6.5" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="26" cy="9" r="4"/><circle cx="9" cy="16" r="4"/><circle cx="26" cy="23" r="4"/>',
        start: '<path d="M4 8.200 14.800 6.600v8.700H4zM16.300 6.400 29 4.500v10.800H16.300zM4 16.800h10.800v8.700L4 23.900zM16.300 16.800H29v10.800l-12.700-1.900z"/>'
    };
    const icon = name => DRAWN[name] ? `<svg class="mu-icon mu-drawn" viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">${DRAWN[name]}</svg>` : `<i class="mu-icon" aria-hidden="true">${String.fromCharCode(ICONS[name])}</i>`;

    // Same condition as the wide layout in metro-app.css
    const wideScreen = window.matchMedia('(min-width: 900px) and (min-height: 500px)');
    const isWide = () => wideScreen.matches;
    const TILE_COLORS = metroColors.map(name => name.slice(4, -1));

    // Keep in step with the tools and about panels in index.html.
    const TOOLS = [
        ['Windows Phone Internals', 'Unlock the bootloader and enable Mass Storage mode on Lumia devices.', 'https://github.com/ReneLergner/WPinternals/releases/latest', 'lock'],
        ['HTC RUU Flash Tool', 'Essential flashing utility for HTC Windows Phone devices.', 'https://archive.org/download/wpdb_archive/Tools/HTC/ACDU.rar', 'download'],
        ['Common Packaging and Test Tools', 'Includes the ffutool command line tool for flashing generic FFUs.', 'https://github.com/main3782/wpupdatepackages/releases/tag/0.01', 'repair']
    ];

    let brands = [];
    let guides = {};
    let home = null;      // kept alive so its scroll position and pivot survive
    let current = null;   // page on screen
    let navigation = 0;   // a newer navigation cancels the older one
    let historyIndex = history.state?.index ?? 0;
    let overlay = null;   // open jump list or hold menu, as { close }

    // ---------- helpers ----------

    const reduced = () => Metro.reducedMotion.matches;
    const attr = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

    function make(html) {
        const template = document.createElement('template');
        template.innerHTML = html.trim();
        return template.content.firstElementChild;
    }

    function animate(element, frames, options) {
        return element.animate(frames, { fill: 'both', ...options, duration: reduced() ? 0 : options.duration });
    }

    // Ease-out that starts at `speed` (px/ms), so letting go of a swipe has no jolt.
    function glide(speed, distance, duration) {
        const slope = Math.min(5.5, Math.max(2.2, speed * duration / Math.max(1, distance)));
        return `cubic-bezier(0.17, ${(0.17 * slope).toFixed(3)}, 0.3, 1)`;
    }

    const isHidden = element => !!element.closest('.mu-item:not(.on), .mu-page.away');

    const settled = animation => animation.finished.catch(() => { });

    // The tap that ends a drag or a hold must not open what is under the finger.
    function swallowClick(element) {
        const swallow = event => { event.stopPropagation(); event.preventDefault(); };
        element.addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => element.removeEventListener('click', swallow, true), 60);
    }

    // Finger speed in px/ms over the last few moves
    function speedTracker() {
        let samples = [];
        return {
            add(value, time) { samples = [...samples, { value, time }].slice(-5); },
            get speed() {
                if (samples.length < 2) return 0;
                const first = samples[0];
                const last = samples[samples.length - 1];
                return (last.value - first.value) / Math.max(1, last.time - first.time);
            }
        };
    }

    // Wide pages scroll sideways, as Windows 8 apps do, and the mouse wheel drives them.
    function makeWheelScroll(scroller) {
        let target = 0;
        let frame = null;
        let position = 0; // scrollLeft may be rounded
        let last = 0;
        const step = now => {
            // By elapsed time, so it runs at the same speed on 60Hz and 165Hz screens.
            position += (target - position) * (1 - Math.exp(-12 * Math.max(0, now - last) / 1000));
            last = now;
            if (Math.abs(target - position) < 0.5) { scroller.scrollLeft = target; frame = null; return; }
            scroller.scrollLeft = position;
            frame = requestAnimationFrame(step);
        };
        const stop = () => { cancelAnimationFrame(frame); frame = null; };
        scroller.addEventListener('wheel', event => {
            if (!isWide() || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
            const range = scroller.scrollWidth - scroller.clientWidth;
            if (range <= 0) return;
            event.preventDefault();
            const delta = event.deltaY * (event.deltaMode === 1 ? 40 : event.deltaMode === 2 ? scroller.clientWidth : 1);
            if (Math.abs(delta) < 40 || reduced()) {
                stop();
                scroller.scrollLeft += delta; // touchpads are smooth already
                return;
            }
            target = Math.min(range, Math.max(0, (frame ? target : scroller.scrollLeft) + delta * 1.6));
            if (!frame) {
                position = scroller.scrollLeft;
                last = performance.now();
                frame = requestAnimationFrame(step);
            }
        }, { passive: false });
        scroller.addEventListener('pointerdown', stop);
        makeScrollbar(scroller, stop);
    }

    // Windows 8 scrollbar for wide pages: appears over the content when the mouse moves,
    // fades out when it rests. Touch only gets a thin line while scrolling.
    function makeScrollbar(scroller, stopWheel) {
        const scrollbar = scroller.insertAdjacentElement('afterend', make(`
            <div class="mu-scrollbar" aria-hidden="true">
                <button tabindex="-1" data-step="-1">${icon('left')}</button>
                <div class="mu-scrollbar-track"><div class="mu-scrollbar-thumb"></div></div>
                <button tabindex="-1" data-step="1">${icon('right')}</button>
            </div>`));
        const track = scrollbar.querySelector('.mu-scrollbar-track');
        const thumb = scrollbar.querySelector('.mu-scrollbar-thumb');
        let timer = null;
        let grab = null;

        const range = () => scroller.scrollWidth - scroller.clientWidth;
        const travel = () => track.clientWidth - thumb.offsetWidth;

        function place() {
            thumb.style.width = `${Math.max(40, track.clientWidth * scroller.clientWidth / scroller.scrollWidth)}px`;
            thumb.style.transform = `translateX(${travel() * scroller.scrollLeft / range()}px)`;
        }

        function reveal(byMouse) {
            if (!isWide() || range() <= 1 || isHidden(scroller)) return;
            if (byMouse !== undefined) scrollbar.classList.toggle('thin', !byMouse);
            place();
            scrollbar.classList.add('on');
            clearTimeout(timer);
            timer = setTimeout(function rest() {
                if (grab || scrollbar.matches(':hover')) timer = setTimeout(rest, 500);
                else scrollbar.classList.remove('on');
            }, 1200);
        }

        const page = by => {
            stopWheel();
            scroller.scrollBy({ left: by, behavior: reduced() ? 'auto' : 'smooth' });
        };

        scroller.parentElement.addEventListener('pointermove', event => {
            if (event.pointerType === 'mouse') reveal(true);
        });
        scroller.addEventListener('wheel', () => reveal(true), { passive: true });
        scroller.addEventListener('touchstart', () => scrollbar.classList.add('thin'), { passive: true });
        scroller.addEventListener('scroll', () => reveal(), { passive: true });

        scrollbar.addEventListener('click', event => {
            const step = event.target.closest('[data-step]')?.dataset.step;
            if (step) page(step * 320);
        });
        track.addEventListener('pointerdown', event => {
            if (event.button) return;
            event.preventDefault();
            const box = thumb.getBoundingClientRect();
            if (event.target !== thumb) {
                page((event.clientX < box.left ? -0.9 : 0.9) * scroller.clientWidth);
                return;
            }
            stopWheel();
            grab = { x: event.clientX, left: scroller.scrollLeft };
            thumb.setPointerCapture(event.pointerId);
            scrollbar.classList.add('dragging');
        });
        thumb.addEventListener('pointermove', event => {
            if (grab) scroller.scrollLeft = grab.left + (event.clientX - grab.x) * range() / travel();
        });
        const release = () => { grab = null; scrollbar.classList.remove('dragging'); };
        thumb.addEventListener('pointerup', release);
        thumb.addEventListener('pointercancel', release);
    }

    // Windows Phone's own numbers, from Microsoft's patent on it (US 2011/0202834, "Visual
    // motion feedback for user interface", second boundary model and its default values).
    // They count in the pixels of a 480 wide phone, 4/3 of ours.
    const PX = 4 / 3;
    const SPRING = { friction: 0.4, factor: 48, power: 0.75, damper: 0.09, limit: 300, reach: 1200 };

    // Lists squash against the far edge when pulled past their end, and give a little
    // when a flick runs into it. Also draws the thin scroll indicator.
    function makeElastic(scroller) {
        const content = scroller.firstElementChild;
        const thumb = scroller.insertAdjacentElement('afterend', make('<div class="mu-scroll-thumb" aria-hidden="true"></div>'));
        let touch = null;
        let flung = false;
        let last = { top: 0, time: 0, speed: 0 };
        let thumbTimer = null;
        makeWheelScroll(scroller);

        const atTop = () => scroller.scrollTop <= 0;
        const atBottom = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

        // side: 1 = pulled down at the top, -1 = pulled up at the bottom
        function squash(side, amount) {
            const reach = area() / PX;
            const edge = side > 0 ? scroller.scrollTop + reach : scroller.scrollTop + scroller.clientHeight - reach;
            content.style.transformOrigin = `50% ${edge - content.offsetTop}px`;
            return `scaleY(${1 - Math.min(SPRING.limit, amount) / area()})`;
        }
        const area = () => scroller.clientHeight * PX + SPRING.reach;

        // Plays the spring from `past` the edge with `speed`, both in phone pixels, until it is flat.
        function spring(side, past, speed) {
            const frames = [{ transform: squash(side, past) }];
            const step = 0.016;
            while (past > 0 && frames.length < 120) {
                const reached = past + speed * step;
                const force = SPRING.factor * reached ** SPRING.power;
                past = Math.max(0, reached - force * (1 - SPRING.damper) * step);
                speed = Math.max(0, speed * SPRING.friction ** step - force * SPRING.damper - Math.max(0, past - SPRING.limit) / step);
                past = Math.min(SPRING.limit, past);
                frames.push({ transform: squash(side, past) });
            }
            content.animate(frames, { duration: reduced() ? 0 : (frames.length - 1) * step * 1000 });
        }

        function relax() {
            if (!content.style.transform) return;
            content.style.transform = '';
            if (touch.past) spring(touch.side, touch.past, 0);
        }

        scroller.addEventListener('touchstart', event => {
            flung = false;
            if (event.touches.length > 1) { touch = null; return; }
            const { clientX, clientY } = event.touches[0];
            touch = { x: clientX, y: clientY, anchor: clientY, side: 0, vertical: null };
        }, { passive: true });

        scroller.addEventListener('touchmove', event => {
            if (!touch || event.touches.length > 1 || reduced() || isWide()) return;
            const { clientX, clientY } = event.touches[0];
            const dx = clientX - touch.x;
            const dy = clientY - touch.y;
            if (touch.vertical === null) {
                if (Math.hypot(dx, dy) < 4) return;
                touch.vertical = Math.abs(dy) > Math.abs(dx);
                touch.anchor = clientY;
                touch.previous = clientY;
            }
            if (!touch.vertical) return;
            const step = clientY - touch.previous;
            touch.previous = clientY;

            if (!touch.side) {
                const side = step > 0 && atTop() ? 1 : step < 0 && atBottom() ? -1 : 0;
                if (!side) return;
                touch.side = side;
                touch.anchor = clientY - step;
                content.getAnimations().forEach(animation => animation.cancel());
            }
            // Owning the gesture stops the browser's own bounce or pull to refresh.
            if (event.cancelable) {
                event.preventDefault();
                touch.owned = true;
            }
            const pull = (clientY - touch.anchor) * touch.side;
            if (pull <= 0) {
                // Pushed back past where it started: scroll again.
                content.style.transform = '';
                if (touch.owned) scroller.scrollTop -= step;
                touch.side = 0;
                return;
            }
            touch.past = Math.min(SPRING.limit, pull * PX);
            content.style.transform = squash(touch.side, touch.past);
        }, { passive: false });

        const end = () => {
            if (!touch) return;
            relax();
            flung = !touch.side && touch.vertical === true;
            touch = null;
        };
        scroller.addEventListener('touchend', end, { passive: true });
        scroller.addEventListener('touchcancel', end, { passive: true });

        scroller.addEventListener('scroll', () => {
            if (isWide()) return;
            const now = performance.now();
            const top = scroller.scrollTop;
            const speed = (top - last.top) / Math.max(1, now - last.time);
            const hit = flung && now - last.time < 100 && (atTop() ? 1 : atBottom() ? -1 : 0);
            if (hit && !reduced()) {
                flung = false;
                const arrived = Math.max(Math.abs(speed), Math.abs(last.speed)) * PX * 1000;
                if (arrived > 60) spring(hit, 1, Math.min(20000, arrived));
            }
            last = { top, time: now, speed };

            const range = scroller.scrollHeight - scroller.clientHeight;
            if (range <= 0) return;
            const size = Math.max(30, scroller.clientHeight ** 2 / scroller.scrollHeight);
            thumb.style.height = `${size}px`;
            thumb.style.transform = `translateY(${scroller.offsetTop + (scroller.clientHeight - size) * Math.min(1, Math.max(0, top / range))}px)`;
            thumb.classList.add('on');
            clearTimeout(thumbTimer);
            thumbTimer = setTimeout(() => thumb.classList.remove('on'), 500);
        }, { passive: true });
    }

    // ---------- shell ----------

    const app = make(`
        <div id="metro">
            <div class="mu-stage">
                <div class="metro-dots" role="progressbar" aria-label="Loading"><i></i><i></i><i></i><i></i><i></i></div>
            </div>
            <div class="mu-scrim" hidden></div>
            <div class="mu-bar" hidden>
                <div class="mu-bar-row">
                    <div class="mu-bar-buttons"></div>
                    <button class="mu-bar-more" aria-label="More" aria-expanded="false"><i></i><i></i><i></i></button>
                </div>
                <div class="mu-bar-menu"></div>
            </div>
            <div class="mu-clock" aria-hidden="true"><b></b><span></span></div>
            <div class="mu-charms" role="toolbar" aria-label="Charms">
                ${[['search', 'Search'], ['share', 'Share'], ['start', 'Start'], ['settings', 'Settings']].map(([name, label]) => `<button data-charm="${name}">${icon(name)}<span>${label}</span></button>`).join('')}
            </div>
            <div class="mu-toast" role="status" hidden></div>
        </div>`);
    document.body.appendChild(app);
    const stage = app.querySelector('.mu-stage');
    const bar = app.querySelector('.mu-bar');
    const scrim = app.querySelector('.mu-scrim');
    const more = app.querySelector('.mu-bar-more');
    const toast = app.querySelector('.mu-toast');

    // The browser's own bar takes the page colour, like the phone's status bar.
    const themeColor = document.head.appendChild(make('<meta name="theme-color" content="#000000">'));
    const lightTheme = window.matchMedia('(prefers-color-scheme: light)');
    const paintStatusBar = () => { themeColor.content = lightTheme.matches ? '#ffffff' : '#000000'; };
    lightTheme.addEventListener('change', paintStatusBar);
    paintStatusBar();

    // Live tiles wait while the screen is being touched.
    let fingerDown = false;
    window.addEventListener('touchstart', () => { fingerDown = true; }, { passive: true });
    ['touchend', 'touchcancel'].forEach(type => window.addEventListener(type, event => {
        fingerDown = event.touches.length > 0;
    }, { passive: true }));

    // ---------- app bar ----------

    function setBar(buttons, menu) {
        const fill = (box, items, render) => {
            box.replaceChildren(...items.map(item => {
                const button = make(render(item));
                button.addEventListener('click', () => { openBar(false); item.run(); });
                return button;
            }));
        };
        fill(bar.querySelector('.mu-bar-buttons'), buttons, b =>
            `<button aria-label="${attr(b.label)}"${b.label === 'back' ? ' class="mu-bar-back"' : ''}><span class="mu-round">${icon(b.icon)}</span><span class="mu-bar-label">${b.label}</span></button>`);
        fill(bar.querySelector('.mu-bar-menu'), [...menu, { label: 'standard site', run: () => switchInterface('standard') }], m =>
            `<button data-tilt><span class="mu-round">${icon(m.icon || 'web')}</span><span class="mu-bar-label">${m.label}</span></button>`);
        // Start fully below the edge: the menu height differs between pages.
        bar.hidden = false;
        bar.style.transition = 'none';
        bar.classList.add('gone');
        void bar.offsetWidth;
        bar.style.transition = '';
        bar.classList.remove('gone');
        openBar(false);
    }

    // The bar drops away with the old page and rises with the new one.
    function hideBar() {
        openBar(false);
        bar.classList.add('gone');
    }

    function openBar(open) {
        bar.classList.toggle('open', open);
        more.setAttribute('aria-expanded', open);
        scrim.hidden = !open;
        if (!open) clearSelection();
        // Closed, the button labels and the menu sit below the screen edge.
        bar.style.transform = '';
        bar.style.setProperty('--tuck', `${bar.querySelector('.mu-bar-menu').offsetHeight + 18}px`);
    }

    // Windows 8: right-clicking a tile selects it and offers commands for it on the left.
    let selected = null;
    function select(tile) {
        clearSelection();
        selected = tile;
        tile.classList.add('selected');
        const { items } = holdItems(tile);
        const commands = [['open in new tab', () => window.open(tile.href, '_blank', 'noopener'), 'open'], ...items];
        const box = make('<div class="mu-bar-selection"></div>');
        commands.forEach(([label, run, name]) => {
            const button = make(`<button><span class="mu-round">${icon(name)}</span><span class="mu-bar-label">${label}</span></button>`);
            button.addEventListener('click', () => { run(); openBar(false); });
            box.append(button);
        });
        bar.prepend(box);
        openBar(true);
    }
    function clearSelection() {
        selected?.classList.remove('selected');
        selected = null;
        bar.querySelector('.mu-bar-selection')?.remove();
    }

    // Drag the bar up to open it, down to close it.
    let barDrag = null;
    bar.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.pointerType === 'mouse' || isWide()) return;
        barDrag = { y: event.clientY, active: false, tracker: speedTracker() };
    });
    bar.addEventListener('pointermove', event => {
        if (!barDrag || !event.isPrimary) return;
        const dy = event.clientY - barDrag.y;
        const travel = bar.querySelector('.mu-bar-menu').offsetHeight + 18;
        if (!barDrag.active) {
            if (Math.abs(dy) < 8) return;
            barDrag.active = true;
            barDrag.y = event.clientY;
            barDrag.start = bar.classList.contains('open') ? 0 : travel;
            bar.setPointerCapture(event.pointerId);
            Metro.releaseTilt();
            bar.classList.add('open');
            bar.style.transition = 'none';
            return;
        }
        barDrag.tracker.add(event.clientY, event.timeStamp);
        barDrag.at = Math.min(travel, Math.max(0, barDrag.start + dy));
        bar.style.transform = `translateY(${barDrag.at}px)`;
    });
    const dropBar = event => {
        if (!barDrag || !event.isPrimary) return;
        const { active, at, start, tracker } = barDrag;
        barDrag = null;
        if (!active) return;
        swallowClick(bar);
        void bar.offsetWidth;
        bar.style.transition = '';
        const travel = bar.querySelector('.mu-bar-menu').offsetHeight + 18;
        const speed = tracker.speed;
        openBar(Math.abs(speed) > 0.3 ? speed < 0 : (at ?? start) < travel / 2);
    };
    bar.addEventListener('pointerup', dropBar);
    bar.addEventListener('pointercancel', dropBar);

    more.addEventListener('click', () => openBar(!bar.classList.contains('open')));
    scrim.addEventListener('click', () => openBar(false));

    // ---------- toast ----------

    let toastTimer = null;

    function showToast(title, text) {
        clearTimeout(toastTimer);
        toast.innerHTML = `${icon('accept')}<b>${title}</b><span>${text}</span>`;
        toast.hidden = false;
        toast.getAnimations().forEach(animation => animation.cancel());
        // Windows 8 brings toasts in from the right edge, Windows Phone from the top.
        if (isWide()) animate(toast, [{ transform: 'translateX(100%)' }, { transform: 'none' }], { duration: 367, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' });
        else animate(toast, [{ transform: 'translateY(-100%)' }, { transform: 'none' }], { duration: 350, easing: EASE_OUT });
        toastTimer = setTimeout(hideToast, 3000);
    }

    async function hideToast() {
        clearTimeout(toastTimer);
        const timer = toastTimer;
        await settled(isWide()
            ? animate(toast, [{ opacity: 1 }, { opacity: 0 }], { duration: 167 })
            : animate(toast, [{ transform: 'none' }, { transform: 'translateY(-100%)' }], { duration: 250, easing: EASE_IN }));
        if (timer === toastTimer) toast.hidden = true;
    }
    toast.addEventListener('click', hideToast);

    // Flick the toast to the right to dismiss it.
    let toastDrag = null;
    toast.addEventListener('pointerdown', event => {
        if (!event.isPrimary) return;
        toastDrag = { x: event.clientX, dx: 0, tracker: speedTracker() };
        toast.setPointerCapture(event.pointerId);
    });
    toast.addEventListener('pointermove', event => {
        if (!toastDrag) return;
        toastDrag.dx = Math.max(0, event.clientX - toastDrag.x);
        toastDrag.tracker.add(event.clientX, event.timeStamp);
        if (toastDrag.dx < 6) return;
        toast.getAnimations().forEach(animation => animation.cancel());
        clearTimeout(toastTimer);
        toast.style.transform = `translateX(${toastDrag.dx}px)`;
    });
    const dropToast = async () => {
        if (!toastDrag) return;
        const { dx, tracker } = toastDrag;
        toastDrag = null;
        if (dx < 6) return;
        swallowClick(toast);
        const gone = dx > 100 || tracker.speed > 0.4;
        toast.style.transform = '';
        const slide = animate(toast, [
            { transform: `translateX(${dx}px)` },
            { transform: gone ? 'translateX(100%)' : 'none' }
        ], { duration: 250, easing: EASE_OUT });
        await settled(slide);
        if (gone && slide.playState === 'finished') toast.hidden = true;
        else if (!gone) toastTimer = setTimeout(hideToast, 1500);
    };
    toast.addEventListener('pointerup', dropToast);
    toast.addEventListener('pointercancel', dropToast);

    async function copy(text) {
        try {
            await navigator.clipboard.writeText(text);
            showToast('Copied', 'Link is ready to paste');
        } catch {
            showToast("Couldn't copy", 'Your browser blocked the clipboard');
        }
    }

    const titleBar = (title, back = true) => `
        <div class="mu-title-bar">
            ${back ? `<button class="mu-round mu-back" aria-label="Back">${icon('backLarge')}</button>` : ''}
            <h1 class="mu-title">${title}</h1>
        </div>`;

    // ---------- pivot ----------

    // items: [{ id, label, html }]. Swipe or tap a header to move; it wraps at both ends.
    function createPivot({ title, back = true, items, start = 0, onChange }) {
        const element = make(`
            <section class="mu-page" tabindex="-1">
                ${titleBar(title, back)}
                <div class="mu-headers" role="tablist"><div class="mu-track"></div></div>
                <div class="mu-body">${items.map((item, i) => `<div class="mu-item" data-panel="${i}" role="tabpanel" aria-label="${attr(item.label)}"><div class="mu-scroll">${item.html}</div></div>`).join('')}</div>
            </section>`);
        const track = element.querySelector('.mu-track');
        const headers = element.querySelector('.mu-headers');
        const body = element.querySelector('.mu-body');
        const panels = [...body.children];
        panels.forEach(makeElastic);
        const count = items.length;
        const wrap = i => (i + count) % count;
        let index = start;
        let run = 0;
        let moving = [];

        const buttons = () => [...track.children];
        const offsetOf = button => isWide() ? 0 : 18 - button.offsetLeft;
        const setTrack = x => { track.style.transform = `translateX(${x}px)`; };

        // The strip holds the previous header off screen to the left, then every header
        // starting from the selected one, then copies that show only while it moves.
        function layoutHeaders() {
            const hadFocus = track.contains(document.activeElement);
            const button = (i, role) => `<button role="tab" data-index="${i}" ${role === 'main' ? `aria-selected="${i === index}"` : 'aria-hidden="true" tabindex="-1"'} class="${role}${role === 'main' && i === index ? ' on' : ''}">${items[i].label}</button>`;
            const order = items.map((_, i) => wrap(index + i));
            // With a mouse, headers that change places are hard to hit: wide ones stay put.
            track.innerHTML = isWide()
                ? items.map((_, i) => button(i, 'main')).join('')
                : count === 1
                ? button(0, 'main')
                : button(wrap(index - 1), 'copy') + order.map(i => button(i, 'main')).join('') + order.map(i => button(i, 'copy')).join('');
            headers.classList.remove('moving');
            alignHeaders();
            if (hadFocus) track.querySelector('.on').focus({ preventScroll: true });
        }

        const restIndex = () => isWide() ? index : count === 1 ? 0 : 1;
        const alignHeaders = () => setTrack(offsetOf(buttons()[restIndex()]));

        function showPanel() {
            panels.forEach((panel, i) => {
                panel.classList.toggle('on', i === index);
                panel.style.transform = '';
            });
        }

        function settle() {
            moving.forEach(animation => animation.cancel());
            moving = [];
            showPanel();
            layoutHeaders();
        }

        const lines = () => [...panels[index].querySelectorAll('.line')];
        const trackPosition = () => new DOMMatrix(getComputedStyle(track).transform).m41;

        // The two panels travel side by side as one surface, picking up where the finger
        // let go. SlideInEffect's trailing text lines are left out: they look like lag.
        async function move(steps, dragged = 0, speed = 0) {
            if (isWide()) return moveWide(steps);
            const duration = 350; // WinJS slideLeftIn
            const width = body.clientWidth;
            const direction = Math.sign(steps);
            const trackX = trackPosition();
            const mine = ++run;
            moving.forEach(animation => animation.cancel());
            const from = panels[index];
            index = wrap(index + steps);
            const to = panels[index];
            panels.forEach(panel => {
                panel.classList.toggle('on', panel === from || panel === to);
                panel.style.transform = '';
            });

            const all = buttons();
            const target = all[restIndex() + steps];
            headers.classList.add('moving');
            all.forEach(b => b.classList.toggle('on', b === target));

            const easing = dragged ? glide(speed, Math.abs(direction * width + dragged), duration) : 'cubic-bezier(0.17, 0.79, 0.215, 1.0025)';
            const slide = (element, start, end) => animate(element, [
                { transform: `translateX(${start}px)` },
                { transform: `translateX(${end}px)` }
            ], { duration, easing });
            // A tap moves the headers in 250ms (WinJS Pivot); after a swipe they stay with the content.
            const strip = animate(track, [
                { transform: `translateX(${trackX}px)` },
                { transform: `translateX(${offsetOf(target)}px)` }
            ], dragged ? { duration, easing } : { duration: 250, easing: 'ease-out' });
            moving = [
                strip,
                slide(from, dragged, -direction * width),
                slide(to, dragged + direction * width, 0)
            ];
            onChange?.(index);

            await Promise.all(moving.map(settled));
            if (mine === run) settle();
        }

        // Windows 8 swaps content in place with enterPage. Only a page that uncovers the Start
        // background (`cover`) fades out first.
        const heading = () => element.querySelector('.mu-title-bar');
        async function moveWide(steps, enter = panel => enterAnimations([heading(), panel]), cover = []) {
            const mine = ++run;
            moving.forEach(animation => animation.cancel());
            moving = (cover.length ? [panels[index], heading(), ...cover] : []).map(part => animate(part, [{ opacity: 1 }, { opacity: 0 }], { duration: EXIT_MS }));
            index = wrap(index + steps);
            buttons().forEach((b, i) => {
                b.classList.toggle('on', i === index);
                b.setAttribute('aria-selected', i === index);
            });
            await Promise.all(moving.map(settled));
            if (mine !== run) return;
            moving.forEach(animation => animation.cancel());
            onChange?.(index); // title and background belong to the new page
            showPanel();
            moving = enter(panels[index].firstElementChild);
            await Promise.all(moving.map(settled));
            if (mine === run) settle();
        }

        async function springBack(dragged) {
            const mine = ++run;
            const rest = offsetOf(buttons()[restIndex()]);
            const options = { duration: 300, easing: glide(0, 1, 300) };
            const side = dragged < 0 ? 1 : -1;
            const offset = side * body.clientWidth;
            moving = [
                animate(track, [{ transform: `translateX(${trackPosition()}px)` }, { transform: `translateX(${rest}px)` }], options),
                animate(panels[index], [{ transform: `translateX(${dragged}px)` }, { transform: 'none' }], options),
                animate(panels[wrap(index + side)], [{ transform: `translateX(${dragged + offset}px)` }, { transform: `translateX(${offset}px)` }], options)
            ];
            await settled(moving[0]);
            if (mine === run) settle();
        }

        track.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button) return;
            const picked = Number(button.dataset.index);
            const steps = isWide() ? picked - index : wrap(picked - index);
            if (steps) move(steps);
        });

        // Swiping. A swipe can also catch the panels while they are still sliding.
        function takeOver() {
            const x = moving.length ? new DOMMatrix(getComputedStyle(panels[index]).transform).m41 : 0;
            run++;
            settle();
            return x;
        }

        let drag = null;
        element.addEventListener('pointerdown', event => {
            if (count < 2 || !event.isPrimary || event.pointerType === 'mouse' || isWide()) return;
            drag = { id: event.pointerId, x: event.clientX, y: event.clientY, active: false, base: 0, dx: 0, tracker: speedTracker() };
        });
        element.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.id || overlay) return;
            if (!drag.active) {
                const moved = event.clientX - drag.x;
                if (Math.abs(moved) < 10 || Math.abs(moved) < Math.abs(event.clientY - drag.y)) return;
                drag.base = takeOver();
                drag.active = true;
                drag.x = event.clientX;
                element.setPointerCapture(event.pointerId);
                Metro.releaseTilt();
                headers.classList.add('moving');
            }
            const width = body.clientWidth;
            const dx = Math.min(width, Math.max(-width, drag.base + event.clientX - drag.x));
            drag.dx = dx;
            drag.tracker.add(event.clientX, event.timeStamp);
            // The neighbour follows right behind, on whichever side is being pulled in.
            const side = dx < 0 ? 1 : -1;
            const neighbour = panels[wrap(index + side)];
            panels.forEach((panel, i) => panel.classList.toggle('on', i === index || panel === neighbour));
            panels[index].style.transform = `translateX(${dx}px)`;
            neighbour.style.transform = `translateX(${dx + side * width}px)`;
            const all = buttons();
            const rest = offsetOf(all[1]);
            const next = offsetOf(all[dx < 0 ? 2 : 0]);
            setTrack(rest + (next - rest) * Math.abs(dx) / width);
        });
        const drop = event => {
            if (!drag || event.pointerId !== drag.id) return;
            const { active, base, dx, tracker } = drag;
            drag = null;
            if (!active) return;
            swallowClick(element);
            const speed = event.type === 'pointerup' ? tracker.speed : 0;
            let steps = 0;
            // A flick decides by its direction, a slow drag by how far it went.
            if (speed < -0.3) steps = dx < 0 || base > 0 ? 1 : 0;
            else if (speed > 0.3) steps = dx > 0 || base < 0 ? -1 : 0;
            else if (Math.abs(dx) > body.clientWidth * 0.4) steps = dx < 0 ? 1 : -1;
            if (steps) move(steps, dx || -steps, Math.abs(speed));
            else springBack(dx);
        };
        element.addEventListener('pointerup', drop);
        element.addEventListener('pointercancel', drop);

        // Header widths are only known once on screen, and change when the font arrives.
        const refresh = () => { if (element.isConnected && !headers.classList.contains('moving')) alignHeaders(); };
        document.fonts?.ready.then(refresh);
        new ResizeObserver(refresh).observe(track);
        // Crossing between the phone and wide layouts
        wideScreen.addEventListener('change', () => { if (element.isConnected) { run++; settle(); } });

        element.querySelectorAll('.mu-prose').forEach(text => text.parentElement.classList.add('has-prose'));
        showPanel();
        const parts = () => {
            const content = panels[index].firstElementChild;
            const groups = [...content.querySelectorAll('.mu-tile-group, .mu-hub-section')].filter(group => {
                const box = group.getBoundingClientRect();
                return box.right > 0 && box.left < window.innerWidth;
            });
            return groups.length ? groups : [content];
        };
        return {
            element,
            attached: layoutHeaders,
            get index() { return index; },
            get still() { return !headers.classList.contains('moving'); },
            show(i) { index = i; run++; settle(); onChange?.(i); },
            jump(i, enter, cover) { if (i !== index) return moveWide(i - index, enter, cover); },
            // Both panels travel together, one screen height (Start and the apps list)
            async slide(i) {
                const mine = ++run;
                const direction = Math.sign(i - index);
                const height = element.clientHeight;
                const heading = element.querySelector('.mu-title-bar');
                const corner = element.querySelector('.mu-corner');
                element.querySelectorAll('.mu-ghost').forEach(old => old.remove());
                const ghost = make('<div class="mu-ghost" aria-hidden="true"></div>');
                ghost.append(heading.cloneNode(true));
                if (index === 0) ghost.append(corner.cloneNode(true));
                element.append(ghost);
                const from = panels[index];
                moving.forEach(animation => animation.cancel());
                index = i;
                panels.forEach(panel => panel.classList.toggle('on', panel === from || panel === panels[i]));
                onChange?.(i);
                // Three switches in a recording of Windows 8.1 match entry 78 of its animation table.
                const options = { duration: 350, easing: 'cubic-bezier(0.11, 0.5, 0.24, 0.96)' };
                const leave = [{ transform: 'translateY(0px)' }, { transform: `translateY(${-direction * height}px)` }];
                const arrive = [{ transform: `translateY(${direction * height}px)` }, { transform: 'translateY(0px)' }];
                moving = [
                    animate(from, leave, options),
                    animate(ghost, leave, options),
                    ...[panels[i], heading, ...(i === 0 ? [corner] : [])].map(part => animate(part, arrive, options)),
                    // The arrow belongs to the page that has arrived.
                    animate(element.querySelector('.mu-arrow'), [{ opacity: 0 }, { opacity: 1 }], { duration: 140, delay: reduced() ? 0 : 210 })
                ];
                await Promise.all(moving.map(settled));
                ghost.remove();
                if (mine === run) settle();
            },
            get panel() { return panels[index]; },
            parts: () => [element.querySelector('.mu-title-bar'), headers, ...lines()],
            blocks: () => [element.querySelector('.mu-title-bar'), ...parts()]
        };
    }

    // ---------- shared markup ----------

    // Every phone keeps one colour, different from the three before it.
    const colors = new Map();
    function colorOf(device) {
        if (!colors.size) {
            const recent = [];
            allPhones().forEach(({ device: phone }) => {
                let pick = (phone.name.charCodeAt(0) + phone.name.length) % TILE_COLORS.length;
                while (recent.includes(pick)) pick = (pick + 3) % TILE_COLORS.length;
                recent.push(pick);
                if (recent.length > 3) recent.shift();
                colors.set(phone.codename, TILE_COLORS[pick]);
            });
        }
        return colors.get(device.codename);
    }

    // Windows 8 shades each tile between two neighbouring colours and fills icons with the
    // first. Windows Phone tiles are one flat colour. These are the eight pairs Windows 8 came
    // with; lime is not one of them, so those tiles take the purple.
    const SHADES = {
        '#2d89ef': ['#2672ec', '#2e8def'],
        '#00aba9': ['#008299', '#00a0b1'],
        '#2b5797': ['#094ab2', '#0a5bc4'],
        '#b91d47': ['#ac193d', '#bf1e4b'],
        '#99b433': ['#8c0095', '#a700ae'],
        '#da532c': ['#d24726', '#dc572e'],
        '#603cba': ['#5133ab', '#643ebf'],
        '#00a300': ['#008a00', '#00a600']
    };
    const tint = color => {
        const [from, to] = SHADES[color] || [color, color];
        return `--flat:${color};--from:${from};--to:${to}`;
    };

    const phoneRow = ({ device }) => `
        <a class="mu-row line" data-tilt draggable="false" href="${attr(urlOf({ name: 'device', id: device.codename }))}" data-device="${attr(device.codename)}">
            <span class="mu-thumb" style="${tint(colorOf(device))}"><img ${thumbAttributes(device.image)} loading="lazy" alt="" draggable="false"></span>
            <span class="mu-row-text"><span class="mu-large">${device.name}</span><span class="mu-subtle">${device.codename}</span></span>
        </a>`;

    // `art` is the tile picture of the wide layout; phones show a plain list
    const linkRow = (title, text, data, art, color) => `
        <a class="mu-row mu-card line" data-tilt ${data} style="${tint(color)}">
            <span class="mu-card-art" aria-hidden="true">${art}</span>
            <span class="mu-row-text"><span class="mu-large mu-wrap">${title}</span><span class="mu-subtle mu-wrap">${text}</span></span>
        </a>`;

    const allPhones = () => brands.flatMap(brand => brand.devices.map(device => ({ device, brand: brand.brand })));

    // ---------- home ----------

    const letterOf = device => /^[a-z]/i.test(device.name) ? device.name[0].toLowerCase() : '#';

    // Live tiles hold still until Start has arrived and rested for a moment.
    let quietUntil = 0;

    function createHome() {
        const phones = allPhones();

        // Phone sizes on a four column grid: medium 2x2, wide 4x2, small a single cell.
        const SIZES = ['medium', 'medium', 'small', 'small', 'medium', 'small', 'small', 'wide', 'medium', 'medium', 'medium', 'small', 'small', 'medium', 'small', 'small'];
        let count = 0;
        const tile = ({ device }, size) => {
            const number = count++;
            // Some medium tiles zoom in on the phone's screen.
            const look = size === 'medium' && number % 3 === 1 ? ' zoom' : size === 'wide' && number % 2 ? ' flip-side' : '';
            return `
                <a class="metro-tile mu-tile line ${SIZES[number % SIZES.length]} w-${size}${look}" data-tilt draggable="false" href="${attr(urlOf({ name: 'device', id: device.codename }))}" data-device="${attr(device.codename)}" aria-label="${attr(device.name)}" title="${attr(device.name)}">
                    <span class="metro-tile-inner">
                        <span class="metro-tile-front" style="${tint(colorOf(device))}">
                            <img ${thumbAttributes(device.image)} loading="lazy" alt="" draggable="false">
                            <span class="mu-tile-title">${device.name}<small>${systemNames(device)[0] || ''}</small></span>
                            <span class="mu-tile-name">${device.name}</span>
                        </span>
                        <span class="metro-tile-back" style="${tint(colorOf(device))}" aria-hidden="true">
                            ${tileInfo(device)}
                            <span class="mu-tile-name">${device.name}</span>
                        </span>
                    </span>
                </a>`;
        };

        // What a live tile can show when it turns over; a different one each time.
        function tileInfo(device) {
            const roms = device.firmwares || [];
            const specs = device.specs || {};
            const info = (value, unit, text, more = '') => `<span class="mu-tile-info"><span class="mu-tile-count"><b>${value}</b>${unit}</span><span class="mu-tile-systems">${text}</span>${more}</span>`;
            const list = roms.slice(0, 5).map(rom => `<span><b>${rom.version}</b> ${rom.region}</span>`).join('');
            const faces = [info(roms.length, roms.length === 1 ? ' rom' : ' roms', systemNames(device).join(', '), `<span class="mu-tile-list">${list}</span>`)];
            const display = /^([\d.]+)\s*["”]\s*(.*)$/.exec(specs.display || '');
            if (display) faces.push(info(display[1], '"', display[2]));
            const storage = /^([\d.]+)\s*GB/.exec(specs.storage || '');
            if (storage) faces.push(info(storage[1], ' GB', `storage${specs.ram ? `, ${specs.ram} ram` : ''}`));
            const battery = /^(\d+)\s*mAh/.exec(specs.battery || '');
            if (battery) faces.push(info(battery[1], ' mAh', 'battery'));
            return faces.join('');
        }

        // Wide Start is built from blocks one wide tile across, so sizes can vary without
        // leaving holes. Each entry lists the sizes in a block.
        const BLOCKS = {
            large: ['large'],
            wide: ['wide'],
            pair: ['medium', 'medium'],
            mixed: ['medium', 'small', 'small', 'small', 'small'],
            mixedLeft: ['small', 'small', 'small', 'small', 'medium']
        };
        const ORDERS = [
            ['large', 'wide', 'pair', 'mixed'],
            ['wide', 'pair', 'mixedLeft', 'large'],
            ['mixed', 'large', 'pair', 'wide', 'mixedLeft', 'pair'],
            ['pair', 'wide', 'mixed', 'large', 'mixedLeft', 'wide']
        ];
        const arrange = (list, group) => {
            const order = ORDERS[group % ORDERS.length];
            let html = '';
            for (let i = 0, step = 0; i < list.length; step++) {
                const name = order[step % order.length];
                const sizes = BLOCKS[name];
                if (sizes.length > list.length - i) continue;
                html += `<div class="mu-block ${name}">${sizes.map(size => tile(list[i++], size)).join('')}</div>`;
            }
            return html;
        };

        // The site's own tiles come first on wide screens; phones reach these by swiping.
        const appTile = (open, name, glyph, color) => `
            <button class="metro-tile mu-tile mu-app w-medium line" data-tilt data-open="${open}">
                <span class="metro-tile-front" style="${tint(color)}">${icon(glyph)}<span class="mu-tile-name">${name}</span></span>
            </button>`;
        const roms = phones.reduce((sum, { device }) => sum + (device.firmwares || []).length, 0);
        const apps = `
            <div class="mu-block">${appTile('search', 'search', 'find', '#2d89ef')}${appTile('2', 'guides', 'library', '#603cba')}</div>
            <div class="mu-block">
                <button class="metro-tile mu-tile mu-app w-wide line" data-tilt data-open="1">
                    <span class="metro-tile-front" style="${tint('#00aba9')}">${icon('phone')}<span class="mu-tile-title">${phones.length} phones<small>${roms} roms from ${brands.length} brands</small></span></span>
                </button>
            </div>
            <div class="mu-block">${appTile('3', 'tools', 'repair', '#da532c')}${appTile('4', 'about', 'help', '#2b5797')}</div>`;

        // Named groups like the Windows 8 Start screen. Phones run them together.
        const large = brands.filter(brand => brand.devices.length >= 3);
        const others = brands.filter(brand => brand.devices.length < 3);
        const pick = list => phones.filter(phone => list.some(brand => brand.brand === phone.brand));
        const group = (name, html, extra = '') => `<div class="mu-tile-group${extra}"><h2>${name}</h2><div class="mu-tile-grid">${html}</div></div>`;
        const tiles = group('wpdb', apps, ' mu-apps') +
            [...large.map(brand => [brand.brand, pick([brand])]), ['More phones', pick(others)]]
                .map(([name, list], i) => group(name, arrange(list, i))).join('');

        // The wide list can be sorted like the Windows 8.1 Apps view. Phones stay by name.
        const SORTS = {
            'by name': phone => letterOf(phone.device),
            'by brand': phone => phone.brand,
            'by version': phone => systemNames(phone.device)[0] || 'Other'
        };
        let sortedBy = 'by name';
        let groups = {};
        const listBy = sort => {
            groups = {};
            [...phones].sort((a, b) => a.device.name.localeCompare(b.device.name))
                .forEach(phone => (groups[SORTS[sort](phone)] ||= []).push(phone));
            return Object.keys(groups).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(name => `
            <div class="mu-group" data-letter="${attr(name)}">
                <button class="mu-letter line" aria-label="Jump to a group, now at ${attr(name)}"><span>${name}</span></button>
                ${groups[name].map(phoneRow).join('')}
            </div>`).join('');
        };

        const cards = html => `<div class="mu-cards">${html}</div>`;
        const guidePhoto = id => {
            const phone = phones.find(p => p.device.codename.toLowerCase() === id) || phones.find(p => p.brand.toLowerCase() === id) || phones[0];
            return `<img ${thumbAttributes(phone.device.image)} alt="" draggable="false">`;
        };
        const guideList = cards(guidePages().map((g, i) => linkRow(g.title, g.description, `href="guides.html#${attr(g.id)}" data-guide="${attr(g.id)}"`,
            guidePhoto(g.id.toLowerCase()), ['#99b433', '#603cba', '#2b5797', '#00aba9'][i % 4])).join(''));
        const toolList = cards(TOOLS.map(([name, text, url, glyph], i) => linkRow(name, text, `href="${attr(url)}" target="_blank" rel="noopener"`,
            icon(glyph), ['#2d89ef', '#00a300', '#da532c'][i % 3])).join(''));
        const about = `
            <img class="mu-logo line" src="/assets/site/wpdb-nobg.png" alt="wpdb" width="1200" height="242">
            <p class="line">wpdb is a community-maintained archive of Windows Phone firmware files and resources for devices that are not from Nokia or Microsoft.</p>
            <p class="line">Our mission is to preserve the legacy of Windows Phone by providing easy access to essential files for device recovery.</p>
            <p class="line mu-subtle">This project is not affiliated with Microsoft or any device manufacturers. All firmware files are the property of their respective owners.</p>
            <p class="line mu-subtle">Made with ❤️ by somerandomusername2 &amp; ACPI Fixed Feature Button, and LumiaDB.</p>
            <a class="mu-button line" data-tilt href="https://lumiadb.com" target="_blank" rel="noopener">visit LumiaDB</a>`;

        const pivot = createPivot({
            title: 'WPDB',
            onChange: labelHome,
            items: [
                { id: 'start', label: 'start', html: `<div class="mu-tiles">${tiles}</div>` },
                { id: 'phones', label: 'phones', html: listBy(sortedBy) },
                { id: 'guides', label: 'guides', html: guideList },
                { id: 'tools', label: 'tools', html: toolList },
                { id: 'about', label: 'about', html: `<div class="mu-prose">${about}</div>` }
            ]
        });
        pivot.element.addEventListener('click', event => {
            if (event.target.closest('.mu-letter')) openJumpList(groups, pivot.element);
            const open = event.target.closest('[data-open]')?.dataset.open;
            if (open === 'search') go({ name: 'search' });
            else if (open) openSection(Number(open), event.target.closest('.mu-tile'));
        });
        Metro.startLiveTiles(
            () => [...pivot.element.querySelectorAll(isWide() ? '.mu-tile[data-device]:not(.w-small)' : '.mu-tile[data-device]:not(.small)')],
            () => current?.name === 'home' && pivot.index === 0 && pivot.still && !fingerDown && performance.now() > quietUntil,
            {
                // Windows 8 tiles slide their news up; Windows Phone tiles flip over.
                slides: isWide,
                beforeTurn: tile => {
                    const faces = [...tile.querySelectorAll('.mu-tile-info')];
                    const next = (faces.findIndex(face => face.classList.contains('on')) + 1) % faces.length;
                    faces.forEach((face, i) => face.classList.toggle('on', i === next));
                }
            }
        );
        const wall = make('<div class="mu-wall" aria-hidden="true"><div></div></div>');
        const corner = make(`
            <div class="mu-corner">
                <button data-corner="standard"><span>standard site</span><img src="/favicon.svg" alt="" width="40" height="40"></button>
                <button data-corner="search" aria-label="Search">${icon('search')}</button>
            </div>`);
        const sorter = make(`
            <div class="mu-sort">
                <button class="mu-sort-now" aria-haspopup="true" aria-expanded="false"><span>${sortedBy}</span></button>
                <div class="mu-sort-list" hidden>${Object.keys(SORTS).map(name => `<button data-sort="${name}">${name}</button>`).join('')}</div>
            </div>`);
        const finder = make(`<button class="mu-find" aria-label="Search">${icon('search')}</button>`);
        pivot.element.querySelector('.mu-title-bar').append(sorter, finder);
        finder.addEventListener('click', () => go({ name: 'search' }));

        const sortNow = sorter.querySelector('.mu-sort-now');
        const sortList = sorter.querySelector('.mu-sort-list');
        const openSort = open => {
            sortNow.setAttribute('aria-expanded', open);
            sortList.hidden = !open;
            if (!open) return;
            sortList.querySelectorAll('button').forEach(button => button.setAttribute('aria-current', button.dataset.sort === sortedBy));
            sortList.querySelector('[aria-current="true"]').focus({ preventScroll: true });
            // WinJS showPopup
            animate(sortList, [{ transform: 'translateY(50px)' }, { transform: 'none' }], { duration: 367, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' });
            animate(sortList, [{ opacity: 0 }, { opacity: 1 }], { duration: 83 });
        };
        const phonePanel = pivot.element.querySelector('.mu-item[data-panel="1"]');
        let shownSort = sortedBy;
        const showSort = sort => {
            if (sort === shownSort) return;
            shownSort = sort;
            phonePanel.querySelector('.mu-scroll').innerHTML = listBy(sort);
            phonePanel.classList.toggle('words', sort !== 'by name');
            phonePanel.scrollLeft = phonePanel.scrollTop = 0;
        };
        sorter.addEventListener('click', event => {
            const pick = event.target.closest('button');
            if (pick === sortNow) { openSort(sortList.hidden); return; }
            if (!pick) return;
            openSort(false);
            sortNow.focus({ preventScroll: true });
            if (pick.dataset.sort === sortedBy) return;
            sortedBy = pick.dataset.sort;
            sortNow.firstElementChild.textContent = sortedBy;
            showSort(sortedBy);
            animate(phonePanel.querySelector('.mu-scroll'), [{ opacity: 0 }, { opacity: 1 }], { duration: 333 });
        });
        window.addEventListener('pointerdown', event => { if (!sortList.hidden && !sorter.contains(event.target)) openSort(false); }, true);
        sorter.addEventListener('keydown', event => {
            if (sortList.hidden) return;
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
            if (!step && event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            if (!step) { openSort(false); sortNow.focus({ preventScroll: true }); return; }
            const buttons = [...sortList.children];
            buttons[(buttons.indexOf(document.activeElement) + step + buttons.length) % buttons.length].focus({ preventScroll: true });
        });

        const arrow = make(`<button class="mu-round mu-arrow" aria-label="All phones">${icon('up')}</button>`);
        const minus = make(`<button class="mu-zoom" aria-label="Zoom out">${icon('minus')}</button>`);
        pivot.element.classList.add('mu-home');
        // Sections other than Start lie on this plain sheet. The Start background stays drawn
        // beneath it, ready for the way back.
        pivot.element.prepend(wall, make('<div class="mu-cover" aria-hidden="true"></div>'));
        pivot.element.append(corner, arrow, minus);
        corner.addEventListener('click', event => {
            const action = event.target.closest('button')?.dataset.corner;
            if (action === 'standard') switchInterface('standard');
            else if (action) go({ name: 'search' });
        });
        arrow.addEventListener('click', () => {
            if (pivot.index === 0) openSection(1);
            else back();
        });

        // The background drifts slower than the tiles.
        const startPanel = pivot.panel;
        startPanel.addEventListener('scroll', () => {
            if (isWide()) wall.firstChild.style.transform = `translateX(${-startPanel.scrollLeft * 0.25}px)`;
        }, { passive: true });
        const zoom = makeZoom(startPanel, pivot);
        minus.addEventListener('click', () => {
            if (pivot.index === 1) openJumpList(groups, pivot.element);
            else zoom.set(!zoom.out);
        });
        pivot.element.addEventListener('wheel', event => {
            if (!isWide() || !event.ctrlKey || pivot.index > 1) return;
            event.preventDefault();
            if (pivot.index === 0) zoom.set(event.deltaY > 0, event);
            else if (event.deltaY > 0 && !overlay) openJumpList(groups, pivot.element);
        }, { passive: false });
        // The zoom button shows for three seconds after the mouse moves, as in WinJS.
        let minusTimer = null;
        pivot.element.addEventListener('pointermove', event => {
            if (event.pointerType !== 'mouse') return;
            minus.classList.add('on');
            clearTimeout(minusTimer);
            minusTimer = setTimeout(() => minus.classList.remove('on'), 3000);
        });

        function labelHome(i) {
            const names = ['Start', 'Phones', 'Guides', 'Tools', 'About'];
            const element = document.querySelector('.mu-home') || home?.element;
            if (!element) return;
            element.dataset.section = i;
            element.querySelector('.mu-title').textContent = isWide() ? names[i] : 'WPDB';
            const listed = isWide() && i === 1;
            element.querySelectorAll('.mu-title-bar > :is(.mu-sort, .mu-find)').forEach(part => { part.hidden = !listed; });
            element.querySelector('.mu-arrow').setAttribute('aria-label', i ? 'Start' : 'All phones');
        }

        const grid = pivot.element.querySelector('.mu-tiles');
        // Tiles are always 150px, as in Windows 8.1; taller screens show more rows. 40px goes
        // to the group name, 10px to each gap. Only very low windows shrink them.
        const fitTiles = () => {
            if (!isWide() || !grid.clientHeight) return;
            const rows = Math.max(1, Math.floor((grid.clientHeight - 30) / 160));
            const size = Math.min(150, Math.floor((grid.clientHeight - 30) / rows) - 10);
            grid.style.setProperty('--rows', rows);
            grid.style.setProperty('--tile', `${Math.max(100, size - size % 2)}px`);
            grid.classList.toggle('one-row', rows === 1);
        };
        new ResizeObserver(fitTiles).observe(grid);

        return {
            name: 'home',
            zoom,
            label: () => {
                openSort(false);
                showSort(isWide() ? sortedBy : 'by name');
                labelHome(pivot.index);
            },
            heading: 'wpdb - Windows Phone Database',
            pivot,
            element: pivot.element,
            attached: () => {
                pivot.attached();
                // Before the entrance looks which groups are on screen, not a frame later.
                fitTiles();
            },
            parts: pivot.parts,
            blocks: pivot.blocks,
            buttons: [{ icon: 'find', label: 'search', run: () => go({ name: 'search' }) }],
            menu: [
                { label: 'share wpdb', icon: 'share', run: () => share('wpdb', new URL('./', location.href).href) },
                { label: 'source code', icon: 'world', run: () => window.open('https://github.com/doletrandat/wpdb', '_blank', 'noopener') }
            ]
        };
    }

    // Windows 8 sections of the home page are places of their own, so each gets a history
    // entry. Phones move between them by swiping instead.
    function openSection(i, tile) {
        if (!isWide()) { home.pivot.element.querySelector(`.mu-track .main[data-index="${i}"]`)?.click(); return; }
        history.pushState({ page: 'home', section: i, index: ++historyIndex }, '', './');
        showSection(i, tile);
    }

    async function showSection(i, tile) {
        const from = home.pivot.index;
        if (from === i) return;
        openBar(false);
        closePane();
        home.zoom.reset();
        if (from + i === 1) { home.pivot.slide(i); return; }
        if (tile && !reduced()) {
            const token = navigation;
            clearEffects();
            await launch(tile);
            if (token !== navigation || !splash) return;
            home.pivot.show(i);
            // The title is shared with Start, which the launch faded out.
            pageEffects.filter(animation => !splash.contains(animation.effect.target)).forEach(animation => animation.cancel());
            uncover();
            const entering = enterAnimations(home.blocks());
            pageEffects.push(...entering);
            await Promise.all(entering.map(settled));
            entering.forEach(animation => animation.cancel());
            return;
        }
        if (i < 2) home.pivot.jump(i, () => enterStart(EXIT_MS), [home.element.querySelector('.mu-cover')]);
        else home.pivot.jump(i);
    }

    // Semantic zoom for Start: the tiles shrink so the groups are easy to scan, and a
    // click on one zooms into it. 333ms, as in WinJS.
    function makeZoom(scroller, pivot) {
        const tiles = scroller.querySelector('.mu-tiles');
        const content = scroller.firstElementChild;
        const EASE = 'transform 0.333s ease-in-out';
        let out = false;
        let timer = null;

        const place = (x, scale, y = 0) => {
            tiles.style.transform = `translate(${x}px, ${y}px) scale(${scale})`;
            tiles.style.setProperty('--unscale', 1 / scale);
        };
        const reset = () => {
            clearTimeout(timer);
            out = false;
            pivot.element.classList.remove('zoomed', 'zooming');
            tiles.style.transition = tiles.style.transform = tiles.style.width = content.style.width = '';
            tiles.style.removeProperty('--unscale');
        };

        function set(next, at) {
            if (next === out || pivot.index !== 0 || !isWide()) return;
            clearTimeout(timer);
            const time = reduced() ? 0 : 333;
            const before = scroller.scrollLeft;
            let scale = 1;
            let y = 0;
            if (next) {
                const margin = parseFloat(getComputedStyle(content).paddingLeft);
                const width = tiles.children[tiles.children.length - 1].getBoundingClientRect().right - tiles.getBoundingClientRect().left;
                scale = Math.min(0.65, Math.max(0.35, (scroller.clientWidth - margin * 2) / width));
                y = tiles.clientHeight * (1 - scale) * 0.4;
                // The scroll area has to shrink along with the tiles.
                tiles.style.width = `${width}px`;
                content.style.width = `${width * scale + margin * 2}px`;
                scroller.scrollLeft = before * scale;
                tiles.style.transition = 'none';
                place(scroller.scrollLeft - before, 1);
            } else {
                const group = at?.target?.closest('.mu-tile-group') || tiles.children[0];
                const target = group.offsetLeft;
                const from = new DOMMatrix(getComputedStyle(tiles).transform);
                tiles.style.width = content.style.width = '';
                pivot.element.classList.remove('zoomed'); // it limits how far Start scrolls
                scroller.scrollLeft = target;
                tiles.style.transition = 'none';
                place(from.m41 + scroller.scrollLeft - before, from.a, from.m42);
            }
            void tiles.offsetWidth;
            pivot.element.classList.toggle('zoomed', next);
            pivot.element.classList.add('zooming');
            tiles.style.transition = time ? EASE : 'none';
            place(0, scale, y);
            timer = setTimeout(() => {
                if (next) pivot.element.classList.remove('zooming');
                else reset();
            }, time);
            out = next;
        }

        // While zoomed out a click picks a group instead of opening a tile.
        tiles.addEventListener('click', event => {
            if (!out) return;
            event.preventDefault();
            event.stopPropagation();
            set(false, event);
        }, true);

        // Pinch
        let spread = 0;
        const distance = touches => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
        scroller.addEventListener('touchstart', event => { spread = event.touches.length === 2 ? distance(event.touches) : 0; }, { passive: true });
        scroller.addEventListener('touchmove', event => {
            if (!spread || event.touches.length !== 2 || !isWide()) return;
            event.preventDefault();
            const ratio = distance(event.touches) / spread;
            if (ratio < 0.8 && !out) { set(true); spread = 0; }
            else if (ratio > 1.25 && out) { set(false, event); spread = 0; }
        }, { passive: false });

        return { set, reset, get out() { return out; } };
    }

    // ---------- jump list ----------

    function openJumpList(groups, page) {
        const words = !!page.querySelector('.mu-item.on.words');
        const letters = words ? [...page.querySelectorAll('.mu-item.on .mu-group')].map(group => group.dataset.letter) : ['#', ...'abcdefghijklmnopqrstuvwxyz'];
        const list = make(`
            <div class="mu-jump${words ? ' words' : ''}" role="dialog" aria-label="Jump to a group">
                ${letters.map(l => `<button data-letter="${attr(l)}" data-tilt ${groups[l] ? '' : 'disabled'}>${l}</button>`).join('')}
            </div>`);
        app.appendChild(list);
        const wide = isWide();
        const panel = page.querySelector('.mu-item.on');
        const zoomed = wide ? semanticZoom(panel, list, true) : swivel(list, true);
        list.querySelector('button:enabled').focus({ preventScroll: true });
        openOverlay(async () => {
            list.style.pointerEvents = 'none';
            if (wide) {
                const back = semanticZoom(panel, list, false);
                zoomed.forEach(animation => animation.cancel());
                await Promise.all(back.map(settled));
                back.forEach(animation => animation.cancel());
            } else await swivel(list, false);
            list.remove();
        });

        list.addEventListener('click', event => {
            const letter = event.target.closest('button')?.dataset.letter;
            if (letter) {
                const group = [...page.querySelectorAll('.mu-group')].find(item => item.dataset.letter === letter);
                const scroller = group.closest('.mu-item');
                if (isWide()) scroller.scrollLeft += group.getBoundingClientRect().left - scroller.firstElementChild.getBoundingClientRect().left - scroller.scrollLeft;
                else scroller.scrollTop = group.offsetTop + scroller.firstElementChild.offsetTop;
            }
            history.back();
        });
    }

    // WinJS SemanticZoom: both views scale by 0.65 while they cross-fade.
    function semanticZoom(near, far, out) {
        const options = { duration: 333, easing: 'ease-in-out', direction: out ? 'normal' : 'reverse' };
        return [
            animate(near, [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.65)', opacity: 0 }], options),
            animate(home.element.querySelector('.mu-arrow'), [{ opacity: 1 }, { opacity: 0 }], options),
            animate(far, [{ transform: `scale(${1 / 0.65})`, opacity: 0 }, { transform: 'none', opacity: 1 }], options)
        ];
    }

    // Read off a 1080p film of a Windows Phone 8.1 jump list: each row turns up from edge-on
    // just after the row above it, and they fall away in the same order.
    async function swivel(list, entering) {
        const tiles = [...list.children];
        const flat = 'perspective(999px) rotateX(0deg)';
        const tops = tiles.map(tile => tile.offsetTop);
        const rows = [...new Set(tops)];
        await Promise.all(tiles.map((tile, i) => settled(animate(tile, entering
            ? [{ transform: 'perspective(999px) rotateX(90deg)' }, { transform: flat }]
            : [{ transform: flat }, { transform: 'perspective(999px) rotateX(-90deg)' }],
            {
                duration: entering ? 125 : 85,
                delay: reduced() ? 0 : rows.indexOf(tops[i]) * (entering ? 17 : 20),
                easing: 'cubic-bezier(0.333, 0.667, 0.667, 1)'
            }))));
        // Finished animations would override the press tilt.
        if (entering) tiles.forEach(tile => tile.getAnimations().forEach(a => a.cancel()));
    }

    // An extra history entry lets the phone's back button close the overlay.
    function openOverlay(close) {
        overlay = { close };
        history.pushState({ ...history.state, index: ++historyIndex, overlay: true }, '');
    }

    // ---------- tap and hold ----------

    const HOLD_MS = 500;
    const EASE_SINK = 'cubic-bezier(0.5, 0, 0.5, 1)'; // ExponentialEase, Exponent=2, EaseInOut

    function holdItems(target) {
        const device = target.closest('[data-device]');
        if (device) {
            const url = new URL(urlOf({ name: 'device', id: device.dataset.device }), location.href).href;
            const name = allPhones().find(p => p.device.codename === device.dataset.device).device.name;
            return { anchor: device, items: [['share', () => share(name, url), 'share'], ['copy link', () => copy(url), 'link']] };
        }
        const download = target.closest('.mu-download');
        if (download) {
            const url = download.querySelector('[data-copy]').dataset.copy;
            return { anchor: download, items: [['share download', () => share(document.title, url)], ['copy link', () => copy(url)]] };
        }
        return null;
    }

    // Toolkit ContextMenu: the page sinks back while the menu unfolds next to the item.
    function openHoldMenu({ anchor, items }) {
        const page = current.element;
        const box = anchor.getBoundingClientRect();
        const layer = make(`
            <div class="mu-hold"><div class="mu-menu" role="menu">
                ${items.map(([label]) => `<button role="menuitem">${label}</button>`).join('')}
            </div></div>`);
        const menu = layer.firstElementChild;
        app.appendChild(layer);
        const height = menu.offsetHeight;
        const below = box.bottom + height + 8 < window.innerHeight - 54;
        menu.style.top = `${Math.max(8, below ? box.bottom + 4 : box.top - height - 4)}px`;
        menu.style.transformOrigin = below ? '50% 0' : '50% 100%';

        navigator.vibrate?.(15);
        Metro.releaseTilt();
        // The held item stays bright while everything else dims.
        const line = anchor.closest('.line');
        anchor.classList.add('held');
        line?.classList.add('lit');
        page.classList.add('sunk');
        const sink = animate(page, [{ transform: 'none' }, { transform: 'scale(0.94)' }], { duration: 420, easing: EASE_SINK });
        // A line draws across, then opens into the menu.
        animate(menu, [{ transform: 'scale(0, 0.02)' }, { transform: 'scale(1, 0.02)', offset: 300 / 420 }, { transform: 'scale(1, 1)' }], { duration: 420 });

        openOverlay(async () => {
            layer.remove(); // the menu goes at once, the page takes its time (ContextMenu.cs)
            anchor.classList.remove('held');
            line?.classList.remove('lit');
            page.classList.remove('sunk');
            sink.cancel();
            animate(page, [{ transform: 'scale(0.94)' }, { transform: 'none' }], { duration: 420, easing: EASE_SINK })
                .finished.then(animation => animation.cancel(), () => { });
        });
        menu.querySelector('button').focus({ preventScroll: true });
        layer.addEventListener('click', event => {
            const index = [...menu.children].indexOf(event.target.closest('button'));
            // Run first: sharing is only allowed directly inside a tap.
            if (index >= 0) items[index][1]();
            history.back();
        });
    }

    let hold = null;
    const cancelHold = () => { clearTimeout(hold?.timer); hold = null; };

    stage.addEventListener('pointerdown', event => {
        cancelHold();
        if (!event.isPrimary || event.pointerType === 'mouse' || overlay) return;
        const options = holdItems(event.target);
        if (!options) return;
        hold = {
            x: event.clientX,
            y: event.clientY,
            timer: setTimeout(() => {
                hold = null;
                if (isWide() && options.anchor.matches('.mu-tile')) { Metro.releaseTilt(); select(options.anchor); }
                else openHoldMenu(options);
                window.addEventListener('pointerup', () => swallowClick(app), { once: true, capture: true });
            }, HOLD_MS)
        };
    });
    stage.addEventListener('pointermove', event => {
        if (hold && Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > 8) cancelHold();
    });
    ['pointerup', 'pointercancel'].forEach(type => stage.addEventListener(type, cancelHold));
    // Holding also asks for Android's own menu. A mouse keeps the browser's right-click menu.
    let lastPointer = 'mouse';
    window.addEventListener('pointerdown', event => { lastPointer = event.pointerType; }, true);
    stage.addEventListener('contextmenu', event => {
        if (lastPointer !== 'mouse') {
            if (holdItems(event.target)) event.preventDefault();
            return;
        }
        // Windows 8 shows the app bar on right-click. Text, fields, outside links and
        // Shift+right-click keep the browser's own menu.
        if (!isWide() || event.shiftKey || event.target.closest('input, a:not([data-device], [data-guide])') || String(getSelection())) return;
        event.preventDefault();
        if (home.zoom.out) return;
        const tile = event.target.closest('.mu-tile[data-device]');
        if (tile && tile !== selected) select(tile);
        else openBar(!bar.classList.contains('open'));
    });
    scrim.addEventListener('contextmenu', event => { event.preventDefault(); openBar(false); });

    // ---------- charms, search and settings panes ----------

    const charms = app.querySelector('.mu-charms');
    const clock = app.querySelector('.mu-clock');
    let pane = null;

    function showCharms(on) {
        if (on === charms.classList.contains('on')) return;
        if (on) {
            const now = new Date();
            clock.firstChild.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
            clock.lastChild.innerHTML = `${now.toLocaleDateString([], { weekday: 'long' })}<br>${now.toLocaleDateString([], { month: 'long', day: 'numeric' })}`;
        }
        charms.classList.toggle('on', on);
        clock.classList.toggle('on', on);
    }

    // WinJS showPanel and hidePanel: in from 364px in 550ms
    function openPane(element, focus) {
        closePane();
        showCharms(false);
        openBar(false);
        pane = element;
        app.insertBefore(element, toast);
        animate(element, [{ transform: 'translateX(364px)' }, { transform: 'none' }], { duration: 550, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' });
        focus?.focus({ preventScroll: true });
    }

    function closePane() {
        if (!pane) return;
        const leaving = pane;
        pane = null;
        leaving.style.pointerEvents = 'none';
        if (leaving.contains(document.activeElement)) document.activeElement.blur();
        settled(animate(leaving, [{ transform: 'none' }, { transform: 'translateX(364px)' }], { duration: 550, easing: 'cubic-bezier(0.1, 0.9, 0.2, 1)' })).then(() => leaving.remove());
    }

    function openSearch(typed = '') {
        const search = createSearch(typed, true);
        openPane(search.element, search.element.querySelector('input'));
    }

    function openSettings() {
        const element = make(`
            <section class="mu-pane mu-settings" aria-label="Settings">
                <header><button class="mu-round" aria-label="Close">${icon('backLarge')}</button><h2>Settings</h2></header>
                <div>
                    <button data-do="about">About</button>
                    <button data-do="source">Source code</button>
                    <button data-do="share">Share wpdb</button>
                    <button data-do="standard">Standard site</button>
                </div>
            </section>`);
        element.addEventListener('click', event => {
            const button = event.target.closest('button');
            if (!button) return;
            closePane();
            const action = button.dataset.do;
            if (action === 'about') current === home ? home.pivot.index !== 4 && openSection(4) : go({ name: 'home', pivot: 4 });
            else if (action === 'source') window.open('https://github.com/doletrandat/wpdb', '_blank', 'noopener');
            else if (action === 'share') share('wpdb', new URL('./', location.href).href);
            else if (action === 'standard') switchInterface('standard');
        });
        openPane(element, element.querySelector('header button'));
        // The commands arrive as a page of their own (SettingsFlyout.js).
        enterAnimations([element.querySelector('div')]);
    }

    charms.addEventListener('click', event => {
        const charm = event.target.closest('button')?.dataset.charm;
        showCharms(false);
        if (charm === 'search') openSearch();
        else if (charm === 'share') share(document.title, location.href);
        else if (charm === 'settings') openSettings();
        else if (charm === 'start') {
            if (current !== home) go({ name: 'home', pivot: 0 }, 'backward');
            else if (home.pivot.index) openSection(0);
        }
    });

    // Without overflow: clip (Safari before 16), typing in a pane that is still sliding in
    // scrolls the whole interface sideways.
    app.addEventListener('scroll', () => { app.scrollLeft = app.scrollTop = 0; });

    // The mouse calls the charms from either right-hand corner; they leave with it.
    window.addEventListener('pointermove', event => {
        if (event.pointerType !== 'mouse' || !isWide() || event.buttons) return;
        const right = window.innerWidth - event.clientX;
        if (right <= 6 && (event.clientY <= 6 || event.clientY >= window.innerHeight - 6)) showCharms(true);
        else if (right > 170) showCharms(false);
    });

    // Anything outside an open pane closes it.
    window.addEventListener('pointerdown', event => {
        if (pane && !pane.contains(event.target)) closePane();
        if (!charms.contains(event.target)) showCharms(false);
    }, true);

    // Edge swipes: bottom for the app bar, right for the charms
    let edge = null;
    window.addEventListener('pointerdown', event => {
        edge = null;
        if (!isWide() || event.pointerType === 'mouse' || !event.isPrimary) return;
        if (window.innerHeight - event.clientY < 24) edge = { side: 'bottom', at: event.clientY };
        else if (window.innerWidth - event.clientX < 24) edge = { side: 'right', at: event.clientX };
    }, true);
    window.addEventListener('touchmove', event => {
        if (!edge) return;
        event.preventDefault();
        const touch = event.touches[0];
        if (edge.at - (edge.side === 'right' ? touch.clientX : touch.clientY) < 30) return;
        if (edge.side === 'right') showCharms(true);
        else openBar(true);
        edge = null;
    }, { passive: false });

    // ---------- device ----------

    const hub = sections => `<div class="mu-hub">${sections.map(([title, html]) => `<section class="mu-hub-section"><h2>${title}</h2><div class="mu-hub-columns">${html}</div></section>`).join('')}</div>`;

    // A box with CSS columns does not grow to hold them, so set each width by hand.
    function fitHub(element) {
        const columns = [...element.querySelectorAll('.mu-hub-columns')];
        if (!columns.length) return;
        element.querySelector('.mu-scroll').classList.add('has-hub');
        const fit = () => columns.forEach(box => {
            box.style.width = '';
            box.style.width = `${box.scrollWidth}px`;
        });
        new ResizeObserver(fit).observe(element.querySelector('.mu-body'));
        document.fonts?.ready.then(fit);
    }

    function createDevice(codename) {
        const match = allPhones().find(p => p.device.codename === codename);
        if (!match) return null;
        const { device, brand } = match;
        const model = device.model || device.codename;
        const firmwares = device.firmwares || [];
        const guide = resolveGuide(device.guide ? device.codename : usesFfutool(device) ? 'hp' : brand.toLowerCase(), brands, guides);

        const download = (entry, label) => {
            const url = attr(getUrl(brand, model, entry));
            return `
                <div class="mu-download">
                    <a class="mu-button" data-tilt href="${url}">${label} <span>${(entry.size || '').replace(/^([\d.]+)\s*([KMG])B?$/, '$1 $2B')}</span></a>
                    <button class="mu-round" data-copy="${url}" aria-label="Copy link">${icon('copy')}</button>
                </div>`;
        };

        const roms = firmwares.map(fw => `
            <article class="mu-rom line">
                <h2 class="mu-large mu-wrap">${fw.version}</h2>
                <p class="mu-subtle">${[fw.type, fw.region].filter(Boolean).join(', ')}</p>
                <p class="mu-subtle">${fw.os_version || ''}</p>
                ${fw.files?.length ? fw.files.map(f => download(f, f.type)).join('') : download(fw, 'download')}
            </article>`).join('') || '<p class="mu-empty line">no roms yet</p>';

        const specs = Object.entries(device.specs || {}).map(([key, value]) => `
            <div class="mu-spec line"><dt class="mu-subtle">${isWide() && /^(cpu|gpu|ram)$/i.test(key) ? key.toUpperCase() : key}</dt><dd>${value}</dd></div>`).join('') || '<p class="mu-empty line">no specs yet</p>';

        const photo = `<span class="mu-hero-photo" style="${tint(colorOf(device))}"><img ${thumbAttributes(device.image)} alt="${attr(device.name)}" draggable="false"></span>`;
        const facts = `
            <dl>
                <dt class="mu-subtle">codename</dt><dd>${device.codename}</dd>
                <dt class="mu-subtle">flashing tool</dt><dd>${device.required_tool || 'Unknown'}</dd>
            </dl>`;
        const note = device.notes ? `<div class="mu-note line"><b>${isWide() ? 'Important' : 'important'}</b><p>${device.notes}</p></div>` : '';
        // Windows 8.1 apps lay everything out on one long page (the Hub control).
        const pivot = createPivot(isWide() ? {
            title: device.name,
            items: [{
                id: 'hub', label: device.name, html: hub([
                    [device.model || brand, photo + facts + note],
                    ['Downloads', roms],
                    ['Specifications', `<dl>${specs}</dl>`]
                ])
            }]
        } : {
            title: device.name.toUpperCase(),
            items: [
                {
                    id: 'downloads', label: 'downloads', html: `
                        <div class="mu-hero line">${photo}${facts}</div>
                        ${note}
                        ${roms}`
                },
                { id: 'specs', label: 'specs', html: `<dl>${specs}</dl>` }
            ]
        });
        fitHub(pivot.element);
        pivot.element.addEventListener('click', event => {
            const button = event.target.closest('[data-copy]');
            if (button) copy(button.dataset.copy);
        });

        const buttons = [
            { icon: 'back', label: 'back', run: back },
            { icon: 'find', label: 'search', run: () => go({ name: 'search' }) }
        ];
        if (guide) buttons.splice(1, 0, { icon: 'library', label: 'guide', run: () => go({ name: 'guide', id: guide.id }) });
        return {
            name: 'device',
            heading: `${device.name} - wpdb`,
            element: pivot.element,
            attached: pivot.attached,
            parts: pivot.parts,
            blocks: pivot.blocks,
            buttons,
            menu: [
                { label: 'share', icon: 'share', run: () => share(device.name, location.href) },
                { label: 'all phones', icon: 'phone', run: () => { go({ name: 'home', pivot: 1 }, 'backward'); } }
            ]
        };
    }

    // ---------- guides ----------

    function guidePages() {
        const custom = allPhones().filter(p => p.device.guide).map(p => p.device.codename);
        return [...Object.keys(STANDARD_GUIDES), ...custom].map(id => resolveGuide(id, brands, guides)).filter(Boolean);
    }

    function createGuide(id) {
        const pages = guidePages();
        const wanted = resolveGuide(id, brands, guides);
        const start = pages.findIndex(page => page.id === wanted?.id);
        if (start < 0) return null;

        const shown = isWide() ? [pages[start]] : pages;
        const pivot = createPivot({
            title: isWide() ? pages[start].title : 'GUIDES',
            start: isWide() ? 0 : start,
            items: shown.map(page => ({
                id: page.id,
                label: page.label,
                html: `<div class="mu-prose">
                    <p class="line mu-lead">${page.description}</p>
                    ${page.steps.map((step, i) => `<div class="mu-step line"><span aria-hidden="true">${i + 1}</span><div><h2>${step.title}</h2><p>${step.text}</p></div></div>`).join('')}
                    <p class="line mu-subtle">We are not responsible for bricked devices. Flashing firmware always carries a risk.</p>
                </div>`
            })),
            onChange: i => { if (!isWide()) history.replaceState(history.state, '', `#${encodeURIComponent(shown[i].id)}`); }
        });
        return {
            name: 'guide',
            heading: 'guides - wpdb',
            element: pivot.element,
            attached: pivot.attached,
            parts: pivot.parts,
            blocks: pivot.blocks,
            buttons: [
                { icon: 'back', label: 'back', run: back },
                { icon: 'find', label: 'search', run: () => go({ name: 'search' }) }
            ],
            menu: [{ label: 'all phones', icon: 'phone', run: () => { go({ name: 'home', pivot: 1 }, 'backward'); } }]
        };
    }

    // ---------- search ----------

    // `pane`: the Windows 8 search pane, which floats over the page and leaves no history
    function createSearch(typed = '', pane = false) {
        const element = make(`
            <section class="${pane ? 'mu-pane mu-search-pane' : 'mu-page'}" tabindex="-1">
                ${pane ? '<header><h2>Search</h2></header>' : titleBar('SEARCH')}
                <div class="mu-search"><input type="search" aria-label="Search phones" placeholder="${pane ? 'Phone' : 'phone'}, brand or codename" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button class="mu-clear" aria-label="Clear" hidden>${icon('cancel')}</button></div>
                <div class="mu-results" aria-live="polite"><div class="mu-scroll"></div></div>
            </section>`);
        const input = element.querySelector('input');
        makeElastic(element.querySelector('.mu-results'));
        const results = element.querySelector('.mu-scroll');
        // Scrolling the results puts the keyboard away.
        results.parentElement.addEventListener('touchmove', () => input.blur(), { passive: true });
        const phones = allPhones();
        const saved = !pane && history.state?.query || typed;

        const clear = element.querySelector('.mu-clear');
        clear.addEventListener('click', () => {
            input.value = '';
            input.dispatchEvent(new Event('input'));
            input.focus();
        });

        const search = () => {
            clear.hidden = !input.value;
            const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
            const found = words.length ? phones.filter(({ device, brand }) => {
                const text = `${brand} ${device.name} ${device.codename}`.toLowerCase();
                return words.every(word => text.includes(word));
            }) : [];
            results.innerHTML = found.length ? found.map(phoneRow).join('')
                : words.length ? '<p class="mu-empty">no phones found</p>' : '';
        };
        input.addEventListener('input', () => {
            search();
            if (!pane) history.replaceState({ ...history.state, query: input.value }, '');
        });
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            if (pane) results.querySelector('a')?.click();
            else input.blur();
        });
        input.value = saved;
        search();
        return {
            name: 'search',
            heading: 'search - wpdb',
            element,
            // Typed on another page: take over the keyboard as soon as this one shows.
            focus: typed && (() => {
                input.value = queued ?? typed;
                queued = null;
                input.dispatchEvent(new Event('input'));
                input.focus({ preventScroll: true });
            }),
            entered: () => { if (!saved) input.focus({ preventScroll: true }); },
            parts: () => [element.querySelector('.mu-title-bar'), element.querySelector('.mu-search'), ...results.children],
            blocks: () => [element.querySelector('.mu-title-bar'), element.querySelector('.mu-search'), results],
            buttons: [{ icon: 'back', label: 'back', run: back }],
            menu: [{ label: 'all phones', icon: 'phone', run: () => { go({ name: 'home', pivot: 1 }, 'backward'); } }]
        };
    }

    async function share(title, url) {
        if (!navigator.share) return copy(url);
        try {
            await navigator.share({ title, url });
        } catch { /* closed without sharing */ }
    }

    // ---------- navigation ----------

    function currentRoute() {
        if (history.state?.page === 'search') return { name: 'search' };
        const device = new URLSearchParams(location.search).get('device');
        if (device) return { name: 'device', id: device };
        if (/\/guides(\.html)?$/.test(location.pathname)) {
            let id = location.hash.slice(1);
            try { id = decodeURIComponent(id); } catch { /* keep as typed */ }
            return id ? { name: 'guide', id } : { name: 'home', pivot: history.state?.section ?? 2 };
        }
        return { name: 'home', pivot: history.state?.section };
    }

    function urlOf(route) {
        if (route.name === 'device') return `./?device=${encodeURIComponent(route.id)}`;
        if (route.name === 'guide') return `guides.html#${encodeURIComponent(route.id)}`;
        return route.name === 'home' ? './' : location.href;
    }

    function go(route, direction = 'forward', picked = null) {
        if (route.name === 'search' && isWide()) { openSearch(); return; }
        history.pushState({ page: route.name, index: ++historyIndex, section: route.pivot }, '', urlOf(route));
        show(route, direction, picked);
    }

    function back() {
        if (historyIndex > 0) {
            history.back();
        } else {
            // Opened from a link: there is no earlier page of ours to return to.
            history.replaceState({ page: 'home', index: 0 }, '', './');
            show({ name: 'home' }, 'backward');
        }
    }

    window.addEventListener('popstate', event => {
        const index = event.state?.index ?? 0;
        const direction = index < historyIndex ? 'backward' : 'forward';
        historyIndex = index;
        openBar(false);
        if (overlay) {
            overlay.close();
            overlay = null;
            return;
        }
        // Forward into an overlay that is closed now: same page, nothing to show.
        if (event.state?.overlay && direction === 'forward' && current && event.state.page === current.name) return;
        // After a back swipe the browser has already animated the page.
        show(currentRoute(), direction, null, event.hasUAVisualTransition === true);
    });

    function build(route) {
        if (route.name === 'device') return createDevice(route.id) || home;
        if (route.name === 'guide') return createGuide(route.id) || home;
        if (route.name === 'search') return createSearch(route.typed);
        const section = route.pivot ?? (isWide() ? 0 : undefined);
        if (section !== undefined && section !== home.pivot.index) home.pivot.show(section);
        return home;
    }

    // WinJS exitPage and enterPage, with the values Windows 8.1 used.
    const ROWS_MS = 300; // long lists turn as quickly as Start does
    const EXIT_MS = 117;
    function enterAnimations(blocks) {
        return blocks.flatMap((block, i) => {
            const delay = reduced() ? 0 : Math.min(i * 83, 333);
            const easing = 'cubic-bezier(0.1, 0.9, 0.2, 1)';
            return [
                animate(block, [{ transform: 'translateX(100px)' }, { transform: 'none' }], { duration: 1000, delay, easing }),
                animate(block, [{ opacity: 0 }, { opacity: 1 }], { duration: 170, delay, easing })
            ];
        });
    }

    // Start and app launches use the storyboards Windows keeps in its theme (uxtheme's
    // GetThemeAnimationTransform, class "Animations", unnamed ids 56 to 62). Which one belongs
    // to what was checked against a recording of Windows 8. The table leaves distances to the
    // caller, so how far Start travels was measured: 180px, the same on two PCs.
    const FAST_IN = 'cubic-bezier(0.1, 0.9, 0.2, 1)';
    const START_FADE = 100;
    function enterStart(spent = 0) {
        quietUntil = performance.now() + 2000;
        const at = ms => reduced() ? 0 : Math.max(0, ms - spent);
        const { element, panel, index } = home.pivot;
        const fade = (name, duration, delay) => animate(element.querySelector(name), [{ opacity: 0 }, { opacity: 1 }], { duration, delay: at(delay) });
        // All of Start slides in as one surface while its columns appear one after another,
        // each growing from its left edge. Fitted to 1080p recordings of Windows 8.1.
        const surface = index === 0 ? panel.querySelector('.mu-tiles') : panel;
        const columns = new Map();
        if (index === 0) {
            for (const part of surface.querySelectorAll('.mu-tile-group h2, .mu-tile-grid > *')) {
                const box = part.getBoundingClientRect();
                if (!box.width || box.right <= 0 || box.left >= window.innerWidth) continue;
                const left = Math.round(box.left);
                if (!columns.has(left)) columns.set(left, []);
                columns.get(left).push([part, box]);
            }
        } else columns.set(0, [[panel, panel.getBoundingClientRect()]]);
        const area = surface.getBoundingClientRect();
        const fill = 'backwards'; // finished tiles give up their layers; the surface keeps its own
        const middle = (Math.max(0, area.top) + Math.min(window.innerHeight, area.bottom)) / 2;
        return [
            animate(surface, [{ transform: 'translateX(180px)' }, { transform: 'none' }], { duration: 700, delay: at(83), easing: FAST_IN }),
            ...[...columns].sort(([a], [b]) => a - b).flatMap(([, parts], i) => {
                const wait = Math.min(200, i * 33);
                return parts.flatMap(([part, box]) => {
                    const transformOrigin = `0 ${Math.round(middle - box.top)}px`;
                    return [
                        animate(part, [{ opacity: 0 }, { opacity: 1 }], { duration: 133, delay: at(100 + wait), fill }),
                        animate(part, [{ transform: 'scale(0.757)', transformOrigin }, { transform: 'none', transformOrigin }], { duration: 450, delay: at(100 + wait), easing: FAST_IN, composite: part === surface ? 'add' : 'replace', fill })
                    ];
                });
            }),
            fade('.mu-title-bar', 250, 166),
            fade('.mu-corner', 250, 166),
            fade('.mu-arrow', 167, 450)
        ];
    }

    let pageEffects = [];
    let splash = null;
    let finishLeaving = null; // removes the page that is still fading out

    function clearEffects() {
        pageEffects.forEach(animation => animation.cancel());
        pageEffects = [];
        splash?.remove();
        splash = null;
    }

    // The new window: a splash screen in the colour of what was picked
    function makeSplash(face, picture) {
        splash = make(`<div class="mu-splash" aria-hidden="true"><div class="mu-window"><div class="mu-splash-logo" style="${face.style.cssText}"></div></div></div>`);
        const window = splash.querySelector('.mu-splash-logo');
        window.append(picture.cloneNode(true));
        stage.appendChild(splash);
        return window;
    }

    // Opened from a tile: Start drops away, the tile turns until it is edge-on, and the
    // window swings in behind it, a little too far and back.
    async function launch(tile) {
        const area = stage.getBoundingClientRect();
        const box = tile.getBoundingClientRect();
        const front = tile.cloneNode(false);
        front.removeAttribute('href');
        front.classList.remove('line', 'lit', 'selected');
        front.append(tile.querySelector(tile.querySelector('.is-flipped') ? '.metro-tile-back' : '.metro-tile-front').cloneNode(true));
        front.style.cssText = `position:absolute;left:${box.left - area.left}px;top:${box.top - area.top}px;width:${box.width}px;height:${box.height}px`;
        const face = makeSplash(tile.querySelector('.metro-tile-front'), tile.querySelector('img, .mu-icon'));
        splash.append(front);
        const x = box.left + box.width / 2 - area.left - area.width / 2;
        const y = box.top + box.height / 2 - area.top - area.height / 2;
        const depth = `perspective(${Math.round(area.width * 5)}px)`;
        // Never smaller than the tile it takes over from
        const from = Math.max(0.36, box.height * 1.33 / area.height);
        const { element, panel } = home.pivot;
        tile.style.visibility = 'hidden';

        // Start shrinks towards the middle of the screen (57)
        const scroller = panel.firstElementChild;
        const view = scroller.getBoundingClientRect();
        scroller.style.transformOrigin = `${area.left + area.width / 2 - view.left}px ${area.top + area.height / 2 - view.top}px`;
        const gone = { duration: 100 };
        const swing = animate(face, [
            { transform: `${depth} rotateY(-90deg)` },
            { transform: `${depth} rotateY(0deg)` }
        ], { duration: 570, delay: 150, easing: 'cubic-bezier(0.41, 0.52, 0.6, 1.4)' });
        pageEffects.push(
            animate(scroller, [{ transform: 'none', opacity: 1 }, { transform: 'scale(0.64)', opacity: 0 }], { ...gone, easing: 'cubic-bezier(0.3, 0.34, 0.56, 0.79)' }),
            ...['.mu-title-bar', '.mu-corner', '.mu-arrow'].map(name => animate(element.querySelector(name), [{ opacity: 1 }, { opacity: 0 }], gone)),
            // The tile (62, target 1). It grows by a third on its way.
            animate(front, [{ transform: 'none' }, { transform: `translate(${-x * 0.4}px, ${-y * 0.4}px) scale(1.33)` }], { duration: 250, easing: 'ease' }),
            animate(front.firstChild, [{ transform: `${depth} rotateY(0deg)` }, { transform: `${depth} rotateY(90deg)` }], { duration: 183, easing: 'ease' }),
            // The window (62, targets 2 and 8). Where it starts from was measured in the recording.
            animate(face, [{ opacity: 0 }, { opacity: 1 }], { duration: 1, delay: 150 }),
            swing
        );
        const grow = animate(face.parentElement, [
            { transform: `translate(${x * 0.6}px, ${y * 0.6}px) scale(${from})` },
            { transform: 'translate(0px, 0px) scale(1)' }
        ], { duration: 617, delay: 273, easing: FAST_IN });
        pageEffects.push(grow);
        await settled(swing);
        tile.style.visibility = '';
        scroller.style.transformOrigin = '';
    }

    // Opened from a list: there is no tile to turn, so the window swings in by itself (58).
    async function launchRow(row) {
        const thumb = row.querySelector('.mu-thumb');
        const face = makeSplash(thumb, thumb.querySelector('img, .mu-icon'));
        const depth = `perspective(${Math.round(stage.clientWidth * 0.7)}px)`;
        const swing = animate(face, [
            { transform: `${depth} rotateY(-30deg) scale(0.5)` },
            { transform: `${depth} rotateY(0deg) scale(1)` }
        ], { duration: 733, easing: FAST_IN });
        pageEffects.push(swing);
        await settled(swing);
    }

    function leaveWide(leaving, picked) {
        if (reduced()) return;
        if (picked?.classList.contains('metro-tile')) return launch(picked);
        if (picked?.querySelector('.mu-thumb :is(img, .mu-icon)')) return launchRow(picked);
        // Windows apps have no exit animation: the next page simply takes over, going back
        // included (WinJS createPageNavigationAnimations).
    }

    function uncover() {
        const cover = splash;
        if (!cover) return;
        splash = null;
        settled(animate(cover, [{ opacity: 1 }, { opacity: 0 }], { duration: 167 })).then(() => cover.remove());
    }

    async function enterWide(next, returning) {
        uncover();
        const launched = pageEffects;
        const entering = next === home && home.pivot.index < 2 ? enterStart(returning ? 0 : START_FADE) : enterAnimations(next.blocks());
        pageEffects = [...launched, ...entering];
        await Promise.all(entering.map(settled));
        // The launch leaves Start faded out, ready to be shown again only now.
        [...launched, ...entering].forEach(animation => animation.cancel());
    }

    async function show(route, direction, picked, instant = false) {
        const turn = instant ? async () => { } : Metro.turnstile;
        const wide = isWide() && !instant;
        finishLeaving?.();
        const token = ++navigation;
        const leaving = current;
        if (route.name !== 'search') queued = null;
        if (!leaving) Metro.cancel();
        document.activeElement?.blur();

        let next;
        const prepare = () => {
            next = build(route);
            if (next === leaving || next.element.isConnected) return;
            next.element.classList.add('away');
            stage.appendChild(next.element);
            next.attached?.();
        };

        if (leaving && leaving.name === 'home' && route.name === 'home') {
            // Only the pivot can differ, so there is no page to turn. If one was just
            // starting to open, put everything back.
            if (bar.classList.contains('gone')) {
                clearEffects();
                Metro.cancel();
                setBar(home.buttons, home.menu);
            }
            if (wide) { clearEffects(); showSection(route.pivot ?? 0); }
            else build(route);
            return;
        }

        clearEffects();
        closePane();
        showCharms(false);
        if (leaving) {
            Metro.cancel();
            hideBar();
            // The tapped item leaves last.
            const parts = leaving.parts();
            const turned = wide ? leaveWide(leaving, picked) : turn(`${direction}Out`, picked
                ? [...parts.filter(part => part !== picked), picked]
                : [leaving.element], stage, ROWS_MS, { rows: true, last: picked });
            // Build the next page while this one is already moving. The turn runs on the
            // compositor, so the work does not hold it up.
            await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)));
            if (token !== navigation) return;
            prepare();
            await turned;
            if (token !== navigation) {
                if (next !== home && next !== leaving) next.element.remove();
                return;
            }
        } else {
            prepare();
        }

        // Unknown address: the home page stands in for it.
        if (next === leaving) {
            Metro.cancel();
            setBar(next.buttons, next.menu);
            return;
        }

        current = next;
        next.element.classList.remove('away');
        document.title = next.heading;
        setBar(next.buttons, next.menu);
        const arrived = wide ? enterWide(next, !!leaving) : turn(`${direction}In`, direction === 'backward' || !leaving ? next.parts() : [next.element], stage, ROWS_MS, { rows: true });

        if (leaving) {
            leaving.element.style.pointerEvents = 'none';
            const finish = finishLeaving = () => {
                clearTimeout(timer);
                finishLeaving = null;
                leaving.element.style.pointerEvents = leaving.element.style.background = '';
                if (leaving === current) return; // already back on it
                if (leaving === home) home.element.classList.add('away');
                else leaving.element.remove();
                Metro.cancel(leaving.element);
                pageEffects.filter(a => a.effect.target === leaving.element).forEach(a => a.cancel());
            };
            let timer = null;
            if (wide && next === home && home.pivot.index < 2 && !reduced()) {
                // The page fades to reveal the Start background behind it, its own included.
                leaving.element.style.background = 'var(--bg)';
                pageEffects.push(animate(leaving.element, [{ opacity: 1 }, { opacity: 0 }], { duration: START_FADE }));
                timer = setTimeout(finish, START_FADE);
            } else finish();
        }
        if (next.focus) next.focus();
        else next.element.focus({ preventScroll: true });
        await arrived;
        quietUntil = Math.max(quietUntil, performance.now() + 1000);
        if (token !== navigation) return;
        document.documentElement.classList.remove('at-start');
        next.entered?.();
        // Lay out the hidden panels now, so the first switch to one starts at once.
        setTimeout(() => {
            if (token === navigation) next.element.querySelectorAll('.mu-item:not(.on) .mu-scroll').forEach(panel => panel.lastElementChild?.getBoundingClientRect());
        }, 300);
    }

    app.addEventListener('click', event => {
        if (event.target.closest('.mu-back')) { back(); return; }
        const link = event.target.closest('[data-device], [data-guide]');
        // Leave "open in new tab" clicks to the browser.
        if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        go(link.dataset.device ? { name: 'device', id: link.dataset.device } : { name: 'guide', id: link.dataset.guide }, 'forward', link);
    });

    // Arrow keys move to the nearest item in that direction.
    function moveFocus(key) {
        const scope = pane || (overlay ? app.querySelector('.mu-jump, .mu-hold') : current.element);
        const items = [...scope.querySelectorAll('a, button:enabled')]
            .filter(item => item.offsetWidth && getComputedStyle(item).visibility === 'visible' && !isHidden(item) && !item.closest('.copy'));
        const active = document.activeElement;
        if (!items.includes(active)) {
            (items.find(item => item.matches('.line')) || items[0])?.focus();
            return;
        }
        const from = active.getBoundingClientRect();
        const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
        const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1;
        let best = null;
        for (const item of items) {
            if (item === active) continue;
            const box = item.getBoundingClientRect();
            const dx = box.left + box.width / 2 - from.left - from.width / 2;
            const dy = box.top + box.height / 2 - from.top - from.height / 2;
            const ahead = (horizontal ? dx : dy) * sign;
            if (ahead < 5) continue;
            const score = ahead + Math.abs(horizontal ? dy : dx) * 2.5;
            if (!best || score < best.score) best = { item, score };
        }
        best?.item.focus({ preventScroll: true });
        best?.item.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    }

    document.addEventListener('keydown', event => {
        if (!current || event.ctrlKey || event.metaKey || event.altKey) return;
        if (event.key === 'Escape') {
            if (pane) closePane();
            else if (charms.classList.contains('on')) showCharms(false);
            else if (bar.classList.contains('open')) openBar(false);
            else if (home.zoom.out) home.zoom.set(false);
            else if (overlay || current !== home || (isWide() && home.pivot.index)) back();
            return;
        }
        const typing = document.activeElement?.tagName === 'INPUT';
        if (event.key.startsWith('Arrow') && !(typing && event.key !== 'ArrowDown')) {
            event.preventDefault();
            moveFocus(event.key);
            return;
        }
        // Start typing anywhere to search, as on the Windows 8 Start screen.
        if (!typing && !overlay && current.name !== 'search' && /^[\p{L}\p{N}]$/u.test(event.key)) {
            event.preventDefault();
            typeAhead(event.key);
        }
    });

    // Letters typed while the search page is still arriving must not get lost.
    let queued = null;
    function typeAhead(key) {
        if (isWide()) { openSearch(key); return; }
        if (queued !== null) { queued += key; return; }
        queued = key;
        go({ name: 'search', get typed() { return queued; } });
    }

    // Pages are built differently for each layout, so build the open one again.
    wideScreen.addEventListener('change', () => {
        if (!home) return;
        closePane();
        showCharms(false);
        openBar(false);
        home.zoom.reset();
        home.label();
        if (current === home) build(currentRoute());
        else show(currentRoute(), 'forward', null, true);
    });

    // ---------- start ----------

    async function start() {
        try {
            const load = async file => {
                const response = await fetch(file);
                if (!response.ok) throw new Error(`Failed to load ${file}`);
                return response.json();
            };
            [brands, guides] = await Promise.all([load('database.json'), load('guides.json')]);
        } catch (error) {
            console.error('Error loading database:', error);
            stage.replaceChildren(make(`
                <section class="mu-page"><h1 class="mu-title">WPDB</h1>
                    <div class="mu-prose"><p class="mu-lead">Couldn't load the phone list. Check your connection and try again.</p>
                    <button class="mu-button" data-tilt onclick="location.reload()">try again</button></div>
                </section>`));
            return;
        }
        stage.replaceChildren();
        home = createHome();
        history.replaceState({ page: currentRoute().name, ...history.state, overlay: undefined, index: historyIndex }, '');
        home.element.classList.add('away');
        stage.appendChild(home.element);
        home.attached();
        home.label();
        show(currentRoute(), 'forward');
    }

    start();
})();
