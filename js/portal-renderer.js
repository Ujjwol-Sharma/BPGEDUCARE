/* ==========================================================================
   BPG EDUCARE — SIMPLIFIED SUBJECT & NOTES LESSON RENDERER (js/portal-renderer.js)
   - Simplified heading: Class + Subject name only
   - Tabs: Notes (all lessons in syllabus order with PDF first-page covers & video thumbnails),
     Syllabus Grid, Live Class Calendar
   - Zero AI notes/summaries on lesson pages
   ========================================================================== */

const CLASS_DISPLAY_PREFIX = {
    'class-10': 'Grade X',
    'class-11': 'Grade XI',
    'class-12': 'Grade XII',
    'after-12': 'IOE (Entrance Prep)'
};

let selectedSubjectByClass = {};
let selectedLessonByClass = {};

function getPortalSubjects(classKey) {
    const portal = ACADEMY_STATE.portals?.[classKey];
    if (!portal) return [];
    if (Array.isArray(portal.subjects) && portal.subjects.length > 0) {
        return portal.subjects;
    }
    const rows = Array.isArray(portal.syllabusRows) ? portal.syllabusRows : [];
    return [
        {
            id: 'mathematics',
            name: 'Mathematics',
            lessons: rows.map((r, idx) => ({
                id: `${classKey}-math-l${idx + 1}`,
                code: r.code || `Unit 0${idx + 1}`,
                title: r.name || r.domain || `Lesson ${idx + 1}`,
                hours: r.hours || '',
                marks: r.marks || '',
                pdfs: [],
                videos: []
            }))
        }
    ];
}

function getActiveSubjectForClass(classKey) {
    const subjects = getPortalSubjects(classKey);
    const chosenId = selectedSubjectByClass[classKey];
    const match = subjects.find(s => s.id === chosenId) || subjects[0];
    if (match) selectedSubjectByClass[classKey] = match.id;
    return match || { id: 'mathematics', name: 'Mathematics', lessons: [] };
}

function selectSubjectForClass(classKey, subjectId) {
    selectedSubjectByClass[classKey] = subjectId;
    selectedLessonByClass[classKey] = '';
    renderEntireStudentPortal();
    if (typeof loadAndRenderStudentMockTests === 'function') {
        const shortKey = typeof normalizeClassKey === 'function' ? normalizeClassKey(classKey) : '';
        const mockPane = document.getElementById(`pane-${shortKey}-mocktests`);
        if (mockPane && mockPane.classList.contains('active')) {
            loadAndRenderStudentMockTests(classKey);
        }
    }
}

function renderEntireStudentPortal() {
    const heroImg = document.getElementById('heroPortraitImg');
    if (heroImg && ACADEMY_STATE.faculty?.portraitUrl) {
        heroImg.src = ACADEMY_STATE.faculty.portraitUrl;
    }

    document.querySelectorAll('[data-field]').forEach(el => {
        const path = el.getAttribute('data-field');
        const val = getByPath(ACADEMY_STATE, path);
        if (val !== undefined && val !== '') el.innerHTML = val;
    });

    renderMaintenanceNotice();
    renderHomepageContent();
    renderHomepageNotifications();
    renderAnnouncementsDrawer();
    renderHomepageTeamSection();
    renderClassSelectionView();
    if (typeof renderPostsFeed === 'function') renderPostsFeed();
    if (typeof renderOlympiadView === 'function') renderOlympiadView();
    if (typeof renderQuestionBankView === 'function') renderQuestionBankView();

    ['class-10', 'class-11', 'class-12', 'after-12'].forEach(classKey => {
        const pData = ACADEMY_STATE.portals?.[classKey];
        if (!pData) return;

        const subjects = getPortalSubjects(classKey);
        const activeSubject = getActiveSubjectForClass(classKey);
        const classPrefix = CLASS_DISPLAY_PREFIX[classKey] || classKey;

        // Heading: ONLY class and subject name (e.g. "Grade XII Mathematics")
        const heroTitle = document.getElementById(`heroTitle-${classKey}`);
        if (heroTitle) {
            heroTitle.textContent = `${classPrefix} ${activeSubject.name}`;
        }

        // Subject switcher (shown if more than 1 subject exists for this class)
        const subjBar = document.getElementById(`subjectSelector-${classKey}`);
        if (subjBar) {
            if (subjects.length > 1) {
                subjBar.innerHTML = subjects.map(s => `
                    <button type="button" class="subject-pill-btn ${s.id === activeSubject.id ? 'active' : ''}" onclick="selectSubjectForClass('${classKey}', '${escapeHtml(s.id)}')">
                        ${escapeHtml(s.name)}
                    </button>
                `).join('');
            } else {
                subjBar.innerHTML = '';
            }
        }

        // Section Lock Check (applies to all plans including Diamond)
        const lockInfo = typeof getSectionLockInfo === 'function'
            ? getSectionLockInfo(classKey)
            : { locked: false, reason: '' };

        if (lockInfo.locked) {
            const lockedBannerHtml = `
                <div class="section-locked-inline-card">
                    <span class="section-status-badge locked">Locked</span>
                    <h3>${escapeHtml(classPrefix)} ${escapeHtml(activeSubject.name)}</h3>
                    <p>${escapeHtml(lockInfo.reason || 'Temporarily unavailable')}. This section is closed across all plans until reopened.</p>
                </div>
            `;
            const sylBoxL = document.getElementById(`syllabusContainer-${classKey}`);
            if (sylBoxL) sylBoxL.innerHTML = lockedBannerHtml;
            const calL = document.getElementById(`calendarContainer-${classKey}`);
            if (calL) calL.innerHTML = lockedBannerHtml;
            const notesL = document.getElementById(`notesContainer-${classKey}`);
            if (notesL) notesL.innerHTML = lockedBannerHtml;
            return;
        }

        // TAB 1: NOTES (All lessons in syllabus order -> click lesson -> PDF cover cards & video thumbnails)
        renderNotesLessonsView(classKey, activeSubject);

        // TAB 2: SYLLABUS GRID
        const totals = computeSyllabusTotals(pData.syllabusRows);
        const sylBox = document.getElementById(`syllabusContainer-${classKey}`);
        if (sylBox) {
            sylBox.innerHTML = `
                <div class="syllabus-card-wrap">
                    <div style="overflow-x:auto;">
                        <table class="syllabus-table">
                            <thead>
                                <tr>
                                    <th>Unit</th>
                                    <th>Lesson / Domain</th>
                                    <th>Hours</th>
                                    <th>Marks</th>
                                    <th>Weightage Pattern</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${(pData.syllabusRows || []).map(r => `
                                    <tr>
                                        <td><strong>${escapeHtml(r.code || '')}</strong></td>
                                        <td><strong>${escapeHtml(r.name || r.domain || '')}</strong></td>
                                        <td><span>${escapeHtml(r.hours || '')}</span></td>
                                        <td><span class="calm-unit-pill">${escapeHtml(r.marks || '')}</span></td>
                                        <td><span>${escapeHtml(r.focus || r.weightage || '')}</span></td>
                                    </tr>
                                `).join('')}
                            </tbody>
                            <tfoot>
                                <tr class="syllabus-tfoot-row">
                                    <td colspan="2">Total (${(pData.syllabusRows || []).length} Lessons)</td>
                                    <td>${totals.totalHours} hrs</td>
                                    <td><span class="calm-unit-pill">${totals.totalMarks} Marks</span></td>
                                    <td>${classKey === 'after-12' ? 'IOE Pulchowk CBT' : 'Official Syllabus Grid'}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                </div>
            `;
        }

        // TAB 3: LIVE CLASS CALENDAR
        renderPortalCalendar(classKey);
    });
}

/* --------------------------------------------------------------------------
   NOTES SECTION: SYLLABUS-ORDERED LESSONS + PDF COVER & VIDEO THUMBNAIL CARDS
   -------------------------------------------------------------------------- */
function renderNotesLessonsView(classKey, subject) {
    const notesBox = document.getElementById(`notesContainer-${classKey}`);
    if (!notesBox) return;

    const lessons = Array.isArray(subject.lessons) ? subject.lessons : [];
    const activeLessonId = selectedLessonByClass[classKey] || '';

    if (activeLessonId) {
        const lesson = lessons.find(l => l.id === activeLessonId);
        if (lesson) {
            renderSelectedLessonContent(notesBox, classKey, subject, lesson);
            return;
        }
    }

    if (lessons.length === 0) {
        notesBox.innerHTML = `
            <div class="lesson-empty-pdfs">
                <p>No lessons added for this subject yet.</p>
            </div>
        `;
        return;
    }

    // Padandas/Note -> Topper IOE Lock Banner (IOE is included in the Topper plan)
    let ioeUpgradeCardHtml = '';
    if (classKey === 'after-12') {
        const stuPlan = typeof getStudentPlan === 'function' ? getStudentPlan() : 'free';
        const stuSession = typeof getStoredStudentSession === 'function' ? getStoredStudentSession() : null;
        const hasIoe = stuPlan === 'diamond' || Boolean(stuSession?.ioeAccess);
        if (!hasIoe) {
            const isPadandas = stuPlan === 'gold';
            const isNote = stuPlan === 'note';
            const upgradeCta = isPadandas
                ? 'Upgrade to Topper (Pay Rs. 1,000)'
                : (isNote ? 'Upgrade to Topper (Pay Rs. 2,499)' : 'Get Topper Plan (Rs. 2,999)');
            ioeUpgradeCardHtml = `
                <div class="ioe-upgrade-lock-card">
                    <div class="ioe-lock-icon"><i class="fa-solid fa-lock" aria-hidden="true"></i></div>
                    <div class="ioe-lock-copy">
                        <strong>IOE is included in the Topper plan</strong>
                        <p>${isPadandas
                            ? 'Your Padandas plan covers Class 11/12. Upgrade to Topper by paying only the Rs. 1,000 difference to unlock all IOE lessons, PDFs, and mock tests.'
                            : (isNote
                                ? 'Your Note plan covers Class 11/12 Notes & PDFs only. Upgrade to Topper by paying only the Rs. 2,499 difference to unlock IOE, Mock Tests, and Live Classes.'
                                : 'Unlock full IOE (Entrance Prep) along with Class 11/12 notes, mock tests, and live Zoom classes with the Topper plan.')}</p>
                    </div>
                    <button type="button" class="btn btn-primary ioe-lock-cta" onclick="openCheckoutModal('diamond')">
                        <i class="fa-solid fa-gem" aria-hidden="true"></i>
                        ${upgradeCta}
                    </button>
                </div>
            `;
        }
    }

    notesBox.innerHTML = `
        ${ioeUpgradeCardHtml}
        <div class="bpg-unit-cards-grid">
            ${lessons.map((lesson, idx) => {
                const pdfCount = (lesson.pdfs || []).length;
                const vidCount = (lesson.videos || []).length;
                const subTopics = Array.isArray(lesson.subTopics) ? lesson.subTopics : [];
                const unitNum = String(idx + 1).padStart(2, '0');
                const unitCode = lesson.code || `Unit ${unitNum}`;
                const counts = [];
                if (subTopics.length > 0) counts.push(`${subTopics.length} ${subTopics.length === 1 ? 'Sub-Topic' : 'Sub-Topics'}`);
                counts.push(`${pdfCount} ${pdfCount === 1 ? 'PDF' : 'PDFs'}`);
                if (vidCount > 0) counts.push(`${vidCount} ${vidCount === 1 ? 'Video' : 'Videos'}`);

                return `
                    <button type="button" class="bpg-unit-card" onclick="openNotesLesson('${escapeHtml(classKey)}', '${escapeHtml(subject.id)}', '${escapeHtml(lesson.id)}')">
                        <div class="bpg-unit-card-top">
                            <span class="bpg-unit-num-badge">${unitNum}</span>
                            <span class="bpg-unit-count-pill">${escapeHtml(counts.join(' · '))}</span>
                        </div>
                        <div class="bpg-unit-card-body">
                            <span class="bpg-unit-code-eyebrow">${escapeHtml(unitCode)}</span>
                            <h3 class="bpg-unit-card-title">${escapeHtml(lesson.title || `Unit ${unitNum}`)}</h3>
                        </div>
                        <div class="bpg-unit-card-foot">
                            <span class="bpg-unit-open-cta">Open Sub-Topics &amp; PDFs</span>
                            <i class="fa-solid fa-arrow-right" aria-hidden="true"></i>
                        </div>
                    </button>
                `;
            }).join('')}
        </div>
    `;
}

async function openNotesLesson(classKey, subjectId, lessonId) {
    selectedSubjectByClass[classKey] = subjectId;
    selectedLessonByClass[classKey] = lessonId;

    const notesBox = document.getElementById(`notesContainer-${classKey}`);
    const subject = getActiveSubjectForClass(classKey);
    const localLesson = (subject.lessons || []).find(l => l.id === lessonId);
    if (!notesBox) return;

    // 1. INSTANT IN-MEMORY RENDER (< 10ms) — never block click on network!
    if (localLesson) {
        renderSelectedLessonContent(notesBox, classKey, subject, localLesson);
        if (typeof sendStudentActivityHeartbeat === 'function') {
            const clsLbl = CLASS_DISPLAY_PREFIX[classKey] || classKey;
            sendStudentActivityHeartbeat(`${clsLbl} → ${localLesson.code || ''} ${localLesson.title || ''}`.trim(), 'view', 'Sub-Topics & PDFs');
        }
    }

    // 2. Non-blocking background freshness check (only re-renders if server has newer PDFs/sub-topics)
    try {
        const authHeaders = typeof getStudentAuthHeaders === 'function' ? getStudentAuthHeaders() : {};
        const url = `/api/content-access?classKey=${encodeURIComponent(classKey)}&itemType=lesson&subjectId=${encodeURIComponent(subjectId)}&lessonId=${encodeURIComponent(lessonId)}&_t=${Date.now()}`;
        fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: authHeaders })
            .then(res => res.json().then(payload => ({ status: res.status, ok: res.ok, payload })))
            .then(({ status, ok, payload }) => {
                if (selectedLessonByClass[classKey] !== lessonId) return; // User already navigated away
                if (status === 403 && payload.code === 'SECTION_LOCKED') {
                    if (typeof showSectionLockedModal === 'function') showSectionLockedModal(classKey);
                    return;
                }
                if (ok && payload.ok && payload.lesson) {
                    const remotePdfs = Array.isArray(payload.lesson.pdfs) ? payload.lesson.pdfs : [];
                    const localPdfs = Array.isArray(localLesson?.pdfs) ? localLesson.pdfs : [];
                    const remoteVids = Array.isArray(payload.lesson.videos) ? payload.lesson.videos : [];
                    const localVids = Array.isArray(localLesson?.videos) ? localLesson.videos : [];
                    const remoteSubTopics = Array.isArray(payload.lesson.subTopics) ? payload.lesson.subTopics : [];
                    const localSubTopics = Array.isArray(localLesson?.subTopics) ? localLesson.subTopics : [];

                    const sig = (arr) => arr.map(x => `${x.id}:${x.pdfSlot || ''}:${x.restricted ? 1 : 0}:${x.title || ''}`).join('|');
                    const changed = !localLesson
                        || sig(remoteSubTopics) !== sig(localSubTopics)
                        || sig(remotePdfs) !== sig(localPdfs)
                        || sig(remoteVids) !== sig(localVids);
                    if (changed) {
                        const merged = {
                            ...localLesson,
                            ...payload.lesson,
                            subTopics: remoteSubTopics.length >= localSubTopics.length ? remoteSubTopics : localSubTopics,
                            pdfs: remotePdfs.length >= localPdfs.length ? remotePdfs : localPdfs,
                            videos: remoteVids.length >= localVids.length ? remoteVids : localVids
                        };
                        renderSelectedLessonContent(notesBox, classKey, subject, merged);
                    }
                }
            })
            .catch(() => {});
    } catch (e) {}
}

