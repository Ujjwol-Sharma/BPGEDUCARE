/**
 * BPG EDUCARE — Durable Cloud Persistence & File Storage Engine (api/_durable-storage.js)
 *
 * Ensures all live data (PDF files & metadata, mock tests & timers, member accounts & Google links,
 * class selections, plans, and payments) survives Vercel Serverless container cold starts and
 * future code deployments.
 *
 * Architecture:
 * - Persists live JSON documents and uploaded PDF binary files to a dedicated data branch (`bpg-live-db`)
 *   via the GitHub Git Data & Raw Contents API (with Vercel builds disabled on `bpg-live-db`).
 * - Isolates Preview deployments (`live-data-preview/`) from Production (`live-data/`).
 * - Confirms uploads/edits ONLY after the atomic durable commit succeeds.
 * - On cold start or redeploy, hydrates from `bpg-live-db` and runs non-destructive additive schema
 *   migrations so new code changes never overwrite live records.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const TMP_PDF_DIR = path.join(os.tmpdir(), 'bpg-pdfs');
const LOCAL_PDF_DIR = path.join(path.resolve(__dirname, '..'), 'data', 'pdfs');
const TMP_COVER_DIR = path.join(os.tmpdir(), 'bpg-covers');
const LOCAL_COVER_DIR = path.join(path.resolve(__dirname, '..'), 'data', 'covers');

function getDurableConfig() {
    const token = String(process.env.GITHUB_PERSIST_TOKEN || process.env.GH_PERSIST_TOKEN || '').trim();
    const repo = String(process.env.GITHUB_PERSIST_REPO || 'Ujjwol-Sharma/BPGEDUCARE').trim();
    const branch = String(process.env.GITHUB_PERSIST_BRANCH || 'bpg-live-db').trim();
    const vercelEnv = String(process.env.VERCEL_ENV || 'production').trim().toLowerCase();
    const prefix = vercelEnv === 'preview' ? 'live-data-preview' : 'live-data';
    return {
        enabled: Boolean(token && repo),
        token,
        repo,
        branch,
        vercelEnv,
        prefix
    };
}

function getGithubHeaders(token, raw = false) {
    return {
        Authorization: `Bearer ${token}`,
        Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'BPG-Educare-Durable-Store/1.0',
        'Content-Type': 'application/json'
    };
}

// Pending durable file writes queued during the current request
const pendingDurableFiles = new Map(); // relativePath -> { buf: Buffer, bestEffort: boolean }
let lastHydratedCommitSha = '';
let lastRefEtag = '';
let lastRefCheckAt = 0;
let lastHydrationAuthoritative = false;
let lastPresenceCommitAt = 0;
const REF_CHECK_TTL_MS = 15000;
const TMP_PRESENCE_PATH = path.join(os.tmpdir(), 'bpg-live-presence.json');

function getLivePresenceMap() {
    if (global.__BPG_LIVE_PRESENCE__ && typeof global.__BPG_LIVE_PRESENCE__ === 'object') {
        return global.__BPG_LIVE_PRESENCE__;
    }
    try {
        if (fs.existsSync(TMP_PRESENCE_PATH)) {
            const parsed = JSON.parse(fs.readFileSync(TMP_PRESENCE_PATH, 'utf8'));
            if (parsed && typeof parsed === 'object') {
                global.__BPG_LIVE_PRESENCE__ = parsed;
                return parsed;
            }
        }
    } catch (e) {}
    global.__BPG_LIVE_PRESENCE__ = {};
    return global.__BPG_LIVE_PRESENCE__;
}

function saveLivePresenceEntry(userId, entry, { persistToCloud = false } = {}) {
    if (!userId || !entry) return;
    const map = getLivePresenceMap();
    map[userId] = entry;
    // Prune entries older than 7 days to keep live-presence.json tiny
    const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
    for (const [k, v] of Object.entries(map)) {
        if (!v || (Date.parse(v.lastActiveAt || '') || 0) < cutoff) delete map[k];
    }
    const serialized = JSON.stringify(map);
    try { fs.writeFileSync(TMP_PRESENCE_PATH, serialized, 'utf8'); } catch (e) {}
    if (persistToCloud) {
        const now = Date.now();
        if ((now - lastPresenceCommitAt) >= 45000) {
            lastPresenceCommitAt = now;
            queueDurableWrite('live-presence.json', serialized, { bestEffort: true });
        }
    }
}

function isDurableHydrationAuthoritative() {
    const cfg = getDurableConfig();
    return !cfg.enabled || Boolean(lastHydrationAuthoritative && lastHydratedCommitSha);
}

function queueDurableWrite(relPath, contentBufferOrStr, opts = {}) {
    const buf = Buffer.isBuffer(contentBufferOrStr)
        ? contentBufferOrStr
        : Buffer.from(String(contentBufferOrStr), 'utf8');
    const prev = pendingDurableFiles.get(relPath);
    const bestEffort = Boolean(opts && opts.bestEffort) && (!prev || prev.bestEffort);
    pendingDurableFiles.set(relPath, { buf, bestEffort });
}

function hasPendingDurableWrites() {
    return pendingDurableFiles.size > 0;
}

function hasRequiredPendingDurableWrites() {
    for (const item of pendingDurableFiles.values()) {
        if (!item.bestEffort) return true;
    }
    return false;
}

/**
 * Extracts any base64 PDF data URLs inside state.portals into durable file storage (`pdfs/<pdfId>.pdf`)
 * while keeping metadata and fast local/memory access intact.
 */
