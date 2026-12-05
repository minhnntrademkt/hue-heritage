/* Storyboard UI — dùng chung cho mọi dự án. Dữ liệu riêng lấy từ window.STORYBOARD_CONFIG trong index.html. */
(function () {
    'use strict';

    const C = window.STORYBOARD_CONFIG;
    const $ = (sel, root) => (root || document).querySelector(sel);
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
    const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const mobileQuery = window.matchMedia('(max-width: 1023px)');

    const state = { scenes: [], busy: false, lastFocused: null };

    // ------------------------------------------------------------------
    // Tiện ích
    // ------------------------------------------------------------------
    function el(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    function selectedText(id) {
        const s = document.getElementById(id);
        return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].text : '';
    }

    function fieldValue(id) {
        const f = document.getElementById(id);
        return f ? f.value.trim() : '';
    }

    let toastTimer;
    function toast(message, type) {
        const t = $('#toast');
        t.textContent = message;
        t.className = 'toast show' + (type ? ' ' + type : '');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { t.className = 'toast'; }, 3200);
    }

    function isIOS() {
        return /iP(hone|ad|od)/.test(navigator.userAgent) ||
            (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    }

    // Trình duyệt nhúng trong Zalo, Facebook, Messenger, Instagram, TikTok, LINE, WeChat
    function isInAppBrowser() {
        return /FBAN|FBAV|FB_IAB|FBIOS|Messenger|Instagram|Zalo|Line\/|MicroMessenger|TikTok|musical_ly|BytedanceWebview/i
            .test(navigator.userAgent || '');
    }

    // ------------------------------------------------------------------
    // Chuyển tab trên điện thoại
    // ------------------------------------------------------------------
    function setView(view) {
        document.body.dataset.view = view;
        $$('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === view)));
        if (mobileQuery.matches) window.scrollTo(0, 0);
    }

    // ------------------------------------------------------------------
    // Hiển thị kịch bản
    // ------------------------------------------------------------------
    function formatDuration(sec) {
        if (!sec) return '0s';
        if (sec < 60) return sec + 's';
        const m = Math.floor(sec / 60);
        const s = sec % 60;
        return s ? m + 'p ' + String(s).padStart(2, '0') + 's' : m + 'p';
    }

    function updateStats() {
        const words = state.scenes.reduce((sum, s) => {
            const text = String(s.vo || '').trim();
            return sum + (text ? text.split(/\s+/).length : 0);
        }, 0);
        const sec = words ? Math.max(1, Math.round(words / 2.35)) : 0;
        const wc = $('#wordCount');
        const ed = $('#estDuration');
        if (wc) wc.textContent = String(words);
        if (ed) ed.textContent = formatDuration(sec);
    }

    function setHeader(title, meta) {
        $('#scriptTitle').textContent = title;
        $('#scriptMeta').textContent = meta || '';
    }

    function editable(cls, idx, field, text, label) {
        const d = el('div', 'editable ' + cls, text);
        d.contentEditable = 'true';
        d.spellcheck = false;
        d.dataset.idx = idx;
        d.dataset.field = field;
        if (label) d.setAttribute('aria-label', label);
        return d;
    }

    function block(label, icon, child) {
        const wrap = el('div', 'block');
        const l = el('div', 'block-label');
        const i = el('i', icon);
        i.setAttribute('aria-hidden', 'true');
        l.append(i, document.createTextNode(label));
        wrap.append(l, child);
        return wrap;
    }

    function sceneCard(s, idx) {
        const card = el('article', 'scene');
        const num = String(s.stt).padStart(2, '0');

        const head = el('header', 'scene-head');
        head.append(el('div', 'scene-no', num));
        const info = el('div', 'scene-info');
        info.append(editable('scene-stage', idx, 'message', s.message, 'Tiêu đề phân cảnh ' + num));
        const metaRow = el('div', 'scene-meta-row');
        const time = el('div', 'scene-time');
        const clock = el('i', 'fa-regular fa-clock');
        clock.setAttribute('aria-hidden', 'true');
        time.append(clock, document.createTextNode(s.duration));
        metaRow.append(time);
        info.append(metaRow);
        head.append(info);

        const colMain = el('div', 'scene-col');
        const play = el('button', 'play');
        play.type = 'button';
        play.setAttribute('aria-pressed', 'false');
        play.innerHTML = '<span class="ic" aria-hidden="true"><i class="fa-solid fa-play"></i></span><span class="lbl">Nghe thử</span>';
        play.addEventListener('click', () => playVoice(play, state.scenes[idx].vo));

        const copyVo = el('button', 'copy-vo');
        copyVo.type = 'button';
        copyVo.setAttribute('aria-label', 'Copy lời thoại cảnh ' + num);
        const copyIcon = el('i', 'fa-regular fa-copy');
        copyIcon.setAttribute('aria-hidden', 'true');
        copyVo.append(copyIcon, document.createTextNode('Copy VO'));
        copyVo.addEventListener('click', async () => {
            const vo = String(state.scenes[idx].vo || '').trim();
            if (!vo) { toast('Cảnh này chưa có lời thoại', 'error'); return; }
            const ok = await copyText(vo);
            toast(ok ? 'Đã copy lời thoại cảnh ' + num : 'Không copy được lời thoại', ok ? '' : 'error');
        });

        const controls = el('div', 'scene-controls');
        controls.append(play, copyVo);
        colMain.append(block('Lời thoại (VO)', 'fa-solid fa-microphone', editable('vo-text', idx, 'vo', s.vo, 'Lời thoại cảnh ' + num)), controls);

        const colSide = el('div', 'scene-col');
        const overlay = el('div', 'overlay-box');
        overlay.append(editable('overlay-text', idx, 'textOverlay', s.textOverlay, 'Chữ trên màn hình cảnh ' + num));
        colSide.append(
            block('Chữ trên màn hình', 'fa-solid fa-closed-captioning', overlay),
            block('Hình ảnh / ghi chú quay', 'fa-solid fa-camera', editable('visual-text', idx, 'visual', s.visual, 'Hình ảnh / ghi chú quay cảnh ' + num))
        );

        const body = el('div', 'scene-body');
        body.append(colMain, colSide);
        card.append(head, body);
        return card;
    }

    function renderScenes(scenes) {
        stopAllVoices();
        state.scenes = scenes.map((s, i) => ({
            stt: s.stt || i + 1,
            duration: String(s.duration || ''),
            message: String(s.message || ''),
            visual: String(s.visual || ''),
            textOverlay: String(s.textOverlay || ''),
            vo: String(s.vo || '')
        }));
        const feed = $('#feed');
        feed.replaceChildren(...state.scenes.map(sceneCard));
        $$('.scene-count').forEach(c => { c.textContent = state.scenes.length; });
        updateStats();
    }

    function showSkeleton() {
        $('#feed').replaceChildren(el('div', 'skeleton'), el('div', 'skeleton'), el('div', 'skeleton'));
    }

    function showError(message, retry) {
        const n = el('div', 'notice');
        n.setAttribute('role', 'alert');
        const ic = el('i', 'fa-solid fa-triangle-exclamation');
        ic.setAttribute('aria-hidden', 'true');
        n.append(ic, el('div', null, message));
        if (retry) {
            const b = el('button', null, 'Thử lại');
            b.type = 'button';
            b.addEventListener('click', retry);
            n.append(b);
        }
        $('#feed').prepend(n);
    }

    // Nội dung sửa trực tiếp trên thẻ được lưu ngay để xuất file
    function bindEditing() {
        const feed = $('#feed');
        feed.addEventListener('input', e => {
            const t = e.target.closest('.editable');
            if (!t) return;
            const scene = state.scenes[Number(t.dataset.idx)];
            if (scene) {
                scene[t.dataset.field] = t.innerText.replace(/\n$/, '');
                if (t.dataset.field === 'vo') updateStats();
            }
        });
        feed.addEventListener('paste', e => {
            if (!e.target.closest('.editable')) return;
            e.preventDefault();
            const text = (e.clipboardData || window.clipboardData).getData('text/plain');
            document.execCommand('insertText', false, text);
        });
    }

    // ------------------------------------------------------------------
    // Kịch bản mẫu
    // ------------------------------------------------------------------
    function renderSamples() {
        const box = $('#samples');
        box.replaceChildren(...C.samples.map(s => {
            const b = el('button', 'sample');
            b.type = 'button';
            b.dataset.sample = s.id;
            const i1 = el('i', 'fa-solid ' + s.icon);
            const i2 = el('i', 'fa-solid fa-chevron-right');
            i1.setAttribute('aria-hidden', 'true');
            i2.setAttribute('aria-hidden', 'true');
            b.append(i1, el('span', null, s.label), i2);
            return b;
        }));
    }

    function markSample(id) {
        $$('[data-sample]').forEach(b => b.classList.toggle('is-active', b.dataset.sample === id));
    }

    function loadSample(id) {
        const sample = C.samples.find(s => s.id === id);
        const scenes = C.demos[id];
        if (!sample || !scenes) return;
        renderScenes(scenes);
        setHeader(sample.label, 'Kịch bản mẫu · ' + C.projectName);
        markSample(id);
    }

    // ------------------------------------------------------------------
    // Tạo kịch bản bằng AI
    // ------------------------------------------------------------------
    function setBusy(busy) {
        state.busy = busy;
        $$('[data-action="generate"]').forEach(b => {
            b.disabled = busy;
            b.innerHTML = busy
                ? '<i class="fa-solid fa-spinner spin" aria-hidden="true"></i> Đang viết kịch bản…'
                : '<i class="fa-solid fa-wand-magic-sparkles" aria-hidden="true"></i> Tạo kịch bản';
        });
    }

    async function generate() {
        if (state.busy) return;

        const payload = {
            target: fieldValue('targetAudience') || C.hints.target,
            message: fieldValue('message') || C.hints.message,
            hook: fieldValue('hook') || C.hints.hook,
            apartment: $('#apartmentType').value,
            duration: $('#duration').value,
            refScript: fieldValue('refScriptText'),
            refVideo: fieldValue('refVideoUrl')
        };
        const meta = selectedText('apartmentType') + ' · ' + selectedText('duration');
        const previous = state.scenes.slice();
        const previousTitle = $('#scriptTitle').textContent;
        const previousMeta = $('#scriptMeta').textContent;

        setBusy(true);
        setView('script');
        setHeader('Đang viết kịch bản…', meta);
        showSkeleton();

        try {
            const res = await fetch('/api/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            let data = {};
            try { data = await res.json(); } catch (_) { /* phản hồi không phải JSON */ }

            if ([404, 405, 501].includes(res.status) && !data.error) {
                throw new Error('Chức năng tạo kịch bản bằng AI chỉ chạy trên bản online. Bản xem trên máy vẫn dùng được kịch bản mẫu và xuất file.');
            }
            if (!res.ok || !Array.isArray(data.scenes) || data.scenes.length === 0) {
                throw new Error(data.error || 'Không tạo được kịch bản. Vui lòng thử lại.');
            }

            renderScenes(data.scenes);
            markSample(null);
            setHeader('Kịch bản mới', meta);
            toast('Đã tạo xong kịch bản');
        } catch (err) {
            const msg = err instanceof TypeError
                ? 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.'
                : err.message;
            renderScenes(previous);
            setHeader(previousTitle, previousMeta);
            showError(msg, generate);
        } finally {
            setBusy(false);
        }
    }

    // ------------------------------------------------------------------
    // Nghe thử lời thoại
    // ------------------------------------------------------------------
    function setPlayButton(btn, playing, loading) {
        btn.classList.toggle('is-playing', playing);
        btn.setAttribute('aria-pressed', String(playing));
        const icon = btn.querySelector('.ic i');
        const lbl = btn.querySelector('.lbl');
        if (loading) {
            icon.className = 'fa-solid fa-spinner spin';
            lbl.textContent = 'Đang tạo giọng…';
            return;
        }
        icon.className = playing ? 'fa-solid fa-stop' : 'fa-solid fa-play';
        lbl.textContent = playing ? 'Dừng' : 'Nghe thử';
    }

    function stopAllVoices() {
        $$('.play.is-playing').forEach(b => {
            if (b._audio) {
                b._audio.onended = null;
                b._audio.onerror = null;
                b._audio.onplaying = null;
                b._audio.pause();
                b._audio = null;
            }
            setPlayButton(b, false, false);
        });
        if (window.speechSynthesis) window.speechSynthesis.cancel();
    }

    function speakNative(text, btn) {
        if (!window.speechSynthesis) { setPlayButton(btn, false, false); return; }
        const voices = window.speechSynthesis.getVoices();
        const vi = voices.find(v => v.lang.toLowerCase().replace('_', '-').startsWith('vi'));
        if (!vi && voices.length) {
            toast('Localhost không chạy /api/tts và máy chưa có giọng Việt. Giọng AI tiếng Việt sẽ hoạt động khi deploy lên Vercel.');
        }
        setPlayButton(btn, true, false);
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'vi-VN';
        u.rate = 1.12;
        if (vi) u.voice = vi;
        u.onend = u.onerror = () => setPlayButton(btn, false, false);
        window.speechSynthesis.speak(u);
    }

    function splitVoiceChunks(text, maxLen = 750) {
        if (text.length <= maxLen) return [text];
        const chunks = [];
        let buf = '';
        const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
        for (const raw of parts) {
            const s = raw.trim();
            if (!s) continue;
            if ((buf + ' ' + s).trim().length <= maxLen) {
                buf = (buf ? buf + ' ' : '') + s;
            } else {
                if (buf) { chunks.push(buf); buf = ''; }
                if (s.length <= maxLen) {
                    buf = s;
                } else {
                    for (const p of s.split(',')) {
                        const sub = p.trim();
                        if (!sub) continue;
                        if (sub.length <= maxLen) chunks.push(sub);
                        else chunks.push(sub.slice(0, maxLen));
                    }
                }
            }
        }
        if (buf) chunks.push(buf);
        return chunks.length ? chunks : [text.slice(0, maxLen)];
    }

    function playVoice(btn, text) {
        if (btn.classList.contains('is-playing')) { stopAllVoices(); return; }
        stopAllVoices();

        const clean = String(text || '').trim();
        if (!clean) return;
        const chunks = splitVoiceChunks(clean, 750);

        setPlayButton(btn, true, true);
        let i = 0;
        const next = () => {
            if (i >= chunks.length || !btn.classList.contains('is-playing')) {
                btn._audio = null;
                setPlayButton(btn, false, false);
                return;
            }
            const audio = new Audio('/api/tts?text=' + encodeURIComponent(chunks[i]));
            audio.defaultPlaybackRate = 1.15;
            audio.playbackRate = 1.15;
            if ('preservesPitch' in audio) audio.preservesPitch = true;
            btn._audio = audio;

            let fellBack = false;
            const fallback = () => {
                if (fellBack || !btn.classList.contains('is-playing')) return;
                fellBack = true;
                btn._audio = null;
                speakNative(chunks.slice(i).join(' '), btn);
            };
            audio.onplaying = () => setPlayButton(btn, true, false);
            audio.onended = () => { i++; next(); };
            audio.onerror = fallback;
            audio.play().then(() => {
                audio.playbackRate = 1.15;
            }).catch(fallback);
        };
        next();
    }

    // ------------------------------------------------------------------
    // Mẫu tham khảo (upload file)
    // ------------------------------------------------------------------
    function handleRefFile(event) {
        const file = event.target.files[0];
        if (!file) return;
        const name = file.name.toLowerCase();
        const status = $('#refFileStatus');
        const video = $('#refVideoPreview');
        const script = $('#refScriptText');
        const size = file.size > 1048576 ? (file.size / 1048576).toFixed(1) + ' MB' : Math.round(file.size / 1024) + ' KB';

        status.hidden = false;
        $('#refFileName').textContent = file.name + ' (' + size + ')';
        video.hidden = true;
        video.removeAttribute('src');

        if (file.type.startsWith('video/') || /\.(mp4|mov|webm)$/.test(name)) {
            video.src = URL.createObjectURL(file);
            video.hidden = false;
            script.value = '[Video tham khảo: ' + file.name + ']';
            return;
        }

        const reader = new FileReader();
        if (/\.(xlsx|xls|csv)$/.test(name)) {
            reader.onload = e => {
                try {
                    const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    script.value = wb.SheetNames.map(n => {
                        const csv = XLSX.utils.sheet_to_csv(wb.Sheets[n]);
                        return csv.trim() ? '--- SHEET: ' + n + ' ---\n' + csv : '';
                    }).filter(Boolean).join('\n\n').slice(0, 3000);
                } catch (_) {
                    toast('Không đọc được file Excel này', 'error');
                }
            };
            reader.readAsArrayBuffer(file);
            return;
        }
        reader.onload = e => { script.value = String(e.target.result).slice(0, 3000); };
        reader.readAsText(file);
    }

    function clearRefFile() {
        $('#refFileInput').value = '';
        $('#refScriptText').value = '';
        const video = $('#refVideoPreview');
        video.hidden = true;
        video.removeAttribute('src');
        $('#refFileStatus').hidden = true;
    }

    // ------------------------------------------------------------------
    // Xuất Excel
    // ------------------------------------------------------------------
    function buildWorkbook() {
        const apartment = $('#apartmentType').value;
        const duration = $('#duration').value;
        const cta = fieldValue('message') || 'Đăng ký nhận Bảng giá / Liên hệ Hotline [SỐ] ngay';

        const fmt = d => d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
        const now = new Date();
        const due = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);

        const black = { rgb: '000000' };
        const font = { name: 'Calibri', size: 10, color: black };
        const fontBold = { name: 'Calibri', size: 10, bold: true, color: black };
        const fontHeader = { name: 'Calibri', size: 11, bold: true, color: black };
        const fontTitle = { name: 'Calibri', size: 12, bold: true, color: { rgb: '1E3A8A' } };
        const line = { style: 'thin', color: { rgb: '64748B' } };
        const border = { top: line, bottom: line, left: line, right: line };
        const str = v => (v === undefined || v === null ? '' : String(v));

        const title = v => ({ v: str(v), t: 's', s: { font: fontTitle } });
        const cell = (v, center, bold) => ({ v: str(v), t: 's', s: { fill: { fgColor: { rgb: 'FFFFFF' } }, font: bold ? fontBold : font, alignment: { vertical: 'center', horizontal: center ? 'center' : 'left', wrapText: true }, border } });
        const yellow = (v, center = true) => ({ v: str(v), t: 's', s: { fill: { fgColor: { rgb: 'FEF08A' } }, font: fontBold, alignment: { vertical: 'center', horizontal: center ? 'center' : 'left', wrapText: true }, border } });
        const header = v => ({ v: str(v), t: 's', s: { fill: { fgColor: { rgb: 'E2E8F0' } }, font: fontHeader, alignment: { vertical: 'center', horizontal: 'center', wrapText: true }, border } });
        const banner = v => ({ v: str(v), t: 's', s: { fill: { fgColor: { rgb: 'FED7AA' } }, font: { name: 'Calibri', size: 11, bold: true, color: black }, alignment: { vertical: 'center', horizontal: 'left' }, border } });
        const red = (v, bold) => ({ v: str(v), t: 's', s: { font: { name: 'Calibri', size: 10, bold: !!bold, color: { rgb: '991B1B' } }, alignment: { vertical: 'center', horizontal: 'left', wrapText: false } } });
        const plain = (v, bold) => ({ v: str(v), t: 's', s: { font: { name: 'Calibri', size: 10, bold: !!bold, color: black }, alignment: { vertical: 'center', horizontal: 'left', wrapText: false } } });
        const tableHead = first => [header('STT'), header(first), header('Thông điệp muốn gửi đến KH\n(Tạo ra những điểm chạm về cảm xúc)'), header('Hình ảnh / Ghi chú quay (Visual)'), header('TEXT TRÊN MÀN HÌNH'), header('Nội dung Voice-over (VO)')];

        const rows = [];
        rows.push([title('Thông tin cơ bản'), title(''), title('')]);
        rows.push([title(''), cell('Người gửi yêu cầu', false, true), cell('Phòng Marketing')]);
        rows.push([title(''), cell('Ngày gửi yêu cầu', false, true), yellow(fmt(now), false)]);
        rows.push([title(''), cell('Ngày cần hoàn thành', false, true), yellow(fmt(due), false)]);
        rows.push([title(''), cell('Tên dự án', false, true), cell(C.exportTitle + ' - ' + apartment)]);
        rows.push([]);

        rows.push([title('Yêu cầu cụ thể'), title(''), cell('Gợi ý', true, true)]);
        rows.push([title(''), cell('Kênh phân phối chính', false, true), yellow('Facebook Ads, YouTube, TikTok...'), cell('(Facebook Ads, YouTube, TikTok,..)')]);
        rows.push([title(''), cell('Độ dài VDO dự kiến', false, true), yellow(duration), cell('1:15-1:25')]);
        rows.push([title(''), cell('Tỉ lệ khung hình', false, true), yellow('Dọc 9:16 / Vuông 1:1 hoặc 3:4'), cell('Vuông hoặc 3:4 (Facebook)')]);
        rows.push([title(''), cell('Call To Action (Kêu gọi hành động - BẮT BUỘC)', false, true), yellow(cta), cell('(Phải rõ ràng. VD: Đăng ký nhận Bảng giá / Liên hệ Hotline [SỐ] ngay)')]);
        rows.push([title(''), cell('Tài Nguyên Đính Kèm (Link Drive)', false, true), yellow(''), cell(C.driveLink)]);
        rows.push([]);

        rows.push([title('Yêu cầu kịch bản')]);
        rows.push(tableHead('Thời lượng\n(Dự kiến)'));
        [
            ['1', '[0:00 - 0:06]', 'Chạm vào “nỗi đau” hoặc sự tò mò của khách hàng: áp lực tài chính, sống chật chội, đầu tư không hiệu quả, mong muốn nâng tầm cuộc sống.', '[Mô tả cụ thể hình ảnh tạo HOOK/Gây chú ý.]', 'Text ngắn, mạnh, tạo chú ý hoặc chạm đúng nỗi đau/vấn đề khách hàng đang gặp phải.', 'Lời thoại gây chú ý, Câu hỏi giật gân, thống kê gây sốc, hình ảnh/lợi ích độc quyền, hoặc một vấn đề lớn khách hàng đang gặp phải.'],
            ['2', '[0:06 - 0:20]', 'Giúp khách hàng hình dung về một cuộc sống lý tưởng hơn: vị trí thuận tiện, không gian sống thư giãn, tiện ích đầy đủ cho gia đình.', '[Mô tả: VD: Đồ họa vị trí, cảnh căn hộ mẫu (phòng khách).]', 'Text mô tả lợi ích sống, giá trị dự án hoặc tạo sự tò mò để giữ người xem tiếp tục theo dõi.', 'Kích thích sự tò mò, bắt đầu xây dựng bối cảnh. Giới thiệu dự án, vị trí, hoặc tiện ích như một giải pháp cho vấn đề ở trên. Cung cấp thông tin quan trọng.'],
            ['3', '[0:20 - 0:45]', 'Đánh mạnh vào cảm xúc “mong muốn sở hữu”: cuộc sống đẳng cấp, an tâm tài chính, cơ hội đầu tư tăng giá, nơi đáng sống cho cả gia đình.', '[Mô tả: VD: Cận cảnh tiện ích hồ bơi, đồ họa chính sách tài chính 0% Lãi suất.]', 'Text nhấn mạnh cảm xúc sở hữu, giá trị đầu tư, sự an tâm hoặc khác biệt nổi bật của dự án.', 'Nhấn mạnh những giá trị cảm xúc, lợi ích tài chính (lợi nhuận, chính sách), hoặc chất lượng sống mà dự án mang lại.'],
            ['4', '[0:45 - Hết]', 'Tạo cảm giác cấp bách và thôi thúc hành động: quỹ căn giới hạn, ưu đãi hiếm có, cơ hội sở hữu ngay hôm nay trước khi bỏ lỡ.', '[Mô tả: VD: Logo, Hotline chạy lớn, hình ảnh nhân viên tư vấn.]', 'Text mang tính kêu gọi hành động rõ ràng, tạo cảm giác cấp bách hoặc khan hiếm để thúc đẩy liên hệ.', '[Lời thoại Kêu gọi Hành động rõ ràng, kèm yếu tố khan hiếm/cấp bách. Thúc đẩy người xem thực hiện bước tiếp theo (Đăng ký, Gọi Hotline).]']
        ].forEach(r => rows.push([cell(r[0], true), cell(r[1], true), cell(r[2]), cell(r[3]), cell(r[4]), cell(r[5])]));
        rows.push([]);

        rows.push([title('Kịch bản chi tiết')]);
        rows.push([banner('KỊCH BẢN CHI TIẾT - ' + C.exportTitle + ' (' + apartment + ')'), banner(''), banner(''), banner(''), banner(''), banner('')]);
        rows.push(tableHead('Thời lượng'));
        state.scenes.forEach((s, i) => {
            rows.push([yellow(s.stt || i + 1), yellow(s.duration || ''), cell(s.message), cell(s.visual), cell(s.textOverlay), cell(s.vo)]);
        });
        rows.push([]);

        rows.push([title('Quy tắc phối hợp và từ chối task')]);
        rows.push([plain('1. Yêu Cầu Bắt Buộc đối với Kinh doanh:', true)]);
        rows.push([plain('· Điền đầy đủ: Tất cả các mục đánh dấu (BẮT BUỘC) phải được điền chi tiết, không chung chung.')]);
        rows.push([plain('· Kịch bản logic: Kịch bản thô (Mục IV) phải có cấu trúc HOOK-CONTENT-CTA rõ ràng và tuân thủ thời lượng mục tiêu.')]);
        rows.push([plain('· Cung cấp Tài nguyên: Link Drive tài nguyên (Mục 16) phải được kiểm tra và đảm bảo hoạt động, chứa file chất lượng cao, mở quyền truy cập.')]);
        rows.push([red('2. Quyền của Bộ phận Marketing (TỪ CHỐI TASK):', true)]);
        rows.push([red('Bộ phận Marketing có quyền TỪ CHỐI tiếp nhận và thực hiện yêu cầu cho đến khi form được hoàn thiện chính xác, hoặc có quyền yêu cầu điều chỉnh nếu:')]);
        rows.push([red('1. Thiếu Mục Bắt Buộc/Thông tin chung chung: Bất kỳ mục nào được đánh dấu (BẮT BUỘC) bị bỏ trống hoặc thông tin không cụ thể.')]);
        rows.push([red('2. Kịch bản Thiếu Sức Hút (Chưa đạt chuẩn Marketing):')]);
        rows.push([red('o HOOK yếu: Kịch bản thiếu yếu tố gây chú ý, không rõ ràng trong 6 giây đầu (Vi phạm tiêu chuẩn A-Attention).')]);
        rows.push([red('o Key Message Mờ nhạt: Nội dung VO và Thông điệp Chính (Mục 14) thiếu lợi ích cụ thể hoặc không có bảo chứng để thuyết phục khách hàng.')]);
        rows.push([red('3. Chất lượng Tài nguyên Không Đạt Chuẩn:')]);
        rows.push([red('o Thiếu Tài nguyên (Mục 16): Link bị lỗi hoặc tài liệu không đủ.')]);
        rows.push([red('o Tiêu chuẩn trang phục và hình ảnh của chuyên viên kinh doanh không gọn gàng và chuẩn chỉnh')]);
        rows.push([red('o Chất lượng Hình ảnh/Video Thô kém: Hình ảnh hoặc video thô (RAW) do Kinh doanh cung cấp có độ phân giải quá thấp, mờ, rung lắc, âm thanh voice không đạt không thể chỉnh sửa, hoặc âm thanh môi trường quá nhiều')]);

        const ws = {};
        rows.forEach((row, r) => row.forEach((c, col) => {
            if (c && c.v !== undefined) ws[XLSX.utils.encode_cell({ r, c: col })] = c;
        }));
        ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: 5 } });
        ws['!cols'] = [{ wch: 10 }, { wch: 22 }, { wch: 45 }, { wch: 55 }, { wch: 45 }, { wch: 60 }];

        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Form Kịch Bản Chi Tiết');
        return wb;
    }

    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
    }

    // Không được có "await" trước navigator.share: iOS yêu cầu share chạy ngay trong lần bấm
    function exportExcel() {
        if (!state.scenes.length) { toast('Chưa có kịch bản để xuất', 'error'); return; }
        if (!window.XLSX) { toast('Thư viện Excel chưa tải xong, thử lại sau vài giây', 'error'); return; }

        let blob;
        const filename = 'Form_Kich_Ban_Marketing_' + C.fileSlug + '_' + new Date().toISOString().split('T')[0] + '.xlsx';
        try {
            const data = XLSX.write(buildWorkbook(), { bookType: 'xlsx', type: 'array' });
            blob = new Blob([data], { type: XLSX_MIME });
        } catch (err) {
            console.error(err);
            toast('Không tạo được file Excel', 'error');
            return;
        }

        const inApp = isInAppBrowser();
        if ((isIOS() || inApp) && typeof File === 'function' && navigator.canShare) {
            const file = new File([blob], filename, { type: XLSX_MIME });
            if (navigator.canShare({ files: [file] })) {
                navigator.share({ files: [file], title: filename })
                    .catch(err => {
                        if (err && err.name === 'AbortError') return;
                        if (inApp) openInAppSheet();
                        else downloadBlob(blob, filename);
                    });
                return;
            }
        }
        if (inApp) { openInAppSheet(); return; }

        downloadBlob(blob, filename);
        toast('Đã tải file Excel');
    }

    // ------------------------------------------------------------------
    // Copy để dán vào Google Sheets
    // ------------------------------------------------------------------
    function sheetTable() {
        const head = ['STT', 'Thời lượng', 'Thông điệp', 'Hình ảnh / Ghi chú quay', 'Text trên màn hình', 'Voice-over (VO)'];
        return [head].concat(state.scenes.map(s => [s.stt, s.duration, s.message, s.visual, s.textOverlay, s.vo].map(v => String(v == null ? '' : v))));
    }

    function toTSV(table) {
        return table.map(r => r.map(c => (/[\t\n"]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join('\t')).join('\n');
    }

    function toHTML(table) {
        const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
        return '<meta charset="utf-8"><table>' + table.map((r, i) =>
            '<tr>' + r.map(c => (i ? '<td>' : '<th>') + esc(c) + (i ? '</td>' : '</th>')).join('') + '</tr>'
        ).join('') + '</table>';
    }

    function legacyCopy(text) {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        ta.remove();
        return ok;
    }

    async function copyText(plain, html) {
        try {
            if (html && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
                await navigator.clipboard.write([new ClipboardItem({
                    'text/html': new Blob([html], { type: 'text/html' }),
                    'text/plain': new Blob([plain], { type: 'text/plain' })
                })]);
                return true;
            }
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(plain);
                return true;
            }
        } catch (_) { /* thử cách cũ bên dưới */ }
        return legacyCopy(plain);
    }

    async function copyForSheets() {
        if (!state.scenes.length) { toast('Chưa có kịch bản để copy', 'error'); return; }
        const table = sheetTable();
        const ok = await copyText(toTSV(table), toHTML(table));
        closeInAppSheet();
        toast(ok ? 'Đã copy bảng. Mở Google Sheets, chọn ô A1 rồi dán.' : 'Trình duyệt chặn copy. Hãy thử Xuất Excel.', ok ? '' : 'error');
    }

    async function copyPageLink() {
        const ok = await copyText(location.href);
        toast(ok ? 'Đã copy link. Dán vào Safari/Chrome để mở.' : 'Không copy được link', ok ? '' : 'error');
    }

    function openInAppSheet() {
        const sheet = $('#inAppSheet');
        state.lastFocused = document.activeElement;
        sheet.hidden = false;
        const first = $('.sheet-close', sheet) || $('button, [href]', sheet);
        if (first) first.focus();
    }

    function closeInAppSheet() {
        const sheet = $('#inAppSheet');
        if (sheet.hidden) return;
        sheet.hidden = true;
        if (state.lastFocused && document.contains(state.lastFocused)) {
            state.lastFocused.focus();
        }
        state.lastFocused = null;
    }

    // ------------------------------------------------------------------
    // Khởi động
    // ------------------------------------------------------------------
    function autoGrow(t) {
        t.style.height = 'auto';
        t.style.height = Math.min(t.scrollHeight + 2, 240) + 'px';
    }

    function init() {
        $('#targetAudience').placeholder = 'VD: ' + C.hints.target;
        $('#message').placeholder = 'VD: ' + C.hints.message;
        $('#hook').placeholder = 'VD: ' + C.hints.hook;

        renderSamples();
        bindEditing();

        document.addEventListener('click', e => {
            const t = e.target.closest('[data-action], [data-tab], [data-sample]');
            if (!t) return;
            if (t.dataset.tab) { setView(t.dataset.tab); return; }
            if (t.dataset.sample) { loadSample(t.dataset.sample); setView('script'); return; }
            switch (t.dataset.action) {
                case 'generate': generate(); break;
                case 'export': exportExcel(); break;
                case 'copy': copyForSheets(); break;
                case 'copy-link': copyPageLink(); break;
                case 'close-sheet': closeInAppSheet(); break;
                case 'upload': $('#refFileInput').click(); break;
                case 'clear-ref': clearRefFile(); break;
            }
        });
        $('#inAppSheet').addEventListener('click', e => { if (e.target.id === 'inAppSheet') closeInAppSheet(); });
        document.addEventListener('keydown', e => {
            const sheet = $('#inAppSheet');
            if (sheet.hidden) return;
            if (e.key === 'Escape') { closeInAppSheet(); return; }
            if (e.key === 'Tab') {
                const focusable = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', sheet).filter(el => !el.disabled);
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        });
        $('#refFileInput').addEventListener('change', handleRefFile);
        $$('textarea.input').forEach(t => t.addEventListener('input', () => autoGrow(t)));

        setView('brief');
        loadSample(C.defaultSample);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