function backToNotesLessonList(classKey) {
    selectedLessonByClass[classKey] = '';
    const subject = getActiveSubjectForClass(classKey);
    renderNotesLessonsView(classKey, subject);
}

let selectedSubTopicByLesson = {};

function selectLessonSubTopicFilter(classKey, lessonId, subTopicId) {
    selectedSubTopicByLesson[`${classKey}|${lessonId}`] = subTopicId || 'all';
    const notesBox = document.getElementById(`notesContainer-${classKey}`);
    const subject = getActiveSubjectForClass(classKey);
    const lesson = (subject.lessons || []).find(l => l.id === lessonId);
    if (notesBox && lesson) {
        renderSelectedLessonContent(notesBox, classKey, subject, lesson);
    }
}

const BPG_PDF_SLOTS = [
    { key: 'concept', label: 'Concept', icon: 'fa-book-open' },
    { key: 'key_points', label: 'Key Points', icon: 'fa-bolt' },
    { key: 'practice_questions', label: 'Practice Questions', icon: 'fa-pen-to-square' }
];

function getPdfSlotKey(pdf) {
    const raw = String(pdf?.pdfSlot || '').toLowerCase().trim();
    if (raw === 'key_points' || raw === 'practice_questions' || raw === 'concept') return raw;
    return 'concept';
}

function getPdfSlotLabel(slotKey) {
    const match = BPG_PDF_SLOTS.find(s => s.key === slotKey);
    return match ? match.label : 'Concept';
}

function buildSubTopicSlotMap(pdfs, subTopicId = '') {
    const map = { concept: null, key_points: null, practice_questions: null };
    const list = (Array.isArray(pdfs) ? pdfs : []).filter(p => !subTopicId || (p.subTopicId || '') === subTopicId);
    list.forEach(p => {
        const slot = getPdfSlotKey(p);
        if (!map[slot]) map[slot] = p;
    });
    return map;
}