function extractAndQueueDurablePdfFiles(state) {
    if (!state || typeof state !== 'object') return;
    try { if (!fs.existsSync(TMP_PDF_DIR)) fs.mkdirSync(TMP_PDF_DIR, { recursive: true }); } catch (e) {}
    try { if (!fs.existsSync(LOCAL_PDF_DIR)) fs.mkdirSync(LOCAL_PDF_DIR, { recursive: true }); } catch (e) {}
    try { if (!fs.existsSync(TMP_COVER_DIR)) fs.mkdirSync(TMP_COVER_DIR, { recursive: true }); } catch (e) {}
    try { if (!fs.existsSync(LOCAL_COVER_DIR)) fs.mkdirSync(LOCAL_COVER_DIR, { recursive: true }); } catch (e) {}

    const persistedIds = global.__BPG_PERSISTED_PDF_IDS__ || (global.__BPG_PERSISTED_PDF_IDS__ = new Set());
    const persistedCovers = global.__BPG_PERSISTED_COVER_IDS__ || (global.__BPG_PERSISTED_COVER_IDS__ = new Set());

    const processPdfObj = (pdf) => {
        if (!pdf || typeof pdf !== 'object' || !pdf.id) return;
        const safeId = String(pdf.id).replace(/[^a-zA-Z0-9._-]/g, '_');
        const relPdfPath = `pdfs/${safeId}.pdf`;
        pdf.storageKey = relPdfPath;

        const url = String(pdf.fileUrl || '');
        if (url.startsWith('data:application/pdf;base64,')) {
            const b64 = url.slice('data:application/pdf;base64,'.length);
            const buf = Buffer.from(b64, 'base64');
            pdf.fileSizeBytes = buf.length;
            pdf.hasFile = true;
            try { fs.writeFileSync(path.join(TMP_PDF_DIR, `${safeId}.pdf`), buf); } catch (e) {}
            try { fs.writeFileSync(path.join(LOCAL_PDF_DIR, `${safeId}.pdf`), buf); } catch (e) {}
            if (!persistedIds.has(safeId)) {
                queueDurableWrite(relPdfPath, buf);
                persistedIds.add(safeId);
            }
            pdf.fileUrl = '';
        } else if (pdf.storageKey || pdf.hasFile) {
            pdf.hasFile = true;
        }

        // Offload base64 cover images out of academy-state.json into durable covers/ storage for fast initial loads
        const cover = String(pdf.coverImage || '');
        const imgMatch = cover.match(/^data:(image\/(jpeg|jpg|png|webp));base64,(.+)$/i);
        if (imgMatch) {
            const ext = imgMatch[2].toLowerCase() === 'png' ? 'png' : (imgMatch[2].toLowerCase() === 'webp' ? 'webp' : 'jpg');
            const imgBuf = Buffer.from(imgMatch[3], 'base64');
            const relCoverPath = `covers/${safeId}.${ext}`;
            pdf.coverStorageKey = relCoverPath;
            try { fs.writeFileSync(path.join(TMP_COVER_DIR, `${safeId}.${ext}`), imgBuf); } catch (e) {}
            try { fs.writeFileSync(path.join(LOCAL_COVER_DIR, `${safeId}.${ext}`), imgBuf); } catch (e) {}
            if (!persistedCovers.has(safeId)) {
                queueDurableWrite(relCoverPath, imgBuf);
                persistedCovers.add(safeId);
            }
            pdf.coverImage = `/api/content-access?itemType=pdf-cover&pdfId=${encodeURIComponent(safeId)}`;
        }
    };

    if (state.portals && typeof state.portals === 'object') {
        for (const classKey of Object.keys(state.portals)) {
            const portal = state.portals[classKey];
            if (!portal) continue;
            for (const subj of (portal.subjects || [])) {
                for (const lesson of (subj.lessons || [])) {
                    for (const pdf of (lesson.pdfs || [])) {
                        processPdfObj(pdf);
                    }
                }
            }
            for (const note of (portal.notesPdfs || portal.notes || [])) {
                processPdfObj(note);
            }
        }
    }
    for (const o of (Array.isArray(state.olympiadQuestions) ? state.olympiadQuestions : [])) {
        processPdfObj(o);
    }
    for (const q of (Array.isArray(state.questionBank) ? state.questionBank : [])) {
        processPdfObj(q);
    }
}

