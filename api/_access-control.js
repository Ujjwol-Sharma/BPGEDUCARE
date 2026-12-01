/**
 * BPG Academy — Shared Backend Access Control, Gmail Uniqueness & Plans Engine (api/access-control.js)
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { queueDurableWrite, saveLivePresenceEntry } = require('./_durable-storage');

const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'academy-state.json');
const LEGACY_CMS_PATH = path.join(ROOT_DIR, 'bpg-cms-data.json');
const TMP_DB_PATH = path.join(os.tmpdir(), 'bpg-academy-state.json');
const ROSTER_PATH = path.join(DATA_DIR, 'student-roster.json');
const TMP_ROSTER_PATH = path.join(os.tmpdir(), 'bpg-student-roster.json');

const MASTER_PASSKEY = process.env.ADMIN_PASSKEY || 'k9x4m7p2q8z';
const SUPER_ADMIN_PASSKEY = process.env.SUPER_ADMIN_PASSKEY || 'BPG-SUPER-9866-ROOT';
const OTP_SECRET = process.env.OTP_SECRET || 'bpg-maths-academy-hmac-secret-2026';
const TERMS_CURRENT_VERSION = '2026-11-27';

const PLAN_RANK = {
    free: 0,
    note: 1,
    gold: 2,
    diamond: 3
};

const DEFAULT_SECTION_LOCKS = {
    'class-10': { locked: false, reason: '' },
    'class-11': { locked: false, reason: '' },
    'class-12': { locked: false, reason: '' },
    'after-12': { locked: false, reason: '' }
};

const DEFAULT_PLANS_CONFIG = {
    free: {
        id: 'free',
        name: 'Free',
        price: 'Rs. 0',
        period: 'Forever free',
        description: 'Access admin-selected sample lessons, notes, and PDFs across open sections.'
    },
    note: {
        id: 'note',
        name: 'Note',
        price: 'Rs. 500',
        period: 'Until Final Exam',
        description: 'Notes & Sub-Topic PDFs ONLY (Concept, Key Points, Practice Questions for your Class 10, Class 11, or Class 12). Mock Tests, Live Zoom Classes, and IOE are not included.'
    },
    gold: {
        id: 'gold',
        name: 'Padandas',
        price: 'Rs. 1,999',
        period: 'Until Final Exam',
        description: 'Full Class 10, Class 11, or Class 12 Notes, Sub-Topic PDFs, Mock Tests, and Live Zoom Classes. (IOE Entrance Prep not included.)'
    },
    diamond: {
        id: 'diamond',
        name: 'Topper',
        price: 'Rs. 2,999',
        period: 'Until Final Exam',
        description: 'Everything in Padandas PLUS full IOE (Entrance Prep) access, all mock tests, live classes, and PDFs included.'
    }
};

const DEFAULT_ZOOM_CLASSES = [
    {
        id: 'zc-c12-calc-1',
        title: 'Sunday Concept Diagnostic & Live Q&A',
        classKey: 'class-12',
        subject: 'Mathematics',
        teacher: 'Bishnu Prasad Gautam (BPG Sir)',
        date: '2026-11-29',
        startTime: '06:30',
        durationMinutes: 75,
        zoomUrl: 'https://zoom.us/j/98410238899?pwd=BPG2026',
        instructions: 'Bring your Class 12 notebook and Casio FX-991 calculator. Focus on Calculus first principles and live Q&A.',
        status: 'scheduled',
        minPlan: 'free',
        adminAssignedPlan: true
    },
    {
        id: 'zc-c12-vec-2',
        title: 'Grade XII Calculus & 3D Vectors Distinction Clinic',
        classKey: 'class-12',
        subject: 'Mathematics',
        teacher: 'Bishnu Prasad Gautam (BPG Sir)',
        date: '2026-12-05',
        startTime: '19:00',
        durationMinutes: 90,
        zoomUrl: 'https://zoom.us/j/98410238899?pwd=BPG2026',
        instructions: 'We will walk through NEB 5-mark board problems on definite integrals and 3D planes.',
        status: 'scheduled',
        minPlan: 'gold',
        adminAssignedPlan: true
    },
    {
        id: 'zc-c11-found-1',
        title: 'Grade XI Limits & First-Principle Derivatives Workshop',
        classKey: 'class-11',
        subject: 'Mathematics',
        teacher: 'Bishnu Prasad Gautam (BPG Sir)',
        date: '2026-11-29',
        startTime: '08:00',
        durationMinutes: 75,
        zoomUrl: 'https://zoom.us/j/98410238899?pwd=BPG2026',
        instructions: 'Review trigonometric limits before joining.',
        status: 'scheduled',
        minPlan: 'free',
        adminAssignedPlan: true
    }
];

const DEFAULT_TEAM_MEMBERS = [
    {
        id: 'team-founder',
        slot: 'founder',
        initial: 'B',
        name: 'Bishnu Prasad Gautam',
        role: 'Founder',
        photoUrl: './images/bpg_sir.jpg',
        bio: ''
    },
    {
        id: 'team-ceo',
        slot: 'ceo',
        initial: 'P',
        name: 'Paribesh Thapa',
        role: '',
        photoUrl: '',
        bio: ''
    },
    {
        id: 'team-cco',
        slot: 'cco',
        initial: 'U',
        name: 'Ujjwol Sharma',
        role: '',
        photoUrl: '',
        bio: ''
    },
    {
        id: 'team-cto',
        slot: 'member',
        initial: 'U',
        name: 'Utsav Sharma',
        role: '',
        photoUrl: '',
        bio: ''
    },
    {
        id: 'team-dipson',
        slot: 'member',
        initial: 'D',
        name: 'Dipson Paudel',
        role: '',
        photoUrl: '',
        bio: ''
    }
];

const DEFAULT_HOMEPAGE_CONTENT = {
    heroPillText: 'Pokhara, Nepal · SEE, NEB & IOE Mathematics',
    heroTitleMain: 'Understand Mathematics.',
    heroTitleMuted: 'Master every concept.',
    heroDescription: 'Structured, concept-first mathematics portals for Class 10, Class 11, Class 12, and IOE Entrance — mentored by Bishnu Prasad Gautam (BPG Sir).',
    heroPrimaryBtnLabel: 'Get Started',
    heroSecondaryBtnLabel: 'Ask BPG AI',
    heroSecondaryBtnLink: '#ai',
    heroPortraitUrl: 'images/bpg_sir.jpg',
    heroFacultyName: 'Bishnu Prasad Gautam',
    heroFacultyRole: 'Founder & Lead Faculty · BPG Sir',
    heroFacultyTag: 'TU M.Sc.',
    bannerEnabled: false,
    bannerText: 'Admissions open for Class 10, Class 11, Class 12 & IOE Mathematics batches.',
    bannerLinkLabel: 'View Plans',
    bannerLinkUrl: '#plans',
    featuresEyebrow: 'Explore BPG EDUCARE',
    featuresHeading: 'Everything you need in one place',
    featureCards: [
        { id: 'lessons', label: 'Lessons', sub: 'Open subjects, chapters, and lesson PDFs', link: '#lessons' },
        { id: 'mocktests', label: 'Mock Tests', sub: 'Timed MCQ practice tests and instant scoring', link: '#mocktests' },
        { id: 'syllabus', label: 'Syllabus Grid', sub: 'Units, teaching hours, and marks weightage', link: '#syllabus' },
        { id: 'calendar', label: 'Live Class Calendar', sub: 'Scheduled Zoom classes and timings', link: '#calendar' },
        { id: 'plans', label: 'Plans', sub: 'Compare Padandas and Topper access', link: '#plans' }
    ],
    notificationsEyebrow: 'Updates & Alerts',
    notificationsHeading: 'Notifications',
    teamEyebrow: 'Leadership',
    teamHeading: 'Our Team',
    footerText: '© 2026 BPG EDUCARE · Pokhara, Nepal'
};

const DEFAULT_MAINTENANCE_MODE = {
    enabled: false,
    title: 'Scheduled Maintenance',
    message: 'BPG EDUCARE is currently undergoing scheduled maintenance. Student portals, lessons, mock tests, the calculator, and checkout are temporarily locked while we update the platform.',
    updatedAt: ''
};

const DEFAULT_SITE_SETTINGS = {
    whatsappNumber: '9779866064252',
    esewaQrUrl: 'images/payment_qr_esewa.jpg',
    bankQrUrl: 'images/payment_qr_bank.jpg',
    bankName: 'Prime Commercial Bank Ltd. (Fonepay)',
    esewaMerchantName: 'BPG EDUCARE',
    googleClientId: process.env.GOOGLE_CLIENT_ID || '',
    singleDeviceSession: true,
    minAuthVersion: 2,
    promoCodes: []
};

const DEFAULT_POSTS = [];
const DEFAULT_ADMIN_USERS = [];

const DEFAULT_NOTIFICATIONS = [];

const DEFAULT_CHATBOT_FAQS = [
    {
        id: 'faq-google-signin',
        question: 'How does Google sign-in and account linking work?',
        keywords: ['google', 'sign in', 'login', 'gmail', 'link', 'account', 'oauth', 'continue with google'],
        answer: 'Click **Sign In** or **Get Started**, then choose **Continue with Google**. Each Gmail address maps to one BPG EDUCARE account. If you already registered with that Gmail, signing in with Google securely links to your existing profile, class access, and plan without creating a duplicate account.',
        links: [{ label: 'Open Sign In', action: "openAuthModal('signin')" }],
        published: true
    },
    {
        id: 'faq-enrollment',
        question: 'How does class enrollment and the one-class rule work?',
        keywords: ['enroll', 'enrollment', 'one class', 'active class', 'register', 'join class', 'single class'],
        answer: 'Each student account has **one active class at a time** (Class 10, Class 11, Class 12, or Entrance Prep). When you sign up, you choose your primary class. Once signed in, the homepage button changes to **Continue to Class** so you can jump straight back into your active workspace.',
        links: [{ label: 'Continue to Class', action: 'handleContinueToClass()' }],
        published: true
    },
    {
        id: 'faq-class-switch',
        question: 'How do I switch or change my active class?',
        keywords: ['switch class', 'change class', 'transfer', 'move class', 'different class', 'leave class'],
        answer: 'Because each account holds one active class at a time, switching classes requires submitting a **Class Switch Request**. Select the new class you want to join, review the confirmation notice explaining that leaving ends access to your current class, and submit the request. An admin will review and approve it.',
        links: [{ label: 'View Classes', action: 'openClassSelectionView()' }],
        published: true
    },
    {
        id: 'faq-request-status',
        question: 'How can I check my class switch request status?',
        keywords: ['request status', 'switch status', 'pending', 'approved', 'rejected', 'approval'],
        answer: 'Open your account menu in the top-right header or click a different class to view your **Class Switch Request** status (`Pending`, `Approved`, or `Rejected`) along with any admin note. Access to the new class is granted automatically once an admin approves your request.',
        links: [{ label: 'Check Class Status', action: 'openClassSelectionView()' }],
        published: true
    },
    {
        id: 'faq-lessons',
        question: 'Where do I find lessons and chapter videos?',
        keywords: ['lesson', 'lessons', 'chapter', 'chapters', 'video', 'videos', 'subjects', 'study'],
        answer: 'Sign in and open **Lessons** from the homepage or your class workspace. Lessons are organized by subject in syllabus order and include chapter PDFs and lesson videos.',
        links: [{ label: 'Open Lessons', action: 'openMyLessonsView()' }],
        published: true
    },
    {
        id: 'faq-notes-pdfs',
        question: 'How do I view and download notes and PDFs?',
        keywords: ['note', 'notes', 'pdf', 'pdfs', 'download', 'formula sheet', 'cheat sheet'],
        answer: 'Inside your class **Lessons / Notes** tab, click any chapter to view its attached PDFs with cover previews. Free items open immediately; Gold and Diamond items show their required plan tier. You can preview PDFs inline or download them.',
        links: [{ label: 'Open Notes & PDFs', action: 'openMyLessonsView()' }],
        published: true
    },
    {
        id: 'faq-mock-tests',
        question: 'How do Mock Tests work?',
        keywords: ['mock test', 'mock tests', 'mcq', 'exam', 'quiz', 'timer', 'score', 'test'],
        answer: 'Open **Mock Tests** from the homepage or your class workspace to take timed MCQ tests. Your remaining time and answers are saved on the server so refreshing the page will not lose progress, and you get instant scoring and answer review upon submission.',
        links: [{ label: 'Open Mock Tests', action: 'openMyMockTestsView()' }],
        published: true
    },
    {
        id: 'faq-syllabus-grid',
        question: 'Where is the NEB Syllabus Grid and marks weightage?',
        keywords: ['syllabus', 'grid', 'weightage', 'marks', 'hours', 'specification', 'blueprint'],
        answer: 'Click **Syllabus Grid** on the homepage or inside your class workspace to see the official NEB/CDC/IOE unit breakdown, teaching hours, marks weightage, and question pattern.',
        links: [{ label: 'Open Syllabus Grid', action: 'openMySyllabusView()' }],
        published: true
    },
    {
        id: 'faq-live-classes',
        question: 'How do I join Live Zoom Classes?',
        keywords: ['live class', 'zoom', 'schedule', 'timing', 'npt', 'calendar', 'meeting'],
        answer: 'Open **Live Class Calendar** to view upcoming Zoom sessions in Nepal Time (NPT). Signed-in students in the matching class and plan tier see the direct **Join Zoom** button when a session is scheduled.',
        links: [{ label: 'Open Live Class Calendar', action: 'openLiveClassCalendarEntry()' }],
        published: true
    },
    {
        id: 'faq-notifications',
        question: 'Where can I see announcements and class notifications?',
        keywords: ['notification', 'notifications', 'announcement', 'news', 'alert', 'updates'],
        answer: 'Check the **Notifications** section on the homepage for the newest published sitewide news and announcements. When signed in, you will also see alerts published specifically for your active class.',
        links: [{ label: 'View Notifications', action: "scrollToSection('homeNotificationsSection')" }],
        published: true
    },
    {
        id: 'faq-plans',
        question: 'What is the difference between Free, Gold, and Diamond plans?',
        keywords: ['plan', 'plans', 'free', 'gold', 'diamond', 'pricing', 'price', 'upgrade', 'membership'],
        answer: 'New accounts start on **Free** (sample lessons, PDFs, and open live sessions). **Gold** unlocks Gold-tier lessons, notes, mock tests, and live classes. **Diamond** unlocks all content across every open section. Click **Plans** to compare prices and features.',
        links: [{ label: 'Compare Plans', action: "openPlanComparisonModal('', '')" }],
        published: true
    },
    {
        id: 'faq-esewa',
        question: 'How do I pay with eSewa?',
        keywords: ['esewa', 'qr', 'pay', 'payment', 'checkout', 'buy', 'remarks'],
        answer: 'Sign in, open **Plans**, and tap **Buy** on Gold or Diamond to open Checkout. Scan the eSewa QR using your eSewa app and include your **Name, Class, Username, and Gmail** in the payment remarks (use the **Copy Payment Remarks** button for convenience).',
        links: [{ label: 'View Plans & Buy', action: "openPlanComparisonModal('gold', '')" }],
        published: true
    },
    {
        id: 'faq-whatsapp-confirm',
        question: 'How does WhatsApp confirmation work after paying?',
        keywords: ['whatsapp', 'confirm', 'confirmation', 'pending', 'verify', 'activation', 'transaction'],
        answer: 'After scanning the static eSewa QR, click **I’ve Paid — Continue to WhatsApp** in Checkout. This records your purchase as **pending** for admin review and opens WhatsApp with your prefilled confirmation details so you can tap Send. Your plan activates once the admin verifies your payment.',
        links: [{ label: 'Open Plans', action: "openPlanComparisonModal('gold', '')" }],
        published: true
    },
    {
        id: 'faq-calculator',
        question: 'How do I use the Scientific Calculator?',
        keywords: ['calculator', 'calc', 'scientific', 'deg', 'rad', 'history', 'trig', 'log'],
        answer: 'Click the **Calculator** icon in the bottom-right dock. It supports **Basic** and **Scientific** modes (percentages, parentheses, powers, roots, `log`, `ln`, `sin`, `cos`, `tan`, `π`), a **DEG/RAD** toggle, calculation history with result reuse, and full desktop keyboard input.',
        links: [{ label: 'Open Calculator', action: 'toggleMiniCalculator()' }],
        published: true
    },
    {
        id: 'faq-maintenance',
        question: 'What happens during Maintenance Mode?',
        keywords: ['maintenance', 'locked', 'unavailable', 'down', 'notice'],
        answer: 'During scheduled maintenance, the public homepage stays visible with a maintenance notice, while student dashboards, lessons, mock tests, the calculator, and checkout are temporarily locked until maintenance is turned off by an admin.',
        links: [],
        published: true
    },
    {
        id: 'faq-support',
        question: 'How do I contact support or BPG Sir?',
        keywords: ['support', 'contact', 'help', 'bpg sir', 'bishnu', 'pokhara', 'phone'],
        answer: 'You can reach **Bishnu Prasad Gautam (BPG Sir)** directly via the WhatsApp button on the website, or visit BPG EDUCARE in Pokhara, Nepal.',
        links: [{ label: 'Contact on WhatsApp', action: 'openConfiguredWhatsappSupport()' }],
        published: true
    }
];

/* --------------------------------------------------------------------------
   1. GMAIL CANONICALIZATION & UNIQUENESS HELPERS
   -------------------------------------------------------------------------- */