function renderSelectedLessonContent(notesBox, classKey, subject, lesson) {
    const allPdfs = Array.isArray(lesson.pdfs) ? lesson.pdfs : [];
    const allVideos = Array.isArray(lesson.videos) ? lesson.videos : [];
    const subTopics = Array.isArray(lesson.subTopics) ? lesson.subTopics : [];
    const filterKey = `${classKey}|${lesson.id}`;
    const activeStFilter = selectedSubTopicByLesson[filterKey] || 'all';

    const pdfs = activeStFilter === 'all'
        ? allPdfs
        : allPdfs.filter(p => (p.subTopicId || '') === activeStFilter);
    const videos = activeStFilter === 'all'
        ? allVideos
        : allVideos.filter(v => (v.subTopicId || '') === activeStFilter);

    // Structured Sub-Topics Cards with 3 Quick PDF Slot Pills (Concept | Key Points | Practice Questions)
    const subTopicCardsHtml = subTopics.length > 0 ? `
        <div class="bpg-subtopics-section">
            <div class="bpg-subtopics-head">
                <span class="bpg-subtopics-eyebrow">Sub-Topics in ${escapeHtml(lesson.title || 'Unit')}</span>
                <span class="bpg-subtopics-hint">Tap Concept, Key Points, or Practice Questions to read in-place</span>
            </div>
            <div class="bpg-subtopics-list">
                ${subTopics.map((st, stIdx) => {
                    const slotMap = buildSubTopicSlotMap(allPdfs, st.id);
                    const safeStId = escapeHtml(st.id);
                    const safeStTitle = escapeHtml(st.title || `Sub-Topic ${stIdx + 1}`);
                    const jsStTitle = safeStTitle.replace(/'/g, "\\'");
                    const pillsHtml = BPG_PDF_SLOTS.map(slot => {
                        const pdf = slotMap[slot.key];
                        const hasPdf = Boolean(pdf);
                        const isLocked = Boolean(pdf && pdf.restricted);
                        const safePdfId = hasPdf ? escapeHtml(pdf.id) : '';
                        const jsPdfTitle = hasPdf ? escapeHtml(pdf.title || `${st.title} — ${slot.label}`).replace(/'/g, "\\'") : `${jsStTitle} — ${slot.label}`;
                        return `
                            <button type="button"
                                class="bpg-slot-pill ${hasPdf ? (isLocked ? 'is-locked' : 'is-available') : 'is-empty'}"
                                onclick="openSubTopicSlotPdf('${escapeHtml(classKey)}', '${escapeHtml(subject.id)}', '${escapeHtml(lesson.id)}', '${safeStId}', '${slot.key}', '${safePdfId}', '${jsPdfTitle}')">
                                <i class="fa-solid ${isLocked ? 'fa-lock' : slot.icon}" aria-hidden="true"></i>
                                <span>${slot.label}</span>
                                ${!hasPdf ? '<small class="slot-soon-tag">Soon</small>' : ''}
                            </button>
                        `;
                    }).join('');
                    return `
                        <div class="bpg-subtopic-card">
                            <div class="bpg-subtopic-card-main">
                                <span class="bpg-subtopic-index">${String(stIdx + 1).padStart(2, '0')}</span>
                                <strong class="bpg-subtopic-title">${safeStTitle}</strong>
                            </div>
                            <div class="bpg-subtopic-pills">${pillsHtml}</div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    // Show general / unassigned PDFs (or all PDFs if no sub-topics exist) as cover cards too
    const unassignedPdfs = subTopics.length > 0
        ? pdfs.filter(p => !p.subTopicId)
        : pdfs;

    const pdfSection = unassignedPdfs.length > 0 ? `
        <div class="lesson-media-group">
            <h4 class="lesson-media-heading">${subTopics.length > 0 ? 'Additional Unit PDFs' : 'Unit PDFs'}</h4>
            <div class="media-preview-grid pdf-grid">
                ${unassignedPdfs.map(pdf => {
                    const safeTitle = escapeHtml(pdf.title || pdf.fileName || 'PDF');
                    const safeId = escapeHtml(pdf.id);
                    const jsTitle = safeTitle.replace(/'/g, "\\'");
                    const isRestricted = Boolean(pdf.restricted);
                    const mp = (pdf.minPlan || 'free').toLowerCase();
                    const mpLabel = typeof formatPlanLabel === 'function' ? formatPlanLabel(mp) : mp;
                    const slotLbl = getPdfSlotLabel(getPdfSlotKey(pdf));
                    const canvasId = `pdfCoverCanvas_${safeId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

                    const coverHtml = pdf.coverImage
                        ? `<img src="${pdf.coverImage}" alt="${safeTitle} cover" class="pdf-cover-img" loading="lazy">`
                        : `<canvas id="${canvasId}" class="pdf-cover-canvas" data-class-key="${escapeHtml(classKey)}" data-subject-id="${escapeHtml(subject.id)}" data-lesson-id="${escapeHtml(lesson.id)}" data-pdf-id="${safeId}" data-restricted="${isRestricted ? '1' : '0'}"></canvas>`;

                    return `
                        <div class="pdf-cover-card ${isRestricted ? 'is-restricted-item' : ''}" role="button" tabindex="0"
                             onclick="openLessonPdf('${escapeHtml(classKey)}', '${escapeHtml(lesson.id)}', '${safeId}', '${jsTitle}', '${escapeHtml(subject.id)}')"
                             onkeydown="if(event.key==='Enter') openLessonPdf('${escapeHtml(classKey)}', '${escapeHtml(lesson.id)}', '${safeId}', '${jsTitle}', '${escapeHtml(subject.id)}')">
                            <div class="pdf-cover-thumb">
                                ${coverHtml}
                                <span class="pdf-slot-corner-tag">${escapeHtml(slotLbl)}</span>
                                ${isRestricted ? `<span class="media-lock-overlay"><i class="fa-solid fa-lock"></i> ${escapeHtml(mpLabel)}</span>` : ''}
                            </div>
                            <div class="media-card-caption">
                                <span class="media-card-title">${safeTitle}</span>
                                ${pdf.subTopicTitle ? `<span style="display:block; font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(pdf.subTopicTitle)}</span>` : ''}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    const videoSection = videos.length > 0 ? `
        <div class="lesson-media-group">
            <h4 class="lesson-media-heading">Videos</h4>
            <div class="media-preview-grid video-grid">
                ${videos.map(vid => {
                    const safeTitle = escapeHtml(vid.title || 'Video');
                    const safeId = escapeHtml(vid.id);
                    const jsTitle = safeTitle.replace(/'/g, "\\'");
                    const isRestricted = Boolean(vid.restricted);
                    const mp = (vid.minPlan || 'free').toLowerCase();
                    const mpLabel = typeof formatPlanLabel === 'function' ? formatPlanLabel(mp) : mp;

                    return `
                        <div class="video-thumb-card ${isRestricted ? 'is-restricted-item' : ''}" role="button" tabindex="0"
                             onclick="openLessonVideo('${escapeHtml(classKey)}', '${escapeHtml(lesson.id)}', '${safeId}', '${jsTitle}', '${escapeHtml(subject.id)}')"
                             onkeydown="if(event.key==='Enter') openLessonVideo('${escapeHtml(classKey)}', '${escapeHtml(lesson.id)}', '${safeId}', '${jsTitle}', '${escapeHtml(subject.id)}')">
                            <div class="video-thumb-box">
                                ${vid.thumbnailUrl
                                    ? `<img src="${vid.thumbnailUrl}" alt="${safeTitle} thumbnail" class="video-thumb-img" loading="lazy">`
                                    : `<div class="video-thumb-fallback"><span>${safeTitle}</span></div>`}
                                <span class="video-play-badge" aria-hidden="true">
                                    <i class="fa-solid ${isRestricted ? 'fa-lock' : 'fa-play'}"></i>
                                </span>
                                ${isRestricted ? `<span class="media-lock-overlay"><i class="fa-solid fa-lock"></i> ${escapeHtml(mpLabel)}</span>` : ''}
                            </div>
                            <div class="media-card-caption">
                                <span class="media-card-title">${safeTitle}</span>
                                ${vid.subTopicTitle ? `<span style="display:block; font-size:0.74rem; color:var(--text-secondary); margin-top:2px;">${escapeHtml(vid.subTopicTitle)}</span>` : ''}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        </div>
    ` : '';

    const hasAnything = subTopics.length > 0 || unassignedPdfs.length > 0 || videos.length > 0;
    const bodyHtml = hasAnything
        ? `${subTopicCardsHtml}${pdfSection}${videoSection}`
        : `<div class="lesson-empty-pdfs"><p>No sub-topics, PDFs, or videos have been added to this unit yet.</p></div>`;

    notesBox.innerHTML = `
        <div class="notes-lesson-detail bpg-protected-content">
            <div class="notes-lesson-detail-head">
                <button type="button" class="btn-back" onclick="backToNotesLessonList('${escapeHtml(classKey)}')">
                    &larr; Back to All Units
                </button>
                <div>
                    <span class="notes-lesson-code">${escapeHtml(lesson.code || '')}</span>
                    <h2>${escapeHtml(lesson.title || '')}</h2>
                </div>
            </div>
            ${bodyHtml}
        </div>
    `;

    hydrateFallbackPdfCovers(notesBox);
}

async function hydrateFallbackPdfCovers(container) {
    if (!window.pdfjsLib) return;
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

    const canvases = container.querySelectorAll('canvas.pdf-cover-canvas');
    for (const canvas of canvases) {
        if (canvas.dataset.restricted === '1') {
            drawMinimalCoverPlaceholder(canvas, 'Locked PDF');
            continue;
        }
        try {
            const authHeaders = typeof getStudentAuthHeaders === 'function' ? getStudentAuthHeaders() : {};
            const url = `/api/content-access?classKey=${encodeURIComponent(canvas.dataset.classKey)}&itemType=lesson-pdf&subjectId=${encodeURIComponent(canvas.dataset.subjectId)}&lessonId=${encodeURIComponent(canvas.dataset.lessonId)}&pdfId=${encodeURIComponent(canvas.dataset.pdfId)}`;
            const res = await fetch(url, { cache: 'no-store', headers: authHeaders });
            const payload = await res.json();
            const fileUrl = payload?.item?.fileUrl || '';
            if (!fileUrl) {
                drawMinimalCoverPlaceholder(canvas, 'PDF');
                continue;
            }
            let src = fileUrl;
            if (fileUrl.startsWith('data:application/pdf;base64,')) {
                const bin = atob(fileUrl.slice('data:application/pdf;base64,'.length));
                const bytes = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                src = { data: bytes };
            }
            const doc = await window.pdfjsLib.getDocument(src).promise;
            const page = await doc.getPage(1);
            const viewport = page.getViewport({ scale: 0.75 });
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        } catch (e) {
            drawMinimalCoverPlaceholder(canvas, 'Page 1');
        }
    }
}

function drawMinimalCoverPlaceholder(canvas, label) {
    canvas.width = 300;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f4f4f6';
    ctx.fillRect(0, 0, 300, 400);
    ctx.fillStyle = '#71717a';
    ctx.font = '600 15px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, 150, 200);
}

/* --------------------------------------------------------------------------
   SERVER-VERIFIED OPEN PDF & OPEN VIDEO HANDLERS
   -------------------------------------------------------------------------- */
function renderLevelUpCard(containerEl, requiredPlan, itemTitle) {
    const safeTitle = escapeHtml(itemTitle || 'this content');
    const planLabel = typeof formatPlanLabel === 'function' ? formatPlanLabel(requiredPlan) : requiredPlan;
    containerEl.innerHTML = `
        <div class="level-up-gate-card">
            <div class="level-up-icon"><i class="fa-solid fa-lock"></i></div>
            <h3>Level up to unlock this content</h3>
            <p><strong>${safeTitle}</strong> requires the <strong>${escapeHtml(planLabel)}</strong> plan or higher.</p>
            <button type="button" class="btn btn-primary" onclick="closePdfViewerModal(); closeVideoPlayerModal(); openPlanComparisonModal('${escapeHtml(requiredPlan)}', '${safeTitle.replace(/'/g, "\\'")}')">
                View plans
            </button>
        </div>
    `;
}

function findLocalLessonPdf(classKey, subjectId, lessonId, pdfId) {
    try {
        const portal = ACADEMY_STATE?.portals?.[classKey];
        if (!portal) return null;
        const subjects = Array.isArray(portal.subjects) ? portal.subjects : [];
        for (const s of subjects) {
            if (subjectId && s.id !== subjectId) continue;
            const lesson = (s.lessons || []).find(l => String(l.id) === String(lessonId));
            if (lesson) {
                const pdf = (lesson.pdfs || []).find(p => String(p.id) === String(pdfId));
                if (pdf) return pdf;
            }
        }
        for (const s of subjects) {
            const lesson = (s.lessons || []).find(l => String(l.id) === String(lessonId));
            if (lesson) {
                const pdf = (lesson.pdfs || []).find(p => String(p.id) === String(pdfId));
                if (pdf) return pdf;
            }
        }
    } catch (e) {}
    return null;
}

function getFullDynamicWatermarkText() {
    const s = typeof getStoredStudentSession === 'function' ? getStoredStudentSession() : null;
    const now = new Date();
    const pad = n => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    if (s && s.email) {
        const name = String(s.name || 'Student').trim();
        const uname = String(s.username || s.email.split('@')[0] || 'student').trim();
        return `${name} • @${uname} • ${s.email} • ${stamp}`;
    }
    return `BPG EDUCARE • Protected • ${stamp}`;
}

function getPdfWatermarkText() {
    return getFullDynamicWatermarkText();
}

function getSingleWatermarkIdentityLine() {
    const s = typeof getStoredStudentSession === 'function' ? getStoredStudentSession() : null;
    if (s && s.email) {
        const name = String(s.name || 'Student').trim();
        const uname = String(s.username || s.email.split('@')[0] || 'student').trim();
        return `${name} • @${uname} • ${s.email}`;
    }
    return 'Protected Study Copy';
}

function buildSingleCenteredWatermarkHtml() {
    const line2 = escapeHtml(getSingleWatermarkIdentityLine());
    return `
        <div class="bpg-single-center-wm" aria-hidden="true">
            <span class="bpg-single-wm-brand">BPG EDUCARE</span>
            <span class="bpg-single-wm-user">${line2}</span>
        </div>
    `;
}

function buildDynamicTiledWatermarkHtml() {
    return buildSingleCenteredWatermarkHtml();
}

function ensureDriftingWatermarkLoop() {
    // Intentionally a no-op: floating drifting badges removed for zero visual clutter
}

function paintCanvasWatermark(canvas) {
    try {
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const w = canvas.width;
        const h = canvas.height;
        const scaleRef = Math.max(0.9, Math.min(2.6, w / 860));
        const userLine = getSingleWatermarkIdentityLine();

        ctx.save();
        // Exactly 1 single clean, centered diagonal watermark (-28deg) in dark ink on white PDF pages
        ctx.translate(w / 2, h / 2);
        ctx.rotate((-28 * Math.PI) / 180);
        ctx.fillStyle = 'rgba(17, 17, 20, 0.13)';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        const brandSize = Math.round(34 * scaleRef);
        const userSize = Math.round(15 * scaleRef);
        ctx.font = `800 ${brandSize}px Inter, sans-serif`;
        ctx.fillText('BPG EDUCARE', 0, -Math.round(14 * scaleRef));

        ctx.font = `600 ${userSize}px Inter, sans-serif`;
        ctx.fillText(userLine, 0, Math.round(18 * scaleRef));
        ctx.restore();
    } catch (e) {}
}

/* --------------------------------------------------------------------------
   CHROME-STYLE IN-PLACE PDF VIEWER ENGINE (Lazy Pages, DPR, Zoom, Fit, Rotate, Fullscreen, 3 Slots)
   -------------------------------------------------------------------------- */
const BPG_PDF_STATE = {
    doc: null,
    numPages: 0,
    currentPage: 1,
    zoom: 1.0,
    fitMode: 'width', // 'width' | 'page'
    rotation: 0,      // 0 | 90 | 180 | 270
    renderGen: 0,
    renderedPages: new Set(),
    renderingPages: new Set(),
    observer: null,
    pageTrackObserver: null,
    context: null,    // { mode, classKey, subjectId, lessonId, lessonTitle, subTopicId, subTopicTitle, activeSlot, slotMap, pdf, fileUrl }
    pinchDist: 0,
    pinchZoom: 1.0
};

function updatePdfToolbarUi() {
    const pageIn = document.getElementById('pdfPageInput');
    const pageTot = document.getElementById('pdfPageTotal');
    const zoomLbl = document.getElementById('pdfZoomLabel');
    const fitBtn = document.getElementById('pdfFitToggleBtn');
    const fsBtn = document.getElementById('pdfFullscreenBtn');

    if (pageIn) {
        pageIn.max = String(Math.max(1, BPG_PDF_STATE.numPages || 1));
        if (document.activeElement !== pageIn) {
            pageIn.value = String(BPG_PDF_STATE.currentPage || 1);
        }
    }
    if (pageTot) pageTot.textContent = String(BPG_PDF_STATE.numPages || 1);
    if (zoomLbl) zoomLbl.textContent = `${Math.round(BPG_PDF_STATE.zoom * 100)}%`;
    if (fitBtn) {
        const isPage = BPG_PDF_STATE.fitMode === 'page';
        fitBtn.title = isPage ? 'Fit to Page (click for Fit to Width)' : 'Fit to Width (click for Fit to Page)';
        fitBtn.innerHTML = isPage
            ? '<i class="fa-solid fa-up-down-left-right" aria-hidden="true"></i>'
            : '<i class="fa-solid fa-arrows-left-right-to-line" aria-hidden="true"></i>';
    }
    if (fsBtn) {
        const isFs = Boolean(document.fullscreenElement);
        fsBtn.innerHTML = isFs
            ? '<i class="fa-solid fa-compress" aria-hidden="true"></i>'
            : '<i class="fa-solid fa-expand" aria-hidden="true"></i>';
    }
}

function updatePdfSlotTabsUi() {
    const bar = document.getElementById('pdfSlotTabsBar');
    if (!bar) return;
    const ctx = BPG_PDF_STATE.context;
    if (!ctx || !ctx.slotMap) {
        bar.style.display = 'none';
        return;
    }
    bar.style.display = 'inline-flex';
    bar.querySelectorAll('.bpg-pdf-slot-tab').forEach(btn => {
        const slot = btn.getAttribute('data-slot');
        btn.classList.toggle('active', slot === ctx.activeSlot);
        btn.classList.toggle('has-file', Boolean(ctx.slotMap[slot]));
        btn.setAttribute('aria-selected', String(slot === ctx.activeSlot));
    });
}

function reportPdfReadingHeartbeat(pageNum) {
    const ctx = BPG_PDF_STATE.context;
    if (!ctx || typeof sendStudentActivityHeartbeat !== 'function') return;
    const total = BPG_PDF_STATE.numPages || 1;
    const p = Math.max(1, Math.min(total, Number(pageNum) || 1));
    if (ctx.mode === 'olympiad') {
        sendStudentActivityHeartbeat('PDF Reader · Olympiad', 'pdf_page', `${ctx.pdf?.title || 'Olympiad PDF'} (Page ${p}/${total})`);
    } else if (ctx.mode === 'question-bank') {
        sendStudentActivityHeartbeat('PDF Reader · Question Bank', 'pdf_page', `${ctx.pdf?.title || 'Question Bank PDF'} (Page ${p}/${total})`);
    } else {
        const slotLbl = getPdfSlotLabel(ctx.activeSlot || 'concept');
        const topicLbl = ctx.subTopicTitle || ctx.pdf?.title || 'Notes';
        const viewLbl = ctx.lessonTitle ? `PDF Reader · ${ctx.lessonTitle}` : 'PDF Reader';
        sendStudentActivityHeartbeat(viewLbl, 'pdf_page', `${topicLbl} · ${slotLbl} PDF (Page ${p}/${total})`);
    }
}

function cleanupPdfObservers() {
    if (BPG_PDF_STATE.observer) {
        try { BPG_PDF_STATE.observer.disconnect(); } catch (e) {}
        BPG_PDF_STATE.observer = null;
    }
    if (BPG_PDF_STATE.pageTrackObserver) {
        try { BPG_PDF_STATE.pageTrackObserver.disconnect(); } catch (e) {}
        BPG_PDF_STATE.pageTrackObserver = null;
    }
}

function computePageCssWidth(baseViewport, viewportEl) {
    const availW = Math.max(260, (viewportEl?.clientWidth || window.innerWidth) - (window.innerWidth <= 768 ? 16 : 40));
    const availH = Math.max(300, (viewportEl?.clientHeight || window.innerHeight * 0.78) - 28);
    if (BPG_PDF_STATE.fitMode === 'page') {
        const scaleByW = availW / baseViewport.width;
        const scaleByH = availH / baseViewport.height;
        const fitScale = Math.min(scaleByW, scaleByH);
        return Math.max(220, Math.round(baseViewport.width * fitScale * BPG_PDF_STATE.zoom));
    }
    return Math.max(240, Math.round(availW * BPG_PDF_STATE.zoom));
}

async function renderSinglePdfPage(pageNum, pageWrap, gen) {
    if (gen !== BPG_PDF_STATE.renderGen || !BPG_PDF_STATE.doc) return;
    if (BPG_PDF_STATE.renderedPages.has(pageNum) || BPG_PDF_STATE.renderingPages.has(pageNum)) return;
    BPG_PDF_STATE.renderingPages.add(pageNum);
    try {
        const page = await BPG_PDF_STATE.doc.getPage(pageNum);
        if (gen !== BPG_PDF_STATE.renderGen) return;
        const viewportEl = document.getElementById('pdfModalBody');
        const rot = ((page.rotate || 0) + BPG_PDF_STATE.rotation) % 360;
        const baseVp = page.getViewport({ scale: 1, rotation: rot });
        const cssWidth = computePageCssWidth(baseVp, viewportEl);
        const cssScale = cssWidth / baseVp.width;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const renderVp = page.getViewport({ scale: cssScale * dpr, rotation: rot });

        const canvas = pageWrap.querySelector('canvas.bpg-pdf-page-canvas') || document.createElement('canvas');
        canvas.className = 'bpg-pdf-page-canvas';
        canvas.width = Math.max(1, Math.floor(renderVp.width));
        canvas.height = Math.max(1, Math.floor(renderVp.height));
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${Math.round(baseVp.height * cssScale)}px`;
        pageWrap.style.width = `${cssWidth}px`;
        pageWrap.style.minHeight = `${Math.round(baseVp.height * cssScale)}px`;

        if (!canvas.parentNode) pageWrap.insertBefore(canvas, pageWrap.firstChild);
        const spinner = pageWrap.querySelector('.bpg-pdf-page-loader');
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: renderVp }).promise;
        if (gen !== BPG_PDF_STATE.renderGen) return;
        if (!BPG_PDF_STATE.context?.pdf?.serverWatermarked) {
            paintCanvasWatermark(canvas);
        }
        if (spinner) spinner.style.display = 'none';
        BPG_PDF_STATE.renderedPages.add(pageNum);
    } catch (err) {
        const spinner = pageWrap.querySelector('.bpg-pdf-page-loader');
        if (spinner) {
            spinner.style.display = 'flex';
            spinner.innerHTML = `<span style="color:#fca5a5;">Page ${pageNum} failed to render</span>`;
        }
    } finally {
        BPG_PDF_STATE.renderingPages.delete(pageNum);
    }
}

async function renderPdfPagesIntoContainer(pdfBytesOrUrl, containerEl, retryCb = null) {
    if (!window.pdfjsLib || !containerEl) return false;
    cleanupPdfObservers();
    const gen = ++BPG_PDF_STATE.renderGen;
    BPG_PDF_STATE.renderedPages.clear();
    BPG_PDF_STATE.renderingPages.clear();

    containerEl.innerHTML = `
        <div class="bpg-pdf-loading-state">
            <i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
            <span>Loading protected math pages...</span>
        </div>
    `;

    try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        const src = pdfBytesOrUrl instanceof Uint8Array ? { data: pdfBytesOrUrl } : pdfBytesOrUrl;
        const doc = await window.pdfjsLib.getDocument(src).promise;
        if (gen !== BPG_PDF_STATE.renderGen) return true;
        BPG_PDF_STATE.doc = doc;
        BPG_PDF_STATE.numPages = doc.numPages;
        BPG_PDF_STATE.currentPage = Math.min(BPG_PDF_STATE.currentPage || 1, doc.numPages);
        await rebuildPdfPageShells(gen);
        return true;
    } catch (e) {
        if (gen !== BPG_PDF_STATE.renderGen) return false;
        containerEl.innerHTML = `
            <div class="bpg-pdf-error-state">
                <i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>
                <strong>Could not load PDF pages</strong>
                <p>Check your connection and try again.</p>
                <button type="button" class="btn btn-primary" onclick="retryActivePdfRender()">Retry</button>
            </div>
        `;
        window.__BPG_PDF_RETRY_CB__ = retryCb;
        return false;
    }
}

async function rebuildPdfPageShells(gen) {
    const viewportEl = document.getElementById('pdfModalBody');
    const doc = BPG_PDF_STATE.doc;
    if (!viewportEl || !doc || gen !== BPG_PDF_STATE.renderGen) return;

    cleanupPdfObservers();
    BPG_PDF_STATE.renderedPages.clear();
    BPG_PDF_STATE.renderingPages.clear();

    // Measure page 1 aspect ratio for crisp placeholder height before lazy rendering
    const firstPage = await doc.getPage(1);
    if (gen !== BPG_PDF_STATE.renderGen) return;
    const rot = ((firstPage.rotate || 0) + BPG_PDF_STATE.rotation) % 360;
    const baseVp = firstPage.getViewport({ scale: 1, rotation: rot });
    const cssWidth = computePageCssWidth(baseVp, viewportEl);
    const estHeight = Math.round(baseVp.height * (cssWidth / baseVp.width));

    const stack = document.createElement('div');
    stack.className = 'bpg-pdf-pages-stack';
    stack.id = 'pdfJsPagesMount';

    for (let pageNum = 1; pageNum <= doc.numPages; pageNum++) {
        const pageWrap = document.createElement('div');
        pageWrap.className = 'bpg-pdf-page-shield';
        pageWrap.dataset.pageNum = String(pageNum);
        pageWrap.style.width = `${cssWidth}px`;
        pageWrap.style.minHeight = `${estHeight}px`;
        pageWrap.oncontextmenu = () => false;
        pageWrap.ondragstart = () => false;

        const loader = document.createElement('div');
        loader.className = 'bpg-pdf-page-loader';
        loader.innerHTML = `<i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><span>Page ${pageNum}</span>`;

        const shield = document.createElement('div');
        shield.className = 'bpg-pdf-page-input-shield';
        shield.oncontextmenu = (ev) => { ev.preventDefault(); return false; };
        shield.ondragstart = (ev) => { ev.preventDefault(); return false; };

        pageWrap.appendChild(loader);
        pageWrap.appendChild(shield);
        stack.appendChild(pageWrap);
    }

    viewportEl.innerHTML = '';
    viewportEl.appendChild(stack);
    updatePdfToolbarUi();

    // Lazy-render visible pages + 2 buffer pages above/below
    const renderWithBuffer = (centerPage) => {
        const start = Math.max(1, centerPage - 1);
        const end = Math.min(doc.numPages, centerPage + 2);
        for (let p = start; p <= end; p++) {
            const el = stack.querySelector(`.bpg-pdf-page-shield[data-page-num="${p}"]`);
            if (el) renderSinglePdfPage(p, el, gen);
        }
    };

    if ('IntersectionObserver' in window) {
        BPG_PDF_STATE.observer = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    const p = Number(entry.target.dataset.pageNum || 1);
                    renderWithBuffer(p);
                }
            });
        }, { root: viewportEl, rootMargin: '420px 0px' });

        BPG_PDF_STATE.pageTrackObserver = new IntersectionObserver((entries) => {
            let best = null;
            entries.forEach(entry => {
                if (entry.isIntersecting && (!best || entry.intersectionRatio > best.intersectionRatio)) {
                    best = entry;
                }
            });
            if (best) {
                const p = Number(best.target.dataset.pageNum || 1);
                if (p !== BPG_PDF_STATE.currentPage) {
                    BPG_PDF_STATE.currentPage = p;
                    updatePdfToolbarUi();
                    reportPdfReadingHeartbeat(p);
                }
            }
        }, { root: viewportEl, threshold: [0.35, 0.6] });

        stack.querySelectorAll('.bpg-pdf-page-shield').forEach(el => {
            BPG_PDF_STATE.observer.observe(el);
            BPG_PDF_STATE.pageTrackObserver.observe(el);
        });
    } else {
        renderWithBuffer(1);
    }

    renderWithBuffer(BPG_PDF_STATE.currentPage || 1);
    reportPdfReadingHeartbeat(BPG_PDF_STATE.currentPage || 1);
    bindPdfPinchZoom(viewportEl);
}

function bindPdfPinchZoom(viewportEl) {
    if (!viewportEl || viewportEl.dataset.pinchBound === '1') return;
    viewportEl.dataset.pinchBound = '1';
    viewportEl.addEventListener('touchstart', (e) => {
        if (e.touches && e.touches.length === 2) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            BPG_PDF_STATE.pinchDist = Math.hypot(dx, dy);
            BPG_PDF_STATE.pinchZoom = BPG_PDF_STATE.zoom;
        }
    }, { passive: true });
    viewportEl.addEventListener('touchend', (e) => {
        if (BPG_PDF_STATE.pinchDist > 0 && (!e.touches || e.touches.length < 2)) {
            BPG_PDF_STATE.pinchDist = 0;
        }
    }, { passive: true });
    viewportEl.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches.length === 2 && BPG_PDF_STATE.pinchDist > 10) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            const next = Math.max(0.5, Math.min(2.5, Math.round((BPG_PDF_STATE.pinchZoom * (dist / BPG_PDF_STATE.pinchDist)) * 20) / 20));
            if (Math.abs(next - BPG_PDF_STATE.zoom) >= 0.15) {
                BPG_PDF_STATE.zoom = next;
                const gen = ++BPG_PDF_STATE.renderGen;
                rebuildPdfPageShells(gen);
            }
        }
    }, { passive: true });
}

function retryActivePdfRender() {
    if (typeof window.__BPG_PDF_RETRY_CB__ === 'function') {
        window.__BPG_PDF_RETRY_CB__();
    } else if (BPG_PDF_STATE.context?.pdf && BPG_PDF_STATE.context?.fileUrl) {
        displayPdfInViewerModal(BPG_PDF_STATE.context.pdf, BPG_PDF_STATE.context.fileUrl, BPG_PDF_STATE.context);
    }
}

function handlePdfPageInputKeydown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        jumpToPdfPageFromInput();
        e.target.blur();
    }
}

function jumpToPdfPageFromInput() {
    const input = document.getElementById('pdfPageInput');
    if (!input || !BPG_PDF_STATE.numPages) return;
    const target = Math.max(1, Math.min(BPG_PDF_STATE.numPages, parseInt(input.value, 10) || 1));
    input.value = String(target);
    BPG_PDF_STATE.currentPage = target;
    const el = document.querySelector(`#pdfJsPagesMount .bpg-pdf-page-shield[data-page-num="${target}"]`);
    if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        renderSinglePdfPage(target, el, BPG_PDF_STATE.renderGen);
    }
    reportPdfReadingHeartbeat(target);
}

function pdfZoomIn() {
    if (!BPG_PDF_STATE.doc) return;
    BPG_PDF_STATE.zoom = Math.min(2.5, Math.round((BPG_PDF_STATE.zoom + 0.25) * 100) / 100);
    const gen = ++BPG_PDF_STATE.renderGen;
    rebuildPdfPageShells(gen);
}

function pdfZoomOut() {
    if (!BPG_PDF_STATE.doc) return;
    BPG_PDF_STATE.zoom = Math.max(0.5, Math.round((BPG_PDF_STATE.zoom - 0.25) * 100) / 100);
    const gen = ++BPG_PDF_STATE.renderGen;
    rebuildPdfPageShells(gen);
}

function pdfToggleFitMode() {
    if (!BPG_PDF_STATE.doc) return;
    BPG_PDF_STATE.fitMode = BPG_PDF_STATE.fitMode === 'width' ? 'page' : 'width';
    BPG_PDF_STATE.zoom = 1.0;
    const gen = ++BPG_PDF_STATE.renderGen;
    rebuildPdfPageShells(gen);
}

function pdfRotateCw() {
    if (!BPG_PDF_STATE.doc) return;
    BPG_PDF_STATE.rotation = (BPG_PDF_STATE.rotation + 90) % 360;
    const gen = ++BPG_PDF_STATE.renderGen;
    rebuildPdfPageShells(gen);
}

function pdfToggleFullscreen() {
    const shell = document.getElementById('pdfReaderShell');
    if (!shell) return;
    if (!document.fullscreenElement) {
        (shell.requestFullscreen || shell.webkitRequestFullscreen || (() => {})).call(shell);
    } else {
        (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document);
    }
    setTimeout(updatePdfToolbarUi, 120);
}

async function switchPdfViewerSlot(slotKey) {
    const ctx = BPG_PDF_STATE.context;
    if (!ctx || !ctx.slotMap) return;
    ctx.activeSlot = slotKey;
    updatePdfSlotTabsUi();
    const targetPdf = ctx.slotMap[slotKey];
    const titleEl = document.getElementById('pdfModalTitle');
    const slotLabel = getPdfSlotLabel(slotKey);
    const docHeading = ctx.subTopicTitle ? `${ctx.subTopicTitle} · ${slotLabel}` : (targetPdf?.title || slotLabel);
    if (titleEl) titleEl.textContent = docHeading;

    if (!targetPdf) {
        cleanupPdfObservers();
        BPG_PDF_STATE.doc = null;
        BPG_PDF_STATE.numPages = 0;
        const bodyEl = document.getElementById('pdfModalBody');
        const ctrlEl = document.getElementById('pdfToolbarControls');
        if (ctrlEl) ctrlEl.style.visibility = 'hidden';
        if (bodyEl) {
            bodyEl.innerHTML = `
                <div class="bpg-pdf-coming-soon">
                    <i class="fa-regular fa-clock" aria-hidden="true"></i>
                    <h4>${escapeHtml(slotLabel)} &mdash; Coming Soon</h4>
                    <p>BPG Sir has not uploaded the <strong>${escapeHtml(slotLabel)}</strong> PDF for <strong>${escapeHtml(ctx.subTopicTitle || 'this sub-topic')}</strong> yet. Switch to another tab above to keep studying.</p>
                </div>
            `;
        }
        return;
    }

    await openLessonPdf(ctx.classKey, ctx.lessonId, targetPdf.id, docHeading, ctx.subjectId, ctx);
}

async function openSubTopicSlotPdf(classKey, subjectId, lessonId, subTopicId, slotKey, pdfId, pdfTitle) {
    const subject = getActiveSubjectForClass(classKey);
    const lesson = (subject?.lessons || []).find(l => l.id === lessonId);
    const subTopic = (lesson?.subTopics || []).find(st => st.id === subTopicId);
    const slotMap = buildSubTopicSlotMap(lesson?.pdfs || [], subTopicId);
    const ctx = {
        mode: 'lesson',
        classKey,
        subjectId,
        lessonId,
        lessonTitle: lesson ? `${lesson.code || ''} ${lesson.title || ''}`.trim() : '',
        subTopicId,
        subTopicTitle: subTopic?.title || '',
        activeSlot: slotKey,
        slotMap
    };
    BPG_PDF_STATE.context = ctx;
    if (!pdfId || !slotMap[slotKey]) {
        const badgeEl = document.getElementById('pdfModalBadge');
        if (badgeEl) {
            badgeEl.className = 'bpg-pdf-status-badge badge-readonly';
            badgeEl.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Read-Only';
        }
        document.getElementById('pdfViewerModal')?.classList.add('open');
        await switchPdfViewerSlot(slotKey);
        return;
    }
    await openLessonPdf(classKey, lessonId, pdfId, pdfTitle, subjectId, ctx);
}

function ensureWorkspaceBlurOverlay() {
    let ov = document.getElementById('bpgWorkspaceBlurOverlay');
    if (!ov) {
        ov = document.createElement('div');
        ov.id = 'bpgWorkspaceBlurOverlay';
        ov.className = 'bpg-workspace-blur-overlay';
        ov.setAttribute('role', 'dialog');
        ov.setAttribute('aria-modal', 'true');
        ov.innerHTML = `
            <div class="bpg-capture-shield-box">
                <i class="fa-solid fa-shield-halved" style="font-size:2rem; margin-bottom:10px;" aria-hidden="true"></i>
                <strong style="font-size:1.05rem; margin-bottom:6px;">Protected Study Content Paused</strong>
                <p id="bpgWorkspaceBlurMsg" style="margin:0 0 14px 0; font-size:0.88rem; opacity:0.9;">
                    Content was shielded while the app or tab lost focus. Tap anywhere to resume.
                </p>
                <button type="button" class="btn btn-primary" style="padding:8px 18px; font-size:0.86rem;">Tap to Resume</button>
            </div>
        `;
        ov.onclick = () => dismissScreenshotBlurShield();
        document.body.appendChild(ov);
    }
    return ov;
}

function isProtectedWorkspaceContentVisible() {
    const pdfOpen = Boolean(document.getElementById('pdfViewerModal')?.classList.contains('open'));
    if (pdfOpen) return true;
    const activePortal = document.querySelector('#bpgWorkspacesMount .portal-view.active');
    if (!activePortal) return false;
    return Boolean(activePortal.querySelector('.notes-lesson-detail, .mock-runner-shell'));
}

function activateScreenshotBlurShield(reasonMsg) {
    const pdfOpen = Boolean(document.getElementById('pdfViewerModal')?.classList.contains('open'));
    if (pdfOpen) {
        const bodyEl = document.getElementById('pdfModalBody');
        const overlay = document.getElementById('pdfCaptureShieldOverlay');
        const msgEl = document.getElementById('pdfCaptureShieldMsg');
        if (bodyEl) bodyEl.classList.add('is-capture-blurred');
        if (msgEl && reasonMsg) msgEl.textContent = reasonMsg + ' Tap here to resume reading.';
        if (overlay) overlay.style.display = 'flex';
        return;
    }
    const ws = document.getElementById('bpgWorkspacesMount');
    if (ws && isProtectedWorkspaceContentVisible()) {
        ws.classList.add('is-capture-blurred');
        const ov = ensureWorkspaceBlurOverlay();
        const msgEl = document.getElementById('bpgWorkspaceBlurMsg');
        if (msgEl && reasonMsg) msgEl.textContent = reasonMsg + ' Tap anywhere to resume.';
        ov.style.display = 'flex';
    }
}

function dismissScreenshotBlurShield() {
    const bodyEl = document.getElementById('pdfModalBody');
    const overlay = document.getElementById('pdfCaptureShieldOverlay');
    if (bodyEl) bodyEl.classList.remove('is-capture-blurred');
    if (overlay) overlay.style.display = 'none';
    const ws = document.getElementById('bpgWorkspacesMount');
    if (ws) ws.classList.remove('is-capture-blurred');
    const wsOv = document.getElementById('bpgWorkspaceBlurOverlay');
    if (wsOv) wsOv.style.display = 'none';
}

// In-memory LRU PDF Document Cache (max 5 recent PDFs) for instant tab switching & reopen
const BPG_PDF_CACHE = new Map();
const BPG_PDF_CACHE_MAX = 5;

function getCachedPdfEntry(cacheKey) {
    if (!cacheKey || !BPG_PDF_CACHE.has(cacheKey)) return null;
    const entry = BPG_PDF_CACHE.get(cacheKey);
    // Refresh LRU order
    BPG_PDF_CACHE.delete(cacheKey);
    BPG_PDF_CACHE.set(cacheKey, entry);
    return entry;
}

function setCachedPdfEntry(cacheKey, entry) {
    if (!cacheKey || !entry) return;
    if (BPG_PDF_CACHE.has(cacheKey)) BPG_PDF_CACHE.delete(cacheKey);
    BPG_PDF_CACHE.set(cacheKey, entry);
    if (BPG_PDF_CACHE.size > BPG_PDF_CACHE_MAX) {
        const oldestKey = BPG_PDF_CACHE.keys().next().value;
        if (oldestKey) BPG_PDF_CACHE.delete(oldestKey);
    }
}

function openPdfModalLoadingShell(titleText, ctx) {
    dismissScreenshotBlurShield();
    const badgeEl = document.getElementById('pdfModalBadge');
    const titleEl = document.getElementById('pdfModalTitle');
    const bodyEl = document.getElementById('pdfModalBody');
    const wmChipEl = document.getElementById('pdfModalWatermarkId');
    const ctrlEl = document.getElementById('pdfToolbarControls');

    if (badgeEl) {
        badgeEl.className = 'bpg-pdf-status-badge badge-readonly';
        badgeEl.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Read-Only';
    }
    if (titleEl) titleEl.textContent = titleText || 'Loading PDF...';
    if (wmChipEl) wmChipEl.textContent = typeof getMaskedStudentWatermarkId === 'function' ? getMaskedStudentWatermarkId() : '';
    if (ctrlEl) ctrlEl.style.visibility = 'visible';
    BPG_PDF_STATE.context = ctx;
    updatePdfSlotTabsUi();
    if (bodyEl) {
        bodyEl.innerHTML = `<div class="bpg-pdf-loading-state"><i class="fa-solid fa-spinner fa-spin" aria-hidden="true"></i><span>Loading protected math pages...</span></div>`;
    }
    document.getElementById('pdfViewerModal')?.classList.add('open');
}

function displayPdfInViewerModal(pdf, fileUrl, contextOverride = null, predecodedBytes = null) {
    let pdfBytes = predecodedBytes || null;
    if (!pdfBytes && fileUrl && fileUrl.startsWith('data:application/pdf;base64,')) {
        const b64 = fileUrl.slice('data:application/pdf;base64,'.length);
        const binary = atob(b64);
        pdfBytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) pdfBytes[i] = binary.charCodeAt(i);
    }

    const badgeEl = document.getElementById('pdfModalBadge');
    const titleEl = document.getElementById('pdfModalTitle');
    const bodyEl = document.getElementById('pdfModalBody');
    const wmChipEl = document.getElementById('pdfModalWatermarkId');
    const ctrlEl = document.getElementById('pdfToolbarControls');

    dismissScreenshotBlurShield();
    if (badgeEl) {
        badgeEl.className = 'bpg-pdf-status-badge badge-readonly';
        badgeEl.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Read-Only';
    }
    if (ctrlEl) ctrlEl.style.visibility = 'visible';

    BPG_PDF_STATE.zoom = 1.0;
    BPG_PDF_STATE.fitMode = 'width';
    BPG_PDF_STATE.rotation = 0;
    BPG_PDF_STATE.currentPage = 1;
    if (contextOverride) {
        BPG_PDF_STATE.context = Object.assign({}, contextOverride, { pdf, fileUrl });
    } else {
        BPG_PDF_STATE.context = Object.assign({}, BPG_PDF_STATE.context || {}, { pdf, fileUrl });
    }

    const slotLabel = BPG_PDF_STATE.context?.slotMap ? getPdfSlotLabel(BPG_PDF_STATE.context.activeSlot || getPdfSlotKey(pdf)) : '';
    const displayTitle = BPG_PDF_STATE.context?.subTopicTitle && slotLabel
        ? `${BPG_PDF_STATE.context.subTopicTitle} · ${slotLabel}`
        : (pdf.title || pdf.fileName || 'Lesson PDF');
    if (titleEl) titleEl.textContent = displayTitle;
    if (wmChipEl) wmChipEl.textContent = typeof getMaskedStudentWatermarkId === 'function' ? getMaskedStudentWatermarkId() : '';

    updatePdfSlotTabsUi();
    updatePdfToolbarUi();
    document.getElementById('pdfViewerModal')?.classList.add('open');

    if (bodyEl) {
        // Clone Uint8Array slice so PDF.js worker transfer never detaches our LRU cache buffer
        const renderArg = pdfBytes ? new Uint8Array(pdfBytes) : fileUrl;
        renderPdfPagesIntoContainer(renderArg, bodyEl, () => displayPdfInViewerModal(pdf, fileUrl, BPG_PDF_STATE.context, pdfBytes));
    }
}

async function openLessonPdf(classKey, lessonId, pdfId, pdfTitle, subjectId = 'mathematics', existingCtx = null) {
    if (typeof ensureProtectedContentNoticeAccepted === 'function' && typeof hasAcceptedProtectedContentRule === 'function' && !hasAcceptedProtectedContentRule()) {
        ensureProtectedContentNoticeAccepted(() => openLessonPdf(classKey, lessonId, pdfId, pdfTitle, subjectId, existingCtx));
        return;
    }

    let ctx = existingCtx;
    if (!ctx) {
        const subject = getActiveSubjectForClass(classKey);
        const lesson = (subject?.lessons || []).find(l => l.id === lessonId);
        const localHit = (lesson?.pdfs || []).find(p => String(p.id) === String(pdfId));
        const stId = localHit?.subTopicId || '';
        const slotMap = stId ? buildSubTopicSlotMap(lesson?.pdfs || [], stId) : null;
        ctx = {
            mode: 'lesson',
            classKey,
            subjectId,
            lessonId,
            lessonTitle: lesson ? `${lesson.code || ''} ${lesson.title || ''}`.trim() : '',
            subTopicId: stId,
            subTopicTitle: localHit?.subTopicTitle || '',
            activeSlot: localHit ? getPdfSlotKey(localHit) : 'concept',
            slotMap
        };
    }

    // 1. Instant LRU Cache Hit (0ms switching between Concept / Key Points / Practice Questions!)
    const cacheKey = `lesson:${classKey}:${lessonId}:${pdfId}`;
    const cached = getCachedPdfEntry(cacheKey);
    if (cached && cached.pdf && (cached.pdfBytes || cached.fileUrl)) {
        displayPdfInViewerModal(cached.pdf, cached.fileUrl, ctx, cached.pdfBytes);
        return;
    }

    // 2. Open modal + spinner INSTANTLY (0ms perceived lag) while streaming PDF from server
    openPdfModalLoadingShell(pdfTitle || 'Lesson PDF', ctx);

    const authHeaders = typeof getStudentAuthHeaders === 'function' ? getStudentAuthHeaders() : {};
    const url = `/api/content-access?classKey=${encodeURIComponent(classKey)}&itemType=lesson-pdf&subjectId=${encodeURIComponent(subjectId)}&lessonId=${encodeURIComponent(lessonId)}&pdfId=${encodeURIComponent(pdfId)}&_t=${Date.now()}`;

    try {
        const res = await fetch(url, { cache: 'no-store', credentials: 'same-origin', headers: authHeaders });
        const payload = await res.json();

        if (res.status === 401) {
            closePdfViewerModal();
            showToast(payload.error || 'Please sign in to access this PDF.');
            if (typeof openAuthModal === 'function') openAuthModal('signin', classKey);
            return;
        }

        if (res.status === 403 && payload.code === 'SECTION_LOCKED') {
            closePdfViewerModal();
            if (typeof showSectionLockedModal === 'function') showSectionLockedModal(classKey);
            return;
        }

        if (res.status === 403 && (payload.code === 'PLAN_REQUIRED' || payload.code === 'IOE_REQUIRES_TOPPER')) {
            const reqPlan = payload.requiredPlan || 'gold';
            const title = payload.itemTitle || pdfTitle || 'Lesson PDF';
            const badgeEl = document.getElementById('pdfModalBadge');
            if (badgeEl) {
                badgeEl.className = 'bpg-pdf-status-badge badge-locked';
                badgeEl.innerHTML = `<i class="fa-solid fa-lock" aria-hidden="true"></i> ${escapeHtml(typeof formatPlanLabel === 'function' ? formatPlanLabel(reqPlan) : reqPlan)} Required`;
            }
            const titleEl = document.getElementById('pdfModalTitle');
            if (titleEl) titleEl.textContent = title;
            const ctrlEl = document.getElementById('pdfToolbarControls');
            if (ctrlEl) ctrlEl.style.visibility = 'hidden';
            BPG_PDF_STATE.context = ctx;
            updatePdfSlotTabsUi();
            renderLevelUpCard(document.getElementById('pdfModalBody'), reqPlan, title);
            return;
        }

        if (!res.ok || !payload.ok || !payload.item) {
            closePdfViewerModal();
            showToast(payload.error || 'Could not open PDF.');
            return;
        }

        const pdf = payload.item;
        const fileUrl = String(pdf.fileUrl || '');
        if (!fileUrl) {
            closePdfViewerModal();
            showToast('Original PDF file is missing.');
            return;
        }

        let pdfBytes = null;
        if (fileUrl.startsWith('data:application/pdf;base64,')) {
            const b64 = fileUrl.slice('data:application/pdf;base64,'.length);
            const binary = atob(b64);
            pdfBytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) pdfBytes[i] = binary.charCodeAt(i);
        }
        setCachedPdfEntry(cacheKey, { pdf, fileUrl, pdfBytes });
        displayPdfInViewerModal(pdf, fileUrl, ctx, pdfBytes);
    } catch (err) {
        closePdfViewerModal();
        showToast('Unable to open PDF right now.');
    }
}

async function openOthersPdf(kind, pdfId, title) {
    if (typeof ensureProtectedContentNoticeAccepted === 'function' && typeof hasAcceptedProtectedContentRule === 'function' && !hasAcceptedProtectedContentRule()) {
        ensureProtectedContentNoticeAccepted(() => openOthersPdf(kind, pdfId, title));
        return;
    }
    const itemType = kind === 'olympiad' ? 'olympiad-pdf' : 'question-bank-pdf';
    const ctx = { mode: kind, slotMap: null };
    const cacheKey = `others:${kind}:${pdfId}`;
    const cached = getCachedPdfEntry(cacheKey);
    if (cached && cached.pdf && (cached.pdfBytes || cached.fileUrl)) {
        displayPdfInViewerModal(cached.pdf, cached.fileUrl, ctx, cached.pdfBytes);
        return;
    }

    openPdfModalLoadingShell(title || 'Protected PDF', ctx);
    try {
        const authHeaders = typeof getStudentAuthHeaders === 'function' ? getStudentAuthHeaders() : {};
        const res = await fetch(`/api/content-access?itemType=${encodeURIComponent(itemType)}&pdfId=${encodeURIComponent(pdfId)}&_t=${Date.now()}`, {
            cache: 'no-store',
            credentials: 'same-origin',
            headers: authHeaders
        });
        const payload = await res.json();
        if (res.status === 401) {
            closePdfViewerModal();
            showToast(payload.error || 'Please sign in to view this PDF.');
            if (typeof openAuthModal === 'function') openAuthModal('signin');
            return;
        }
        if (res.status === 403 && (payload.code === 'PLAN_REQUIRED' || payload.code === 'IOE_REQUIRES_TOPPER')) {
            const reqPlan = payload.requiredPlan || 'gold';
            const badgeEl = document.getElementById('pdfModalBadge');
            if (badgeEl) {
                badgeEl.className = 'bpg-pdf-status-badge badge-locked';
                badgeEl.innerHTML = `<i class="fa-solid fa-lock" aria-hidden="true"></i> ${escapeHtml(typeof formatPlanLabel === 'function' ? formatPlanLabel(reqPlan) : reqPlan)} Required`;
            }
            const titleEl = document.getElementById('pdfModalTitle');
            if (titleEl) titleEl.textContent = title || 'Protected PDF';
            const ctrlEl = document.getElementById('pdfToolbarControls');
            if (ctrlEl) ctrlEl.style.visibility = 'hidden';
            BPG_PDF_STATE.context = ctx;
            updatePdfSlotTabsUi();
            renderLevelUpCard(document.getElementById('pdfModalBody'), reqPlan, title || 'Protected PDF');
            return;
        }
        if (!res.ok || !payload.ok || !payload.item?.fileUrl) {
            closePdfViewerModal();
            showToast(payload.error || 'PDF is not available yet.');
            return;
        }
        const fileUrl = String(payload.item.fileUrl);
        let pdfBytes = null;
        if (fileUrl.startsWith('data:application/pdf;base64,')) {
            const b64 = fileUrl.slice('data:application/pdf;base64,'.length);
            const binary = atob(b64);
            pdfBytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) pdfBytes[i] = binary.charCodeAt(i);
        }
        setCachedPdfEntry(cacheKey, { pdf: payload.item, fileUrl, pdfBytes });
        displayPdfInViewerModal(payload.item, fileUrl, ctx, pdfBytes);
    } catch (e) {
        closePdfViewerModal();
        showToast('Unable to open PDF right now.');
    }
}

function toEmbedVideoHtml(rawUrl, title) {
    const url = String(rawUrl || '').trim();
    const ytMatch = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
    if (ytMatch) {
        return `<iframe src="https://www.youtube.com/embed/${ytMatch[1]}?autoplay=1" title="${escapeHtml(title)}" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="width:100%; aspect-ratio:16/9; border-radius:10px;"></iframe>`;
    }
    const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) {
        return `<iframe src="https://player.vimeo.com/video/${vimeoMatch[1]}?autoplay=1" title="${escapeHtml(title)}" frameborder="0" allow="autoplay; fullscreen" allowfullscreen style="width:100%; aspect-ratio:16/9; border-radius:10px;"></iframe>`;
    }
    if (url.startsWith('data:video/') || /\.(mp4|webm|ogg)(\?.*)?$/i.test(url)) {
        return `<video src="${url}" controls autoplay style="width:100%; max-height:70vh; border-radius:10px; background:#000;"></video>`;
    }
    return `
        <div style="text-align:center; padding:28px;">
            <p style="margin-bottom:16px; color:var(--text-secondary);">Open this lesson video in a new tab:</p>
            <a href="${escapeHtml(url)}" target="_blank" rel="noopener" class="btn btn-primary">Open Video &rarr;</a>
        </div>
    `;
}

async function openLessonVideo(classKey, lessonId, videoId, videoTitle, subjectId = 'mathematics') {
    const authHeaders = typeof getStudentAuthHeaders === 'function' ? getStudentAuthHeaders() : {};
    const url = `/api/content-access?classKey=${encodeURIComponent(classKey)}&itemType=lesson-video&subjectId=${encodeURIComponent(subjectId)}&lessonId=${encodeURIComponent(lessonId)}&videoId=${encodeURIComponent(videoId)}&_t=${Date.now()}`;

    try {
        const res = await fetch(url, { cache: 'no-store', headers: authHeaders });
        const payload = await res.json();

        if (res.status === 403 && payload.code === 'SECTION_LOCKED') {
            if (typeof showSectionLockedModal === 'function') showSectionLockedModal(classKey);
            return;
        }

        const modal = document.getElementById('videoPlayerModal');
        const titleEl = document.getElementById('videoModalTitle');
        const bodyEl = document.getElementById('videoModalBody');
        if (!modal || !bodyEl) return;

        if (res.status === 403 && payload.code === 'PLAN_REQUIRED') {
            const reqPlan = payload.requiredPlan || 'gold';
            const title = payload.itemTitle || videoTitle || 'Lesson Video';
            if (titleEl) titleEl.textContent = title;
            renderLevelUpCard(bodyEl, reqPlan, title);
            modal.classList.add('open');
            return;
        }

        if (!res.ok || !payload.ok || !payload.item) {
            showToast(payload.error || 'Could not open video.');
            return;
        }

        const vid = payload.item;
        if (titleEl) titleEl.textContent = vid.title || videoTitle || 'Lesson Video';
        bodyEl.innerHTML = toEmbedVideoHtml(vid.videoUrl, vid.title || videoTitle || 'Lesson Video');
        modal.classList.add('open');
    } catch (err) {
        showToast('Unable to open video right now.');
    }
}

function closeVideoPlayerModal() {
    const modal = document.getElementById('videoPlayerModal');
    const bodyEl = document.getElementById('videoModalBody');
    if (bodyEl) bodyEl.innerHTML = '';
    modal?.classList.remove('open');
}

function closePdfViewerModal() {
    cleanupPdfObservers();
    BPG_PDF_STATE.renderGen++;
    BPG_PDF_STATE.doc = null;
    dismissScreenshotBlurShield();
    if (document.fullscreenElement) {
        try { (document.exitFullscreen || document.webkitExitFullscreen || (() => {})).call(document); } catch (e) {}
    }
    const bodyEl = document.getElementById('pdfModalBody');
    if (bodyEl) bodyEl.innerHTML = '';
    document.getElementById('pdfViewerModal')?.classList.remove('open');
}

// Native Capacitor / Android FLAG_SECURE & iOS UIScreen.isCaptured protection bridge
(function initNativeCaptureProtectionBridge() {
    try {
        const cap = window.Capacitor;
        const privacyPlugin = cap?.Plugins?.PrivacyScreen || cap?.Plugins?.ScreenProtection || window.BPGNativeShield;
        if (privacyPlugin && typeof privacyPlugin.enable === 'function') {
            privacyPlugin.enable().catch(() => {});
        }
        window.addEventListener('bpg:nativeScreenCaptured', (ev) => {
            if (ev?.detail?.captured) {
                activateScreenshotBlurShield('Screen recording detected on device.');
            } else {
                dismissScreenshotBlurShield();
            }
        });
    } catch (e) {}
})();

function isProtectedViewOpen() {
    const pdfOpen = document.getElementById('pdfViewerModal')?.classList.contains('open');
    const inWorkspace = document.querySelector('#bpgWorkspacesMount .portal-view.active');
    return Boolean(pdfOpen || inWorkspace);
}

function triggerGlobalScreenshotPenalty(msg = 'Screenshots and screen capture are restricted on BPG EDUCARE.') {
    try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText('Protected content — screenshots disabled on BPG EDUCARE.').catch(() => {});
        }
    } catch (e) {}

    if (document.getElementById('pdfViewerModal')?.classList.contains('open')) {
        activateScreenshotBlurShield(msg);
    }

    document.body.classList.add('bpg-global-screenshot-shield');
    if (typeof showToast === 'function') showToast(msg);
    if (typeof sendStudentActivityHeartbeat === 'function') {
        sendStudentActivityHeartbeat('Protection Shield', 'protection', msg);
    }
    setTimeout(() => {
        document.body.classList.remove('bpg-global-screenshot-shield');
    }, 2400);
}