/**
 * Fetches a raw file from `bpg-live-db` via GitHub Contents API with raw media type (supports up to 100 MB).
 */
async function fetchDurableRawFile(relPath, refShaOrBranch = '') {
    const cfg = getDurableConfig();
    if (!cfg.enabled) return null;
    const fullPath = `${cfg.prefix}/${relPath}`;
    const ref = refShaOrBranch || cfg.branch;
    const url = `https://api.github.com/repos/${cfg.repo}/contents/${encodeURIComponent(fullPath).replace(/%2F/g, '/')}?ref=${encodeURIComponent(ref)}`;
    const resp = await fetch(url, {
        method: 'GET',
        headers: getGithubHeaders(cfg.token, true)
    });
    if (resp.status === 404) return null;
    if (!resp.ok) {
        throw new Error(`GitHub raw fetch failed (${resp.status}) for ${fullPath}`);
    }
    const arrBuf = await resp.arrayBuffer();
    return Buffer.from(arrBuf);
}

/**
 * Loads a PDF binary buffer from `/tmp/bpg-pdfs`, `data/pdfs`, or durable cloud storage `bpg-live-db`.
 */
async function readDurablePdfBuffer(pdfId) {
    const safeId = String(pdfId || '').replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeId) return null;

    for (const candidate of [path.join(TMP_PDF_DIR, `${safeId}.pdf`), path.join(LOCAL_PDF_DIR, `${safeId}.pdf`)]) {
        try {
            if (fs.existsSync(candidate)) {
                return fs.readFileSync(candidate);
            }
        } catch (e) {}
    }

    try {
        const buf = await fetchDurableRawFile(`pdfs/${safeId}.pdf`);
        if (buf && buf.length > 0) {
            try {
                if (!fs.existsSync(TMP_PDF_DIR)) fs.mkdirSync(TMP_PDF_DIR, { recursive: true });
                fs.writeFileSync(path.join(TMP_PDF_DIR, `${safeId}.pdf`), buf);
            } catch (e) {}
            return buf;
        }
    } catch (e) {}
    return null;
}

