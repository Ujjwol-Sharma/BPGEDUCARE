/**
 * BPG Academy — Server-Verified Content Access Endpoint (/api/content-access)
 * Verifies section locks (applying to ALL plans including Diamond) and plan tiers
 * (Free / Gold / Diamond) on the server before returning full questions, answers,
 * or PDF downloads.
 */

const {
    gradeToClassKey,
    readAcademyState,
    resolveRequestUserStatus,
    evaluateItemAccess,
    isAdminPasskeyValid,
    isItemPublishedNow,
    recordStudentActivity,
    normalizePlan
} = require('./_access-control');
const crypto = require('crypto');
const { PDFDocument, StandardFonts, rgb, degrees } = require('pdf-lib');
const { readDurablePdfBuffer, readDurableCoverBuffer } = require('./_durable-storage');

const WATERMARK_PDF_CACHE = new Map();
const WATERMARK_PDF_CACHE_MAX = 10;

function sanitizePdfText(raw, font) {
    const input = String(raw || '').replace(/\s+/g, ' ').trim();
    let out = '';
    for (const ch of input) {
        try {
            font.encodeText(ch);
            out += ch;
        } catch (e) {
            // Omit characters outside WinAnsi so drawText never throws
        }
    }
    return out.replace(/\s+/g, ' ').trim();
}

function buildStudentWatermarkLine(user, font) {
    if (user && user.email) {
        const email = sanitizePdfText(user.email, font) || 'student';
        const fallbackUname = String(user.email).split('@')[0] || 'student';
        const uname = sanitizePdfText(user.username || fallbackUname, font) || 'student';
        const name = sanitizePdfText(user.name, font) || 'Student';
        const sep = sanitizePdfText('•', font) ? ' • ' : ' | ';
        return `${name}${sep}@${uname}${sep}${email}`;
    }
    return 'Protected Study Copy';
}

async function resolveRawPdfBuffer(item) {
    if (!item) return null;
    const rawUrl = String(item.fileUrl || '');
    if (rawUrl.startsWith('data:application/pdf;base64,')) {
        return Buffer.from(rawUrl.slice('data:application/pdf;base64,'.length), 'base64');
    }
    if (item.id) {
        const durableBuf = await readDurablePdfBuffer(item.id);
        if (durableBuf) return durableBuf;
    }
    if (/^https?:\/\//i.test(rawUrl) && typeof fetch === 'function') {
        const resp = await fetch(rawUrl);
        if (resp.ok) {
            const arr = await resp.arrayBuffer();
            return Buffer.from(arr);
        }
    }
    return null;
}