(function initStudentContentProtectionGuard() {
    if (window.__BPG_CONTENT_GUARD_INITIALIZED__) return;
    window.__BPG_CONTENT_GUARD_INITIALIZED__ = true;

    // 1. Intercept PrintScreen, macOS Cmd+Shift+3/4/5, Windows Meta+Shift+S, Ctrl/Cmd+P, Ctrl/Cmd+S
    window.addEventListener('keydown', (e) => {
        const key = (e.key || '').toLowerCase();
        const isCmdOrCtrl = e.metaKey || e.ctrlKey;

        // Block Print (Ctrl/Cmd + P) & Save Page (Ctrl/Cmd + S) globally
        if (isCmdOrCtrl && (key === 'p' || key === 's')) {
            e.preventDefault();
            e.stopPropagation();
            triggerGlobalScreenshotPenalty('Printing and saving study materials are disabled.');
            return false;
        }

        // Block PrintScreen key
        if (e.key === 'PrintScreen' || e.keyCode === 44) {
            e.preventDefault();
            triggerGlobalScreenshotPenalty('Screenshots are restricted on BPG EDUCARE.');
            return false;
        }

        // Block macOS Screenshot shortcuts (Cmd + Shift + 3 / 4 / 5 / 6) & Windows Snipping Tool (Meta + Shift + S)
        if ((e.metaKey && e.shiftKey && ['3', '4', '5', '6', 's'].includes(key)) ||
            (isCmdOrCtrl && e.shiftKey && (key === 's' || key === 'i' || key === 'c'))) {
            if (isProtectedViewOpen()) {
                e.preventDefault();
                triggerGlobalScreenshotPenalty('Screen capture shortcuts are disabled inside study workspaces.');
                return false;
            }
        }
    }, true);

    window.addEventListener('keyup', (e) => {
        if (e.key === 'PrintScreen' || e.keyCode === 44) {
            triggerGlobalScreenshotPenalty('Screenshots are restricted on BPG EDUCARE.');
        }
    }, true);

    // 2. Blur ALL protected content (PDFs, Lesson Notes, Mock Tests) when window/app loses focus
    window.addEventListener('blur', () => {
        if (isProtectedWorkspaceContentVisible()) {
            activateScreenshotBlurShield('Protected study content paused while window is out of focus.');
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden' && isProtectedWorkspaceContentVisible()) {
            activateScreenshotBlurShield('Protected study content paused while tab or app was switched.');
        }
    });

    // 3. Block right-click, drag, and copy inside PDF viewer, lesson materials, and mock tests
    document.addEventListener('contextmenu', (e) => {
        if (e.target.closest('#pdfViewerModal, .pdf-cover-card, .notes-lesson-detail, .mock-runner-shell')) {
            e.preventDefault();
            return false;
        }
    });

    document.addEventListener('copy', (e) => {
        if (e.target.closest('#pdfViewerModal, .notes-lesson-detail, .mock-runner-shell')) {
            e.preventDefault();
            if (typeof showToast === 'function') showToast('Copying study material is disabled.');
            return false;
        }
    });
})();

