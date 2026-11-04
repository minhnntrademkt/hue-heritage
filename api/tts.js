// Proxy đọc lời thoại tiếng Việt. Chỉ phục vụ trang của chính dự án.
const ALLOWED_ORIGINS = new Set([
    'https://hue-heritage.vercel.app',
    'https://peninsula-storyboard.vercel.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    ...String(process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)
]);

const RATE_WINDOW_MS = 60 * 1000;
const RATE_MAX = 60;
const rateHits = new Map();

function isRateLimited(ip) {
    const now = Date.now();
    const recent = (rateHits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS);
    if (recent.length >= RATE_MAX) { rateHits.set(ip, recent); return true; }
    recent.push(now);
    rateHits.set(ip, recent);
    if (rateHits.size > 5000) rateHits.clear();
    return false;
}

// Thẻ <audio> không gửi Origin, nên kiểm tra thêm Sec-Fetch-Site và Referer
function isAllowedCaller(req) {
    if (req.headers['sec-fetch-site'] === 'same-origin') return true;
    const origin = req.headers.origin;
    if (origin) return ALLOWED_ORIGINS.has(origin);
    const referer = req.headers.referer;
    if (referer) {
        try { return ALLOWED_ORIGINS.has(new URL(referer).origin); } catch (_) { return false; }
    }
    return false;
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).send('Method not allowed');
    if (!isAllowedCaller(req)) return res.status(403).send('Forbidden');

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    if (isRateLimited(ip)) return res.status(429).send('Too many requests');

    const text = String(req.query.text || '').trim().slice(0, 220);
    if (!text) return res.status(400).send('Missing text');

    const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text)}&tl=vi&client=tw-ob`;

    try {
        const response = await fetch(ttsUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                'Referer': 'https://translate.google.com'
            }
        });
        if (!response.ok) return res.status(502).send('TTS unavailable');

        const buffer = await response.arrayBuffer();
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        return res.send(Buffer.from(buffer));
    } catch (err) {
        console.error('[tts] upstream error:', err && err.message);
        return res.status(502).send('TTS unavailable');
    }
}