function normalizeUsername(raw) {
    return String(raw || '').trim().toLowerCase().replace(/^@+/, '').replace(/[^a-z0-9._-]/g, '');
}

function isValidUsernameFormat(raw) {
    const clean = normalizeUsername(raw);
    return clean.length >= 3 && clean.length <= 30 && /^[a-z0-9_][a-z0-9._-]*$/.test(clean);
}

function isGmailAddress(email) {
    const cleaned = String(email || '').trim().toLowerCase();
    return isValidEmailFormat(cleaned) && (cleaned.endsWith('@gmail.com') || cleaned.endsWith('@googlemail.com'));
}

function findAccountByUsername(username) {
    const clean = normalizeUsername(username);
    if (!clean) return null;
    const roster = readRoster();
    return roster.accounts.find(a => normalizeUsername(a.username) === clean) || null;
}

function canonicalizeEmail(rawEmail) {
    const cleaned = String(rawEmail || '').trim().toLowerCase();
    const atIdx = cleaned.indexOf('@');
    if (atIdx <= 0) return cleaned;

    let local = cleaned.slice(0, atIdx);
    let domain = cleaned.slice(atIdx + 1);

    if (domain === 'googlemail.com' || domain === 'gmail.com') {
        domain = 'gmail.com';
        const plusIdx = local.indexOf('+');
        if (plusIdx !== -1) {
            local = local.slice(0, plusIdx);
        }
        local = local.replace(/\./g, '');
    }

    return `${local}@${domain}`;
}

function isValidEmailFormat(email) {
    const cleaned = String(email || '').trim().toLowerCase();
    if (!cleaned || cleaned.length > 254) return false;
    return /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(cleaned);
}

const DISPOSABLE_EMAIL_DOMAINS = new Set([
    'mailinator.com', 'tempmail.com', 'temp-mail.org', 'temp-mail.io',
    'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org', 'sharklasers.com',
    '10minutemail.com', '10minutemail.net', 'yopmail.com', 'yopmail.fr',
    'throwaway.email', 'throwawaymail.com', 'fakeinbox.com', 'trashmail.com',
    'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc',
    'mintemail.com', 'mytemp.email', 'mohmal.com', 'mailnesia.com',
    'emailondeck.com', 'burnermail.io', 'inboxbear.com', 'spambog.com',
    'example.com', 'example.org', 'example.net', 'test.com', 'invalid.com', 'localhost'
]);

function isDisposableOrFakeEmail(email) {
    const cleaned = String(email || '').trim().toLowerCase();
    const atIdx = cleaned.indexOf('@');
    if (atIdx <= 0) return true;
    const domain = cleaned.slice(atIdx + 1);
    if (!domain || !domain.includes('.')) return true;
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
    for (const d of DISPOSABLE_EMAIL_DOMAINS) {
        if (domain.endsWith('.' + d)) return true;
    }
    return false;
}