async function stampStudentWatermarkOnPdf(pdfBuffer, user) {
    if (!Buffer.isBuffer(pdfBuffer) || pdfBuffer.length === 0) return pdfBuffer;
    const identityProbe = user && user.email
        ? `${user.name || ''}|${user.username || ''}|${user.email}`
        : 'Protected Study Copy';
    const cacheKey = crypto.createHash('sha1').update(pdfBuffer).update('|').update(identityProbe).digest('hex');
    if (WATERMARK_PDF_CACHE.has(cacheKey)) {
        const cached = WATERMARK_PDF_CACHE.get(cacheKey);
        WATERMARK_PDF_CACHE.delete(cacheKey);
        WATERMARK_PDF_CACHE.set(cacheKey, cached);
        return cached;
    }

    const pdfDoc = await PDFDocument.load(pdfBuffer, { ignoreEncryption: true });
    const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);

    const brandText = 'BPG EDUCARE';
    const userLine = buildStudentWatermarkLine(user, fontRegular);
    const inkColor = rgb(17 / 255, 17 / 255, 20 / 255);
    const inkOpacity = 0.13;

    try {
        pdfDoc.setProducer('BPG EDUCARE Protected Content Server');
        pdfDoc.setSubject(`Licensed to ${userLine}`);
    } catch (e) {}

    const pages = pdfDoc.getPages();
    for (const page of pages) {
        const box = (typeof page.getCropBox === 'function' && page.getCropBox()) || page.getMediaBox();
        const boxX = Number(box.x) || 0;
        const boxY = Number(box.y) || 0;
        const boxW = Number(box.width) || page.getWidth() || 595;
        const boxH = Number(box.height) || page.getHeight() || 842;

        const rot = (((page.getRotation()?.angle || 0) % 360) + 360) % 360;
        const swapped = rot === 90 || rot === 270;
        const visW = swapped ? boxH : boxW;
        const visH = swapped ? boxW : boxH;

        const cx = boxX + boxW / 2;
        const cy = boxY + boxH / 2;
        const drawDeg = (rot + 28) % 360;
        const rad = (drawDeg * Math.PI) / 180;
        const cosA = Math.cos(rad);
        const sinA = Math.sin(rad);

        const scaleRef = Math.max(0.55, Math.min(2.4, visW / 595));
        const maxSpan = Math.min(Math.hypot(visW, visH) * 0.78, visW * 0.96);

        let brandSize = Math.round(30 * scaleRef);
        let brandW = fontBold.widthOfTextAtSize(brandText, brandSize);
        if (brandW > maxSpan && brandW > 0) {
            brandSize = Math.max(10, Math.floor(brandSize * (maxSpan / brandW)));
            brandW = fontBold.widthOfTextAtSize(brandText, brandSize);
        }
        const brandH = fontBold.heightAtSize(brandSize);

        let userSize = Math.max(8, Math.round(13 * scaleRef));
        let userW = fontRegular.widthOfTextAtSize(userLine, userSize);
        if (userW > maxSpan && userW > 0) {
            userSize = Math.max(7, userSize * (maxSpan / userW));
            userW = fontRegular.widthOfTextAtSize(userLine, userSize);
        }
        const userH = fontRegular.heightAtSize(userSize);

        const brandU = -brandW / 2;
        const brandV = 12 * scaleRef - brandH / 3;
        page.drawText(brandText, {
            x: cx + brandU * cosA - brandV * sinA,
            y: cy + brandU * sinA + brandV * cosA,
            size: brandSize,
            font: fontBold,
            color: inkColor,
            opacity: inkOpacity,
            rotate: degrees(drawDeg)
        });

        const userU = -userW / 2;
        const userV = -16 * scaleRef - userH / 3;
        page.drawText(userLine, {
            x: cx + userU * cosA - userV * sinA,
            y: cy + userU * sinA + userV * cosA,
            size: userSize,
            font: fontRegular,
            color: inkColor,
            opacity: inkOpacity,
            rotate: degrees(drawDeg)
        });
    }

    const outBytes = await pdfDoc.save();
    const outBuf = Buffer.from(outBytes);
    WATERMARK_PDF_CACHE.set(cacheKey, outBuf);
    if (WATERMARK_PDF_CACHE.size > WATERMARK_PDF_CACHE_MAX) {
        const oldest = WATERMARK_PDF_CACHE.keys().next().value;
        if (oldest) WATERMARK_PDF_CACHE.delete(oldest);
    }
    return outBuf;
}

