const homeView = document.getElementById('homeView');
const deviceView = document.getElementById('deviceView');
const homeGrid = document.getElementById('homeGrid');
const sidebar = document.getElementById('deviceSidebar');

let wpdbData = [];
let currentDevice = null; // codename of the open device, null on the home page
let currentBrand = 'all';
let currentPivot = 'downloads';
let homeScroll = 0;
let navigation = 0; // a newer navigation cancels the older one
let historyIndex = 0; // position in the session history, tells back from forward

const mainContent = document.getElementById('mainContent');
const mainSidebar = document.getElementById('main-sidebar');

function homeElements() {
    return [
        document.getElementById('homeHeader'),
        document.getElementById('brandFilter'),
        ...homeGrid.querySelectorAll('.metro-tile')
    ];
}

// init
async function init() {
    try {
        const response = await fetch('database.json');
        if (!response.ok) throw new Error("Failed to load database.json");
        wpdbData = await response.json();
    } catch (error) {
        console.error("Error loading database:", error);
        Metro.finishLoading();
        homeGrid.innerHTML = `<p class="text-gray-500 col-span-full">Couldn't load the device list. Refresh the page to try again.</p>`;
        return;
    }

    renderSidebar();
    renderHome();
    Metro.finishLoading();

    const mode = /\/guides(\.html)?$/.test(document.referrer.split(/[?#]/)[0]) ? 'backwardIn' : 'forwardIn';
    Metro.turnstile(mode, [...sidebar.querySelectorAll('.brand-group')], mainSidebar);

    const deviceCode = new URLSearchParams(window.location.search).get('device');
    const match = deviceCode && findDevice(deviceCode);
    historyIndex = history.state?.index ?? 0;
    history.replaceState({ device: match ? deviceCode : null, index: historyIndex }, '');
    if (match) {
        openDevice(deviceCode, false, { mode, leave: false });
    } else {
        Metro.turnstile(mode, homeElements(), mainContent, 400);
    }

    Metro.startLiveTiles(() => [...homeGrid.querySelectorAll('.metro-tile')], () => currentDevice === null);

    window.onpopstate = function (event) {
        const index = event.state?.index ?? 0;
        const back = index < historyIndex;
        historyIndex = index;
        if (event.state && event.state.device) {
            openDevice(event.state.device, false, { mode: back && currentDevice ? 'backwardIn' : 'forwardIn' });
        } else {
            goToHome(false);
        }
    };
}

function findDevice(codename) {
    for (const brand of wpdbData) {
        const device = brand.devices.find(d => d.codename === codename);
        if (device) return { device, brandName: brand.brand };
    }
    return null;
}

function renderSidebar() {
    let html = '';
    wpdbData.forEach(brand => {
        html += `
            <div class="mb-5 brand-group">
                <h3 class="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-1.5 px-3 flex items-center gap-2">
                    <span class="flex-1">${brand.brand}</span>
                    <span class="text-[9px] text-gray-300">${brand.devices.length}</span>
                </h3>
                <ul class="space-y-0.5">
                    ${brand.devices.map(d => `
                        <li 
                            onclick="openDevice('${d.codename}')"
                            id="nav-${d.codename}"
                            data-tilt
                            class="sidebar-item px-3 py-1.5 cursor-pointer text-sm text-gray-600 border-l-4 border-transparent hover:text-black hover:bg-white hover:border-gray-300"
                            data-name="${d.name.toLowerCase()} ${d.codename.toLowerCase()}"
                        >
                            <span class="block truncate">${d.name}</span>
                        </li>
                    `).join('')}
                </ul>
            </div>
        `;
    });
    if (sidebar) sidebar.innerHTML = html;
}

function renderHome() {
    let html = '';

    wpdbData.forEach(brand => {
        brand.devices.forEach((d, index) => {
            const colorClass = metroColors[(d.name.charCodeAt(0) + index) % metroColors.length];

            const fwCount = (d.firmwares || []).length;
            html += `
                <div 
                    onclick="openDevice('${d.codename}')"
                    data-brand="${brand.brand}"
                    data-codename="${d.codename}"
                    data-tilt
                    class="metro-tile"
                >
                    <div class="metro-tile-inner">
                        <div class="metro-tile-front bg-white shadow-sm">
                            <div class="relative flex-1 overflow-hidden p-4 flex items-center justify-center">
                                <div class="absolute right-[-10px] top-[-10px] text-black/5 transform rotate-12">
                                     <i class="fa-brands fa-windows text-8xl"></i>
                                </div>
                                ${fwCount > 0 ? `<span class="absolute top-2 right-2 z-10 bg-white/80 text-gray-400 text-[9px] font-bold px-1.5 py-0.5 font-mono">${fwCount}</span>` : ''}
                                <img 
                                    ${thumbAttributes(d.image)}
                                    loading="lazy"
                                    draggable="false"
                                    class="max-h-full max-w-full object-contain relative z-10"
                                    alt="${d.name}"
                                >
                            </div>
                            <div class="${colorClass} h-14 px-4 flex flex-col justify-center relative z-20">
                                <div class="flex justify-between items-center">
                                    <div class="overflow-hidden">
                                        <h3 class="text-white text-lg font-light leading-none truncate pr-2">${d.name}</h3>
                                        <p class="text-white/80 text-[10px] font-mono uppercase tracking-wider mt-0.5 truncate">${brand.brand} // ${d.codename}</p>
                                    </div>
                                    <i class="fa-solid fa-arrow-right text-white/70 shrink-0"></i>
                                </div>
                            </div>
                        </div>
                        <div class="metro-tile-back ${colorClass} text-white p-4" aria-hidden="true">
                            <p class="text-3xl font-light leading-none">${fwCount} ${fwCount === 1 ? 'rom' : 'roms'}</p>
                            <p class="text-sm text-white/90 mt-2 line-clamp-2">${systemNames(d).join(', ')}</p>
                            <p class="mt-auto text-sm truncate">${d.name}</p>
                        </div>
                    </div>
                </div>
            `;
        });
    });
    if (homeGrid) homeGrid.innerHTML = html;

    // Build brand filter strip
    const brands = wpdbData.map(b => b.brand);
    const filterContainer = document.getElementById('brandFilter');
    if (filterContainer) {
        let filterHtml = `<button onclick="filterByBrand('all')" id="filter-all" class="brand-filter-btn text-2xl md:text-3xl font-light pb-1 border-b-4 border-black text-black transition-colors duration-200 whitespace-nowrap">all</button>`;
        brands.forEach(b => {
            filterHtml += `<button onclick="filterByBrand('${b}')" id="filter-${b}" class="brand-filter-btn text-2xl md:text-3xl font-light pb-1 border-b-4 border-transparent text-gray-300 hover:text-gray-500 transition-colors duration-200 whitespace-nowrap">${b.toLowerCase()}</button>`;
        });
        filterContainer.innerHTML = filterHtml;
    }
}

async function filterByBrand(brand) {
    if (brand === currentBrand) return;
    const order = ['all', ...wpdbData.map(b => b.brand)];
    const direction = order.indexOf(brand) > order.indexOf(currentBrand) ? 1 : -1;
    currentBrand = brand;

    // Update active filter button
    document.querySelectorAll('.brand-filter-btn').forEach(btn => {
        btn.classList.remove('border-black', 'text-black');
        btn.classList.add('border-transparent', 'text-gray-300');
    });
    const activeBtn = document.getElementById(brand === 'all' ? 'filter-all' : `filter-${brand}`);
    if (activeBtn) {
        activeBtn.classList.remove('border-transparent', 'text-gray-300');
        activeBtn.classList.add('border-black', 'text-black');
        Metro.scrollStripTo(document.getElementById('brandFilter'), activeBtn);
    }

    await Metro.pivotOut(homeGrid, direction);
    if (brand !== currentBrand) return; // another brand was picked meanwhile

    const tiles = [...homeGrid.querySelectorAll('.metro-tile')];
    tiles.forEach(tile => {
        tile.style.display = brand === 'all' || tile.dataset.brand === brand ? '' : 'none';
    });
    Metro.pivotIn(tiles, direction);
}

function highlightSidebar(codename) {
    document.querySelectorAll('.sidebar-item').forEach(el => {
        el.classList.remove('border-wp-blue', 'bg-white', 'text-black', 'font-semibold');
        el.classList.add('border-transparent', 'text-gray-600');
    });
    const activeItem = codename && document.getElementById(`nav-${codename}`);
    if (activeItem) {
        activeItem.classList.remove('border-transparent', 'text-gray-600');
        activeItem.classList.add('border-wp-blue', 'bg-white', 'text-black', 'font-semibold');
    }
}

async function goToHome(updateHistory = true) {
    closeMobileSidebar();
    if (currentDevice === null) return;
    currentDevice = null;

    if (updateHistory) {
        history.pushState({ device: null, index: ++historyIndex }, '', window.location.pathname);
    }
    highlightSidebar(null);

    const token = ++navigation;
    Metro.cancel();
    if (!deviceView.classList.contains('hidden')) {
        mainContent.style.overflow = 'hidden';
        await Metro.turnstile('backwardOut', [deviceView], mainContent);
        if (token !== navigation) return;
        deviceView.classList.add('hidden');
        homeView.classList.remove('hidden');
        mainContent.style.overflow = '';
        mainContent.scrollTop = homeScroll;
        Metro.cancel();
    }
    Metro.turnstile('backwardIn', homeElements(), mainContent, 400);
}

async function openDevice(codename, updateHistory = true, { mode = 'forwardIn', leave = true } = {}) {
    closeMobileSidebar();
    const match = findDevice(codename);
    if (!match || currentDevice === codename) return;
    const { device, brandName } = match;
    currentDevice = codename;

    if (updateHistory) {
        const url = new URL(window.location);
        url.searchParams.set('device', codename);
        history.pushState({ device: codename, index: ++historyIndex }, '', url);
    }
    highlightSidebar(codename);

    const token = ++navigation;
    Metro.cancel();
    const fromHome = !homeView.classList.contains('hidden');
    if (fromHome) homeScroll = mainContent.scrollTop;
    if (!fromHome) mainContent.style.overflow = 'hidden';
    if (leave) {
        const exit = mode === 'backwardIn' ? 'backwardOut' : 'forwardOut';
        if (fromHome) {
            // The picked tile leaves last, as on the Start screen.
            const isPicked = el => el.dataset.codename === codename;
            const elements = homeElements();
            const leaving = Metro.turnstile(exit, [
                ...elements.filter(el => !isPicked(el)),
                ...elements.filter(isPicked)
            ], mainContent, 150);
            // Build the page while the tiles leave, so it is ready the moment they are gone.
            requestAnimationFrame(() => setTimeout(() => {
                if (token === navigation) renderDevice(device, brandName);
            }));
            await leaving;
        } else {
            await Metro.turnstile(exit, [deviceView], mainContent);
        }
        if (token !== navigation) return;
    }

    mainContent.style.overflow = 'hidden';
    homeView.classList.add('hidden');
    deviceView.classList.remove('hidden');
    if (!leave || !fromHome) renderDevice(device, brandName);
    deviceView.scrollTop = 0;
    Metro.cancel();
    await Metro.turnstile(mode, [deviceView], mainContent);
    if (token === navigation) mainContent.style.overflow = '';
}

function renderDevice(device, brandName) {
    currentPivot = 'downloads';
    const specs = device.specs || { cpu: "N/A", ram: "N/A", storage: "N/A", display: "N/A", battery: "N/A" };
    const model = device.model || device.codename;
    const isFfu = device.required_tool && device.required_tool.toLowerCase().includes('ffutool');
    const guideHash = isFfu ? 'hp' : brandName.toLowerCase();

    deviceView.innerHTML = `
        <div class="w-full min-h-full bg-white pb-20">
            <div class="sticky top-0 bg-white/95 z-30 px-6 md:px-8 py-4 border-b border-transparent shadow-sm md:shadow-none">
                <button onclick="goToHome()" data-tilt class="text-xs font-bold text-gray-400 uppercase tracking-widest hover:text-wp-blue transition-colors duration-200 ease-metro flex items-center gap-2 group">
                    <i class="fa-solid fa-arrow-left"></i>
                    <span>back</span>
                </button>
            </div>

            <div class="px-6 md:px-16 pt-4 pb-8 md:pb-12 flex flex-col md:flex-row items-center md:items-end gap-6 md:gap-10">
                <div class="relative h-32 w-32 md:h-48 md:w-52 shrink-0 flex items-end justify-center">
                    <img src="${device.image}" loading="lazy" class="max-h-full max-w-full object-contain mix-blend-multiply filter contrast-110 drop-shadow-xl">
                </div>
                <div class="flex-1 text-center md:text-left w-full">
                    <span class="text-wp-blue font-bold uppercase tracking-widest text-xs mb-2 block">${brandName}</span>
                    <h1 class="text-4xl md:text-7xl font-light text-black leading-none mb-4 md:-ml-0.5">${device.name}</h1>
                    <div class="flex flex-wrap justify-center md:justify-start gap-4 md:gap-6 text-sm text-gray-500 font-metro">
                        <div class="flex items-center gap-2">
                            <i class="fa-solid fa-code text-gray-300"></i>
                            <span>${device.codename}</span>
                        </div>
                        <div class="flex items-center gap-2">
                             <i class="fa-solid fa-screwdriver-wrench text-gray-300"></i>
                             <span>${device.required_tool}</span>
                        </div>
                        <div class="flex items-center gap-2">
                             <i class="fa-solid fa-database text-gray-300"></i>
                             <span>${device.firmwares.length} ${device.firmwares.length === 1 ? 'rom' : 'roms'}</span>
                        </div>
                        <a href="guides.html#${guideHash}" class="flex items-center gap-2 text-wp-blue hover:underline cursor-pointer">
                             <i class="fa-solid fa-book"></i>
                             <span>view flashing guide</span>
                        </a>
                    </div>
                </div>
            </div>

            <div id="pivot-strip" class="relative metro-scroll-x px-6 md:px-16 mb-8 border-b border-gray-100 flex gap-6 md:gap-8 overflow-x-auto">
                <button id="pivot-btn-downloads" onclick="switchPivot('downloads')" class="text-2xl md:text-4xl font-light pb-2 transition-colors duration-200 ease-metro text-black border-b-4 border-black whitespace-nowrap">
                    downloads
                </button>
                <button id="pivot-btn-specs" onclick="switchPivot('specs')" class="text-2xl md:text-4xl font-light pb-2 transition-colors duration-200 ease-metro text-gray-300 hover:text-gray-500 border-b-4 border-transparent whitespace-nowrap">
                    specs
                </button>
            </div>

            <div class="px-6 md:px-16 pb-20 max-w-7xl">
                
                <div id="pivot-content-downloads">
                    ${device.notes ? `
                        <div class="metro-line bg-amber-50 border-l-4 border-amber-400 p-4 mb-8 text-sm text-[#8a6d3b] shadow-sm">
                            <strong class="block mb-1">Important Note</strong>
                            ${device.notes}
                        </div>
                    ` : ''}

                    <div class="md:hidden space-y-4">
                        ${device.firmwares.length === 0 ? `
                            <div class="py-16 text-center">
                                <i class="fa-solid fa-box-open text-3xl text-gray-200 mb-4 block"></i>
                                <p class="text-3xl font-light text-gray-300">no roms yet</p>
                                <p class="text-sm text-gray-400 mt-2">check back later</p>
                            </div>
                        ` : `
                        ${device.firmwares.map(fw => `
                            <div class="metro-line bg-gray-50 p-4 border border-gray-200 rounded-sm">
                                <div class="flex justify-between items-start mb-4">
                                    <div>
                                        <div class="text-lg font-light text-wp-blue break-all">${fw.version}</div>
                                        <span class="text-xs font-bold uppercase text-gray-400 tracking-wider">${fw.type}</span>
                                    </div>
                                </div>
                                <div class="text-sm text-gray-600 mb-4 pb-4 border-b border-gray-200 space-y-1">
                                    <div><span class="font-semibold">OS Version:</span> ${fw.os_version}</div>
                                    <div><span class="font-semibold">Region:</span> ${fw.region}</div>
                                </div>
                                
                                ${fw.files && fw.files.length > 0 ?
            `<div class="space-y-2">
                                        ${fw.files.map(f => {
                const fUrl = getUrl(brandName, model, f); return `
                                            <div class="flex items-center gap-2">
                                                <button onclick="copyLink('${fUrl}')" class="p-3 bg-gray-200 text-gray-600"><i class="fa-regular fa-copy"></i></button>
                                                <a href="${fUrl}" data-tilt class="block w-full text-center bg-white border border-gray-300 py-3 text-sm font-bold text-gray-700 hover:border-wp-blue hover:text-wp-blue transition-colors duration-200 ease-metro">
                                                    ${f.type} (${f.size})
                                                </a>
                                            </div>
                                        `;
            }).join('')}
                                    </div>`
            :
            `<div class="flex items-center gap-2">
                                        <button onclick="copyLink('${getUrl(brandName, model, fw)}')" class="p-3 bg-gray-200 text-gray-600"><i class="fa-regular fa-copy"></i></button>
                                        <a href="${getUrl(brandName, model, fw)}" data-tilt class="block w-full bg-black text-white text-center py-3 font-bold uppercase tracking-wide shadow-md">
                                            Download (${fw.size})
                                        </a>
                                    </div>`
        }
                            </div>
                        `).join('')}
                        `}
                    </div>

                    <div class="metro-scroll-x hidden md:block overflow-x-auto">
                        <table class="w-full text-left border-collapse min-w-[600px]">
                            <thead>
                                <tr class="metro-line text-xs font-bold text-gray-400 uppercase tracking-widest border-b border-gray-200">
                                    <th class="py-4 pr-6 pl-2 w-1/3">Version</th>
                                    <th class="py-4 px-6 w-1/6">OS Version</th>
                                    <th class="py-4 px-6 w-1/4">Region</th>
                                    <th class="py-4 px-6 text-right">Download</th>
                                </tr>
                            </thead>
                            <tbody class="text-sm">
                                ${device.firmwares.map(fw => `
                                    <tr class="metro-line group hover:bg-gray-50 transition-colors border-b border-gray-100 last:border-0">
                                        <td class="py-5 pr-6 pl-2 align-top">
                                            <div class="text-xl font-light text-black group-hover:text-wp-blue transition-colors duration-200">${fw.version}</div>
                                            <span class="inline-block mt-1 px-2 py-0.5 bg-gray-100 text-gray-500 text-[10px] uppercase font-bold tracking-wide rounded-sm">${fw.type}</span>
                                        </td>
                                        <td class="py-5 px-6 align-top text-gray-600 pt-6">
                                            ${fw.os_version}
                                        </td>
                                        <td class="py-5 px-6 align-top text-gray-600 pt-6">
                                            ${fw.region}
                                        </td>
                                        <td class="py-5 px-6 align-top text-right pt-6">
                                            ${fw.files && fw.files.length > 0 ?
                `<div class="flex flex-col items-end gap-2">
                                                    ${fw.files.map(f => {
                    const fUrl = getUrl(brandName, model, f); return `
                                                        <div class="flex items-center justify-end gap-2 w-full">
                                                            <button onclick="copyLink('${fUrl}')" title="Copy Link" class="text-gray-300 hover:text-wp-blue transition-colors duration-200 ease-metro px-2"><i class="fa-regular fa-copy"></i></button>
                                                            <a href="${fUrl}" data-tilt class="group/btn flex items-center gap-3 pl-4 pr-3 py-1.5 border border-gray-200 hover:border-wp-blue bg-white hover:bg-wp-blue transition-colors duration-200 ease-metro rounded-sm">
                                                                <div class="text-right">
                                                                    <div class="text-xs font-bold text-gray-700 group-hover/btn:text-white uppercase">${f.type}</div>
                                                                    <div class="text-[10px] text-gray-400 group-hover/btn:text-white/80 font-mono">${f.size}</div>
                                                                </div>
                                                                <i class="fa-solid fa-download text-wp-blue group-hover/btn:text-white"></i>
                                                            </a>
                                                        </div>
                                                    `;
                }).join('')}
                                                </div>`
                :
                `<div class="inline-flex items-center gap-2 justify-end">
                                                    <button onclick="copyLink('${getUrl(brandName, model, fw)}')" title="Copy Link" class="text-gray-300 hover:text-wp-blue transition-colors duration-200 ease-metro p-2"><i class="fa-regular fa-copy"></i></button>
                                                    <a href="${getUrl(brandName, model, fw)}" data-tilt class="inline-flex items-center gap-3 bg-black hover:bg-wp-blue text-white px-6 py-3 transition-colors duration-200 ease-metro shadow-lg">
                                                        <span class="font-bold tracking-wide text-xs uppercase">Download</span>
                                                        <span class="text-white/50 text-xs border-l border-white/20 pl-3">${fw.size}</span>
                                                    </a>
                                                </div>`
            }
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                    ${device.firmwares.length === 0 ? `
                        <div class="py-16 text-center">
                            <i class="fa-solid fa-box-open text-3xl text-gray-200 mb-4 block"></i>
                            <p class="text-3xl font-light text-gray-300">no roms yet</p>
                            <p class="text-sm text-gray-400 mt-2">check back later</p>
                        </div>
                    ` : ''}
                </div>
                
                <div id="pivot-content-specs" class="hidden">
                    <div class="max-w-3xl">
                        <dl class="divide-y divide-gray-100">
                            ${Object.entries(specs).map(([key, value]) => `
                                <div class="metro-line py-4 md:py-6 grid grid-cols-1 md:grid-cols-3 gap-1 md:gap-4 hover:bg-gray-50 transition-colors px-2 -mx-2">
                                    <dt class="text-sm font-bold text-gray-400 uppercase tracking-widest pt-1 md:pt-2">${key}</dt>
                                    <dd class="col-span-2 text-xl md:text-2xl font-light text-black">${value}</dd>
                                </div>
                            `).join('')}
                        </dl>
                    </div>
                </div>

            </div>
        </div>
    `;
}

async function switchPivot(tabName) {
    if (tabName === currentPivot) return;
    const previousTab = currentPivot;
    currentPivot = tabName;

    const selected = document.getElementById(`pivot-btn-${tabName}`);
    const previous = document.getElementById(`pivot-btn-${previousTab}`);
    previous.classList.remove('text-black', 'border-black');
    previous.classList.add('text-gray-300', 'hover:text-gray-500', 'border-transparent');
    selected.classList.remove('text-gray-300', 'hover:text-gray-500', 'border-transparent');
    selected.classList.add('text-black', 'border-black');

    // Downloads sits left of specs, so content moves the way the tabs do.
    const direction = tabName === 'specs' ? 1 : -1;
    const outgoing = document.getElementById(`pivot-content-${previousTab}`);
    const incoming = document.getElementById(`pivot-content-${tabName}`);
    await Metro.pivotOut(outgoing, direction);
    if (currentPivot !== tabName || !incoming.isConnected) return;
    outgoing.classList.add('hidden');
    incoming.classList.remove('hidden');

    // Lines sliding in would flash a scrollbar on the table.
    const scrollers = incoming.querySelectorAll('.metro-scroll-x');
    scrollers.forEach(el => { el.style.overflow = 'hidden'; });
    await Metro.pivotIn([...incoming.querySelectorAll('.metro-line')], direction);
    scrollers.forEach(el => { el.style.overflow = ''; });
}

function filterDevices() {
    const query = document.getElementById('searchInput').value.toLowerCase();
    const items = document.querySelectorAll('.sidebar-item');
    const brands = document.querySelectorAll('.brand-group');
    let hasResults = false;

    items.forEach(item => {
        const name = item.getAttribute('data-name');
        if (name.includes(query)) {
            item.style.display = 'block';
            hasResults = true;
        } else {
            item.style.display = 'none';
        }
    });

    brands.forEach(brand => {
        let brandHasVisible = false;
        brand.querySelectorAll('.sidebar-item').forEach(child => {
            if (child.style.display !== 'none') brandHasVisible = true;
        });
        brand.style.display = brandHasVisible ? 'block' : 'none';
    });

    if (!hasResults) {
        if (!document.getElementById('empty-msg')) {
            const msg = document.createElement('div');
            msg.id = 'empty-msg';
            msg.className = 'px-4 py-8 text-center';
            msg.innerHTML = `<div class="text-2xl text-gray-200 mb-2"><i class="fa-solid fa-magnifying-glass"></i></div><div class="text-xs text-gray-400 uppercase tracking-widest">No results</div>`;
            document.getElementById('deviceSidebar').appendChild(msg);
        }
    } else {
        const msg = document.getElementById('empty-msg');
        if (msg) msg.remove();
    }
}

let toastTimer = null;

function copyLink(url) {
    if (url === '#' || !url) return;
    navigator.clipboard.writeText(url).then(() => {
        const toast = document.getElementById('toast');
        const distance = 'calc(100% + 24px)';
        clearTimeout(toastTimer);
        toast.classList.remove('hidden');
        Metro.slidePanel(toast, true, distance);

        toastTimer = setTimeout(() => {
            Metro.slidePanel(toast, false, distance).finished
                .then(() => toast.classList.add('hidden'))
                .catch(() => { }); // shown again before it left
        }, 2500);
    });
}

// Keyboard shortcuts
document.addEventListener('keydown', e => {
    // Escape → close the open panel, else go back to home if a device is open
    if (e.key === 'Escape') {
        if (!closeOpenModal() && currentDevice !== null) goToHome();
        return;
    }
    // / → focus sidebar search (ignore if already in an input)
    if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        const searchInput = document.getElementById('searchInput');
        if (searchInput) searchInput.focus();
    }
});

// The Metro interface in metro-app.js runs instead unless the visitor chose this one.
if (!document.documentElement.classList.contains('metro-ui')) init();