/**
 * Gets the current head commit SHA and tree SHA of `bpg-live-db`.
 */
async function getDurableBranchRef(cfg, useConditionalEtag = false) {
    const refUrl = `https://api.github.com/repos/${cfg.repo}/git/ref/heads/${encodeURIComponent(cfg.branch)}`;
    const headers = getGithubHeaders(cfg.token, false);
    if (useConditionalEtag && lastRefEtag && lastHydratedCommitSha) {
        // GitHub 304 Not Modified responses consume ZERO API rate-limit quota!
        headers['If-None-Match'] = lastRefEtag;
    }
    const resp = await fetch(refUrl, { method: 'GET', headers });
    if (resp.status === 304 && lastHydratedCommitSha) {
        return lastHydratedCommitSha;
    }
    if (resp.status === 404) return null;
    if (!resp.ok) {
        throw new Error(`Failed to check durable branch ref (${resp.status})`);
    }
    const etag = resp.headers.get('etag');
    if (etag) lastRefEtag = etag;
    const data = await resp.json();
    return data?.object?.sha || null;
}

function mergeRosterConflictSafe(remoteRoster, localRoster) {
    if (!remoteRoster || !Array.isArray(remoteRoster.accounts)) return localRoster;
    if (!localRoster || !Array.isArray(localRoster.accounts)) return remoteRoster;

    const deletedSet = new Set(Array.isArray(localRoster.__deletedUserIds) ? localRoster.__deletedUserIds : []);
    const byKey = new Map();
    const keyOf = (a) => String(a?.canonicalEmail || a?.email || a?.userId || '').trim().toLowerCase();

    for (const rAcc of remoteRoster.accounts) {
        if (!rAcc || deletedSet.has(rAcc.userId)) continue;
        const k = keyOf(rAcc);
        if (k) byKey.set(k, rAcc);
    }

    for (const lAcc of localRoster.accounts) {
        if (!lAcc || deletedSet.has(lAcc.userId)) continue;
        const k = keyOf(lAcc);
        if (!k) continue;
        const rAcc = byKey.get(k);
        if (!rAcc) {
            byKey.set(k, lAcc);
        } else {
            const lUpd = Date.parse(lAcc.updatedAt || lAcc.lastLoginAt || 0) || 0;
            const rUpd = Date.parse(rAcc.updatedAt || rAcc.lastLoginAt || 0) || 0;
            const winner = lUpd >= rUpd ? { ...rAcc, ...lAcc } : { ...lAcc, ...rAcc };
            // Always keep the fresher lastActiveAt
            const lAct = Date.parse(lAcc.lastActiveAt || 0) || 0;
            const rAct = Date.parse(rAcc.lastActiveAt || 0) || 0;
            if (rAct > lAct) {
                winner.lastActiveAt = rAcc.lastActiveAt;
                if (rAcc.currentSection) winner.currentSection = rAcc.currentSection;
                if (rAcc.currentView) winner.currentView = rAcc.currentView;
                if (rAcc.currentDetail) winner.currentDetail = rAcc.currentDetail;
            }
            byKey.set(k, winner);
        }
    }

    const merged = {
        ...remoteRoster,
        ...localRoster,
        revision: Math.max(Number(remoteRoster.revision) || 1, Number(localRoster.revision) || 1) + 1,
        lastUpdated: new Date().toISOString(),
        accounts: Array.from(byKey.values())
    };
    delete merged.__deletedUserIds;
    return merged;
}

function mergeLivePresenceSafe(remoteMap, localMap) {
    const out = { ...(remoteMap && typeof remoteMap === 'object' ? remoteMap : {}) };
    for (const [uid, lVal] of Object.entries(localMap && typeof localMap === 'object' ? localMap : {})) {
        if (!lVal) continue;
        const rVal = out[uid];
        const lTs = Date.parse(lVal.lastActiveAt || 0) || 0;
        const rTs = Date.parse(rVal?.lastActiveAt || 0) || 0;
        if (!rVal || lTs >= rTs) out[uid] = lVal;
    }
    return out;
}