module.exports = async function contentAccessHandler(req, res) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-session-token, x-student-email, x-admin-passkey');

    if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
    }

    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const body = req.method === 'POST' ? (req.body || {}) : {};
    const rawClass = body.classKey || parsedUrl.searchParams.get('classKey') || '';
    const itemType = (body.itemType || parsedUrl.searchParams.get('itemType') || 'section').toLowerCase();
    const itemId = String(body.itemId || parsedUrl.searchParams.get('itemId') || '');

    const classKey = gradeToClassKey(rawClass);
    const state = readAcademyState();
    const isAdmin = isAdminPasskeyValid(req.headers['x-admin-passkey'] || body.adminPasskey);

    // 0-COVER. Fast cached PDF cover thumbnail endpoint (keeps base64 images out of /api/academy-state)
    if (itemType === 'pdf-cover') {
        const coverId = String(body.pdfId || parsedUrl.searchParams.get('pdfId') || itemId || '').trim();
        if (!coverId) {
            res.statusCode = 404;
            res.end();
            return;
        }
        const durableCover = await readDurableCoverBuffer(coverId);
        if (durableCover && durableCover.buffer) {
            res.statusCode = 200;
            res.setHeader('Content-Type', durableCover.mime || 'image/jpeg');
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
            res.end(durableCover.buffer);
            return;
        }
        // Fallback: look for inline base64 coverImage still in state
        let inlineCover = '';
        for (const ck of Object.keys(state.portals || {})) {
            const p = state.portals[ck];
            for (const s of (p?.subjects || [])) {
                for (const l of (s.lessons || [])) {
                    const hit = (l.pdfs || []).find(x => String(x.id) === coverId && String(x.coverImage || '').startsWith('data:image/'));
                    if (hit) { inlineCover = hit.coverImage; break; }
                }
                if (inlineCover) break;
            }
            if (inlineCover) break;
        }
        if (!inlineCover) {
            const oHit = (state.olympiadQuestions || []).find(x => String(x.id) === coverId && String(x.coverImage || '').startsWith('data:image/'));
            const qHit = (state.questionBank || []).find(x => String(x.id) === coverId && String(x.coverImage || '').startsWith('data:image/'));
            inlineCover = oHit?.coverImage || qHit?.coverImage || '';
        }
        const m = inlineCover.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
        if (m) {
            res.statusCode = 200;
            res.setHeader('Content-Type', m[1]);
            res.setHeader('Cache-Control', 'public, max-age=86400');
            res.end(Buffer.from(m[2], 'base64'));
            return;
        }
        res.statusCode = 404;
        res.end();
        return;
    }

    const userStatus = resolveRequestUserStatus(req);
    if (!isAdmin && (userStatus.reason === 'session_replaced' || userStatus.reason === 'relogin_required')) {
        res.statusCode = 401;
        res.end(JSON.stringify({
            ok: false,
            code: userStatus.code || 'SESSION_REPLACED',
            error: userStatus.error || 'Please sign in again to continue.'
        }));
        return;
    }
    const user = userStatus.user;
    if (!isAdmin && user && user.email) {
        if (user.otpVerified !== true) {
            res.statusCode = 403;
            res.end(JSON.stringify({
                ok: false,
                code: 'OTP_VERIFICATION_REQUIRED',
                email: user.email,
                username: user.username || '',
                error: 'Please verify your 6-digit Email OTP to access study materials.'
            }));
            return;
        }
        if (user.termsAccepted !== true) {
            res.statusCode = 403;
            res.end(JSON.stringify({
                ok: false,
                code: 'TERMS_NOT_ACCEPTED',
                error: 'Please accept the Terms & Conditions and Privacy Policy to continue.'
            }));
            return;
        }
        const sectionLabel = itemType === 'lesson-pdf'
            ? `Viewing ${classKey.toUpperCase()} PDF`
            : (itemType === 'lesson' ? `Viewing ${classKey.toUpperCase()} Lesson` : `Viewing ${classKey.toUpperCase()}`);
        recordStudentActivity(user, req, sectionLabel);
    }
    // 0-OTHERS. Protected Olympiad Questions & Question Bank PDF endpoints (require authenticated OTP-verified user)
    if (itemType === 'olympiad-pdf' || itemType === 'question-bank-pdf') {
        if (!isAdmin && (!user || !user.email)) {
            res.statusCode = 401;
            res.end(JSON.stringify({ ok: false, code: 'SIGN_IN_REQUIRED', error: 'Please sign in to read protected PDFs.' }));
            return;
        }
        if (!isAdmin && state.maintenanceMode?.enabled) {
            res.statusCode = 503;
            res.end(JSON.stringify({ ok: false, code: 'MAINTENANCE_MODE', error: state.maintenanceMode.message || 'Site is currently under maintenance.' }));
            return;
        }
        const list = itemType === 'olympiad-pdf' ? (state.olympiadQuestions || []) : (state.questionBank || []);
        const targetId = String(body.pdfId || parsedUrl.searchParams.get('pdfId') || itemId || '').trim();
        const found = list.find(x => String(x.id) === targetId);
        if (!found) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Requested PDF was not found.' }));
            return;
        }
        if (!isAdmin) {
            const check = evaluateItemAccess(user, 'others', found, state, {
                itemKind: itemType === 'olympiad-pdf' ? 'olympiad' : 'question-bank'
            });
            if (!check.allowed) {
                res.statusCode = check.status || 403;
                res.end(JSON.stringify({
                    ok: false,
                    code: check.code,
                    requiredPlan: check.requiredPlan,
                    userPlan: check.userPlan,
                    itemTitle: found.title || 'PDF',
                    plansConfig: state.plansConfig,
                    error: check.error
                }));
                return;
            }
            const label = itemType === 'olympiad-pdf'
                ? `Viewing Olympiad PDF · ${found.title || 'Problem Set'}`
                : `Viewing Question Bank · ${found.title || 'Past Paper'}`;
            recordStudentActivity(user, req, label, 'pdf_view');
        }
        let pdfBuf = await resolveRawPdfBuffer(found);
        let serverWatermarked = false;
        if (pdfBuf && !isAdmin) {
            try {
                pdfBuf = await stampStudentWatermarkOnPdf(pdfBuf, user);
                serverWatermarked = true;
            } catch (wmErr) {
                res.statusCode = 500;
                res.end(JSON.stringify({ ok: false, code: 'WATERMARK_FAILED', error: 'Unable to prepare protected PDF.' }));
                return;
            }
        }
        const fileUrl = pdfBuf
            ? `data:application/pdf;base64,${pdfBuf.toString('base64')}`
            : (isAdmin ? String(found.fileUrl || '') : '');
        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType,
            item: Object.assign({}, found, { fileUrl, serverWatermarked })
        }));
        return;
    }

    const portal = state.portals?.[classKey];

    // 0. Enforce Maintenance Mode for non-admin requests
    if (!isAdmin && state.maintenanceMode?.enabled) {
        res.statusCode = 503;
        res.end(JSON.stringify({
            ok: false,
            code: 'MAINTENANCE_MODE',
            error: state.maintenanceMode.message || 'Site is currently under maintenance.'
        }));
        return;
    }

    // 0b. Class access rule: Class 10, Class 11 & Class 12 students can ALSO open IOE ('after-12') side-by-side!
    if (!isAdmin && user && user.email && user.classKey) {
        const uClass = gradeToClassKey(user.classKey || user.grade);
        const isSideBySideIoe = classKey === 'after-12' && (uClass === 'class-10' || uClass === 'class-11' || uClass === 'class-12' || uClass === 'after-12');
        if (classKey !== uClass && !isSideBySideIoe) {
            res.statusCode = 403;
            res.end(JSON.stringify({
                ok: false,
                code: 'CLASS_MISMATCH',
                currentClass: uClass,
                requestedClass: classKey,
                error: `Your account is enrolled in ${user.grade || user.classKey}. Submit a class switch request to access another class.`
            }));
            return;
        }
    }

    // 1. Always enforce section lock FIRST for students (even Diamond!)
    const lock = state.sectionLocks?.[classKey] || { locked: false, reason: '' };
    if (!isAdmin && lock.locked) {
        res.statusCode = 403;
        res.end(JSON.stringify({
            ok: false,
            code: 'SECTION_LOCKED',
            locked: true,
            classKey,
            error: lock.reason || 'Temporarily unavailable'
        }));
        return;
    }

    if (!portal) {
        res.statusCode = 404;
        res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Section not found.' }));
        return;
    }

    // Section-level check only
    if (itemType === 'section') {
        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            classKey,
            locked: Boolean(lock.locked),
            userPlan: user ? normalizePlan(user.plan) : 'free'
        }));
        return;
    }

    // Helper to locate a lesson across portal.subjects (or legacy portal.units)
    function findLessonInPortal(subjectId, lessonId) {
        const subjects = Array.isArray(portal.subjects) ? portal.subjects : [];
        for (const s of subjects) {
            if (subjectId && s.id !== subjectId) continue;
            const found = (s.lessons || []).find(l => String(l.id) === lessonId);
            if (found) return { subject: s, lesson: found };
        }
        for (const s of subjects) {
            const found = (s.lessons || []).find(l => String(l.id) === lessonId);
            if (found) return { subject: s, lesson: found };
        }
        for (const u of (portal.units || [])) {
            const found = (u.topics || []).find(t => String(t.id) === lessonId);
            if (found) return { subject: { id: 'mathematics', name: 'Mathematics' }, lesson: found };
        }
        return null;
    }

    // 2A. Lesson details (PDFs & Videos list, no AI notes)
    if (itemType === 'lesson') {
        const subjectId = String(body.subjectId || parsedUrl.searchParams.get('subjectId') || '');
        const lessonId = String(body.lessonId || itemId || parsedUrl.searchParams.get('lessonId') || '');
        const match = findLessonInPortal(subjectId, lessonId);
        if (!match) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Lesson not found.' }));
            return;
        }
        const { subject, lesson } = match;
        const subTopics = (Array.isArray(lesson.subTopics) ? lesson.subTopics : []).map(st => ({
            id: st.id,
            title: st.title || ''
        }));
        const pdfs = (Array.isArray(lesson.pdfs) ? lesson.pdfs : [])
            .filter(pdf => isAdmin || isItemPublishedNow(pdf))
            .map(pdf => {
            const check = isAdmin ? { allowed: true } : evaluateItemAccess(user, classKey, pdf, state, { itemKind: 'lesson-pdf' });
            const rawUrl = String(pdf.fileUrl || '');
            const rawCover = String(pdf.coverImage || '');
            const safeCover = rawCover.startsWith('data:image/')
                ? `/api/content-access?itemType=pdf-cover&pdfId=${encodeURIComponent(pdf.id)}`
                : rawCover;
            return {
                id: pdf.id,
                title: pdf.title || pdf.fileName || 'PDF Document',
                fileName: pdf.fileName || '',
                coverImage: safeCover,
                subTopicId: pdf.subTopicId || '',
                subTopicTitle: pdf.subTopicTitle || '',
                pdfSlot: ['concept', 'key_points', 'practice_questions'].includes(String(pdf.pdfSlot || '').toLowerCase())
                    ? String(pdf.pdfSlot).toLowerCase()
                    : 'concept',
                minPlan: normalizePlan(pdf.minPlan || 'free'),
                storageKey: pdf.storageKey || '',
                restricted: !check.allowed,
                restrictCode: check.code || '',
                hasFile: Boolean(rawUrl || pdf.storageKey || pdf.hasFile),
                fileUrl: ''
            };
        });
        const videos = (Array.isArray(lesson.videos) ? lesson.videos : [])
            .filter(vid => isAdmin || isItemPublishedNow(vid))
            .map(vid => {
            const check = isAdmin ? { allowed: true } : evaluateItemAccess(user, classKey, vid, state, { itemKind: 'lesson-video' });
            return {
                id: vid.id,
                title: vid.title || 'Lesson Video',
                thumbnailUrl: vid.thumbnailUrl || '',
                subTopicId: vid.subTopicId || '',
                subTopicTitle: vid.subTopicTitle || '',
                minPlan: normalizePlan(vid.minPlan || 'free'),
                restricted: !check.allowed,
                restrictCode: check.code || '',
                hasVideo: Boolean(vid.videoUrl),
                videoUrl: check.allowed ? (vid.videoUrl || '') : ''
            };
        });
        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType: 'lesson',
            classKey,
            subject: { id: subject.id, name: subject.name },
            lesson: {
                id: lesson.id,
                code: lesson.code || '',
                title: lesson.title || '',
                subTopics,
                pdfs,
                videos
            }
        }));
        return;
    }

    // 2B. Lesson-attached Original PDF lookup & server-side verification
    if (itemType === 'lesson-pdf') {
        const subjectId = String(body.subjectId || parsedUrl.searchParams.get('subjectId') || '');
        const lessonId = String(body.lessonId || parsedUrl.searchParams.get('lessonId') || '');
        const pdfId = String(body.pdfId || itemId || parsedUrl.searchParams.get('pdfId') || '');
        const rawMode = parsedUrl.searchParams.get('raw') === '1';

        const match = findLessonInPortal(subjectId, lessonId);
        if (!match) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Lesson not found.' }));
            return;
        }
        const foundTopic = match.lesson;

        const pdfList = Array.isArray(foundTopic.pdfs) ? foundTopic.pdfs : [];
        const foundPdf = pdfList.find(p => String(p.id) === pdfId) || (pdfList.length === 1 ? pdfList[0] : null);
        if (!foundPdf) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'PDF not found for this lesson.' }));
            return;
        }

        if (!isAdmin && (!user || !user.email)) {
            res.statusCode = 401;
            res.end(JSON.stringify({
                ok: false,
                code: 'SIGN_IN_REQUIRED',
                error: 'Please sign in to read protected PDFs.'
            }));
            return;
        }

        if (!isAdmin) {
            const check = evaluateItemAccess(user, classKey, foundPdf, state, { itemKind: 'lesson-pdf' });
            if (!check.allowed) {
                res.statusCode = check.status || 403;
                res.end(JSON.stringify({
                    ok: false,
                    code: check.code,
                    requiredPlan: check.requiredPlan,
                    userPlan: check.userPlan,
                    itemTitle: foundPdf.title || foundPdf.fileName || 'Lesson PDF',
                    plansConfig: state.plansConfig,
                    error: check.error
                }));
                return;
            }
            const slotLabel = foundPdf.pdfSlot === 'key_points' ? 'Key Points' : (foundPdf.pdfSlot === 'practice_questions' ? 'Practice Questions' : 'Concept');
            const richLoc = `Viewing ${foundTopic.code || ''} ${foundTopic.title || ''} → ${foundPdf.subTopicTitle || foundPdf.title || 'PDF'} (${slotLabel} PDF)`.trim();
            recordStudentActivity(user, req, richLoc, 'pdf_view');
        }

        let pdfBuf = await resolveRawPdfBuffer(foundPdf);
        let serverWatermarked = false;
        if (pdfBuf && !isAdmin) {
            try {
                pdfBuf = await stampStudentWatermarkOnPdf(pdfBuf, user);
                serverWatermarked = true;
            } catch (wmErr) {
                res.statusCode = 500;
                res.end(JSON.stringify({ ok: false, code: 'WATERMARK_FAILED', error: 'Unable to prepare protected PDF.' }));
                return;
            }
        }
        const fileUrl = pdfBuf
            ? `data:application/pdf;base64,${pdfBuf.toString('base64')}`
            : (isAdmin ? String(foundPdf.fileUrl || '') : '');
        if (rawMode && pdfBuf) {
            const safeFilename = String(foundPdf.fileName || (foundPdf.title || 'lesson') + '.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
            res.end(pdfBuf);
            return;
        }

        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType: 'lesson-pdf',
            classKey,
            lessonId,
            item: Object.assign({}, foundPdf, { fileUrl, serverWatermarked })
        }));
        return;
    }

    // 2C. Lesson-attached Video lookup & server-side verification
    if (itemType === 'lesson-video') {
        const subjectId = String(body.subjectId || parsedUrl.searchParams.get('subjectId') || '');
        const lessonId = String(body.lessonId || parsedUrl.searchParams.get('lessonId') || '');
        const videoId = String(body.videoId || itemId || parsedUrl.searchParams.get('videoId') || '');

        const match = findLessonInPortal(subjectId, lessonId);
        if (!match) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Lesson not found.' }));
            return;
        }
        const videos = Array.isArray(match.lesson.videos) ? match.lesson.videos : [];
        const foundVid = videos.find(v => String(v.id) === videoId) || (videos.length === 1 ? videos[0] : null);
        if (!foundVid) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Video not found for this lesson.' }));
            return;
        }

        if (!isAdmin) {
            const check = evaluateItemAccess(user, classKey, foundVid, state);
            if (!check.allowed) {
                res.statusCode = check.status || 403;
                res.end(JSON.stringify({
                    ok: false,
                    code: check.code,
                    requiredPlan: check.requiredPlan,
                    userPlan: check.userPlan,
                    itemTitle: foundVid.title || 'Lesson Video',
                    plansConfig: state.plansConfig,
                    error: check.error
                }));
                return;
            }
        }

        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType: 'lesson-video',
            classKey,
            lessonId,
            item: foundVid
        }));
        return;
    }

    // 2. Topic / Question lookup & server-side verification
    if (itemType === 'topic' || itemType === 'question') {
        let foundUnit = null;
        let foundTopic = null;
        for (const u of (portal.units || [])) {
            const t = (u.topics || []).find(item => String(item.id) === itemId);
            if (t) {
                foundUnit = u;
                foundTopic = t;
                break;
            }
        }

        if (!foundTopic) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'Lesson not found.' }));
            return;
        }

        const sanitizedPdfs = (Array.isArray(foundTopic.pdfs) ? foundTopic.pdfs : []).map(pdf => {
            const check = isAdmin ? { allowed: true } : evaluateItemAccess(user, classKey, pdf, state);
            return {
                id: pdf.id,
                title: pdf.title || pdf.fileName || 'Lesson PDF',
                fileName: pdf.fileName || '',
                fileSize: pdf.fileSize || 'PDF',
                minPlan: normalizePlan(pdf.minPlan || 'free'),
                uploadedAt: pdf.uploadedAt || '',
                storageKey: pdf.storageKey || '',
                restricted: !check.allowed,
                hasFile: Boolean(pdf.fileUrl || pdf.storageKey || pdf.hasFile)
            };
        });

        // Return lesson metadata + PDFs list (never manualNotes)
        const { manualNotes, ...topicSafe } = foundTopic;
        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType: 'topic',
            classKey,
            unit: { code: foundUnit.code, title: foundUnit.title, marks: foundUnit.marks },
            item: { ...topicSafe, pdfs: sanitizedPdfs }
        }));
        return;
    }

    // 3. PDF / Note lookup & server-side verification
    if (itemType === 'note' || itemType === 'pdf') {
        const notes = Array.isArray(portal.notes) && portal.notes.length ? portal.notes : (portal.notesPdfs || []);
        let foundNote = notes.find(n => String(n.id) === itemId);
        if (!foundNote && /^\d+$/.test(itemId)) {
            foundNote = notes[Number(itemId)];
        }

        if (!foundNote) {
            res.statusCode = 404;
            res.end(JSON.stringify({ ok: false, code: 'NOT_FOUND', error: 'PDF resource not found.' }));
            return;
        }

        if (!isAdmin) {
            const check = evaluateItemAccess(user, classKey, foundNote, state);
            if (!check.allowed) {
                res.statusCode = check.status || 403;
                res.end(JSON.stringify({
                    ok: false,
                    code: check.code,
                    requiredPlan: check.requiredPlan,
                    userPlan: check.userPlan,
                    itemTitle: foundNote.title,
                    plansConfig: state.plansConfig,
                    error: check.error
                }));
                return;
            }
        }

        // Build downloadable summary text if no external/uploaded PDF URL is attached
        const unitsSummary = (portal.units || []).map(u => {
            const allowedTopics = (u.topics || []).filter(t => isAdmin || evaluateItemAccess(user, classKey, t, state).allowed);
            if (!allowedTopics.length) return '';
            return `[${u.code}: ${u.title}] (${u.marks || ''})\n` + allowedTopics.map(t => `  * ${t.title}`).join('\n');
        }).filter(Boolean).join('\n\n');

        let noteBuf = await resolveRawPdfBuffer(foundNote);
        let serverWatermarked = false;
        if (noteBuf && !isAdmin) {
            try {
                noteBuf = await stampStudentWatermarkOnPdf(noteBuf, user);
                serverWatermarked = true;
            } catch (wmErr) {
                res.statusCode = 500;
                res.end(JSON.stringify({ ok: false, code: 'WATERMARK_FAILED', error: 'Unable to prepare protected PDF.' }));
                return;
            }
        }
        const noteFileUrl = noteBuf
            ? `data:application/pdf;base64,${noteBuf.toString('base64')}`
            : (isAdmin ? String(foundNote.fileUrl || '') : '');

        res.statusCode = 200;
        res.end(JSON.stringify({
            ok: true,
            itemType: 'note',
            classKey,
            item: Object.assign({}, foundNote, { fileUrl: noteFileUrl, serverWatermarked }),
            downloadSummary: `BPG EDUCARE — ${foundNote.title}\nProgram: ${portal.gradeTitle}\nScope: ${foundNote.unit || 'All Units'} | ${foundNote.pages || 'PDF'}\n\n${unitsSummary}\n\n© 2026 BPG EDUCARE.`
        }));
        return;
    }

    res.statusCode = 400;
    res.end(JSON.stringify({ ok: false, error: 'Unsupported itemType. Use section, topic, or note.' }));
};