/* --------------------------------------------------------------------------
   HOMEPAGE OUR TEAM SECTION & CLASS SELECTION VIEW
   -------------------------------------------------------------------------- */
function renderMaintenanceNotice() {
    const banner = document.getElementById('maintenanceNoticeBanner');
    const titleEl = document.getElementById('maintenanceNoticeTitle');
    const msgEl = document.getElementById('maintenanceNoticeMessage');
    const m = ACADEMY_STATE.maintenanceMode || {};
    const enabled = Boolean(m.enabled);
    document.body.classList.toggle('maintenance-mode-active', enabled);
    if (!banner) return;
    banner.style.display = enabled ? 'block' : 'none';
    if (titleEl) titleEl.textContent = m.title || 'Scheduled Maintenance';
    if (msgEl) msgEl.textContent = m.message || 'Student dashboards, lessons, mock tests, the calculator, and checkout are temporarily locked.';
}

function renderHomepageContent() {
    const hc = ACADEMY_STATE.homepageContent || {};
    const setText = (id, val) => {
        const el = document.getElementById(id);
        if (el && val !== undefined && val !== '') el.textContent = val;
    };

    setText('heroPillText', hc.heroPillText);
    setText('heroTitleMain', hc.heroTitleMain);
    setText('heroTitleMuted', hc.heroTitleMuted);
    if (hc.heroDescription) {
        const leadEl = document.getElementById('heroLeadText');
        if (leadEl) leadEl.innerHTML = escapeHtml(hc.heroDescription).replace(/Bishnu Prasad Gautam \(BPG Sir\)/g, '<strong>Bishnu Prasad Gautam (BPG Sir)</strong>');
    }
    if (typeof isUserAuthenticated === 'function' && !isUserAuthenticated() && hc.heroPrimaryBtnLabel) {
        setText('heroPrimaryCtaLabel', hc.heroPrimaryBtnLabel);
    }
    setText('heroSecondaryCtaLabel', hc.heroSecondaryBtnLabel);
    setText('heroFacultyName', hc.heroFacultyName);
    setText('heroFacultyRole', hc.heroFacultyRole);
    setText('heroFacultyTag', hc.heroFacultyTag);
    const portrait = document.getElementById('heroPortraitImg');
    if (portrait && hc.heroPortraitUrl) portrait.src = hc.heroPortraitUrl;

    const topBanner = document.getElementById('homeEditableBanner');
    const topText = document.getElementById('homeBannerText');
    const topLink = document.getElementById('homeBannerLink');
    if (topBanner) {
        if (hc.bannerEnabled && hc.bannerText) {
            topBanner.style.display = 'block';
            if (topText) topText.textContent = hc.bannerText;
            if (topLink) {
                if (hc.bannerLinkLabel && hc.bannerLinkUrl) {
                    topLink.style.display = 'inline-block';
                    topLink.textContent = hc.bannerLinkLabel;
                    topLink.href = hc.bannerLinkUrl;
                } else {
                    topLink.style.display = 'none';
                }
            }
        } else {
            topBanner.style.display = 'none';
        }
    }

    setText('homeFeaturesEyebrow', hc.featuresEyebrow);
    setText('homeFeaturesHeading', hc.featuresHeading);
    setText('homeNotificationsEyebrow', hc.notificationsEyebrow);
    setText('homeNotificationsHeading', hc.notificationsHeading);
    setText('homeTeamEyebrow', hc.teamEyebrow);
    setText('homeTeamHeading', hc.teamHeading);
    setText('footerCopyrightText', hc.footerText);

    // Update Feature Cards labels/subs if customized
    if (Array.isArray(hc.featureCards)) {
        const cardBtnIds = {
            lessons: 'btnHomeLessons',
            mocktests: 'btnHomeMockTests',
            syllabus: 'btnHomeSyllabusGrid',
            calendar: 'btnHomeLiveCalendar',
            plans: 'btnHomePlans'
        };
        hc.featureCards.forEach(fc => {
            const btn = document.getElementById(cardBtnIds[fc.id]);
            if (!btn) return;
            const lbl = btn.querySelector('.lessons-card-label');
            const sub = btn.querySelector('.lessons-card-sub');
            if (lbl && fc.label) lbl.textContent = fc.label;
            if (sub && fc.sub) sub.textContent = fc.sub;
        });
    }

    // Update WhatsApp links from siteSettings
    const waNum = typeof getConfiguredWhatsappNumber === 'function' ? getConfiguredWhatsappNumber() : '9779866064252';
    const localDisplay = waNum.startsWith('977') ? waNum.slice(3) : waNum;
    const footerWa = document.getElementById('footerWhatsappLink');
    if (footerWa) {
        footerWa.href = `https://wa.me/${waNum}?text=${encodeURIComponent('Namaste BPG Sir, I have an academic inquiry regarding BPG EDUCARE')}`;
        footerWa.innerHTML = `<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> WhatsApp: ${escapeHtml(localDisplay)}`;
    }
    const floatWa = document.getElementById('floatingWhatsappBtn');
    if (floatWa) {
        floatWa.href = `https://wa.me/${waNum}?text=${encodeURIComponent('Namaste BPG Sir, I have an academic inquiry regarding BPG EDUCARE')}`;
        floatWa.setAttribute('title', `Contact on WhatsApp (+${waNum})`);
    }
}

