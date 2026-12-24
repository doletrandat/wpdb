let wpdbData = [];
let guidesData = {};
let currentGuide = null;

async function init() {
    try {
        const [dbRes, guidesRes] = await Promise.all([
            fetch('database.json'),
            fetch('guides.json')
        ]);
        wpdbData = await dbRes.json();
        guidesData = await guidesRes.json();

        renderSidebar();
        Metro.finishLoading();
        const sidebar = document.getElementById('main-sidebar');
        Metro.turnstile('forwardIn', [...sidebar.querySelectorAll('.brand-group')], sidebar);

        // Handle initial hash
        if (window.location.hash) {
            const id = window.location.hash.substring(1).toLowerCase();
            showGuide(id);
        } else {
            showGuide('htc'); // Default
        }
    } catch (error) {
        console.error("Error loading guides:", error);
        Metro.finishLoading();
        document.getElementById('guideContent').innerHTML = `<p class="text-gray-500">Couldn't load the guides. Refresh the page to try again.</p>`;
    }
}

function renderSidebar() {
    const sidebar = document.getElementById('guideSidebar');
    if (!sidebar) return;

    let html = '';

    // Core Brand Guides
    html += `
        <div class="mb-5 brand-group">
            <h3 class="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 px-3">Standard Guides</h3>
            <ul class="space-y-0.5">
                <li onclick="showGuide('htc')" id="nav-htc" data-tilt class="guide-nav-item px-3 py-1.5 cursor-pointer text-sm text-gray-600 border-l-4 border-transparent hover:bg-gray-100"><span class="block truncate">HTC RUU</span></li>
                <li onclick="showGuide('samsung')" id="nav-samsung" data-tilt class="guide-nav-item px-3 py-1.5 cursor-pointer text-sm text-gray-600 border-l-4 border-transparent hover:bg-gray-100"><span class="block truncate">Samsung SMD</span></li>
                <li onclick="showGuide('hp')" id="nav-hp" data-tilt class="guide-nav-item px-3 py-1.5 cursor-pointer text-sm text-gray-600 border-l-4 border-transparent hover:bg-gray-100"><span class="block truncate">Generic FFU flashing</span></li>
            </ul>
        </div>
    `;

    // Device-specific guides (if any exist in database)
    // For now we don't have many, but we prepare the UI
    const brandsWithCustom = wpdbData.filter(b => b.devices.some(d => d.guide));
    if (brandsWithCustom.length > 0) {
        brandsWithCustom.forEach(brand => {
            html += `
                <div class="mb-5 brand-group">
                    <h3 class="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 px-3">${brand.brand} Special</h3>
                    <ul class="space-y-0.5">
                        ${brand.devices.filter(d => d.guide).map(d => `
                            <li onclick="showGuide('${d.codename}')" id="nav-${d.codename}" data-tilt class="guide-nav-item px-3 py-1.5 cursor-pointer text-sm text-gray-600 border-l-4 border-transparent hover:bg-gray-100"><span class="block truncate">${d.name}</span></li>
                        `).join('')}
                    </ul>
                </div>
            `;
                });
    }

    sidebar.innerHTML = html;
}

async function showGuide(id) {
    const content = document.getElementById('guideContent');
    if (!content) return;

    const guide = resolveGuide(id, wpdbData, guidesData);
    if (guide) id = guide.id;

    closeMobileSidebar();
    if (id === currentGuide) return;
    const isFirst = currentGuide === null;
    currentGuide = id;

    // Update active state in sidebar
    document.querySelectorAll('.guide-nav-item').forEach(el => {
        el.classList.remove('border-wp-blue', 'bg-white', 'text-black', 'font-semibold');
        el.classList.add('border-transparent', 'text-gray-600');
    });
    const activeNav = document.getElementById(`nav-${id}`);
    if (activeNav) {
        activeNav.classList.remove('border-transparent', 'text-gray-600');
        activeNav.classList.add('border-wp-blue', 'bg-white', 'text-black', 'font-semibold');
    }

    Metro.cancel();
    if (!isFirst) {
        await Metro.turnstile('forwardOut', [content], content.parentElement);
        if (id !== currentGuide) return;
        Metro.cancel();
    }

    if (!guide) {
        content.innerHTML = `<div class="py-20 text-center text-gray-400">Guide not found.</div>`;
        return;
    }

    const { title, description, steps } = guide;
    let html = `
        <div>
            <div class="mb-10 border-b border-gray-200 pb-5">
                <h1 class="text-4xl md:text-6xl text-black mb-1">${title.toLowerCase()}</h1>
                <p class="text-base md:text-xl text-gray-500 mt-3">${description}</p>
            </div>
            <div class="space-y-8">
                ${steps.map((step, i) => `
                    <div class="flex gap-4 md:gap-6 group">
                        <div class="shrink-0 w-10 h-10 md:w-12 md:h-12 rounded-full border-2 border-wp-blue text-wp-blue flex items-center justify-center font-bold text-lg md:text-xl group-hover:bg-wp-blue group-hover:text-white transition-colors duration-200 ease-metro">
                            ${i + 1}
                        </div>
                        <div class="pt-1">
                            <h3 class="text-xl md:text-2xl font-light text-black mb-2">${step.title}</h3>
                            <p class="text-gray-600 leading-relaxed text-sm md:text-base">${step.text}</p>
                        </div>
                    </div>
                `).join('')}
            </div>
            <div class="bg-gray-50 p-6 mt-12 border-l-4 border-gray-300">
                <p class="text-xs text-gray-500 font-bold uppercase tracking-widest mb-1">Disclaimer</p>
                <p class="text-sm text-gray-500 italic">We are not responsible for bricked devices. Flashing firmware always carries a risk.</p>
            </div>
        </div>
    `;

    content.innerHTML = html;
    content.scrollTop = 0;
    window.location.hash = id;
    Metro.turnstile('forwardIn', [content], content.parentElement);
}

document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeOpenModal();
});

// The Metro interface in metro-app.js runs instead unless the visitor chose this one.
if (!document.documentElement.classList.contains('metro-ui')) init();