function hashPassword(password) {
    const raw = String(password || '');
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(raw, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifySinglePasswordCandidate(candidate, stored) {
    if (!candidate || !stored) return false;
    if (stored.startsWith('scrypt$')) {
        const parts = stored.split('$');
        if (parts.length !== 3) return false;
        const [, salt, expectedHex] = parts;
        try {
            const derived = crypto.scryptSync(candidate, salt, 64);
            const expected = Buffer.from(expectedHex, 'hex');
            return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
        } catch (e) {
            return false;
        }
    }
    const a = Buffer.from(candidate, 'utf8');
    const b = Buffer.from(stored, 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function verifyPassword(password, storedPasskey) {
    const raw = String(password || '');
    const stored = String(storedPasskey || '');
    if (!raw || !stored) return false;
    if (verifySinglePasswordCandidate(raw, stored)) return true;
    // Backward compatibility for returning accounts whose passwords were saved trimmed or entered with autofill spaces
    const trimmed = raw.trim();
    if (trimmed && trimmed !== raw && verifySinglePasswordCandidate(trimmed, stored)) return true;
    return false;
}

const OTP_STORE_FILE = path.join(os.tmpdir(), 'bpg-otp-store-v2.json');

function loadOtpStoreMap() {
    if (!global.__BPG_OTP_STORE__) {
        global.__BPG_OTP_STORE__ = new Map();
        try {
            if (fs.existsSync(OTP_STORE_FILE)) {
                const parsed = JSON.parse(fs.readFileSync(OTP_STORE_FILE, 'utf8'));
                if (parsed && typeof parsed === 'object') {
                    const now = Date.now();
                    for (const [k, v] of Object.entries(parsed)) {
                        if (v && (!v.expiresAt || v.expiresAt > now - 60 * 60 * 1000)) {
                            global.__BPG_OTP_STORE__.set(k, v);
                        }
                    }
                }
            }
        } catch (e) {}
    }
    return global.__BPG_OTP_STORE__;
}

function persistOtpStoreMap() {
    try {
        const map = loadOtpStoreMap();
        const obj = {};
        const now = Date.now();
        for (const [k, v] of map.entries()) {
            if (v && (!v.expiresAt || v.expiresAt > now - 60 * 60 * 1000)) {
                obj[k] = v;
            }
        }
        fs.writeFileSync(OTP_STORE_FILE, JSON.stringify(obj), 'utf8');
    } catch (e) {}
}

function getOtpStoreEntry(key) {
    return loadOtpStoreMap().get(key) || null;
}

function setOtpStoreEntry(key, value) {
    loadOtpStoreMap().set(key, value);
    persistOtpStoreMap();
}

function deleteOtpStoreEntry(key) {
    loadOtpStoreMap().delete(key);
    persistOtpStoreMap();
}

function getClientIp(req) {
    const fwd = req?.headers?.['x-forwarded-for'];
    if (fwd) return String(fwd).split(',')[0].trim();
    return String(req?.socket?.remoteAddress || 'unknown');
}

function checkRateLimit(bucketKey, maxHits, windowMs) {
    const map = loadOtpStoreMap();
    const key = `rl:${bucketKey}`;
    const now = Date.now();
    let entry = map.get(key);
    if (!entry || now > entry.resetAt) {
        entry = { count: 0, resetAt: now + windowMs, expiresAt: now + windowMs };
    }
    entry.count += 1;
    map.set(key, entry);
    persistOtpStoreMap();
    if (entry.count > maxHits) {
        return {
            allowed: false,
            retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000))
        };
    }
    return { allowed: true, remaining: Math.max(0, maxHits - entry.count) };
}

function normalizePlan(plan) {
    const p = String(plan || 'free').trim().toLowerCase();
    if (p === 'diamond' || p === 'topper') return 'diamond';
    if (p === 'gold' || p === 'padandas') return 'gold';
    if (p === 'note' || p === 'notes' || p === 'notes-only' || p === 'rs500') return 'note';
    return 'free';
}

function gradeToClassKey(grade) {
    if (!grade) return 'class-12';
    const g = String(grade).toLowerCase().trim();
    if (g === 'class-10' || g === 'c10' || g.includes('10') || g === 'see') return 'class-10';
    if (g === 'class-11' || g === 'c11' || g.includes('11')) return 'class-11';
    if (g === 'after-12' || g === 'entrance' || g.includes('entrance') || g.includes('after') || g.includes('ioe') || g.includes('cee')) return 'after-12';
    if (g === 'class-12' || g === 'c12' || g.includes('12')) return 'class-12';
    return 'class-12';
}

function normalizeGradeName(grade) {
    const key = gradeToClassKey(grade);
    if (key === 'class-10') return 'Class 10';
    if (key === 'class-11') return 'Class 11';
    if (key === 'after-12') return 'IOE';
    return 'Class 12';
}

function isSuperAdminPasskeyValid(passkey) {
    return Boolean(passkey && String(passkey).trim() === SUPER_ADMIN_PASSKEY);
}

function isAdminPasskeyValid(passkey) {
    const clean = String(passkey || '').trim();
    if (!clean) return false;
    if (clean === MASTER_PASSKEY || clean === SUPER_ADMIN_PASSKEY) return true;
    try {
        const st = readAcademyState();
        const admins = Array.isArray(st?.adminUsers) ? st.adminUsers : [];
        return admins.some(a => a && a.active !== false && a.passkeyHash && verifyPassword(clean, a.passkeyHash));
    } catch (e) {
        return false;
    }
}

function resolveAdminRole(req, body = null) {
    const superHdr = String(req?.headers?.['x-super-admin-key'] || body?.superAdminKey || '').trim();
    const adminHdr = String(req?.headers?.['x-admin-passkey'] || body?.adminPasskey || '').trim();
    if (isSuperAdminPasskeyValid(superHdr) || isSuperAdminPasskeyValid(adminHdr)) {
        return { isAdmin: true, isSuperAdmin: true, role: 'super_admin', name: 'Super Admin', permissions: ['*'] };
    }
    if (adminHdr === MASTER_PASSKEY) {
        return { isAdmin: true, isSuperAdmin: false, role: 'admin', name: 'Master Admin', permissions: ['users', 'payments', 'content', 'posts', 'mocktests', 'zoom', 'notifications', 'homepage', 'team', 'faqs', 'settings'] };
    }
    if (adminHdr) {
        try {
            const st = readAcademyState();
            const admins = Array.isArray(st?.adminUsers) ? st.adminUsers : [];
            const matched = admins.find(a => a && a.active !== false && a.passkeyHash && verifyPassword(adminHdr, a.passkeyHash));
            if (matched) {
                return {
                    isAdmin: true,
                    isSuperAdmin: matched.role === 'super_admin',
                    role: matched.role === 'super_admin' ? 'super_admin' : 'admin',
                    adminId: matched.id,
                    name: matched.name || 'Admin',
                    email: matched.email || '',
                    permissions: Array.isArray(matched.permissions) ? matched.permissions : ['users', 'payments', 'content', 'posts']
                };
            }
        } catch (e) {}
    }
    return { isAdmin: false, isSuperAdmin: false, role: 'guest', name: '', permissions: [] };
}

function isItemPublishedNow(item, nowMs = Date.now()) {
    if (!item || typeof item !== 'object') return false;
    if (item.published === false && !item.publishStatus) return false;
    const st = String(item.publishStatus || (item.published === false ? 'draft' : 'published')).toLowerCase().trim();
    if (st === 'draft' || st === 'cancelled') return false;
    if (st === 'scheduled') {
        const atMs = Date.parse(String(item.publishAt || item.scheduledReleaseAt || ''));
        if (!Number.isFinite(atMs)) return false;
        return nowMs >= atMs;
    }
    // Even if publishStatus === 'published', honor a future publishAt if set
    if (item.publishAt) {
        const atMs = Date.parse(String(item.publishAt));
        if (Number.isFinite(atMs) && atMs > nowMs && st === 'scheduled') return false;
    }
    return true;
}

function recordStudentActivity(user, req, currentSection = '', activityType = 'view', meta = {}) {
    if (!user || (!user.userId && !user.email)) return;
    try {
        const roster = readRoster();
        const canonical = canonicalizeEmail(user.email || '');
        const acc = (roster.accounts || []).find(a => (user.userId && a.userId === user.userId) || (canonical && a.canonicalEmail === canonical));
        if (!acc) return;
        const nowMs = Date.now();
        const nowIso = new Date(nowMs).toISOString();
        const ip = getClientIp(req);
        const device = String(meta?.deviceInfo || '').trim() || parseUserAgentDeviceInfo(req);
        const prevTs = Date.parse(acc.lastActiveAt || '') || 0;
        const cleanView = String(meta?.currentView || '').trim().slice(0, 100);
        const cleanDetail = String(meta?.currentDetail || '').trim().slice(0, 140);
        const combined = cleanView && cleanDetail
            ? `${cleanView} · ${cleanDetail}`
            : (String(currentSection || '').trim() || cleanView || cleanDetail);
        const cleanSection = combined.slice(0, 200);
        const hasTabFlag = meta && typeof meta.isActiveTab === 'boolean';
        const nextIsActiveTab = hasTabFlag ? meta.isActiveTab : true;

        const sectionChanged = Boolean(cleanSection && cleanSection !== acc.currentSection);
        const tabChanged = hasTabFlag && acc.isActiveTab !== nextIsActiveTab;
        const isImportantEvent = activityType && !['heartbeat', 'view'].includes(String(activityType));
        const stale = (nowMs - prevTs) > 15 * 1000;
        if (!sectionChanged && !tabChanged && !isImportantEvent && !stale && acc.ipAddress === ip) return;

        // Track continuous online session start (reset if user was idle > 2 min)
        if (!acc.onlineSinceAt || !prevTs || (nowMs - prevTs) > 2 * 60 * 1000) {
            acc.onlineSinceAt = nowIso;
        }
        acc.lastActiveAt = nowIso;
        acc.isActiveTab = nextIsActiveTab;
        if (cleanView) acc.currentView = cleanView;
        if (cleanDetail || cleanView) acc.currentDetail = cleanDetail;
        if (cleanSection) acc.currentSection = cleanSection;
        if (device && device !== 'Unknown Device') acc.deviceInfo = device;
        if (ip && ip !== 'unknown') acc.ipAddress = ip;

        if (!Array.isArray(acc.activityLog)) acc.activityLog = [];
        if (sectionChanged || isImportantEvent) {
            const top = acc.activityLog[0];
            const isDupRecent = top && top.section === (cleanSection || acc.currentSection) && (nowMs - (Date.parse(top.at || '') || 0)) < 15000;
            if (!isDupRecent && (cleanSection || acc.currentSection)) {
                acc.activityLog.unshift({
                    at: nowIso,
                    type: String(activityType || 'view'),
                    view: cleanView || acc.currentView || '',
                    detail: cleanDetail || acc.currentDetail || '',
                    section: cleanSection || acc.currentSection || 'Active',
                    device: acc.deviceInfo || device,
                    ip: acc.ipAddress || ip
                });
                if (acc.activityLog.length > 60) acc.activityLog = acc.activityLog.slice(0, 60);
            }
        }
        // IMPORTANT: Update in-memory roster + isolated live-presence.json (NEVER call writeRoster() on heartbeats or GETs,
        // so background heartbeats NEVER trigger Git commits on student-roster.json or cause concurrent write conflicts!)
        const isPost = String(req?.method || '').toUpperCase() === 'POST';
        saveLivePresenceEntry(acc.userId, {
            lastActiveAt: acc.lastActiveAt,
            onlineSinceAt: acc.onlineSinceAt,
            currentView: acc.currentView || '',
            currentDetail: acc.currentDetail || '',
            currentSection: acc.currentSection || '',
            isActiveTab: acc.isActiveTab !== false,
            deviceInfo: acc.deviceInfo || '',
            ipAddress: acc.ipAddress || '',
            activityLog: Array.isArray(acc.activityLog) ? acc.activityLog.slice(0, 25) : []
        }, { persistToCloud: isPost });
    } catch (e) {}
}

/* --------------------------------------------------------------------------
   2. SESSION TOKEN SIGNING, HTTP-ONLY COOKIES & DEVICE TRACKING
   -------------------------------------------------------------------------- */
const SESSION_COOKIE_NAME = 'bpg_session';

function parseCookieHeader(req) {
    const out = {};
    const raw = String(req?.headers?.cookie || '');
    if (!raw) return out;
    raw.split(';').forEach(part => {
        const idx = part.indexOf('=');
        if (idx <= 0) return;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        try { out[k] = decodeURIComponent(v); } catch (e) { out[k] = v; }
    });
    return out;
}

function isSecureRequest(req) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
    if (proto === 'https') return true;
    const host = String(req?.headers?.host || '').toLowerCase();
    return Boolean(host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1'));
}

function buildSessionCookieHeader(token, keepSignedIn = true, req = null) {
    const parts = [
        `${SESSION_COOKIE_NAME}=${encodeURIComponent(String(token || ''))}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax'
    ];
    if (keepSignedIn) {
        parts.push(`Max-Age=${30 * 24 * 60 * 60}`);
    }
    if (isSecureRequest(req)) {
        parts.push('Secure');
    }
    return parts.join('; ');
}

function buildClearSessionCookieHeader(req = null) {
    const parts = [
        `${SESSION_COOKIE_NAME}=`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        'Max-Age=0'
    ];
    if (isSecureRequest(req)) {
        parts.push('Secure');
    }
    return parts.join('; ');
}

function parseUserAgentDeviceInfo(req) {
    const ua = String(req?.headers?.['user-agent'] || '').trim();
    if (!ua) return 'Unknown Device';
    let browser = 'Browser';
    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    let osName = 'Web';
    if (/Android/i.test(ua)) osName = 'Android';
    else if (/iPhone/i.test(ua)) osName = 'iPhone';
    else if (/iPad/i.test(ua)) osName = 'iPad';
    else if (/Macintosh|Mac OS X/i.test(ua)) osName = 'macOS';
    else if (/Windows/i.test(ua)) osName = 'Windows';
    else if (/Linux/i.test(ua)) osName = 'Linux';
    return `${browser} on ${osName}`;
}

function generateSessionId() {
    return 'sid_' + crypto.randomBytes(12).toString('hex');
}

function issueStudentSessionToken(user, options = {}) {
    const issuedAt = Date.now();
    const keepSignedIn = options.keepSignedIn !== false;
    const ttlMs = keepSignedIn ? (30 * 24 * 60 * 60 * 1000) : (24 * 60 * 60 * 1000);
    const expiresAt = issuedAt + ttlMs;
    const email = String(user.email || '').trim().toLowerCase();
    const canonicalEmail = canonicalizeEmail(email);
    const sid = String(options.sessionId || user.activeSessionId || '').trim();
    let currentAuthVer = 2;
    try {
        const st = readAcademyState();
        currentAuthVer = Math.max(1, Number(st?.siteSettings?.minAuthVersion) || 2);
    } catch (e) {}
    const payload = {
        userId: deriveStableUserId(canonicalEmail, user.userId),
        email,
        canonicalEmail,
        name: user.name || 'Student',
        grade: normalizeGradeName(user.grade || user.classKey),
        plan: normalizePlan(user.plan),
        keepSignedIn,
        sid,
        authVer: Number(options.authVer || currentAuthVer),
        otpVerified: Boolean(user.otpVerified),
        verified: true,
        issuedAt,
        expiresAt
    };
    const sig = crypto
        .createHmac('sha256', OTP_SECRET)
        .update(JSON.stringify(payload))
        .digest('hex');
    return Buffer.from(JSON.stringify({ ...payload, sig })).toString('base64url');
}

function verifyStudentSessionToken(token) {
    if (!token) return null;
    try {
        const decoded = JSON.parse(Buffer.from(String(token), 'base64url').toString('utf8'));
        if (!decoded || !decoded.email || !decoded.sig) return null;
        if (decoded.expiresAt && Date.now() > Number(decoded.expiresAt)) return null;
        const { sig, ...payload } = decoded;
        const expected = crypto
            .createHmac('sha256', OTP_SECRET)
            .update(JSON.stringify(payload))
            .digest('hex');
        const a = Buffer.from(String(sig), 'hex');
        const b = Buffer.from(expected, 'hex');
        if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
            return null;
        }
        return payload;
    } catch (e) {
        return null;
    }
}

/* --------------------------------------------------------------------------
   3. ROSTER STORAGE + STABLE USER ID + AUDIT LOG + DUPLICATE GMAIL DEDUPLICATION
   -------------------------------------------------------------------------- */
function deriveStableUserId(canonicalEmail, existingId = '') {
    if (existingId && String(existingId).startsWith('usr_')) {
        return String(existingId).trim();
    }
    const seed = String(canonicalEmail || 'student').trim().toLowerCase();
    return 'usr_' + crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12);
}

function appendAccountAuditEntry(account, { actor = 'System', action = 'UPDATE', details = '' } = {}) {
    if (!account || typeof account !== 'object') return;
    const nowIso = new Date().toISOString();
    account.updatedAt = nowIso;
    account.lastModifiedBy = String(actor || 'System');
    if (!Array.isArray(account.auditLog)) account.auditLog = [];
    account.auditLog.unshift({
        id: 'aud_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        timestamp: nowIso,
        actor: String(actor || 'System'),
        action: String(action || 'UPDATE'),
        details: String(details || '')
    });
    if (account.auditLog.length > 25) {
        account.auditLog = account.auditLog.slice(0, 25);
    }
}

function appendRosterAuditEntry(roster, { userId = '', email = '', actor = 'Admin', action = 'UPDATE', details = '' } = {}) {
    if (!roster || typeof roster !== 'object') return;
    if (!Array.isArray(roster.auditLog)) roster.auditLog = [];
    roster.auditLog.unshift({
        id: 'raud_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
        timestamp: new Date().toISOString(),
        userId: String(userId || ''),
        email: String(email || ''),
        actor: String(actor || 'Admin'),
        action: String(action || 'UPDATE'),
        details: String(details || '')
    });
    if (roster.auditLog.length > 100) {
        roster.auditLog = roster.auditLog.slice(0, 100);
    }
}

function normalizeAccountStatus(acc) {
    const raw = String(acc?.accountStatus || '').trim().toLowerCase();
    if (raw === 'suspended' || raw === 'disabled') return 'suspended';
    if (raw === 'pending_verification' || acc?.emailVerified === false) return 'pending_verification';
    return 'active';
}

function normalizePaymentStatusValue(status) {
    const s = String(status || '').trim().toLowerCase();
    if (s === 'paid' || s === 'verified' || s === 'complete' || s === 'completed') return 'paid';
    if (s === 'awaiting_confirmation' || s === 'awaiting' || s === 'delayed') return 'awaiting_confirmation';
    if (s === 'failed' || s === 'rejected' || s === 'canceled' || s === 'cancelled') return 'failed';
    if (s === 'refunded' || s === 'refund') return 'refunded';
    if (s === 'pending') return 'pending';
    return 'none';
}

function readRoster() {
    if (global.__BPG_STUDENT_ROSTER__ && Array.isArray(global.__BPG_STUDENT_ROSTER__.accounts)) {
        return global.__BPG_STUDENT_ROSTER__;
    }

    if (!fs.existsSync(DATA_DIR)) {
        try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch (e) { }
    }

    let roster = null;
    let bestRev = -1;
    // Always check TMP_ROSTER_PATH first; it only exists when runtime mutations occurred
    const candidates = [TMP_ROSTER_PATH, ROSTER_PATH];
    for (const p of candidates) {
        try {
            if (fs.existsSync(p)) {
                const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
                if (parsed && Array.isArray(parsed.accounts)) {
                    const rev = Number(parsed.revision) || (p === TMP_ROSTER_PATH ? 1 : 0);
                    if (!roster || rev > bestRev) {
                        roster = parsed;
                        bestRev = rev;
                    }
                }
            }
        } catch (e) { }
    }

    if (!roster || !Array.isArray(roster.accounts)) {
        roster = {
            revision: 20,
            lastUpdated: new Date().toISOString(),
            classSwitchRequests: [],
            auditLog: [],
            accounts: []
        };
        writeRoster(roster);
    }

    if (!Array.isArray(roster.classSwitchRequests)) {
        roster.classSwitchRequests = [];
    }
    if (!Array.isArray(roster.auditLog)) {
        roster.auditLog = [];
    }

    // Normalize and deduplicate accounts so each person has ONE stable member record (by userId / googleSub / canonicalEmail)
    const dedupedMap = new Map();
    const canonicalCounts = {};
    for (const rawAcc of roster.accounts) {
        if (!rawAcc || typeof rawAcc !== 'object') continue;
        const email = String(rawAcc.email || '').trim().toLowerCase();
        if (!email) continue;
        const canonicalEmail = canonicalizeEmail(email);
        const userId = deriveStableUserId(canonicalEmail, rawAcc.userId);
        const isExistingLegacy = rawAcc.legacyAccess !== undefined ? Boolean(rawAcc.legacyAccess) : (rawAcc.plan === undefined);
        const defaultUsername = email.includes('@') ? email.split('@')[0] : (rawAcc.name || 'student').toLowerCase().replace(/[^a-z0-9]/g, '');
        const normalized = {
            ...rawAcc,
            userId,
            email,
            canonicalEmail,
            username: String(rawAcc.username || defaultUsername).trim(),
            grade: normalizeGradeName(rawAcc.grade || rawAcc.classKey),
            classKey: gradeToClassKey(rawAcc.classKey || rawAcc.grade),
            plan: normalizePlan(rawAcc.plan || 'free'),
            planExpiresAt: String(rawAcc.planExpiresAt || ''),
            accountStatus: normalizeAccountStatus(rawAcc),
            paymentStatus: normalizePaymentStatusValue(rawAcc.paymentStatus || (normalizePlan(rawAcc.plan || 'free') !== 'free' ? 'paid' : 'none')),
            legacyAccess: isExistingLegacy,
            googleLinked: Boolean(rawAcc.googleLinked),
            googleSub: String(rawAcc.googleSub || ''),
            avatarUrl: String(rawAcc.avatarUrl || ''),
            hasPassword: rawAcc.hasPassword !== undefined ? Boolean(rawAcc.hasPassword) : (rawAcc.verificationMethod !== 'google_oauth'),
            passkey: rawAcc.passkey || 'bpgstudent',
            otpVerified: rawAcc.otpVerified !== undefined ? Boolean(rawAcc.otpVerified) : false,
            termsAccepted: Boolean(rawAcc.termsAccepted),
            termsVersion: String(rawAcc.termsVersion || ''),
            termsAcceptedAt: String(rawAcc.termsAcceptedAt || ''),
            ioeAccess: Boolean(rawAcc.ioeAccess),
            mustChangePassword: Boolean(rawAcc.mustChangePassword),
            activeSessionId: String(rawAcc.activeSessionId || ''),
            lastLoginAt: String(rawAcc.lastLoginAt || ''),
            lastActiveAt: String(rawAcc.lastActiveAt || ''),
            onlineSinceAt: String(rawAcc.onlineSinceAt || ''),
            currentView: String(rawAcc.currentView || ''),
            currentDetail: String(rawAcc.currentDetail || ''),
            currentSection: String(rawAcc.currentSection || ''),
            isActiveTab: rawAcc.isActiveTab !== undefined ? Boolean(rawAcc.isActiveTab) : true,
            suspensionReason: String(rawAcc.suspensionReason || ''),
            pendingAlerts: Array.isArray(rawAcc.pendingAlerts) ? rawAcc.pendingAlerts.slice(0, 5) : [],
            fakePaymentStrikes: Number(rawAcc.fakePaymentStrikes) || 0,
            paymentBlocked: Boolean(rawAcc.paymentBlocked),
            fraudFlagged: Boolean(rawAcc.fraudFlagged),
            deviceInfo: String(rawAcc.deviceInfo || ''),
            ipAddress: String(rawAcc.ipAddress || ''),
            activityLog: Array.isArray(rawAcc.activityLog) ? rawAcc.activityLog.slice(0, 60) : [],
            readNotificationIds: Array.isArray(rawAcc.readNotificationIds) ? rawAcc.readNotificationIds.map(String) : [],
            joinedAt: rawAcc.joinedAt || new Date().toISOString().split('T')[0],
            updatedAt: rawAcc.updatedAt || rawAcc.verifiedAt || (rawAcc.joinedAt ? `${rawAcc.joinedAt}T00:00:00.000Z` : new Date().toISOString()),
            lastModifiedBy: rawAcc.lastModifiedBy || (rawAcc.googleLinked ? 'Google Sign-In' : 'System'),
            auditLog: Array.isArray(rawAcc.auditLog) ? rawAcc.auditLog : []
        };

        const existing = dedupedMap.get(canonicalEmail);
        if (!existing) {
            dedupedMap.set(canonicalEmail, normalized);
            canonicalCounts[canonicalEmail] = 1;
        } else {
            canonicalCounts[canonicalEmail] = (canonicalCounts[canonicalEmail] || 1) + 1;
            // Merge into single canonical record, keeping higher plan and latest update
            if (PLAN_RANK[normalized.plan] > PLAN_RANK[existing.plan]) {
                existing.plan = normalized.plan;
                existing.planExplicitlySet = Boolean(normalized.planExplicitlySet || existing.planExplicitlySet);
            }
            if (normalized.googleLinked) existing.googleLinked = true;
            if (normalized.googleSub && !existing.googleSub) existing.googleSub = normalized.googleSub;
            if (normalized.avatarUrl && !existing.avatarUrl) existing.avatarUrl = normalized.avatarUrl;
            if (new Date(normalized.updatedAt || 0).getTime() > new Date(existing.updatedAt || 0).getTime()) {
                existing.updatedAt = normalized.updatedAt;
                existing.name = normalized.name || existing.name;
                existing.grade = normalized.grade || existing.grade;
                existing.classKey = normalized.classKey || existing.classKey;
            }
        }
    }

    roster.accounts = Array.from(dedupedMap.values());
    roster.duplicateGroups = [];
    roster.revision = Number(roster.revision) || 1;
    global.__BPG_STUDENT_ROSTER__ = roster;

    return roster;
}

function writeRoster(roster) {
    const nextRevision = (Number(roster?.revision) || Number(global.__BPG_STUDENT_ROSTER__?.revision) || 1) + 1;
    const nowIso = new Date().toISOString();
    const seenCanonical = new Set();
    const cleanAccounts = [];

    for (const acc of (roster.accounts || [])) {
        if (!acc || typeof acc !== 'object') continue;
        const email = String(acc.email || '').trim().toLowerCase();
        if (!email) continue;
        const canonicalEmail = canonicalizeEmail(email);
        if (seenCanonical.has(canonicalEmail)) continue;
        seenCanonical.add(canonicalEmail);

        const defaultUsername = email.includes('@') ? email.split('@')[0] : (acc.name || 'student').toLowerCase().replace(/[^a-z0-9]/g, '');
        const plan = normalizePlan(acc.plan || 'free');
        cleanAccounts.push({
            userId: deriveStableUserId(canonicalEmail, acc.userId),
            name: acc.name || 'Student',
            username: String(acc.username || defaultUsername).trim(),
            email,
            canonicalEmail,
            grade: normalizeGradeName(acc.grade || acc.classKey),
            classKey: gradeToClassKey(acc.classKey || acc.grade),
            plan,
            planExpiresAt: String(acc.planExpiresAt || ''),
            planExplicitlySet: Boolean(acc.planExplicitlySet),
            legacyAccess: Boolean(acc.legacyAccess),
            accountStatus: normalizeAccountStatus(acc),
            paymentStatus: normalizePaymentStatusValue(acc.paymentStatus || (plan !== 'free' ? 'paid' : 'none')),
            emailVerified: acc.emailVerified !== undefined ? Boolean(acc.emailVerified) : true,
            verifiedAt: acc.verifiedAt || '',
            verificationMethod: acc.verificationMethod || '',
            googleLinked: Boolean(acc.googleLinked),
            googleSub: String(acc.googleSub || ''),
            avatarUrl: String(acc.avatarUrl || ''),
            hasPassword: acc.hasPassword !== undefined ? Boolean(acc.hasPassword) : (acc.verificationMethod !== 'google_oauth'),
            passkey: acc.passkey || 'bpgstudent',
            otpVerified: acc.otpVerified !== undefined ? Boolean(acc.otpVerified) : false,
            termsAccepted: Boolean(acc.termsAccepted),
            termsVersion: String(acc.termsVersion || ''),
            termsAcceptedAt: String(acc.termsAcceptedAt || ''),
            ioeAccess: Boolean(acc.ioeAccess),
            mustChangePassword: Boolean(acc.mustChangePassword),
            activeSessionId: String(acc.activeSessionId || ''),
            lastLoginAt: String(acc.lastLoginAt || ''),
            lastActiveAt: String(acc.lastActiveAt || ''),
            onlineSinceAt: String(acc.onlineSinceAt || ''),
            currentView: String(acc.currentView || ''),
            currentDetail: String(acc.currentDetail || ''),
            currentSection: String(acc.currentSection || ''),
            isActiveTab: acc.isActiveTab !== undefined ? Boolean(acc.isActiveTab) : true,
            suspensionReason: String(acc.suspensionReason || ''),
            pendingAlerts: Array.isArray(acc.pendingAlerts) ? acc.pendingAlerts.slice(0, 5) : [],
            fakePaymentStrikes: Number(acc.fakePaymentStrikes) || 0,
            paymentBlocked: Boolean(acc.paymentBlocked),
            fraudFlagged: Boolean(acc.fraudFlagged),
            deviceInfo: String(acc.deviceInfo || ''),
            ipAddress: String(acc.ipAddress || ''),
            activityLog: Array.isArray(acc.activityLog) ? acc.activityLog.slice(0, 60) : [],
            readNotificationIds: Array.isArray(acc.readNotificationIds) ? Array.from(new Set(acc.readNotificationIds.map(String))).slice(-250) : [],
            joinedAt: acc.joinedAt || nowIso.split('T')[0],
            updatedAt: acc.updatedAt || nowIso,
            lastModifiedBy: acc.lastModifiedBy || 'System',
            auditLog: Array.isArray(acc.auditLog) ? acc.auditLog.slice(0, 25) : []
        });
    }

    const clean = {
        revision: nextRevision,
        lastUpdated: nowIso,
        classSwitchRequests: Array.isArray(roster.classSwitchRequests) ? roster.classSwitchRequests : [],
        auditLog: Array.isArray(roster.auditLog) ? roster.auditLog.slice(0, 100) : [],
        accounts: cleanAccounts
    };

    const serialized = JSON.stringify(clean, null, 2);
    try {
        fs.writeFileSync(TMP_ROSTER_PATH, serialized, 'utf8');
    } catch (e) { }
    try {
        if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = ROSTER_PATH + '.tmp.' + Date.now();
        fs.writeFileSync(tmp, serialized, 'utf8');
        fs.renameSync(tmp, ROSTER_PATH);
    } catch (e) { }
    try {
        queueDurableWrite('student-roster.json', serialized);
    } catch (e) { }
    global.__BPG_STUDENT_ROSTER__ = null;
    return readRoster();
}

function findAccountByEmail(email, userId = '', googleSub = '') {
    const roster = readRoster();
    if (userId) {
        const byId = roster.accounts.find(a => a.userId === userId);
        if (byId) return byId;
    }
    if (googleSub) {
        const bySub = roster.accounts.find(a => a.googleSub && a.googleSub === googleSub);
        if (bySub) return bySub;
    }
    if (!email) return null;
    const canonical = canonicalizeEmail(email);
    return roster.accounts.find(a => a.canonicalEmail === canonical) || null;
}

/* --------------------------------------------------------------------------
   4. ACADEMY STATE + SECTION LOCKS + PLANS DEFAULTS & SANITIZATION
   -------------------------------------------------------------------------- */
function ensureAccessModelDefaults(state) {
    if (!state || typeof state !== 'object') return state;

    // 1. Section Locks (Class 10, Class 11, Class 12 & IOE open by default)
    if (!state.sectionLocks || typeof state.sectionLocks !== 'object') {
        state.sectionLocks = JSON.parse(JSON.stringify(DEFAULT_SECTION_LOCKS));
    } else {
        // Automatically unlock legacy default-locked Class 10 & IOE ('after-12') unless an admin explicitly re-locks them
        ['class-10', 'after-12'].forEach(k => {
            if (state.sectionLocks[k] && state.sectionLocks[k].locked && !state.sectionLocks[k].adminExplicitlyLocked) {
                state.sectionLocks[k] = { locked: false, reason: '' };
            }
        });
        Object.keys(DEFAULT_SECTION_LOCKS).forEach(key => {
            if (!state.sectionLocks[key] || typeof state.sectionLocks[key] !== 'object') {
                state.sectionLocks[key] = { ...DEFAULT_SECTION_LOCKS[key] };
            } else {
                state.sectionLocks[key].locked = Boolean(state.sectionLocks[key].locked);
                state.sectionLocks[key].reason = state.sectionLocks[key].reason || (state.sectionLocks[key].locked ? 'Temporarily unavailable' : '');
            }
        });
    }

    // 1B. Ensure Class 10 portal exists with SEE Mathematics default syllabus rows if missing
    if (!state.portals || typeof state.portals !== 'object') {
        state.portals = {};
    }
    const DEFAULT_C10_SYLLABUS = [
        { code: 'Unit 01', name: 'Sets, Venn Diagrams & Cardinality Applications', hours: '12 hrs', marks: '6 Marks', focus: '1 Full Set Problem (4M + 2M)' },
        { code: 'Unit 02', name: 'Arithmetic (Compound Interest & Money Exchange)', hours: '24 hrs', marks: '13 Marks', focus: '3 Structured Problems' },
        { code: 'Unit 03', name: 'Mensuration (Prisms, Pyramids, Cones & Solids)', hours: '24 hrs', marks: '13 Marks', focus: '2 Structured + 1 High-Order Rider' },
        { code: 'Unit 04', name: 'Algebra (Indices, Expressions & Quadratics)', hours: '30 hrs', marks: '15 Marks', focus: 'Simplification + Word Problem' },
        { code: 'Unit 05', name: 'Geometry (Circle Theorems & Unseen Riders)', hours: '28 hrs', marks: '13 Marks', focus: 'Theoretical Proof + Unseen Rider' },
        { code: 'Unit 06', name: 'Trigonometry & Statistics (Heights & Distances, Quartiles)', hours: '26 hrs', marks: '15 Marks', focus: 'Elevation/Depression + Median/Ogive' }
    ];
    if (!state.portals['class-10'] || typeof state.portals['class-10'] !== 'object') {
        state.portals['class-10'] = {
            curriculumHeader: 'CDC SEE Specification Grid',
            gradeTitle: 'Grade X Mathematics',
            description: 'Strengthen mathematical fundamentals through algebra, geometry, trigonometry, coordinate geometry and examination-focused practice.',
            syllabusRows: DEFAULT_C10_SYLLABUS,
            units: [],
            notes: []
        };
    } else {
        if (!Array.isArray(state.portals['class-10'].syllabusRows) || state.portals['class-10'].syllabusRows.length === 0) {
            state.portals['class-10'].syllabusRows = DEFAULT_C10_SYLLABUS;
        }
        if (!state.portals['class-10'].curriculumHeader) {
            state.portals['class-10'].curriculumHeader = 'CDC SEE Specification Grid';
        }
        if (!state.portals['class-10'].gradeTitle) {
            state.portals['class-10'].gradeTitle = 'Grade X Mathematics';
        }
    }

    // 2. Configurable Free / Note / Padandas (Gold) / Topper (Diamond) Plans
    if (!state.plansConfig || typeof state.plansConfig !== 'object') {
        state.plansConfig = JSON.parse(JSON.stringify(DEFAULT_PLANS_CONFIG));
    } else {
        ['free', 'note', 'gold', 'diamond'].forEach(pid => {
            state.plansConfig[pid] = Object.assign(
                {},
                DEFAULT_PLANS_CONFIG[pid],
                state.plansConfig[pid] || {},
                { id: pid }
            );
        });
    }

    // 3. Ensure every topic/question and PDF note has a normalized minPlan
    if (state.portals && typeof state.portals === 'object') {
        Object.keys(state.portals).forEach(classKey => {
            const portal = state.portals[classKey];
            if (!portal) return;

            let topicIdx = 0;
            (portal.units || []).forEach(u => {
                (u.topics || []).forEach(t => {
                    if (!t.minPlan) {
                        t.minPlan = topicIdx === 0 ? 'free' : (topicIdx === 1 ? 'gold' : 'diamond');
                        t.adminAssignedPlan = false;
                    } else {
                        t.minPlan = normalizePlan(t.minPlan);
                    }
                    if (!Array.isArray(t.pdfs)) {
                        t.pdfs = [];
                    } else {
                        t.pdfs = t.pdfs.map((p, pIdx) => ({
                            ...p,
                            id: p.id || `${t.id}-pdf-${pIdx + 1}`,
                            minPlan: normalizePlan(p.minPlan || t.minPlan || 'free')
                        }));
                    }
                    if (!Array.isArray(t.manualNotes)) {
                        t.manualNotes = [];
                    }
                    topicIdx++;
                });
            });

            const notesList = Array.isArray(portal.notes) && portal.notes.length
                ? portal.notes
                : (Array.isArray(portal.notesPdfs) ? portal.notesPdfs : []);

            notesList.forEach((n, idx) => {
                if (!n.id) n.id = `${classKey}-note-${idx + 1}`;
                if (!n.minPlan) {
                    n.minPlan = idx === 0 ? 'free' : (idx === 1 ? 'gold' : 'diamond');
                    n.adminAssignedPlan = false;
                } else {
                    n.minPlan = normalizePlan(n.minPlan);
                }
            });

            // Ensure subjects -> syllabus-ordered lessons -> pdfs & videos exist
            if (!Array.isArray(portal.subjects) || portal.subjects.length === 0) {
                const rows = Array.isArray(portal.syllabusRows) ? portal.syllabusRows : [];
                const lessonsFromSyllabus = rows.map((row, idx) => ({
                    id: `${classKey}-math-l${idx + 1}`,
                    code: row.code || `Unit 0${idx + 1}`,
                    title: row.name || row.domain || `Lesson ${idx + 1}`,
                    hours: row.hours || '',
                    marks: row.marks || '',
                    pdfs: [],
                    videos: []
                }));

                // Carry over any PDFs previously attached to legacy portal.units[0].topics
                if (lessonsFromSyllabus.length > 0 && Array.isArray(portal.units)) {
                    portal.units.forEach((u, uIdx) => {
                        (u.topics || []).forEach(t => {
                            if (Array.isArray(t.pdfs) && t.pdfs.length > 0) {
                                const target = lessonsFromSyllabus[Math.min(uIdx, lessonsFromSyllabus.length - 1)];
                                target.pdfs.push(...t.pdfs);
                            }
                        });
                    });
                }

                portal.subjects = [
                    {
                        id: 'mathematics',
                        name: 'Mathematics',
                        lessons: lessonsFromSyllabus
                    }
                ];
            } else {
                portal.subjects = portal.subjects.map((subj, sIdx) => ({
                    id: subj.id || `subject-${sIdx + 1}`,
                    name: subj.name || 'Mathematics',
                    lessons: (Array.isArray(subj.lessons) ? subj.lessons : []).map((l, lIdx) => ({
                        id: l.id || `${classKey}-${subj.id || 'subj'}-l${lIdx + 1}`,
                        code: l.code || `Lesson ${lIdx + 1}`,
                        title: l.title || `Lesson ${lIdx + 1}`,
                        hours: l.hours || '',
                        marks: l.marks || '',
                        subTopics: (Array.isArray(l.subTopics) ? l.subTopics : []).map((st, stIdx) => ({
                            id: st.id || `sub_${lIdx + 1}_${stIdx + 1}`,
                            title: String(st.title || '').trim()
                        })).filter(st => st.title),
                        pdfs: (Array.isArray(l.pdfs) ? l.pdfs : []).map((p, pIdx) => ({
                            ...p,
                            id: p.id || `${l.id || 'l'}-pdf-${pIdx + 1}`,
                            subTopicId: p.subTopicId || '',
                            subTopicTitle: p.subTopicTitle || '',
                            pdfSlot: ['concept', 'key_points', 'practice_questions'].includes(String(p.pdfSlot || '').toLowerCase())
                                ? String(p.pdfSlot).toLowerCase()
                                : (p.pdfSlot ? String(p.pdfSlot).toLowerCase() : 'concept'),
                            minPlan: normalizePlan(p.minPlan || 'free')
                        })),
                        videos: (Array.isArray(l.videos) ? l.videos : []).map((v, vIdx) => ({
                            ...v,
                            id: v.id || `${l.id || 'l'}-vid-${vIdx + 1}`,
                            subTopicId: v.subTopicId || '',
                            subTopicTitle: v.subTopicTitle || '',
                            minPlan: normalizePlan(v.minPlan || 'free')
                        }))
                    }))
                }));
            }

            portal.notes = notesList;
            portal.notesPdfs = notesList;
        });
    }

    // 4. Zoom Classes (Nepal Time schedule)
    if (!Array.isArray(state.zoomClasses)) {
        state.zoomClasses = JSON.parse(JSON.stringify(DEFAULT_ZOOM_CLASSES));
    } else {
        state.zoomClasses = state.zoomClasses.map((zc, idx) => ({
            id: zc.id || `zc_${idx + 1}`,
            title: String(zc.title || 'Live Zoom Class').trim(),
            classKey: zc.classKey === 'all' ? 'all' : gradeToClassKey(zc.classKey || 'class-12'),
            subject: String(zc.subject || 'Mathematics').trim(),
            teacher: String(zc.teacher || 'Bishnu Prasad Gautam (BPG Sir)').trim(),
            date: String(zc.date || '').trim(),
            startTime: String(zc.startTime || '06:30').trim(),
            durationMinutes: Math.max(10, Math.min(480, Number(zc.durationMinutes) || 60)),
            zoomUrl: String(zc.zoomUrl || '').trim(),
            instructions: String(zc.instructions || '').trim(),
            status: zc.status === 'cancelled' ? 'cancelled' : 'scheduled',
            minPlan: normalizePlan(zc.minPlan || 'free'),
            adminAssignedPlan: zc.adminAssignedPlan !== undefined ? Boolean(zc.adminAssignedPlan) : true,
            updatedAt: zc.updatedAt || new Date().toISOString()
        }));
    }

    // 5. Team Profiles (Row 1: Founder centered; Row 2: CEO, CCO, CTO)
    if (!Array.isArray(state.teamMembers)) {
        state.teamMembers = JSON.parse(JSON.stringify(DEFAULT_TEAM_MEMBERS));
    } else {
        state.teamMembers = state.teamMembers.map((m, idx) => {
            const rawRole = String(m.role || '').trim();
            const roleLower = rawRole.toLowerCase();
            let slot = String(m.slot || '').toLowerCase().trim();
            if (!['founder', 'ceo', 'cco', 'cto', 'member'].includes(slot)) {
                if (roleLower.includes('founder')) slot = 'founder';
                else if (roleLower === 'ceo' || roleLower.includes('chief executive')) slot = 'ceo';
                else if (roleLower === 'cco' || roleLower.includes('chief content') || roleLower.includes('chief curriculum') || roleLower.includes('chief operating')) slot = 'cco';
                else if (roleLower === 'cto' || roleLower.includes('chief technology')) slot = 'cto';
                else slot = 'member';
            }
            return {
                id: m.id || `team_${idx + 1}`,
                slot,
                initial: String(m.initial || (m.name ? m.name.trim().charAt(0).toUpperCase() : 'T')).trim().charAt(0).toUpperCase(),
                name: String(m.name || '').trim(),
                role: slot === 'founder' ? (rawRole || 'Founder') : '',
                photoUrl: String(m.photoUrl || '').trim(),
                bio: ''
            };
        });
    }

    // 6. Homepage Content (all text, buttons, banner, photos editable)
    if (!state.homepageContent || typeof state.homepageContent !== 'object') {
        state.homepageContent = JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONTENT));
    } else {
        state.homepageContent = Object.assign(
            {},
            JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONTENT)),
            state.homepageContent
        );
        if (!Array.isArray(state.homepageContent.featureCards) || state.homepageContent.featureCards.length === 0) {
            state.homepageContent.featureCards = JSON.parse(JSON.stringify(DEFAULT_HOMEPAGE_CONTENT.featureCards));
        }
    }

    // 7. Maintenance Mode
    if (!state.maintenanceMode || typeof state.maintenanceMode !== 'object') {
        state.maintenanceMode = JSON.parse(JSON.stringify(DEFAULT_MAINTENANCE_MODE));
    } else {
        state.maintenanceMode = {
            enabled: Boolean(state.maintenanceMode.enabled),
            title: String(state.maintenanceMode.title || DEFAULT_MAINTENANCE_MODE.title),
            message: String(state.maintenanceMode.message || DEFAULT_MAINTENANCE_MODE.message),
            updatedAt: state.maintenanceMode.updatedAt || ''
        };
    }

    // 8. Site Settings (WhatsApp number, eSewa & Bank QR, Promo Codes, Single-Device Session, Google Client ID)
    if (!state.siteSettings || typeof state.siteSettings !== 'object') {
        state.siteSettings = JSON.parse(JSON.stringify(DEFAULT_SITE_SETTINGS));
    } else {
        const rawEsewaQr = String(state.siteSettings.esewaQrUrl || '').trim();
        const resolvedEsewaQr = (!rawEsewaQr || rawEsewaQr === 'images/payment_qr.png')
            ? DEFAULT_SITE_SETTINGS.esewaQrUrl
            : rawEsewaQr;
        state.siteSettings = {
            whatsappNumber: String(state.siteSettings.whatsappNumber || DEFAULT_SITE_SETTINGS.whatsappNumber).replace(/[^\d]/g, '') || DEFAULT_SITE_SETTINGS.whatsappNumber,
            esewaQrUrl: resolvedEsewaQr,
            bankQrUrl: String(state.siteSettings.bankQrUrl !== undefined ? state.siteSettings.bankQrUrl : DEFAULT_SITE_SETTINGS.bankQrUrl).trim(),
            bankName: String(state.siteSettings.bankName || DEFAULT_SITE_SETTINGS.bankName).trim(),
            esewaMerchantName: String(state.siteSettings.esewaMerchantName || DEFAULT_SITE_SETTINGS.esewaMerchantName).trim(),
            googleClientId: String(state.siteSettings.googleClientId || process.env.GOOGLE_CLIENT_ID || DEFAULT_SITE_SETTINGS.googleClientId || '').trim(),
            singleDeviceSession: state.siteSettings.singleDeviceSession !== undefined ? Boolean(state.siteSettings.singleDeviceSession) : true,
            minAuthVersion: Math.max(2, Number(state.siteSettings.minAuthVersion) || 2),
            promoCodes: Array.isArray(state.siteSettings.promoCodes) ? state.siteSettings.promoCodes : []
        };
    }

    // 8B. Posts (News & Achievements CMS with Scheduled Publishing)
    if (!Array.isArray(state.posts)) {
        state.posts = JSON.parse(JSON.stringify(DEFAULT_POSTS));
    } else {
        state.posts = state.posts.map((p, idx) => ({
            id: p.id || `post_${idx + 1}`,
            category: String(p.category || 'news').toLowerCase() === 'achievements' ? 'achievements' : 'news',
            title: String(p.title || 'Update').trim(),
            body: String(p.body || '').trim(),
            photos: Array.isArray(p.photos) ? p.photos.filter(Boolean).map(String) : [],
            videoUrl: String(p.videoUrl || '').trim(),
            publishStatus: ['published', 'scheduled', 'draft'].includes(String(p.publishStatus || '').toLowerCase())
                ? String(p.publishStatus).toLowerCase()
                : 'published',
            publishAt: String(p.publishAt || ''),
            createdAt: p.createdAt || new Date().toISOString(),
            updatedAt: p.updatedAt || p.createdAt || new Date().toISOString(),
            author: String(p.author || 'BPG EDUCARE')
        }));
    }

    // 8B-2. Olympiad Questions (Others -> Olympiad Questions)
    if (!Array.isArray(state.olympiadQuestions)) {
        state.olympiadQuestions = [];
    } else {
        state.olympiadQuestions = state.olympiadQuestions.map((o, idx) => ({
            id: o.id || `olym_${idx + 1}`,
            title: String(o.title || 'Olympiad Problem Set').trim(),
            topic: String(o.topic || 'Algebra').trim(),
            difficulty: ['Easy', 'Medium', 'Hard', 'IMO / National'].includes(String(o.difficulty || ''))
                ? String(o.difficulty)
                : (String(o.difficulty || 'Medium').trim() || 'Medium'),
            description: String(o.description || '').trim(),
            minPlan: normalizePlan(o.minPlan || 'free'),
            fileName: String(o.fileName || '').trim(),
            fileUrl: String(o.fileUrl || ''),
            storageKey: String(o.storageKey || ''),
            hasFile: Boolean(o.fileUrl || o.storageKey || o.hasFile),
            coverImage: String(o.coverImage || ''),
            publishStatus: ['published', 'scheduled', 'draft'].includes(String(o.publishStatus || '').toLowerCase())
                ? String(o.publishStatus).toLowerCase()
                : 'published',
            publishAt: String(o.publishAt || ''),
            createdAt: o.createdAt || new Date().toISOString(),
            updatedAt: o.updatedAt || o.createdAt || new Date().toISOString()
        }));
    }

    // 8B-3. Question Bank (Others -> Past NEB Board Papers & Model Question Banks)
    if (!Array.isArray(state.questionBank)) {
        state.questionBank = [];
    } else {
        state.questionBank = state.questionBank.map((q, idx) => ({
            id: q.id || `qbank_${idx + 1}`,
            title: String(q.title || 'Model Question Paper').trim(),
            classKey: ['class-10', 'class-11', 'class-12', 'after-12', 'all'].includes(String(q.classKey || ''))
                ? String(q.classKey)
                : gradeToClassKey(q.classKey || 'class-12'),
            year: String(q.year || '2082').trim(),
            examType: String(q.examType || 'NEB Board Paper').trim(),
            description: String(q.description || '').trim(),
            minPlan: normalizePlan(q.minPlan || 'free'),
            fileName: String(q.fileName || '').trim(),
            fileUrl: String(q.fileUrl || ''),
            storageKey: String(q.storageKey || ''),
            hasFile: Boolean(q.fileUrl || q.storageKey || q.hasFile),
            coverImage: String(q.coverImage || ''),
            publishStatus: ['published', 'scheduled', 'draft'].includes(String(q.publishStatus || '').toLowerCase())
                ? String(q.publishStatus).toLowerCase()
                : 'published',
            publishAt: String(q.publishAt || ''),
            createdAt: q.createdAt || new Date().toISOString(),
            updatedAt: q.updatedAt || q.createdAt || new Date().toISOString()
        }));
    }

    // 8C. Regular Admin Accounts (Managed by Super Admin)
    if (!Array.isArray(state.adminUsers)) {
        state.adminUsers = JSON.parse(JSON.stringify(DEFAULT_ADMIN_USERS));
    }

    // 9. Notifications (Sitewide & Class-specific with Scheduled Publishing)
    if (!Array.isArray(state.notifications)) {
        state.notifications = JSON.parse(JSON.stringify(DEFAULT_NOTIFICATIONS));
    } else {
        state.notifications = state.notifications.map((n, idx) => ({
            id: n.id || `notif_${idx + 1}`,
            title: String(n.title || 'Update').trim(),
            body: String(n.body || '').trim(),
            category: String(n.category || 'Announcement').trim(),
            scope: n.scope === 'all' || !n.scope ? 'sitewide' : (n.scope === 'sitewide' ? 'sitewide' : gradeToClassKey(n.scope)),
            published: n.published !== undefined ? Boolean(n.published) : true,
            publishStatus: ['published', 'scheduled', 'draft'].includes(String(n.publishStatus || '').toLowerCase())
                ? String(n.publishStatus).toLowerCase()
                : (n.published === false ? 'draft' : 'published'),
            publishAt: String(n.publishAt || ''),
            createdAt: n.createdAt || new Date().toISOString(),
            updatedAt: n.updatedAt || n.createdAt || new Date().toISOString()
        }));
    }

    // 10. Chatbot FAQs (Admin-editable, public knowledge base)
    if (!Array.isArray(state.chatbotFaqs) || state.chatbotFaqs.length === 0) {
        state.chatbotFaqs = JSON.parse(JSON.stringify(DEFAULT_CHATBOT_FAQS));
    } else {
        state.chatbotFaqs = state.chatbotFaqs.map((f, idx) => ({
            id: f.id || `faq_${idx + 1}`,
            question: String(f.question || '').trim(),
            keywords: Array.isArray(f.keywords) ? f.keywords : String(f.keywords || '').split(',').map(s => s.trim()).filter(Boolean),
            answer: String(f.answer || '').trim(),
            links: Array.isArray(f.links) ? f.links : [],
            published: f.published !== undefined ? Boolean(f.published) : true,
            updatedAt: f.updatedAt || new Date().toISOString()
        }));
    }

    // 11. Payments Ledger (Pending / Verified / Rejected)
    if (!Array.isArray(state.payments)) {
        state.payments = [];
    }

    return state;
}

function readAcademyState() {
    if (global.__BPG_ACADEMY_STATE__) {
        return ensureAccessModelDefaults(global.__BPG_ACADEMY_STATE__);
    }
    // Check TMP_DB_PATH first; it only exists when runtime mutations occurred
    const candidates = [TMP_DB_PATH, DB_PATH, LEGACY_CMS_PATH];
    let newestState = null;
    let bestRev = -1;

    for (const filePath of candidates) {
        try {
            if (fs.existsSync(filePath)) {
                const raw = fs.readFileSync(filePath, 'utf8');
                const parsed = JSON.parse(raw);
                if (parsed && parsed.portals) {
                    const rev = Number(parsed.revision) || (filePath === TMP_DB_PATH ? 1 : 0);
                    if (!newestState || rev > bestRev) {
                        newestState = parsed;
                        bestRev = rev;
                    }
                }
            }
        } catch (e) { }
    }

    if (!newestState) {
        newestState = {
            lastUpdated: new Date().toISOString(),
            portals: {
                'class-12': { gradeTitle: 'Grade XII Mathematics', units: [], notes: [] },
                'class-11': { gradeTitle: 'Grade XI Mathematics', units: [], notes: [] },
                'class-10': { gradeTitle: 'Class 10 (SEE Mathematics Foundation)', units: [], notes: [] },
                'after-12': { gradeTitle: 'After 12 Entrance (IOE / CEE / KU)', units: [], notes: [] }
            },
            calendarEvents: []
        };
    }

    delete newestState.adminPasskey;
    ensureAccessModelDefaults(newestState);
    global.__BPG_ACADEMY_STATE__ = newestState;
    return newestState;
}

function resolveRequestUserStatus(req) {
    let token = req.headers['x-session-token'] || '';
    if (!token && req.headers['authorization']) {
        const authHdr = String(req.headers['authorization']).trim();
        if (/^Bearer\s+/i.test(authHdr)) {
            token = authHdr.replace(/^Bearer\s+/i, '').trim();
        }
    }
    if (!token && req.url) {
        try {
            const parsed = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
            token = parsed.searchParams.get('token') || '';
        } catch (e) { }
    }
    if (!token) {
        const cookies = parseCookieHeader(req);
        if (cookies[SESSION_COOKIE_NAME]) {
            token = cookies[SESSION_COOKIE_NAME];
        }
    }

    if (token) {
        const verified = verifyStudentSessionToken(token);
        if (!verified || (!verified.email && !verified.userId)) {
            return { user: null, hasToken: true, tokenValid: false, revoked: true, needsFreshCheck: false, reason: 'invalid_token' };
        }
        const account = findAccountByEmail(verified.email, verified.userId);
        if (account) {
            if (account.emailVerified === false || account.accountStatus === 'suspended') {
                return { user: null, hasToken: true, tokenValid: true, revoked: true, needsFreshCheck: false, reason: 'suspended' };
            }
            // Reject tokens after explicit server-side sign-out (even if single-device enforcement is off)
            if (account.activeSessionId && String(account.activeSessionId).startsWith('revoked_')) {
                return {
                    user: null,
                    hasToken: true,
                    tokenValid: false,
                    revoked: true,
                    needsFreshCheck: false,
                    code: 'SIGNED_OUT',
                    reason: 'signed_out',
                    error: 'Your session has ended. Please sign in again.'
                };
            }
            // Reject tokens issued before global minAuthVersion (forces clean re-login with preserved username)
            let minAuthVer = 2;
            let enforceSingleDevice = true;
            try {
                const st = readAcademyState();
                minAuthVer = Math.max(1, Number(st?.siteSettings?.minAuthVersion) || 2);
                if (st?.siteSettings && st.siteSettings.singleDeviceSession === false) {
                    enforceSingleDevice = false;
                }
            } catch (e) {}
            const tokAuthVer = Number(verified.authVer || 1);
            if (tokAuthVer < minAuthVer) {
                return {
                    user: null,
                    hasToken: true,
                    tokenValid: false,
                    revoked: true,
                    needsFreshCheck: false,
                    code: 'RELOGIN_REQUIRED',
                    reason: 'relogin_required',
                    error: 'Security update: Please sign in again with your existing username to verify your account and accept our updated Terms.'
                };
            }
            // Enforce single-device session when enabled in siteSettings (default true)
            if (enforceSingleDevice && account.activeSessionId && verified.sid && verified.sid !== account.activeSessionId) {
                return {
                    user: null,
                    hasToken: true,
                    tokenValid: true,
                    revoked: true,
                    needsFreshCheck: false,
                    code: 'SESSION_REPLACED',
                    reason: 'session_replaced',
                    error: 'You were signed out because your account logged in on another device.'
                };
            }
            return { user: account, hasToken: true, tokenValid: true, revoked: false, needsFreshCheck: false, verified, reason: '' };
        }
        return { user: null, hasToken: true, tokenValid: true, revoked: false, needsFreshCheck: true, verified, reason: 'not_found_in_cache' };
    }

    const headerEmail = String(req.headers['x-student-email'] || '').trim().toLowerCase();
    if (headerEmail) {
        const fallbackAccount = findAccountByEmail(headerEmail);
        if (fallbackAccount && fallbackAccount.emailVerified !== false && fallbackAccount.accountStatus !== 'suspended') {
            return { user: fallbackAccount, hasToken: false, tokenValid: false, revoked: false, needsFreshCheck: false, reason: '' };
        }
    }

    return { user: null, hasToken: false, tokenValid: false, revoked: false, needsFreshCheck: false, reason: '' };
}

function resolveRequestUser(req) {
    return resolveRequestUserStatus(req).user;
}

function evaluateItemAccess(user, classKey, item, state, options = {}) {
    // 0. Maintenance Mode blocks all non-admin content access
    if (state?.maintenanceMode?.enabled) {
        return {
            allowed: false,
            status: 503,
            code: 'MAINTENANCE_MODE',
            error: state.maintenanceMode.message || 'Site is currently under maintenance.'
        };
    }

    const itemKind = String(options?.itemKind || item?.itemKind || '').toLowerCase();
    const isGlobalOthers = classKey === 'others' || classKey === 'all' || itemKind === 'olympiad' || itemKind === 'question-bank';
    const normClass = isGlobalOthers ? String(classKey || 'others') : gradeToClassKey(classKey);

    // 0b. Enforce strict OTP verification & mandatory Terms acceptance for signed-in users
    if (user && user.email) {
        if (user.otpVerified !== true) {
            return {
                allowed: false,
                status: 403,
                code: 'OTP_VERIFICATION_REQUIRED',
                error: 'Please complete 6-digit Email OTP verification to access study materials.'
            };
        }
        if (user.termsAccepted !== true) {
            return {
                allowed: false,
                status: 403,
                code: 'TERMS_NOT_ACCEPTED',
                error: 'Please accept the Terms & Conditions and Privacy Policy to continue.'
            };
        }
    }

    // 1. Class access rule: Class 10, Class 11 & Class 12 students can ALSO open IOE ('after-12') side-by-side!
    if (!isGlobalOthers && user && user.email && user.classKey) {
        const userClass = gradeToClassKey(user.classKey || user.grade);
        const isSideBySideIoe = normClass === 'after-12' && (userClass === 'class-10' || userClass === 'class-11' || userClass === 'class-12' || userClass === 'after-12');
        if (normClass !== userClass && !isSideBySideIoe) {
            return {
                allowed: false,
                status: 403,
                code: 'CLASS_MISMATCH',
                currentClass: userClass,
                requestedClass: normClass,
                error: `Your account is currently enrolled in ${normalizeGradeName(userClass)}. Request a class switch to access ${normalizeGradeName(normClass)}.`
            };
        }
    }

    const lock = !isGlobalOthers ? (state?.sectionLocks?.[normClass] || DEFAULT_SECTION_LOCKS[normClass] || { locked: false }) : { locked: false };

    // 2. Section locks ALWAYS apply to every plan, including Diamond & legacy
    if (lock.locked) {
        return {
            allowed: false,
            status: 403,
            code: 'SECTION_LOCKED',
            locked: true,
            reason: lock.reason || 'Temporarily unavailable',
            error: lock.reason || 'Temporarily unavailable'
        };
    }

    if (!item) {
        return {
            allowed: false,
            status: 404,
            code: 'NOT_FOUND',
            error: 'Requested content item was not found.'
        };
    }

    // 2b. Scheduled Publishing check: future-scheduled or draft items are hidden from students
    if (!isItemPublishedNow(item)) {
        return {
            allowed: false,
            status: 404,
            code: 'NOT_PUBLISHED_YET',
            error: 'This content is scheduled for a future release.'
        };
    }

    const requiredPlan = normalizePlan(item.minPlan || 'free');
    const userPlan = user ? normalizePlan(user.plan || 'free') : 'free';

    // 2c. IOE (after-12) Plan Entitlement Rule:
    // Topper ('diamond') or explicit Super-Admin ioeAccess unlocks all IOE content.
    // Note ('note') and Padandas ('gold') do NOT include IOE -> clean upgrade prompt to Topper.
    if (normClass === 'after-12') {
        if (userPlan === 'diamond' || Boolean(user?.ioeAccess)) {
            return {
                allowed: true,
                status: 200,
                requiredPlan: 'diamond',
                userPlan
            };
        }
        if (userPlan === 'gold' || userPlan === 'note' || requiredPlan !== 'free') {
            return {
                allowed: false,
                status: 403,
                code: 'IOE_REQUIRES_TOPPER',
                requiredPlan: 'diamond',
                userPlan,
                error: 'IOE is included in the Topper plan'
            };
        }
        return {
            allowed: true,
            status: 200,
            requiredPlan: 'free',
            userPlan
        };
    }

    // 2c-ii. Note Plan (Rs. 500) Entitlement Rule:
    // - Unlocks ALL Notes & Sub-Topic PDFs (Concept, Key Points, Practice Questions) for Class 11 / 12.
    // - Does NOT include Mock Tests or Live Zoom Classes (unless explicitly marked Free).
    if (userPlan === 'note') {
        if (itemKind === 'mock-test' || itemKind === 'zoom-class') {
            if (requiredPlan === 'free') {
                return { allowed: true, status: 200, requiredPlan: 'free', userPlan };
            }
            const nextPlan = requiredPlan === 'diamond' ? 'diamond' : 'gold';
            return {
                allowed: false,
                status: 403,
                code: 'PLAN_REQUIRED',
                requiredPlan: nextPlan,
                userPlan,
                error: 'Your Note plan covers Notes & Sub-Topic PDFs only. Upgrade to Padandas (pay only Rs. 1,499 difference) or Topper (Rs. 2,499 difference) to unlock Mock Tests and Live Zoom Classes.'
            };
        }
        if ((itemKind === 'lesson-pdf' || itemKind === 'notes') && (normClass === 'class-10' || normClass === 'class-11' || normClass === 'class-12')) {
            return {
                allowed: true,
                status: 200,
                requiredPlan: 'note',
                userPlan
            };
        }
    }

    // 2d. Preserve existing students' legacy access until an admin assigns the item or user plan
    if (user && user.legacyAccess && !user.planExplicitlySet && !item.adminAssignedPlan) {
        return {
            allowed: true,
            status: 200,
            requiredPlan,
            userPlan,
            viaLegacy: true
        };
    }

    // 3. Hierarchical Plan Access: Free < Note < Gold (Padandas) < Diamond (Topper)
    if (PLAN_RANK[userPlan] >= PLAN_RANK[requiredPlan]) {
        return {
            allowed: true,
            status: 200,
            requiredPlan,
            userPlan
        };
    }

    return {
        allowed: false,
        status: 403,
        code: 'PLAN_REQUIRED',
        requiredPlan,
        userPlan,
        error: 'Level up to unlock this content'
    };
}

function sanitizeStateForStudent(rawState, user) {
    const clone = JSON.parse(JSON.stringify(rawState));
    const nowMs = Date.now();
    delete clone.adminPasskey;
    delete clone.adminUsers; // Strictly Super Admin only
    delete clone.mockTests; // Keep mock test answer keys strictly server-side via /api/mock-tests
    delete clone.payments;  // Keep payment ledger strictly admin-side (or /api/payments?me=1)

    // Never expose payment QRs to unauthenticated guests, and never expose promoCodes list to students/guests
    if (clone.siteSettings) {
        delete clone.siteSettings.promoCodes;
        if (!user || !user.email) {
            delete clone.siteSettings.esewaQrUrl;
            delete clone.siteSettings.bankQrUrl;
        }
    }

    // Filter Posts (News & Achievements): hide draft and future-scheduled posts
    if (Array.isArray(clone.posts)) {
        clone.posts = clone.posts
            .filter(p => isItemPublishedNow(p, nowMs))
            .sort((a, b) => new Date(b.publishAt || b.createdAt || 0).getTime() - new Date(a.publishAt || a.createdAt || 0).getTime());
    } else {
        clone.posts = [];
    }

    // Sanitize Others -> Olympiad Questions & Question Bank (strip base64 PDFs & base64 covers for fast initial load)
    const toCachedCoverUrl = (itemId, rawCover) => {
        const c = String(rawCover || '');
        if (!c) return '';
        if (c.startsWith('data:image/')) {
            return `/api/content-access?itemType=pdf-cover&pdfId=${encodeURIComponent(String(itemId || ''))}`;
        }
        return c;
    };

    if (Array.isArray(clone.olympiadQuestions)) {
        clone.olympiadQuestions = clone.olympiadQuestions
            .filter(o => isItemPublishedNow(o, nowMs))
            .sort((a, b) => new Date(b.publishAt || b.createdAt || 0).getTime() - new Date(a.publishAt || a.createdAt || 0).getTime())
            .map(o => {
                const check = evaluateItemAccess(user, 'others', o, clone, { itemKind: 'olympiad' });
                return {
                    id: o.id,
                    title: o.title || 'Olympiad Problem Set',
                    topic: o.topic || 'Algebra',
                    difficulty: o.difficulty || 'Medium',
                    description: o.description || '',
                    minPlan: normalizePlan(o.minPlan || 'free'),
                    fileName: o.fileName || '',
                    coverImage: toCachedCoverUrl(o.id, o.coverImage),
                    hasFile: Boolean(o.fileUrl || o.storageKey || o.hasFile),
                    restricted: !check.allowed,
                    restrictCode: check.code || '',
                    createdAt: o.createdAt || '',
                    fileUrl: ''
                };
            });
    } else {
        clone.olympiadQuestions = [];
    }

    if (Array.isArray(clone.questionBank)) {
        clone.questionBank = clone.questionBank
            .filter(q => isItemPublishedNow(q, nowMs))
            .sort((a, b) => new Date(b.publishAt || b.createdAt || 0).getTime() - new Date(a.publishAt || a.createdAt || 0).getTime())
            .map(q => {
                const check = evaluateItemAccess(user, 'others', q, clone, { itemKind: 'question-bank' });
                return {
                    id: q.id,
                    title: q.title || 'Model Question Paper',
                    classKey: q.classKey || 'class-12',
                    year: q.year || '2082',
                    examType: q.examType || 'NEB Board Paper',
                    description: q.description || '',
                    minPlan: normalizePlan(q.minPlan || 'free'),
                    fileName: q.fileName || '',
                    coverImage: toCachedCoverUrl(q.id, q.coverImage),
                    hasFile: Boolean(q.fileUrl || q.storageKey || q.hasFile),
                    restricted: !check.allowed,
                    restrictCode: check.code || '',
                    createdAt: q.createdAt || '',
                    fileUrl: ''
                };
            });
    } else {
        clone.questionBank = [];
    }

    // Filter Notifications: only published & publishAt <= NOW, sitewide OR matching user's active class/IOE, newest first
    const userClassKey = (user && user.email) ? gradeToClassKey(user.classKey || user.grade) : '';
    if (Array.isArray(clone.notifications)) {
        clone.notifications = clone.notifications
            .filter(n => {
                if (!isItemPublishedNow(n, nowMs)) return false;
                if (n.scope === 'sitewide') return true;
                if (n.scope === 'after-12' && (userClassKey === 'class-10' || userClassKey === 'class-11' || userClassKey === 'class-12' || userClassKey === 'after-12')) return true;
                return Boolean(userClassKey && n.scope === userClassKey);
            })
            .sort((a, b) => new Date(b.publishAt || b.createdAt || 0).getTime() - new Date(a.publishAt || a.createdAt || 0).getTime());
    }

    // Filter Chatbot FAQs: only published FAQs
    if (Array.isArray(clone.chatbotFaqs)) {
        clone.chatbotFaqs = clone.chatbotFaqs.filter(f => f.published !== false);
    }

    // If Maintenance Mode is enabled, lock all student portal content, calendar, and Zoom classes
    if (clone.maintenanceMode?.enabled) {
        if (clone.portals) {
            Object.keys(clone.portals).forEach(classKey => {
                const portal = clone.portals[classKey];
                if (!portal) return;
                portal.sectionLocked = true;
                portal.lockReason = clone.maintenanceMode.message || 'Scheduled maintenance';
                portal.units = [];
                portal.notes = [];
                portal.notesPdfs = [];
                portal.syllabusRows = [];
                portal.subjects = [];
            });
        }
        clone.calendarEvents = [];
        clone.zoomClasses = [];
        return clone;
    }

    if (!clone.portals) return clone;

    Object.keys(clone.portals).forEach(classKey => {
        const portal = clone.portals[classKey];
        const lock = clone.sectionLocks?.[classKey] || { locked: false, reason: '' };

        portal.sectionLocked = Boolean(lock.locked);
        portal.lockReason = lock.locked ? (lock.reason || 'Temporarily unavailable') : '';

        // If section is locked, strip full content for every plan including Diamond
        if (lock.locked) {
            portal.units = [];
            portal.notes = [];
            portal.notesPdfs = [];
            portal.syllabusRows = [];
            portal.subjects = [];
            return;
        }

        // Sanitize subjects -> lessons -> pdfs & videos
        portal.subjects = (Array.isArray(portal.subjects) ? portal.subjects : []).map(subj => ({
            id: subj.id,
            name: subj.name,
            lessons: (Array.isArray(subj.lessons) ? subj.lessons : []).map(l => ({
                id: l.id,
                code: l.code || '',
                title: l.title || '',
                hours: l.hours || '',
                marks: l.marks || '',
                subTopics: (Array.isArray(l.subTopics) ? l.subTopics : []).map(st => ({
                    id: st.id,
                    title: st.title || ''
                })),
                pdfs: (Array.isArray(l.pdfs) ? l.pdfs : []).filter(pdf => isItemPublishedNow(pdf, nowMs)).map(pdf => {
                    const check = evaluateItemAccess(user, classKey, pdf, clone, { itemKind: 'lesson-pdf' });
                    const rawUrl = String(pdf.fileUrl || '');
                    return {
                        id: pdf.id,
                        title: pdf.title || pdf.fileName || 'PDF Document',
                        fileName: pdf.fileName || '',
                        coverImage: toCachedCoverUrl(pdf.id, pdf.coverImage),
                        subTopicId: pdf.subTopicId || '',
                        subTopicTitle: pdf.subTopicTitle || '',
                        pdfSlot: ['concept', 'key_points', 'practice_questions'].includes(String(pdf.pdfSlot || '').toLowerCase())
                            ? String(pdf.pdfSlot).toLowerCase()
                            : 'concept',
                        minPlan: normalizePlan(pdf.minPlan || 'free'),
                        uploadedAt: pdf.uploadedAt || '',
                        storageKey: pdf.storageKey || '',
                        restricted: !check.allowed,
                        restrictCode: check.code || '',
                        hasFile: Boolean(rawUrl || pdf.storageKey || pdf.hasFile),
                        fileUrl: ''
                    };
                }),
                videos: (Array.isArray(l.videos) ? l.videos : []).filter(vid => isItemPublishedNow(vid, nowMs)).map(vid => {
                    const check = evaluateItemAccess(user, classKey, vid, clone, { itemKind: 'lesson-video' });
                    return {
                        id: vid.id,
                        title: vid.title || 'Lesson Video',
                        thumbnailUrl: vid.thumbnailUrl || '',
                        subTopicId: vid.subTopicId || '',
                        subTopicTitle: vid.subTopicTitle || '',
                        minPlan: normalizePlan(vid.minPlan || 'free'),
                        uploadedAt: vid.uploadedAt || '',
                        restricted: !check.allowed,
                        restrictCode: check.code || '',
                        hasVideo: Boolean(vid.videoUrl),
                        videoUrl: check.allowed ? (vid.videoUrl || '') : ''
                    };
                })
            }))
        }));

        // Open section: redact restricted items, strip manualNotes (admin-only), sanitize lesson PDFs
        (portal.units || []).forEach(u => {
            (u.topics || []).forEach(t => {
                const check = evaluateItemAccess(user, classKey, t, clone);
                t.minPlan = normalizePlan(t.minPlan || 'free');
                t.restricted = !check.allowed;
                delete t.manualNotes; // Stored separately for admin; student lesson page is PDF-only
                t.pdfs = (Array.isArray(t.pdfs) ? t.pdfs : []).map(pdf => {
                    const pdfCheck = evaluateItemAccess(user, classKey, pdf, clone);
                    return {
                        id: pdf.id,
                        title: pdf.title || pdf.fileName || 'Lesson PDF',
                        fileName: pdf.fileName || '',
                        fileSize: pdf.fileSize || 'PDF',
                        minPlan: normalizePlan(pdf.minPlan || 'free'),
                        uploadedAt: pdf.uploadedAt || '',
                        storageKey: pdf.storageKey || '',
                        restricted: !pdfCheck.allowed,
                        hasFile: Boolean(pdf.fileUrl || pdf.storageKey || pdf.hasFile)
                    };
                });
                if (!check.allowed) {
                    delete t.overview;
                    delete t.definitions;
                    delete t.derivation;
                    delete t.example;
                    delete t.pitfalls;
                    delete t.content;
                    delete t.diagramUrl;
                }
            });
        });

        const cleanNotes = (portal.notes || []).filter(n => isItemPublishedNow(n, nowMs)).map(n => {
            const check = evaluateItemAccess(user, classKey, n, clone);
            const rawUrl = String(n.fileUrl || '');
            const isInlineBase64 = rawUrl.startsWith('data:application/pdf;base64,');
            const noteCopy = {
                ...n,
                minPlan: normalizePlan(n.minPlan || 'free'),
                restricted: !check.allowed,
                hasFile: Boolean(rawUrl || n.storageKey || n.hasFile)
            };
            if (!check.allowed || isInlineBase64) {
                delete noteCopy.fileUrl;
            }
            if (!check.allowed) {
                delete noteCopy.url;
            }
            return noteCopy;
        });

        portal.notes = cleanNotes;
        portal.notesPdfs = cleanNotes;
    });

    // Also hide calendar events for locked sections from students
    if (Array.isArray(clone.calendarEvents)) {
        clone.calendarEvents = clone.calendarEvents.filter(ev => {
            if (!ev.portal || ev.portal === 'all') return true;
            const lock = clone.sectionLocks?.[ev.portal];
            return !(lock && lock.locked);
        });
    }

    // Sanitize Zoom Classes: sort by date+time, hide locked sections, and ONLY expose zoomUrl to signed-in students with access
    if (Array.isArray(clone.zoomClasses)) {
        clone.zoomClasses = clone.zoomClasses
            .filter(zc => {
                if (!isItemPublishedNow(zc, nowMs)) return false;
                if (!zc.classKey || zc.classKey === 'all') return true;
                const lock = clone.sectionLocks?.[zc.classKey];
                return !(lock && lock.locked);
            })
            .sort((a, b) => {
                const ka = `${a.date || '9999-99-99'} ${a.startTime || '00:00'}`;
                const kb = `${b.date || '9999-99-99'} ${b.startTime || '00:00'}`;
                return ka.localeCompare(kb);
            })
            .map(zc => {
                const copy = { ...zc, minPlan: normalizePlan(zc.minPlan || 'free') };
                const isCancelled = copy.status === 'cancelled';

                if (isCancelled) {
                    copy.zoomUrl = '';
                    copy.canJoin = false;
                    copy.accessReason = 'cancelled';
                    return copy;
                }

                if (!user || !user.email) {
                    copy.zoomUrl = '';
                    copy.canJoin = false;
                    copy.accessReason = 'sign_in';
                    return copy;
                }

                const userClassKey = gradeToClassKey(user.classKey || user.grade);
                if (copy.classKey !== 'all' && userClassKey !== copy.classKey) {
                    copy.zoomUrl = '';
                    copy.canJoin = false;
                    copy.accessReason = 'wrong_class';
                    return copy;
                }

                const check = evaluateItemAccess(
                    user,
                    copy.classKey === 'all' ? userClassKey : copy.classKey,
                    copy,
                    clone,
                    { itemKind: 'zoom-class' }
                );

                if (!check.allowed) {
                    copy.zoomUrl = '';
                    copy.canJoin = false;
                    copy.accessReason = check.code === 'SECTION_LOCKED' ? 'section_locked' : 'plan_required';
                    copy.requiredPlan = check.requiredPlan || copy.minPlan;
                    return copy;
                }

                copy.canJoin = Boolean(copy.zoomUrl);
                copy.accessReason = 'allowed';
                return copy;
            });
    }

    return clone;
}

/* --------------------------------------------------------------------------
   4B. NEPAL TIME (Asia/Kathmandu, UTC+05:45) MOCK TEST SCHEDULING & AUTO-RELEASE
   -------------------------------------------------------------------------- */
const NEPAL_OFFSET_MS = (5 * 60 + 45) * 60 * 1000;

function formatNepalTime(isoOrMs) {
    const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(String(isoOrMs || ''));
    if (!Number.isFinite(ms)) return '';
    try {
        return new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Kathmandu',
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
            hour12: true
        }).format(new Date(ms)) + ' NPT';
    } catch (e) {
        const d = new Date(ms + NEPAL_OFFSET_MS);
        return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} NPT`;
    }
}

function getEffectiveMockTestStatus(test, nowMs = Date.now()) {
    if (!test || typeof test !== 'object') return 'draft';
    const raw = String(test.status || 'draft').toLowerCase();
    if (raw === 'published' || raw === 'live') return 'live';
    if (raw === 'scheduled') {
        const releaseMs = Date.parse(String(test.scheduledReleaseAt || ''));
        if (!Number.isFinite(releaseMs)) return 'draft';
        return nowMs >= releaseMs ? 'live' : 'scheduled';
    }
    return 'draft';
}

/**
 * Checks scheduled mock tests that have reached their Nepal Time release and automatically
 * generates a single idempotent notification per test for eligible students (even with no admin online).
 */
function reconcileScheduledMockTests(state, nowMs = Date.now()) {
    if (!state || typeof state !== 'object') return false;
    if (!Array.isArray(state.mockTests)) return false;
    if (!Array.isArray(state.notifications)) state.notifications = [];

    let mutated = false;
    for (const test of state.mockTests) {
        if (!test || test.status !== 'scheduled') continue;
        const releaseMs = Date.parse(String(test.scheduledReleaseAt || ''));
        if (!Number.isFinite(releaseMs) || nowMs < releaseMs) continue;

        // Automatically promote scheduled test to published/live once release time passes
        test.status = 'published';
        test.releasedAt = test.releasedAt || new Date(releaseMs).toISOString();
        mutated = true;

        // Deduplicated notification ID so retries or concurrent requests never create duplicate alerts
        const notifId = `notif_mock_live_${test.id}`;
        const alreadyExists = state.notifications.some(n => n && (n.id === notifId || n.dedupeKey === notifId));
        if (!alreadyExists) {
            const gradeLabel = normalizeGradeName(test.classKey || 'class-12');
            state.notifications.unshift({
                id: notifId,
                dedupeKey: notifId,
                title: `Mock Test Now Live: ${test.title || 'New Mock Test'}`,
                body: `Your scheduled ${gradeLabel} mock test (${Number(test.durationMinutes || 30)} min, ${(test.questions || []).length} questions) is now open.`,
                category: 'Exam Update',
                scope: gradeToClassKey(test.classKey || 'class-12'),
                linkTarget: 'mocktests',
                testId: test.id,
                published: true,
                createdAt: new Date(releaseMs).toISOString(),
                updatedAt: new Date(nowMs).toISOString()
            });
            test.releaseNotifiedAt = new Date(nowMs).toISOString();
        }
    }
    return mutated;
}

module.exports = {
    ROOT_DIR,
    DATA_DIR,
    DB_PATH,
    LEGACY_CMS_PATH,
    TMP_DB_PATH,
    ROSTER_PATH,
    TMP_ROSTER_PATH,
    MASTER_PASSKEY,
    SUPER_ADMIN_PASSKEY,
    OTP_SECRET,
    TERMS_CURRENT_VERSION,
    PLAN_RANK,
    DEFAULT_SECTION_LOCKS,
    DEFAULT_PLANS_CONFIG,
    DEFAULT_TEAM_MEMBERS,
    DEFAULT_HOMEPAGE_CONTENT,
    DEFAULT_MAINTENANCE_MODE,
    DEFAULT_SITE_SETTINGS,
    DEFAULT_NOTIFICATIONS,
    DEFAULT_POSTS,
    DEFAULT_ADMIN_USERS,
    DEFAULT_CHATBOT_FAQS,
    canonicalizeEmail,
    normalizeUsername,
    isValidUsernameFormat,
    isGmailAddress,
    findAccountByUsername,
    isValidEmailFormat,
    isDisposableOrFakeEmail,
    hashPassword,
    verifyPassword,
    getOtpStoreEntry,
    setOtpStoreEntry,
    deleteOtpStoreEntry,
    getClientIp,
    checkRateLimit,
    normalizePlan,
    gradeToClassKey,
    normalizeGradeName,
    isAdminPasskeyValid,
    isSuperAdminPasskeyValid,
    resolveAdminRole,
    isItemPublishedNow,
    recordStudentActivity,
    issueStudentSessionToken,
    verifyStudentSessionToken,
    parseCookieHeader,
    buildSessionCookieHeader,
    buildClearSessionCookieHeader,
    parseUserAgentDeviceInfo,
    generateSessionId,
    readRoster,
    writeRoster,
    findAccountByEmail,
    deriveStableUserId,
    appendAccountAuditEntry,
    appendRosterAuditEntry,
    normalizeAccountStatus,
    normalizePaymentStatusValue,
    ensureAccessModelDefaults,
    readAcademyState,
    resolveRequestUserStatus,
    resolveRequestUser,
    evaluateItemAccess,
    sanitizeStateForStudent,
    getEffectiveMockTestStatus,
    formatNepalTime,
    reconcileScheduledMockTests
};