function renderHomepageNotifications() {
    const section = document.getElementById('homeNotificationsSection');
    const mount = document.getElementById('homeNotificationsMount');
    if (!mount) return;

    const list = Array.isArray(ACADEMY_STATE.notifications) ? ACADEMY_STATE.notifications : [];
    const sorted = [...list]
        .filter(n => n.published !== false)
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

    if (sorted.length === 0) {
        if (section) section.style.display = 'none';
        mount.innerHTML = '';
        return;
    }
    if (section) section.style.display = 'block';

    const scopeLabels = {
        sitewide: 'Sitewide',
        'class-12': 'Class 12',
        'class-11': 'Class 11',
        'class-10': 'Class 10',
        'after-12': 'IOE'
    };

    mount.innerHTML = sorted.slice(0, 6).map(n => {
        const dateLabel = n.createdAt ? new Date(n.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
        const scopeLabel = scopeLabels[n.scope] || 'Sitewide';
        const isClassSpecific = n.scope && n.scope !== 'sitewide';
        return `
            <article class="home-notif-card ${isClassSpecific ? 'is-class-notif' : ''}">
                <div class="home-notif-meta">
                    <span class="home-notif-cat">${escapeHtml(n.category || 'Announcement')}</span>
                    <span class="home-notif-scope ${isClassSpecific ? 'class-only' : ''}">${escapeHtml(scopeLabel)}</span>
                    ${dateLabel ? `<span class="home-notif-date">${escapeHtml(dateLabel)}</span>` : ''}
                </div>
                <h3 class="home-notif-title">${escapeHtml(n.title)}</h3>
                <p class="home-notif-body">${escapeHtml(n.body)}</p>
            </article>
        `;
    }).join('');
}

function formatTeamBioHtml(rawBio) {
    const safe = escapeHtml(rawBio || '');
    return safe
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\n/g, '<br>');
}