/**
 * Flushes all queued durable writes in a single atomic Git commit on `bpg-live-db`.
 * Automatically rebases & safely merges on concurrent updates so users NEVER see conflict errors.
 */
async function flushPendingDurableCommits() {
    if (pendingDurableFiles.size === 0) return { committed: false };
    const cfg = getDurableConfig();
    let filesToCommit = Array.from(pendingDurableFiles.entries()).map(([relPath, entry]) => ({
        relPath,
        buf: entry.buf,
        bestEffort: Boolean(entry.bestEffort)
    }));
    pendingDurableFiles.clear();

    const allBestEffort = filesToCommit.every(f => f.bestEffort);

    if (!cfg.enabled) {
        return { committed: false, localOnly: true };
    }

    // HARD ANTI-OVERWRITE GUARD: Never commit from a container that failed to hydrate from bpg-live-db!
    if (!lastHydrationAuthoritative || !lastHydratedCommitSha) {
        if (allBestEffort) return { committed: false, skippedBestEffort: true };
        throw new Error('Production cloud store was not hydrated before saving — please retry.');
    }

    for (let attempt = 0; attempt < 4; attempt++) {
        try {
            const headCommitSha = await getDurableBranchRef(cfg, false);

            // If another server instance updated bpg-live-db since we hydrated, automatically merge safely instead of failing!
            if (headCommitSha && lastHydratedCommitSha && headCommitSha !== lastHydratedCommitSha) {
                if (allBestEffort) {
                    // For best-effort live presence, merge with latest remote presence map and proceed cleanly
                    const remotePresBuf = await fetchDurableRawFile('live-presence.json', headCommitSha).catch(() => null);
                    const remotePres = remotePresBuf ? JSON.parse(remotePresBuf.toString('utf8')) : {};
                    filesToCommit = filesToCommit.map(f => {
                        if (f.relPath === 'live-presence.json') {
                            const localPres = JSON.parse(f.buf.toString('utf8'));
                            const mergedPres = mergeLivePresenceSafe(remotePres, localPres);
                            global.__BPG_LIVE_PRESENCE__ = mergedPres;
                            return { ...f, buf: Buffer.from(JSON.stringify(mergedPres), 'utf8') };
                        }
                        return f;
                    });
                } else {
                    const mergedList = [];
                    for (const f of filesToCommit) {
                        if (f.relPath === 'student-roster.json') {
                            const remoteBuf = await fetchDurableRawFile('student-roster.json', headCommitSha).catch(() => null);
                            if (remoteBuf) {
                                const remoteJson = JSON.parse(remoteBuf.toString('utf8'));
                                const localJson = JSON.parse(f.buf.toString('utf8'));
                                const mergedRoster = mergeRosterConflictSafe(remoteJson, localJson);
                                global.__BPG_STUDENT_ROSTER__ = mergedRoster;
                                mergedList.push({ ...f, buf: Buffer.from(JSON.stringify(mergedRoster, null, 2), 'utf8') });
                                continue;
                            }
                        } else if (f.relPath === 'live-presence.json') {
                            const remoteBuf = await fetchDurableRawFile('live-presence.json', headCommitSha).catch(() => null);
                            if (remoteBuf) {
                                const mergedPres = mergeLivePresenceSafe(JSON.parse(remoteBuf.toString('utf8')), JSON.parse(f.buf.toString('utf8')));
                                global.__BPG_LIVE_PRESENCE__ = mergedPres;
                                mergedList.push({ ...f, buf: Buffer.from(JSON.stringify(mergedPres), 'utf8') });
                                continue;
                            }
                        } else if (f.relPath === 'academy-state.json') {
                            const remoteBuf = await fetchDurableRawFile('academy-state.json', headCommitSha).catch(() => null);
                            if (remoteBuf) {
                                const remoteSt = JSON.parse(remoteBuf.toString('utf8'));
                                const localSt = JSON.parse(f.buf.toString('utf8'));
                                // Keep our local mutation authoritative, but bump revision above remote so no stale rev
                                localSt.revision = Math.max(Number(remoteSt.revision) || 1, Number(localSt.revision) || 1) + 1;
                                global.__BPG_ACADEMY_STATE__ = localSt;
                                mergedList.push({ ...f, buf: Buffer.from(JSON.stringify(localSt, null, 2), 'utf8') });
                                continue;
                            }
                        }
                        mergedList.push(f);
                    }
                    filesToCommit = mergedList;
                }
                lastHydratedCommitSha = headCommitSha;
            }

            let baseTreeSha = null;
            if (headCommitSha) {
                const commitResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/commits/${headCommitSha}`, {
                    method: 'GET',
                    headers: getGithubHeaders(cfg.token, false)
                });
                if (commitResp.ok) {
                    const commitJson = await commitResp.json();
                    baseTreeSha = commitJson?.tree?.sha || null;
                }
            }

            // 1. Create Git Blobs in parallel for all modified files
            const treeEntries = await Promise.all(filesToCommit.map(async ({ relPath, buf }) => {
                const blobResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/blobs`, {
                    method: 'POST',
                    headers: getGithubHeaders(cfg.token, false),
                    body: JSON.stringify({
                        content: buf.toString('base64'),
                        encoding: 'base64'
                    })
                });
                if (!blobResp.ok) {
                    const errTxt = await blobResp.text().catch(() => '');
                    throw new Error(`Blob creation failed (${blobResp.status}) for ${relPath}: ${errTxt}`);
                }
                const blobJson = await blobResp.json();
                return {
                    path: `${cfg.prefix}/${relPath}`,
                    mode: '100644',
                    type: 'blob',
                    sha: blobJson.sha
                };
            }));

            // 2. Create Git Tree
            const treeBody = { tree: treeEntries };
            if (baseTreeSha) treeBody.base_tree = baseTreeSha;
            const treeResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/trees`, {
                method: 'POST',
                headers: getGithubHeaders(cfg.token, false),
                body: JSON.stringify(treeBody)
            });
            if (!treeResp.ok) {
                const errTxt = await treeResp.text().catch(() => '');
                throw new Error(`Tree creation failed (${treeResp.status}): ${errTxt}`);
            }
            const treeJson = await treeResp.json();

            // 3. Create Git Commit ([skip ci] prevents Vercel from queueing preview builds on the data branch)
            const commitBody = {
                message: `chore(live-db): persist ${filesToCommit.map(f => f.relPath).join(', ')} [${cfg.vercelEnv}] [skip ci]`,
                tree: treeJson.sha,
                parents: headCommitSha ? [headCommitSha] : []
            };
            const newCommitResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/commits`, {
                method: 'POST',
                headers: getGithubHeaders(cfg.token, false),
                body: JSON.stringify(commitBody)
            });
            if (!newCommitResp.ok) {
                const errTxt = await newCommitResp.text().catch(() => '');
                throw new Error(`Commit creation failed (${newCommitResp.status}): ${errTxt}`);
            }
            const newCommitJson = await newCommitResp.json();

            // 4. Update or Create Branch Ref
            if (headCommitSha) {
                const refResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, {
                    method: 'PATCH',
                    headers: getGithubHeaders(cfg.token, false),
                    body: JSON.stringify({
                        sha: newCommitJson.sha,
                        force: false
                    })
                });
                if (refResp.ok) {
                    lastHydratedCommitSha = newCommitJson.sha;
                    lastRefEtag = '';
                    lastRefCheckAt = Date.now();
                    return { committed: true, sha: newCommitJson.sha };
                }
                if (refResp.status === 422 && attempt < 3) {
                    // Concurrent update on branch ref; loop will fetch new head, merge, and retry!
                    await new Promise(r => setTimeout(r, 120 + attempt * 150));
                    continue;
                }
                const errTxt = await refResp.text().catch(() => '');
                throw new Error(`Ref update failed (${refResp.status}): ${errTxt}`);
            } else {
                const createRefResp = await fetch(`https://api.github.com/repos/${cfg.repo}/git/refs`, {
                    method: 'POST',
                    headers: getGithubHeaders(cfg.token, false),
                    body: JSON.stringify({
                        ref: `refs/heads/${cfg.branch}`,
                        sha: newCommitJson.sha
                    })
                });
                if (createRefResp.ok) {
                    lastHydratedCommitSha = newCommitJson.sha;
                    lastRefCheckAt = Date.now();
                    return { committed: true, sha: newCommitJson.sha };
                }
                const errTxt = await createRefResp.text().catch(() => '');
                throw new Error(`Ref creation failed (${createRefResp.status}): ${errTxt}`);
            }
        } catch (err) {
            if (allBestEffort) {
                console.warn('[DurableStore] Best-effort write skipped:', err.message);
                return { committed: false, skippedBestEffort: true };
            }
            if (attempt >= 3) throw err;
            await new Promise(r => setTimeout(r, 150 + attempt * 150));
        }
    }

    if (allBestEffort) return { committed: false, skippedBestEffort: true };
    throw new Error('Could not commit to durable storage after retries.');
}

