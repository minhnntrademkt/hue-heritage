// Proxy đọc lời thoại tiếng Việt (ưu tiên Gemini TTS giọng thuyết minh nhẹ nhàng, fallback Google Translate TTS).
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

const TTS_CACHE_TTL_MS = 30 * 60 * 1000;
const TTS_CACHE_MAX = 40;
const ttsCache = new Map();

const GEMINI_TTS_MODELS = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'];
const GEMINI_VOICE = 'Vindemiatrix';
const GEMINI_STYLE = 'gentle, soft, warm Vietnamese heritage luxury real estate narrator, smooth and clear at a slightly brisk natural pace';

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

function extractGeminiAudio(data) {
    if (data && data.output_audio && data.output_audio.data) {
        return data.output_audio.data;
    }
    if (data && Array.isArray(data.steps)) {
        for (let i = data.steps.length - 1; i >= 0; i--) {
            const step = data.steps[i];
            if (step && step.type === 'model_output' && Array.isArray(step.content)) {
                for (let j = step.content.length - 1; j >= 0; j--) {
                    const item = step.content[j];
                    if (item && item.type === 'audio' && item.data) return item.data;
                }
            }
        }
    }
    if (data && Array.isArray(data.outputs)) {
        for (let i = data.outputs.length - 1; i >= 0; i--) {
            const out = data.outputs[i];
            if (out && out.type === 'audio' && out.data) return out.data;
        }
    }
    return null;
}

async function synthesizeGemini(text, apiKey) {
    for (const model of GEMINI_TTS_MODELS) {
        try {
            const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey
                },
                body: JSON.stringify({
                    model,
                    input: [{
                        type: 'user_input',
                        content: [{
                            type: 'text',
                            text,
                            annotations: [{
                                type: 'speech_metadata',
                                style: GEMINI_STYLE
                            }]
                        }]
                    }],
                    response_format: { type: 'audio' },
                    generation_config: {
                        speech_config: [{ voice: GEMINI_VOICE }]
                    }
                }),
                signal: AbortSignal.timeout(12000)
            });

            if (!response.ok) {
                console.warn(`[tts] Gemini ${model} HTTP ${response.status}`);
                continue;
            }
            const data = await response.json();
            const b64 = extractGeminiAudio(data);
            if (b64) {
                return { buffer: Buffer.from(b64, 'base64'), contentType: 'audio/wav', engine: 'gemini' };
            }
            console.warn(`[tts] Gemini ${model} returned no audio payload`);
        } catch (err) {
            console.warn(`[tts] Gemini ${model} error:`, err && err.message);
        }
    }
    return null;
}

function splitForTranslate(text, maxLen = 180) {
    const chunks = [];
    const pushPiece = (piece) => {
        let rest = piece.trim();
        while (rest.length > maxLen) {
            let cut = rest.lastIndexOf(' ', maxLen);
            if (cut < Math.floor(maxLen * 0.4)) cut = maxLen;
            chunks.push(rest.slice(0, cut).trim());
            rest = rest.slice(cut).trim();
        }
        if (rest) chunks.push(rest);
    };

    const sentences = text.match(/[^.!?]+[.!?]*/g) || [text];
    for (const rawSentence of sentences) {
        const s = rawSentence.trim();
        if (!s) continue;
        if (s.length <= maxLen) {
            chunks.push(s);
            continue;
        }
        for (const part of s.split(',')) {
            if (part.trim()) pushPiece(part);
        }
    }
    return chunks.length ? chunks : [text.slice(0, maxLen)];
}

async function synthesizeTranslate(text) {
    const chunks = splitForTranslate(text, 180);
    const buffers = [];
    for (const chunk of chunks) {
        const ttsUrl = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(chunk)}&tl=vi&client=tw-ob`;
        const response = await fetch(ttsUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
                'Referer': 'https://translate.google.com'
            },
            signal: AbortSignal.timeout(8000)
        });
        if (!response.ok) return null;
        buffers.push(Buffer.from(await response.arrayBuffer()));
    }
    return { buffer: Buffer.concat(buffers), contentType: 'audio/mpeg', engine: 'gtranslate' };
}

export default async function handler(req, res) {
    if (req.method !== 'GET') return res.status(405).send('Method not allowed');
    if (!isAllowedCaller(req)) return res.status(403).send('Forbidden');

    const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
    if (isRateLimited(ip)) return res.status(429).send('Too many requests');

    const text = String(req.query.text || '').trim().slice(0, 800);
    if (!text) return res.status(400).send('Missing text');

    const cached = ttsCache.get(text);
    if (cached && Date.now() - cached.ts < TTS_CACHE_TTL_MS) {
        res.setHeader('Content-Type', cached.contentType);
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.setHeader('X-TTS-Engine', cached.engine);
        return res.send(cached.buffer);
    }

    try {
        const geminiKey = process.env.GEMINI_API_KEY;
        let result = null;
        if (geminiKey) {
            result = await synthesizeGemini(text, geminiKey);
        }
        if (!result) {
            result = await synthesizeTranslate(text);
        }
        if (!result) {
            return res.status(502).send('TTS unavailable');
        }

        ttsCache.set(text, { ...result, ts: Date.now() });
        if (ttsCache.size > TTS_CACHE_MAX) {
            ttsCache.delete(ttsCache.keys().next().value);
        }

        res.setHeader('Content-Type', result.contentType);
        res.setHeader('Cache-Control', 'private, max-age=86400');
        res.setHeader('X-TTS-Engine', result.engine);
        return res.send(result.buffer);
    } catch (err) {
        console.error('[tts] upstream error:', err && err.message);
        return res.status(502).send('TTS unavailable');
    }
}