function renderTeamCardHtml(member) {
    const safeName = escapeHtml(member.name || 'Team Member');
    const isFounder = String(member.slot || '').toLowerCase() === 'founder' || String(member.role || '').toLowerCase().includes('founder');
    const initial = escapeHtml((member.initial || (member.name || 'B').trim().charAt(0) || 'T').toUpperCase());
    const photoHtml = member.photoUrl
        ? `<img src="${escapeHtml(member.photoUrl)}" alt="" class="team-avatar-img" onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"><span class="team-avatar-fallback" style="display:none;">${initial}</span>`
        : `<span class="team-avatar-fallback">${initial}</span>`;

    return `
        <article class="team-profile-card ${isFounder ? 'is-founder-card' : ''}">
            <div class="team-avatar-wrap">${photoHtml}</div>
            <div class="team-card-text">
                ${isFounder ? `<span class="team-role-badge">Founder</span>` : ''}
                <h3 class="team-member-name">${safeName}</h3>
            </div>
        </article>
    `;
}

function renderHomepageTeamSection() {
    const mount = document.getElementById('homeTeamMount');
    if (!mount) return;

    const rawMembers = Array.isArray(ACADEMY_STATE.teamMembers) && ACADEMY_STATE.teamMembers.length > 0
        ? ACADEMY_STATE.teamMembers
        : [
            { id: 'team-founder', slot: 'founder', initial: 'B', name: 'Bishnu Prasad Gautam', role: 'Founder', photoUrl: './images/bpg_sir.jpg', bio: '' },
            { id: 'team-paribesh', slot: 'member', initial: 'P', name: 'Paribesh Thapa', role: '', photoUrl: '', bio: '' },
            { id: 'team-ujjwol', slot: 'member', initial: 'U', name: 'Ujjwol Sharma', role: '', photoUrl: '', bio: '' },
            { id: 'team-utsav', slot: 'member', initial: 'U', name: 'Utsav Sharma', role: '', photoUrl: '', bio: '' },
            { id: 'team-dipson', slot: 'member', initial: 'D', name: 'Dipson Paudel', role: '', photoUrl: '', bio: '' }
        ];

    // Deduplicate by normalized name so Bishnu Prasad Gautam never appears twice
    const seenNames = new Set();
    const members = [];
    for (const m of rawMembers) {
        if (!m || !m.name) continue;
        const norm = String(m.name).trim().toLowerCase().replace(/\s+/g, ' ');
        if (!norm || seenNames.has(norm)) continue;
        seenNames.add(norm);
        members.push(m);
    }

    const isFounderFn = (m) => {
        const s = String(m.slot || '').toLowerCase();
        const r = String(m.role || '').toLowerCase();
        const n = String(m.name || '').toLowerCase();
        return s === 'founder' || r.includes('founder') || n.includes('bishnu prasad gautam');
    };

    const founders = members.filter(isFounderFn).slice(0, 1);
    const nonFounders = members.filter(m => !isFounderFn(m));

    // Order Paribesh Thapa, Ujjwol Sharma, Utsav Sharma, Dipson Paudel cleanly first
    const preferredOrder = ['paribesh thapa', 'ujjwol sharma', 'utsav sharma', 'dipson paudel'];
    nonFounders.sort((a, b) => {
        const ia = preferredOrder.indexOf(String(a.name || '').trim().toLowerCase());
        const ib = preferredOrder.indexOf(String(b.name || '').trim().toLowerCase());
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return 0;
    });

    mount.innerHTML = `
        ${founders.length ? `<div class="team-row-founder">${founders.map(renderTeamCardHtml).join('')}</div>` : ''}
        ${nonFounders.length ? `<div class="team-row-members">${nonFounders.map(renderTeamCardHtml).join('')}</div>` : ''}
    `;
}

let activePostsFilter = 'all';

function setPostsFilter(cat = 'all') {
    activePostsFilter = ['news', 'achievements'].includes(cat) ? cat : 'all';
    ['All', 'News', 'Achievements'].forEach(label => {
        const key = label.toLowerCase();
        const btn = document.getElementById(`postsTab${label}`);
        if (btn) btn.classList.toggle('active', activePostsFilter === key);
    });
    const heading = document.getElementById('postsViewHeading');
    if (heading) {
        heading.textContent = activePostsFilter === 'news'
            ? 'News & Announcements'
            : (activePostsFilter === 'achievements' ? 'Student Achievements' : 'News & Achievements');
    }
    renderPostsFeed();
}

function toYoutubeEmbedUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    const m = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/);
    return m ? `https://www.youtube.com/embed/${m[1]}` : '';
}

function openPostPhotoLightbox(src, caption = '') {
    const modal = document.getElementById('postPhotoLightboxModal');
    const img = document.getElementById('postLightboxImg');
    const cap = document.getElementById('postLightboxCaption');
    if (!modal || !img) return;
    img.src = src;
    if (cap) cap.textContent = caption || '';
    modal.classList.add('open');
}

function closePostPhotoLightbox() {
    document.getElementById('postPhotoLightboxModal')?.classList.remove('open');
}