/**
 * Non-destructive additive migration: merges live cloud state with any new bundle schema defaults
 * while preserving all live PDFs, mock tests, payments, notifications, and settings.
 */
function mergeLiveStateNonDestructively(cloudState, localState) {
    if (!cloudState || typeof cloudState !== 'object') return localState;
    if (!localState || typeof localState !== 'object') return cloudState;

    // Cloud state (bpg-live-db) is the authoritative live database; only fill missing top-level schema keys from bundle
    const merged = Object.assign({}, localState, cloudState);
    merged.revision = Math.max(Number(cloudState.revision) || 0, Number(localState.revision) || 0);
    merged.mockTests = Array.isArray(cloudState.mockTests) ? cloudState.mockTests : (localState.mockTests || []);
    merged.payments = Array.isArray(cloudState.payments) ? cloudState.payments : (localState.payments || []);

    if (localState.portals && cloudState.portals) {
        merged.portals = Object.assign({}, localState.portals);
        for (const ck of Object.keys(cloudState.portals)) {
            const lp = localState.portals[ck] || {};
            const cp = cloudState.portals[ck] || {};
            merged.portals[ck] = Object.assign({}, lp, cp);
        }
    }

    return merged;
}

/**
 * Checks if `bpg-live-db` has newer state than the current container and hydrates `/tmp` and `global`.
 */
