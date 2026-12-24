// Data helpers used by the desktop pages (app.js, guides.js) and the phone app (metro-app.js).

const CDN_BASE = 'https://download.lumiadb.com/wpdb';

function buildDownloadUrl(brand, model, filename) {
    return `${CDN_BASE}/${encodeURIComponent(brand)}/${encodeURIComponent(model)}/${encodeURIComponent(filename)}`;
}

function getUrl(brand, model, entry) {
    if (entry.filename) return buildDownloadUrl(brand, model, entry.filename);
    return entry.url || '#';
}

const metroColors = [
    'bg-[#2d89ef]', 'bg-[#00aba9]', 'bg-[#2b5797]', 'bg-[#b91d47]',
    'bg-[#99b433]', 'bg-[#da532c]', 'bg-[#603cba]', 'bg-[#00a300]'
];

// Small WebP copy of a device photo for tiles and lists. The originals run to over 1 MB,
// which is slow to load and makes animations stutter. A photo without a copy falls back
// to its original, so new devices work before their copy exists.
function thumbAttributes(image) {
    const small = image.replace(/^\/assets\/([^/]+)\.png$/, '/assets/thumbs/$1.webp');
    return `src="${small}" onerror="this.onerror=null;this.src='${image}'" decoding="async"`;
}

const STANDARD_GUIDES = {
    htc: { label: 'htc', title: 'HTC Devices', description: 'Standard RUU flashing instructions for HTC devices.' },
    samsung: { label: 'samsung', title: 'Samsung ATIV Devices', description: 'Standard SMD Binary Downloader instructions for Samsung devices.' },
    hp: { label: 'ffu', title: 'Generic FFU Flashing', description: 'Using ffutool to flash generic .ffu firmware files.' }
};

const usesFfutool = device => Boolean(device.required_tool && device.required_tool.toLowerCase().includes('ffutool'));

// "Windows Phone 7.5 - 7.10.7720.68" -> "Windows Phone 7.5", without duplicates
function systemNames(device) {
    return [...new Set((device.firmwares || []).map(fw => (fw.os_version || '').split(' - ')[0]))]
        .filter(os => os && os !== 'None' && os !== 'Unknown');
}

// Finds the guide for a guide id, brand or device codename. Returns null when there is none.
function resolveGuide(id, brands, guides) {
    if (guides[id]) return { id, steps: guides[id], ...STANDARD_GUIDES[id] };

    for (const brand of brands) {
        const device = brand.devices.find(d => d.codename === id);
        if (device && device.guide) {
            return {
                id,
                steps: device.guide,
                label: device.name.toLowerCase(),
                title: `${device.name} Specific Guide`,
                description: `Custom instructions for the ${device.name} codename ${device.codename}.`
            };
        }
    }

    const wanted = String(id).toLowerCase();
    const isFfu = brands.some(brand =>
        (brand.brand.toLowerCase() === wanted && brand.devices.some(usesFfutool)) ||
        brand.devices.some(d => d.codename.toLowerCase() === wanted && usesFfutool(d)));
    return isFfu ? { id: 'hp', steps: guides.hp, ...STANDARD_GUIDES.hp } : null;
}

// Changes between the Metro interface and the standard site. The choice is remembered.
function switchInterface(name) {
    const url = new URL(location.href);
    url.searchParams.delete('ui');
    try {
        localStorage.setItem('interface', name);
    } catch {
        url.searchParams.set('ui', name); // storage is blocked: carry it in the address
    }
    if (url.href === location.href) location.reload();
    else location.replace(url.href);
}