function renderPostsFeed() {
    const mount = document.getElementById('postsFeedMount');
    if (!mount) return;
    const allPosts = Array.isArray(ACADEMY_STATE.posts) ? ACADEMY_STATE.posts : [];
    const nowMs = Date.now();
    const visible = allPosts
        .filter(p => {
            if (!p) return false;
            const st = String(p.publishStatus || 'published').toLowerCase();
            if (st === 'draft') return false;
            if (st === 'scheduled' && p.publishAt && Date.parse(p.publishAt) > nowMs) return false;
            if (activePostsFilter === 'all') return true;
            return String(p.category || 'news').toLowerCase() === activePostsFilter;
        })
        .sort((a, b) => new Date(b.publishAt || b.createdAt || 0).getTime() - new Date(a.publishAt || a.createdAt || 0).getTime());

    if (visible.length === 0) {
        mount.innerHTML = `
            <div class="mock-empty-card" style="grid-column:1 / -1;">
                <i class="fa-regular fa-newspaper" aria-hidden="true"></i>
                <h3>No ${activePostsFilter === 'all' ? 'posts' : activePostsFilter} published yet</h3>
                <p>Academy news, exam alerts, and student achievements will appear here as soon as they are published.</p>
            </div>
        `;
        return;
    }

    mount.innerHTML = visible.map(p => {
        const isAch = String(p.category || '').toLowerCase() === 'achievements';
        const dateStr = (p.publishAt || p.createdAt)
            ? new Date(p.publishAt || p.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
            : '';
        const photos = Array.isArray(p.photos) ? p.photos.filter(Boolean) : [];
        const ytEmbed = toYoutubeEmbedUrl(p.videoUrl);
        const isDirectVideo = Boolean(p.videoUrl && !ytEmbed);
        const safeTitle = escapeHtml(p.title || 'Update');
        const safeTitleAttr = safeTitle.replace(/'/g, "\\'");

        const photosHtml = photos.length > 0 ? `
            <div class="post-photos-grid ${photos.length === 1 ? 'is-single' : ''}">
                ${photos.map(src => `
                    <button type="button" class="post-photo-thumb" onclick="openPostPhotoLightbox('${escapeHtml(src).replace(/'/g, "\\'")}', '${safeTitleAttr}')" aria-label="View full photo">
                        <img src="${escapeHtml(src)}" alt="${safeTitle}" loading="lazy">
                    </button>
                `).join('')}
            </div>
        ` : '';

        const videoHtml = ytEmbed ? `
            <div class="post-video-wrap">
                <iframe src="${escapeHtml(ytEmbed)}" title="${safeTitle}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
            </div>
        ` : (isDirectVideo ? `
            <div class="post-video-wrap">
                <video controls playsinline preload="metadata" src="${escapeHtml(p.videoUrl)}"></video>
            </div>
        ` : '');

        return `
            <article class="post-feed-card">
                <div class="post-card-meta">
                    <span class="post-cat-badge ${isAch ? 'is-achievement' : 'is-news'}">
                        <i class="fa-solid ${isAch ? 'fa-trophy' : 'fa-newspaper'}" aria-hidden="true"></i>
                        ${isAch ? 'Achievement' : 'News'}
                    </span>
                    ${dateStr ? `<span class="post-card-date">${escapeHtml(dateStr)}</span>` : ''}
                </div>
                <h2 class="post-card-title">${safeTitle}</h2>
                <div class="post-card-body">${escapeHtml(p.body || '').replace(/\n/g, '<br>')}</div>
                ${photosHtml}
                ${videoHtml}
            </article>
        `;
    }).join('');
}

function renderClassSelectionView() {
    const grid = document.getElementById('classSelectionGrid');
    if (!grid) return;

    const myClass = typeof getStudentRegisteredClass === 'function' ? getStudentRegisteredClass() : '';
    const isAuth = typeof isUserAuthenticated === 'function' && isUserAuthenticated();

    const cards = [
        { short: 'c12', key: 'class-12', title: 'Class 12 Mathematics', sub: 'Grade XII · NEB Mat. 102', desc: 'Calculus, 3D Vectors, Conic Sections, Differential Equations & Board Model Sets.' },
        { short: 'c11', key: 'class-11', title: 'Class 11 Mathematics', sub: 'Grade XI · NEB Mat. 101', desc: 'Logic, Algebra, Complex Numbers, Coordinate Geometry & First-Principle Calculus.' },
        { short: 'c10', key: 'class-10', title: 'Class 10 Mathematics', sub: 'Grade X · SEE Mathematics', desc: 'Sets, Arithmetic, Mensuration, Algebra, Circle Theorems, Trigonometry & SEE Model Sets.' },
        { short: 'entrance', key: 'after-12', title: 'IOE (Entrance Prep)', sub: 'Side-by-Side · Included in Topper', desc: 'IOE Pulchowk CBT Speed Calculus, 15-Year Past Papers & Scientific Speed Techniques.' }
    ];

    grid.innerHTML = cards.map(c => {
        const lockInfo = typeof getSectionLockInfo === 'function' ? getSectionLockInfo(c.key) : { locked: false, reason: '' };
        const isMine = isAuth && myClass === c.short;
        return `
            <div class="premium-program-card ${lockInfo.locked ? 'is-locked-section' : ''}" role="button" tabindex="0"
                 onclick="handleClassNavClick('${c.short}')" onkeydown="if(event.key==='Enter') handleClassNavClick('${c.short}')">
                <div class="program-card-top">
                    <span class="program-level-badge">${escapeHtml(c.sub)}</span>
                    ${lockInfo.locked
                        ? '<span class="section-status-badge locked">Locked</span>'
                        : (isMine ? '<span class="plan-current-tag">Your Class</span>' : '')}
                </div>
                <h3>${escapeHtml(c.title)}</h3>
                <p>${lockInfo.locked ? escapeHtml(lockInfo.reason || 'Temporarily unavailable') : escapeHtml(c.desc)}</p>
                <div class="program-card-footer">
                    <span class="program-card-tags">${lockInfo.locked ? 'Temporarily unavailable' : 'Lessons · Mock Tests · Zoom'}</span>
                    <span class="program-card-cta">${lockInfo.locked ? 'Locked' : 'Open Class'} <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></span>
                </div>
            </div>
        `;
    }).join('');
}

/* --------------------------------------------------------------------------
   LIVE CLASS CALENDAR (NEPAL TIME ZOOM SCHEDULE) & NOTIFICATIONS
   -------------------------------------------------------------------------- */
function formatNepalTime12h(hhmm) {
    const parts = String(hhmm || '06:30').split(':');
    let h = parseInt(parts[0], 10);
    const m = parseInt(parts[1] || '0', 10);
    if (!Number.isFinite(h)) h = 6;
    const ampm = h >= 12 ? 'PM' : 'AM';
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${h12}:${String(Number.isFinite(m) ? m : 0).padStart(2, '0')} ${ampm}`;
}

function computeNepalEndTime(hhmm, durationMin) {
    const parts = String(hhmm || '06:30').split(':');
    const h = parseInt(parts[0], 10) || 0;
    const m = parseInt(parts[1] || '0', 10) || 0;
    const total = (h * 60 + m + (Number(durationMin) || 60)) % (24 * 60);
    const eh = Math.floor(total / 60);
    const em = total % 60;
    return formatNepalTime12h(`${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`);
}

function formatNepalDateReadable(dateStr) {
    if (!dateStr) return 'Upcoming';
    const d = new Date(`${dateStr}T00:00:00+05:45`);
    if (isNaN(d.getTime())) return dateStr;
    try {
        return d.toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            timeZone: 'Asia/Kathmandu'
        });
    } catch (e) {
        return dateStr;
    }
}

function buildZoomClassCardHtml(zc, isModal = false) {
    const isCancelled = zc.status === 'cancelled';
    const start12 = formatNepalTime12h(zc.startTime);
    const end12 = computeNepalEndTime(zc.startTime, zc.durationMinutes);
    const dateLabel = formatNepalDateReadable(zc.date);
    const classLabelMap = { 'class-12': 'Class 12', 'class-11': 'Class 11', 'class-10': 'Class 10', 'after-12': 'IOE', all: 'All Programs' };
    const classLabel = classLabelMap[zc.classKey] || zc.classKey || '';
    const planLabel = typeof formatPlanLabel === 'function' ? formatPlanLabel(zc.minPlan || 'free') : (zc.minPlan || 'Free');
    const safeTitle = escapeHtml(zc.title || 'Live Zoom Class');
    const jsTitle = safeTitle.replace(/'/g, "\\'");

    let actionHtml = '';
    if (isCancelled) {
        actionHtml = `<span class="zoom-cancelled-note">This session has been cancelled.</span>`;
    } else if (zc.canJoin && zc.zoomUrl) {
        actionHtml = `
            <a href="${escapeHtml(zc.zoomUrl)}" target="_blank" rel="noopener" class="btn btn-primary" style="flex:1; justify-content:center; text-decoration:none; padding:10px 14px; font-size:0.86rem;">
                <i class="fa-solid fa-video" aria-hidden="true"></i> Join on Zoom
            </a>
            <button type="button" class="btn btn-secondary" onclick="downloadSampleIcs('${jsTitle}', '${escapeHtml(dateLabel)} · ${escapeHtml(start12)} – ${escapeHtml(end12)} NPT')" title="Add to Calendar (.ics)" style="padding:10px 12px; font-size:0.86rem;">
                <i class="fa-solid fa-calendar-plus" aria-hidden="true"></i>
            </button>
        `;
    } else if (zc.accessReason === 'plan_required') {
        const reqPlan = zc.requiredPlan || zc.minPlan || 'gold';
        actionHtml = `
            <button type="button" class="btn btn-secondary" style="flex:1; justify-content:center; padding:10px 14px; font-size:0.86rem;"
                    onclick="${isModal ? 'closeCalendarSessionModal(); ' : ''}openPlanComparisonModal('${escapeHtml(reqPlan)}', '${jsTitle}')">
                <i class="fa-solid fa-lock" aria-hidden="true"></i> Level up to unlock (${escapeHtml(planLabel)})
            </button>
        `;
    } else if (zc.accessReason === 'wrong_class') {
        actionHtml = `<span class="zoom-access-note"><i class="fa-solid fa-lock" aria-hidden="true"></i> Available to ${escapeHtml(classLabel)} students</span>`;
    } else {
        actionHtml = `
            <button type="button" class="btn btn-primary" style="flex:1; justify-content:center; padding:10px 14px; font-size:0.86rem;"
                    onclick="${isModal ? 'closeCalendarSessionModal(); ' : ''}openAuthModal('signin')">
                <i class="fa-solid fa-right-to-bracket" aria-hidden="true"></i> Sign in to Join on Zoom
            </button>
        `;
    }

    return `
        <div class="zoom-session-card ${isCancelled ? 'is-cancelled' : ''}">
            <div>
                <div class="zoom-session-top">
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span class="zoom-status-badge ${isCancelled ? 'cancelled' : 'scheduled'}">
                            ${isCancelled ? 'Cancelled' : 'Live Zoom'}
                        </span>
                        <span class="mock-plan-pill ${escapeHtml(zc.minPlan || 'free')}">${escapeHtml(planLabel)}</span>
                    </div>
                    <span class="zoom-class-tag">${escapeHtml(classLabel)}</span>
                </div>
                <h4 class="zoom-session-title">${safeTitle}</h4>
                <div class="zoom-session-meta">
                    <span><i class="fa-solid fa-book" aria-hidden="true"></i> <strong>Subject:</strong> ${escapeHtml(zc.subject || 'Mathematics')}</span>
                    <span><i class="fa-solid fa-chalkboard-user" aria-hidden="true"></i> <strong>Teacher:</strong> ${escapeHtml(zc.teacher || 'BPG Sir')}</span>
                    <span><i class="fa-regular fa-calendar" aria-hidden="true"></i> <strong>Date:</strong> ${escapeHtml(dateLabel)}</span>
                    <span><i class="fa-regular fa-clock" aria-hidden="true"></i> <strong>Nepal Time:</strong> ${escapeHtml(start12)} &ndash; ${escapeHtml(end12)} NPT (${Number(zc.durationMinutes || 60)} min)</span>
                </div>
                ${zc.instructions ? `<p class="zoom-session-instructions">${escapeHtml(zc.instructions)}</p>` : ''}
            </div>
            <div class="zoom-session-actions">
                ${actionHtml}
            </div>
        </div>
    `;
}

function renderPortalCalendar(classKey) {
    const calMount = document.getElementById(`calendarContainer-${classKey}`);
    if (!calMount) return;

    const allZoom = Array.isArray(ACADEMY_STATE.zoomClasses) ? ACADEMY_STATE.zoomClasses : [];
    const sessions = allZoom
        .filter(zc => zc.classKey === classKey || zc.classKey === 'all')
        .slice()
        .sort((a, b) => `${a.date || '9999-99-99'} ${a.startTime || '00:00'}`.localeCompare(`${b.date || '9999-99-99'} ${b.startTime || '00:00'}`));

    if (sessions.length === 0) {
        calMount.innerHTML = `
            <div class="mock-empty-card">
                <i class="fa-solid fa-video" aria-hidden="true"></i>
                <h3>No Zoom classes scheduled yet</h3>
                <p>Upcoming live Zoom sessions in Nepal Time (NPT) will appear here.</p>
            </div>
        `;
        return;
    }

    calMount.innerHTML = `
        <div class="calendar-card-wrap">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:18px;">
                <div>
                    <h3 style="font-size:1.2rem; font-weight:700; color:var(--text-primary); margin:0;">Upcoming Zoom Classes</h3>
                    <p style="font-size:0.84rem; color:var(--text-secondary); margin:4px 0 0;">All timings are shown in Nepal Time (NPT · UTC+5:45).</p>
                </div>
            </div>
            <div class="zoom-sessions-grid">
                ${sessions.map(zc => buildZoomClassCardHtml(zc, false)).join('')}
            </div>
        </div>
    `;
}

function renderPublicZoomScheduleModal() {
    const body = document.getElementById('calendarSessionModalBody');
    if (!body) return;

    const allZoom = Array.isArray(ACADEMY_STATE.zoomClasses) ? ACADEMY_STATE.zoomClasses : [];
    const sessions = allZoom
        .slice()
        .sort((a, b) => `${a.date || '9999-99-99'} ${a.startTime || '00:00'}`.localeCompare(`${b.date || '9999-99-99'} ${b.startTime || '00:00'}`));

    if (sessions.length === 0) {
        body.innerHTML = `<div class="mock-empty-card"><p>No upcoming live Zoom classes scheduled right now.</p></div>`;
        return;
    }

    body.innerHTML = `
        <p style="font-size:0.86rem; color:var(--text-secondary); margin:0 0 16px;">
            All schedules are shown in <strong>Nepal Time (NPT)</strong>. Sign in to reveal your <strong>Join on Zoom</strong> button for classes in your program.
        </p>
        <div class="zoom-sessions-grid single-col-modal">
            ${sessions.map(zc => buildZoomClassCardHtml(zc, true)).join('')}
        </div>
    `;
}

function renderAnnouncementsDrawer() {
    const listMount = document.getElementById('notifList');
    if (!listMount) return;
    const announcements = ACADEMY_STATE.announcements || DEFAULT_PUBLIC_DATA.announcements || [];
    listMount.innerHTML = announcements.map(a => `
        <div class="notif-item ${a.unread ? 'unread' : ''}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
                <span class="notif-tag">${escapeHtml(a.tag)}</span>
                <span style="font-size:0.75rem; color:var(--text-tertiary);">${escapeHtml(a.time)}</span>
            </div>
            <strong>${escapeHtml(a.title)}</strong>
            <p>${escapeHtml(a.body)}</p>
        </div>
    `).join('');
}

function toggleNotifDrawer(e) {
    if (e) e.stopPropagation();
    document.getElementById('notifDrawer')?.classList.toggle('open');
}

function markAllNotificationsRead() {
    document.querySelectorAll('.notif-item').forEach(item => item.classList.remove('unread'));
    const dot = document.getElementById('notifUnreadDot');
    if (dot) dot.style.display = 'none';
    const badge = document.getElementById('notifUnreadBadge');
    if (badge) badge.style.display = 'none';
    showToast('All notifications marked as read.');
}

function showToast(message) {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast-msg';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3500);
}

function escapeHtml(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* --------------------------------------------------------------------------
   OTHERS -> OLYMPIAD QUESTIONS & QUESTION BANK RENDERERS
   -------------------------------------------------------------------------- */
function renderOlympiadView() {
    const mount = document.getElementById('olympiadGridMount');
    if (!mount) return;
    const all = Array.isArray(ACADEMY_STATE.olympiadQuestions) ? ACADEMY_STATE.olympiadQuestions : [];
    const topicSel = document.getElementById('olympiadTopicFilter');
    const diffSel = document.getElementById('olympiadDiffFilter');

    if (topicSel) {
        const cur = topicSel.value || 'all';
        const topics = Array.from(new Set(all.map(o => o.topic).filter(Boolean))).sort();
        topicSel.innerHTML = `<option value="all">All Topics</option>` + topics.map(t => `<option value="${escapeHtml(t)}" ${t === cur ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('');
    }
    const selTopic = topicSel?.value || 'all';
    const selDiff = diffSel?.value || 'all';

    const list = all.filter(o => {
        if (selTopic !== 'all' && o.topic !== selTopic) return false;
        if (selDiff !== 'all' && o.difficulty !== selDiff) return false;
        return true;
    });

    if (list.length === 0) {
        mount.innerHTML = `<div class="lesson-empty-pdfs" style="grid-column:1/-1;"><i class="fa-solid fa-medal" style="font-size:1.8rem; margin-bottom:8px; opacity:0.5;" aria-hidden="true"></i><p>No Olympiad problem sets uploaded yet. Check back soon!</p></div>`;
        return;
    }

    mount.innerHTML = list.map(o => {
        const safeId = escapeHtml(o.id);
        const safeTitle = escapeHtml(o.title || 'Olympiad Problem Set');
        const jsTitle = safeTitle.replace(/'/g, "\\'");
        const planLbl = typeof formatPlanLabel === 'function' ? formatPlanLabel(o.minPlan || 'free') : (o.minPlan || 'Free');
        return `
            <article class="others-pdf-card ${o.restricted ? 'is-restricted-item' : ''}">
                <div class="others-card-meta">
                    <span class="others-pill">${escapeHtml(o.topic || 'Mathematics')}</span>
                    <span class="others-pill diff">${escapeHtml(o.difficulty || 'Medium')}</span>
                    <span class="others-pill plan">${escapeHtml(planLbl)}</span>
                </div>
                <h3 class="others-card-title">${safeTitle}</h3>
                ${o.description ? `<p class="others-card-desc">${escapeHtml(o.description)}</p>` : ''}
                <div class="others-card-foot">
                    <button type="button" class="btn btn-primary" onclick="openOthersPdf('olympiad', '${safeId}', '${jsTitle}')" style="width:100%; justify-content:center; padding:9px 14px; font-size:0.84rem;">
                        <i class="fa-solid ${o.restricted ? 'fa-lock' : 'fa-file-pdf'}" aria-hidden="true"></i>
                        ${o.restricted ? `Unlock with ${escapeHtml(planLbl)}` : 'Open Protected PDF'}
                    </button>
                </div>
            </article>
        `;
    }).join('');
}

function renderQuestionBankView() {
    const mount = document.getElementById('questionBankGridMount');
    if (!mount) return;
    const all = Array.isArray(ACADEMY_STATE.questionBank) ? ACADEMY_STATE.questionBank : [];
    const classSel = document.getElementById('qbankClassFilter');
    const yearSel = document.getElementById('qbankYearFilter');

    if (yearSel) {
        const cur = yearSel.value || 'all';
        const years = Array.from(new Set(all.map(q => q.year).filter(Boolean))).sort().reverse();
        yearSel.innerHTML = `<option value="all">All Years</option>` + years.map(y => `<option value="${escapeHtml(y)}" ${y === cur ? 'selected' : ''}>${escapeHtml(y)}</option>`).join('');
    }
    const selClass = classSel?.value || 'all';
    const selYear = yearSel?.value || 'all';

    const list = all.filter(q => {
        if (selClass !== 'all' && q.classKey !== selClass && q.classKey !== 'all') return false;
        if (selYear !== 'all' && q.year !== selYear) return false;
        return true;
    });

    if (list.length === 0) {
        mount.innerHTML = `<div class="lesson-empty-pdfs" style="grid-column:1/-1;"><i class="fa-solid fa-file-lines" style="font-size:1.8rem; margin-bottom:8px; opacity:0.5;" aria-hidden="true"></i><p>No Question Bank papers match this filter yet.</p></div>`;
        return;
    }

    const clsLabels = { 'class-12': 'Class 12', 'class-11': 'Class 11', 'class-10': 'Class 10', 'after-12': 'IOE', all: 'All Classes' };
    mount.innerHTML = list.map(q => {
        const safeId = escapeHtml(q.id);
        const safeTitle = escapeHtml(q.title || 'Model Question Paper');
        const jsTitle = safeTitle.replace(/'/g, "\\'");
        const planLbl = typeof formatPlanLabel === 'function' ? formatPlanLabel(q.minPlan || 'free') : (q.minPlan || 'Free');
        return `
            <article class="others-pdf-card ${q.restricted ? 'is-restricted-item' : ''}">
                <div class="others-card-meta">
                    <span class="others-pill">${escapeHtml(clsLabels[q.classKey] || q.classKey || 'Class 12')}</span>
                    <span class="others-pill diff">${escapeHtml(q.year || '2082')}</span>
                    <span class="others-pill plan">${escapeHtml(q.examType || 'NEB Board Paper')}</span>
                </div>
                <h3 class="others-card-title">${safeTitle}</h3>
                ${q.description ? `<p class="others-card-desc">${escapeHtml(q.description)}</p>` : ''}
                <div class="others-card-foot">
                    <button type="button" class="btn btn-primary" onclick="openOthersPdf('question-bank', '${safeId}', '${jsTitle}')" style="width:100%; justify-content:center; padding:9px 14px; font-size:0.84rem;">
                        <i class="fa-solid ${q.restricted ? 'fa-lock' : 'fa-file-pdf'}" aria-hidden="true"></i>
                        ${q.restricted ? `Unlock with ${escapeHtml(planLbl)}` : 'Open Protected PDF'}
                    </button>
                </div>
            </article>
        `;
    }).join('');
}