async function ensureDurableStoreHydrated({ TMP_DB_PATH, TMP_ROSTER_PATH, TMP_ATTEMPTS_PATH, DB_PATH, ROSTER_PATH, force = false }) {
    const cfg = getDurableConfig();
    if (!cfg.enabled) {
        lastHydrationAuthoritative = true;
        return false;
    }

    const now = Date.now();
    if (!force && lastHydratedCommitSha && (now - lastRefCheckAt) < REF_CHECK_TTL_MS && global.__BPG_ACADEMY_STATE__ && global.__BPG_STUDENT_ROSTER__) {
        return false;
    }

    try {
        const remoteSha = await getDurableBranchRef(cfg, !force);
        lastRefCheckAt = now;
        if (!remoteSha) {
            lastHydrationAuthoritative = false;
            return false;
        }
        if (remoteSha === lastHydratedCommitSha && global.__BPG_ACADEMY_STATE__ && global.__BPG_STUDENT_ROSTER__) {
            lastHydrationAuthoritative = true;
            return false;
        }

        const [stateBuf, rosterBuf, attemptsBuf, presenceBuf] = await Promise.all([
            fetchDurableRawFile('academy-state.json', remoteSha).catch(() => null),
            fetchDurableRawFile('student-roster.json', remoteSha).catch(() => null),
            fetchDurableRawFile('mock-attempts.json', remoteSha).catch(() => null),
            fetchDurableRawFile('live-presence.json', remoteSha).catch(() => null)
        ]);

        if (presenceBuf) {
            try {
                const cloudPres = JSON.parse(presenceBuf.toString('utf8'));
                const mergedPres = mergeLivePresenceSafe(cloudPres, getLivePresenceMap());
                global.__BPG_LIVE_PRESENCE__ = mergedPres;
                try { fs.writeFileSync(TMP_PRESENCE_PATH, JSON.stringify(mergedPres), 'utf8'); } catch (e) {}
            } catch (e) {}
        }

        if (stateBuf) {
            const cloudState = JSON.parse(stateBuf.toString('utf8'));
            let bundleState = null;
            try {
                if (DB_PATH && fs.existsSync(DB_PATH)) {
                    bundleState = JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
                }
            } catch (e) {}
            const mergedState = mergeLiveStateNonDestructively(cloudState, bundleState);
            try { fs.writeFileSync(TMP_DB_PATH, JSON.stringify(mergedState, null, 2), 'utf8'); } catch (e) {}
            global.__BPG_ACADEMY_STATE__ = null; // Force readAcademyState() to re-normalize from TMP_DB_PATH
        }

        if (rosterBuf) {
            const cloudRoster = JSON.parse(rosterBuf.toString('utf8'));
            try { fs.writeFileSync(TMP_ROSTER_PATH, JSON.stringify(cloudRoster, null, 2), 'utf8'); } catch (e) {}
            global.__BPG_STUDENT_ROSTER__ = null; // Force readRoster() to re-normalize from TMP_ROSTER_PATH
        }

        if (attemptsBuf && TMP_ATTEMPTS_PATH) {
            const cloudAttempts = JSON.parse(attemptsBuf.toString('utf8'));
            try { fs.writeFileSync(TMP_ATTEMPTS_PATH, JSON.stringify(cloudAttempts, null, 2), 'utf8'); } catch (e) {}
            global.__BPG_MOCK_ATTEMPTS__ = null;
        }

        lastHydratedCommitSha = remoteSha;
        lastHydrationAuthoritative = Boolean(rosterBuf || stateBuf);
        return true;
    } catch (err) {
        console.warn('[DurableStore] Hydration check warning:', err.message);
        lastHydrationAuthoritative = false;
        return false;
    }
}

async function readDurableCoverBuffer(pdfId) {
    const safeId = String(pdfId || '').replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!safeId) return null;
    const exts = [
        { ext: 'jpg', mime: 'image/jpeg' },
        { ext: 'png', mime: 'image/png' },
        { ext: 'webp', mime: 'image/webp' }
    ];
    for (const { ext, mime } of exts) {
        for (const dir of [TMP_COVER_DIR, LOCAL_COVER_DIR]) {
            const p = path.join(dir, `${safeId}.${ext}`);
            try {
                if (fs.existsSync(p)) return { buffer: fs.readFileSync(p), mime };
            } catch (e) {}
        }
    }
    for (const { ext, mime } of exts) {
        try {
            const buf = await fetchDurableRawFile(`covers/${safeId}.${ext}`);
            if (buf && buf.length > 0) {
                try {
                    if (!fs.existsSync(TMP_COVER_DIR)) fs.mkdirSync(TMP_COVER_DIR, { recursive: true });
                    fs.writeFileSync(path.join(TMP_COVER_DIR, `${safeId}.${ext}`), buf);
                } catch (e) {}
                return { buffer: buf, mime };
            }
        } catch (e) {}
    }
    return null;
}

module.exports = {
    TMP_PDF_DIR,
    LOCAL_PDF_DIR,
    getDurableConfig,
    isDurableHydrationAuthoritative,
    queueDurableWrite,
    hasPendingDurableWrites,
    hasRequiredPendingDurableWrites,
    getLivePresenceMap,
    saveLivePresenceEntry,
    extractAndQueueDurablePdfFiles,
    readDurablePdfBuffer,
    readDurableCoverBuffer,
    flushPendingDurableCommits,
    ensureDurableStoreHydrated
};
