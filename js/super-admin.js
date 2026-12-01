/* ==========================================================================
   BPG EDUCARE — SUPER ADMIN PORTAL CONTROLLER (js/super-admin.js)
   Strictly authenticated via x-super-admin-key -> /api/super-admin
   ========================================================================== */

const SA_STORAGE_KEY = 'bpg_super_admin_key_session';
let SA_KEY = '';
try { SA_KEY = sessionStorage.getItem(SA_STORAGE_KEY) || ''; } catch (e) {}
let SA_DATA = null;
let saPollTimer = null;

function saEsc(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function saToast(msg, type = 'info') {
    const mount = document.getElementById('adminToastContainer');
    if (!mount) return;
    const div = document.createElement('div');
    div.className = `adm-toast ${type}`;
    div.textContent = msg;
    mount.appendChild(div);
    setTimeout(() => div.remove(), 3800);
}

function toggleSuperAdminTheme() {
    const next = (document.documentElement.getAttribute('data-theme') || 'light') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem('bpg_theme', next); } catch (e) {}
}

function saHeaders() {
    return { 'Content-Type': 'application/json', 'x-super-admin-key': SA_KEY };
}

async function handleSuperAdminLogin(e) {
    if (e) e.preventDefault();
    const key = (document.getElementById('superAdminPasskeyInput')?.value || '').trim();
    const errEl = document.getElementById('superAdminLoginError');
    if (errEl) errEl.style.display = 'none';
    if (!key) return;
    const btn = document.getElementById('superAdminLoginBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Verifying...'; }
    try {
        const res = await fetch('/api/super-admin?_t=' + Date.now(), {
            cache: 'no-store',
            headers: { 'x-super-admin-key': key }
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
            throw new Error(data.error || 'Invalid Super Admin passkey.');
        }
        SA_KEY = key;
        try { sessionStorage.setItem(SA_STORAGE_KEY, key); } catch (e2) {}
        SA_DATA = data;
        document.getElementById('superAdminLoginSplash').style.display = 'none';
        document.getElementById('superAdminShell').style.display = 'block';
        renderAllSaViews();
        startSaPolling();
    } catch (err) {
        if (errEl) { errEl.textContent = err.message; errEl.style.display = 'block'; }
    } finally {
        if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> Unlock Super Admin Portal'; }
    }
}

function lockSuperAdminSession() {
    SA_KEY = '';
    try { sessionStorage.removeItem(SA_STORAGE_KEY); } catch (e) {}
    if (saPollTimer) clearInterval(saPollTimer);
    document.getElementById('superAdminShell').style.display = 'none';
    document.getElementById('superAdminLoginSplash').style.display = 'flex';
}

async function loadSuperAdminData(silent = false) {
    if (!SA_KEY) return;
    try {
        const res = await fetch('/api/super-admin?_t=' + Date.now(), {
            cache: 'no-store',
            headers: { 'x-super-admin-key': SA_KEY }
        });
        if (res.status === 403 || res.status === 401) {
            lockSuperAdminSession();
            return;
        }
        const data = await res.json();
        if (res.ok && data.ok) {
            SA_DATA = data;
            renderAllSaViews();
            const statusEl = document.getElementById('saSyncStatus');
            if (statusEl) statusEl.textContent = 'Synced · ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        }
    } catch (e) {
        if (!silent) saToast('Could not refresh Super Admin data.', 'error');
    }
}

function startSaPolling() {
    if (saPollTimer) clearInterval(saPollTimer);
    saPollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') loadSuperAdminData(true);
    }, 5000);
}

function switchSaTab(tab) {
    ['users', 'admins', 'scheduled', 'audit', 'system'].forEach(t => {
        document.getElementById(`saTabBtn-${t}`)?.classList.toggle('active', t === tab);
        document.getElementById(`saPane-${t}`)?.classList.toggle('active', t === tab);
    });
}

function formatSaDuration(seconds) {
    const sec = Math.max(0, Number(seconds) || 0);
    if (sec < 60) return `${sec}s`;
    const mins = Math.floor(sec / 60);
    const remS = sec % 60;
    if (mins < 60) return `${mins}m ${remS}s`;
    const hrs = Math.floor(mins / 60);
    return `${hrs}h ${mins % 60}m`;
}

function renderAllSaViews() {
    if (!SA_DATA) return;
    renderSaKpis();
    renderSaLiveOnline();
    renderSaUsersTable();
    renderSaAdmins();
    renderSaScheduled();
    renderSaAudit();
    renderSaSystemControls();
}

function formatSaPlanBadge(plan) {
    const p = String(plan || 'free').toLowerCase();
    const label = p === 'diamond' ? 'Topper' : (p === 'gold' ? 'Padandas' : (p === 'note' ? 'Note' : 'Free'));
    return `<span class="sa-plan-badge ${p}">${label}</span>`;
}

function renderSaLiveOnline() {
    const mount = document.getElementById('saLiveOnlineMount');
    if (!mount || !SA_DATA) return;
    const online = (SA_DATA.accounts || []).filter(a => a.isOnline);
    if (online.length === 0) {
        mount.innerHTML = '<div style="padding:14px; font-size:0.84rem; color:var(--adm-text-muted);">No students currently active in the last 60 seconds. Active students appear here automatically within seconds.</div>';
        return;
    }
    mount.innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Student &amp; Plan</th><th>Live Activity</th><th>Status</th><th>Device &amp; IP</th><th>Online For</th><th>Quick Actions</th></tr></thead><tbody>
        ${online.map(a => {
            const uid = saEsc(a.userId);
            const liveText = a.currentView && a.currentDetail
                ? `${a.currentView} → ${a.currentDetail}`
                : (a.currentSection || a.currentView || 'Active on Portal');
            const isIdle = a.tabStatus === 'Idle';
            return `<tr>
                <td>
                    <div><span class="sa-pulse-dot"></span><strong>${saEsc(a.name)}</strong> <small>@${saEsc(a.username)}</small></div>
                    <small style="color:var(--adm-text-muted);">${saEsc(a.email)}</small><br>
                    <small>${saEsc(a.grade || a.classKey)}</small> ${formatSaPlanBadge(a.plan)}
                </td>
                <td><span class="sa-live-pill"><i class="fa-solid fa-bolt" aria-hidden="true"></i> ${saEsc(liveText)}</span></td>
                <td><span class="sa-status-badge ${isIdle ? 'idle' : 'active'}">${isIdle ? 'Idle' : 'Active'}</span></td>
                <td style="font-size:0.76rem;">${saEsc(a.deviceInfo || 'Unknown')}<br><code>${saEsc(a.ipAddress || '—')}</code></td>
                <td><span class="adm-status-pill open">${formatSaDuration(a.onlineDurationSeconds)}</span></td>
                <td>
                    <div class="sa-action-bar">
                        <button type="button" class="sa-btn-mini primary" onclick="openSaInspector('${uid}')">Inspect</button>
                        <button type="button" class="sa-btn-mini" onclick="saSendLiveAlertPrompt('${uid}', '${saEsc(a.username)}')">Send Live Alert</button>
                        <button type="button" class="sa-btn-mini danger" onclick="saPostAction('FORCE_LOGOUT_USER', { userId: '${uid}' })">Force Logout</button>
                    </div>
                </td>
            </tr>`;
        }).join('')}
    </tbody></table></div>`;
}

function renderSaKpis() {
    const mount = document.getElementById('saKpiMount');
    if (!mount || !SA_DATA?.stats) return;
    const s = SA_DATA.stats;
    mount.innerHTML = `
        <div class="sa-kpi-card"><div class="sa-kpi-label"><span class="sa-pulse-dot"></span>Online Right Now</div><div class="sa-kpi-val" style="color:#16a34a;">${s.onlineNow || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">Reading PDFs Now</div><div class="sa-kpi-val" style="color:#4f46e5;">${s.readingPdfsNow || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">In Mock Tests Now</div><div class="sa-kpi-val" style="color:#0284c7;">${s.inMockTestsNow || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">On Checkout Now</div><div class="sa-kpi-val" style="color:#d97706;">${s.onCheckoutNow || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">Total Students</div><div class="sa-kpi-val">${s.totalUsers || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">Note / Padandas / Topper</div><div class="sa-kpi-val">${s.noteCount || 0} / ${s.padandasCount || 0} / ${s.topperCount || 0}</div></div>
        <div class="sa-kpi-card"><div class="sa-kpi-label">Fraud Flagged</div><div class="sa-kpi-val" style="color:${(s.fraudFlaggedCount || 0) > 0 ? '#dc2626' : 'inherit'};">${s.fraudFlaggedCount || 0}</div></div>
    `;
}

function renderSaUsersTable() {
    const tbody = document.getElementById('saUsersTbody');
    if (!tbody || !SA_DATA) return;
    const q = (document.getElementById('saUserSearch')?.value || '').trim().toLowerCase();
    const fClass = document.getElementById('saFilterClass')?.value || 'all';
    const fPlan = document.getElementById('saFilterPlan')?.value || 'all';
    const fOtp = document.getElementById('saFilterOtp')?.value || 'all';
    const fTerms = document.getElementById('saFilterTerms')?.value || 'all';
    const fOnline = document.getElementById('saFilterOnline')?.value || 'all';

    const list = (SA_DATA.accounts || []).filter(a => {
        if (fClass !== 'all' && a.classKey !== fClass) return false;
        if (fPlan !== 'all' && a.plan !== fPlan) return false;
        if (fOtp === 'yes' && a.otpVerified !== true) return false;
        if (fOtp === 'no' && a.otpVerified === true) return false;
        if (fTerms === 'yes' && a.termsAccepted !== true) return false;
        if (fTerms === 'no' && a.termsAccepted === true) return false;
        if (fOnline === 'online' && !a.isOnline) return false;
        if (q) {
            const hay = `${a.name} ${a.username} ${a.email} ${a.userId} ${a.ipAddress} ${a.currentSection} ${a.deviceInfo}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (list.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:22px; color:var(--adm-text-muted);">No matching students found.</td></tr>';
        return;
    }

    tbody.innerHTML = list.map(a => {
        const uid = saEsc(a.userId);
        const planLbl = a.plan === 'diamond' ? 'Topper' : (a.plan === 'gold' ? 'Padandas' : 'Free');
        const lastActive = a.lastActiveAt ? new Date(a.lastActiveAt).toLocaleString() : 'Never';
        const isSusp = a.accountStatus === 'suspended';
        const logs = Array.isArray(a.activityLog) ? a.activityLog.slice(0, 3) : [];
        return `
            <tr>
                <td>
                    <div><span class="${a.isOnline ? 'sa-online-dot' : 'sa-offline-dot'}"></span><strong>${saEsc(a.name)}</strong> <small>@${saEsc(a.username)}</small></div>
                    <small style="color:var(--adm-text-muted);">${saEsc(a.email)}</small><br>
                    <code style="font-size:0.7rem;">${uid}</code>
                </td>
                <td>
                    <div style="display:flex; flex-direction:column; gap:5px; max-width:140px;">
                        <select class="adm-select" style="padding:4px 6px; font-size:0.76rem;" onchange="saUpdateUser('${uid}', { classKey: this.value })">
                            <option value="class-12" ${a.classKey === 'class-12' ? 'selected' : ''}>Class 12</option>
                            <option value="class-11" ${a.classKey === 'class-11' ? 'selected' : ''}>Class 11</option>
                            <option value="class-10" ${a.classKey === 'class-10' ? 'selected' : ''}>Class 10</option>
                            <option value="after-12" ${a.classKey === 'after-12' ? 'selected' : ''}>IOE</option>
                        </select>
                        <select class="adm-select" style="padding:4px 6px; font-size:0.76rem;" onchange="saUpdateUser('${uid}', { plan: this.value })">
                            <option value="free" ${a.plan === 'free' ? 'selected' : ''}>Free</option>
                            <option value="note" ${a.plan === 'note' ? 'selected' : ''}>Note (Rs. 500)</option>
                            <option value="gold" ${a.plan === 'gold' ? 'selected' : ''}>Padandas</option>
                            <option value="diamond" ${a.plan === 'diamond' ? 'selected' : ''}>Topper</option>
                        </select>
                        <label style="font-size:0.74rem; display:inline-flex; align-items:center; gap:5px; cursor:pointer;">
                            <input type="checkbox" ${a.ioeAccess || a.plan === 'diamond' ? 'checked' : ''} onchange="saUpdateUser('${uid}', { ioeAccess: this.checked })"> IOE Access
                        </label>
                    </div>
                </td>
                <td style="font-size:0.78rem;">
                    <div>OTP: <strong style="color:${a.otpVerified ? '#16a34a' : '#d97706'};">${a.otpVerified ? 'Verified' : 'Unverified'}</strong>
                        <button type="button" class="sa-btn-mini" style="margin-left:4px;" onclick="saUpdateUser('${uid}', { otpVerified: ${!a.otpVerified} })">${a.otpVerified ? 'Revoke' : 'Verify'}</button>
                    </div>
                    <div style="margin-top:4px;">Terms: <strong style="color:${a.termsAccepted ? '#16a34a' : '#dc2626'};">${a.termsAccepted ? 'Accepted' : 'Pending'}</strong></div>
                    <div style="margin-top:4px;">Status: <strong style="color:${isSusp ? '#dc2626' : '#16a34a'};">${isSusp ? 'Suspended' : 'Active'}</strong></div>
                    <div style="margin-top:4px;">Fake Strikes: <strong style="color:${(a.fakePaymentStrikes || 0) > 0 ? '#dc2626' : 'inherit'};">${a.fakePaymentStrikes || 0}/3${a.paymentBlocked ? ' (BLOCKED)' : ''}</strong>
                        ${(a.fakePaymentStrikes || 0) > 0 || a.paymentBlocked ? `<button type="button" class="sa-btn-mini" style="margin-left:4px;" onclick="saPostAction('RESET_PAYMENT_STRIKES', { userId: '${uid}' })">Clear</button>` : ''}
                    </div>
                    ${a.mustChangePassword ? '<div style="color:#d97706; font-weight:700; margin-top:2px;">Must Change Pwd</div>' : ''}
                </td>
                <td style="font-size:0.76rem; max-width:260px;">
                    <div><strong>${saEsc(a.currentSection || 'Idle')}</strong>${a.isOnline ? ` <span style="color:#16a34a; font-weight:700;">(${formatSaDuration(a.onlineDurationSeconds)})</span>` : ''}</div>
                    <div style="color:var(--adm-text-muted);">${saEsc(a.deviceInfo || 'Unknown')} &middot; IP: <code>${saEsc(a.ipAddress || '—')}</code></div>
                    <div style="color:var(--adm-text-muted);">Last active: ${saEsc(lastActive)}</div>
                    ${logs.length ? `<details style="margin-top:4px;"><summary style="cursor:pointer;">Activity Timeline (${a.activityLog.length})</summary>${a.activityLog.slice(0, 12).map(l => `<div style="font-size:0.7rem; padding:2px 0; border-bottom:1px dashed var(--adm-border);">${saEsc(l.section)} · <small>${new Date(l.at).toLocaleString()}</small></div>`).join('')}</details>` : ''}
                </td>
                <td>
                    <div class="sa-action-bar">
                        <button type="button" class="sa-btn-mini primary" onclick="openSaInspector('${uid}')">Inspect</button>
                        <button type="button" class="sa-btn-mini" onclick="saSendLiveAlertPrompt('${uid}', '${saEsc(a.username)}')">Live Alert</button>
                        <button type="button" class="sa-btn-mini" onclick="saPostAction('FORCE_LOGOUT_USER', { userId: '${uid}' })">Force Logout</button>
                        <button type="button" class="sa-btn-mini" onclick="saSetTempPassword('${uid}', '${saEsc(a.username)}')">Temp Pwd</button>
                        <button type="button" class="sa-btn-mini ${isSusp ? '' : 'danger'}" onclick="saToggleSuspend('${uid}', '${saEsc(a.username)}', ${isSusp})">${isSusp ? 'Unsuspend' : 'Suspend'}</button>
                        <button type="button" class="sa-btn-mini danger" onclick="saDeleteUser('${uid}', '${saEsc(a.username)}')">Delete</button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

async function saPostAction(action, payload = {}) {
    try {
        const res = await fetch('/api/super-admin', {
            method: 'POST',
            headers: saHeaders(),
            body: JSON.stringify({ action, ...payload })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Action failed.');
        saToast(data.message || 'Done.');
        await loadSuperAdminData(true);
        return data;
    } catch (err) {
        saToast(err.message, 'error');
        return null;
    }
}

async function saUpdateUser(userId, fields) {
    return saPostAction('UPDATE_USER_FULL', { userId, ...fields });
}

async function saSetTempPassword(userId, username) {
    const custom = prompt(`Set a temporary one-time password for @${username} (leave blank to auto-generate a secure code):`, '');
    if (custom === null) return;
    const data = await saPostAction('SET_TEMP_PASSWORD', { userId, tempPassword: custom.trim() });
    if (data && data.tempPassword) {
        prompt(`Temporary one-time password for @${username} (copy and share securely; stored strictly hashed; user MUST set a new password on next login):`, data.tempPassword);
    }
}

async function saDeleteUser(userId, username) {
    const typed = prompt(`SAFEGUARD: Type "${username}" to permanently DELETE @${username}. This cannot be undone:`, '');
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== String(username || '').trim().toLowerCase()) {
        saToast('Username did not match — deletion cancelled.', 'error');
        return;
    }
    const res = await saPostAction('DELETE_USER', { userId });
    if (res && res.ok) closeSaInspector();
}

async function saToggleSuspend(userId, username, currentlySuspended) {
    if (currentlySuspended) {
        await saUpdateUser(userId, { accountStatus: 'active', suspensionReason: '' });
    } else {
        const reason = prompt(`Suspend @${username}. Enter reason shown if they try to log in:`, 'Violation of BPG EDUCARE Terms & Conditions');
        if (reason === null) return;
        await saUpdateUser(userId, { accountStatus: 'suspended', suspensionReason: reason.trim() });
    }
    if (saInspectorUserId === userId) openSaInspector(userId);
}

async function saSendLiveAlertPrompt(userId, username) {
    const title = prompt(`Live Pop-Up Title for @${username}:`, 'Notice from BPG EDUCARE Admin');
    if (title === null) return;
    const message = prompt(`Message to show live on @${username}'s screen:`, '');
    if (!message || !message.trim()) return;
    await saPostAction('SEND_LIVE_ALERT', { userId, title: title.trim(), message: message.trim() });
}

let saInspectorUserId = '';
let saInspectorData = null;

function closeSaInspector() {
    saInspectorUserId = '';
    document.getElementById('saInspectorDrawer')?.classList.remove('open');
}

async function openSaInspector(userId) {
    saInspectorUserId = userId;
    const drawer = document.getElementById('saInspectorDrawer');
    const body = document.getElementById('saInspectorBody');
    const title = document.getElementById('saInspectorTitle');
    const sub = document.getElementById('saInspectorSubtitle');
    if (!drawer || !body) return;
    drawer.classList.add('open');
    body.innerHTML = '<div style="padding:28px; text-align:center; color:var(--adm-text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> Loading complete user telemetry...</div>';
    try {
        const res = await fetch('/api/super-admin', {
            method: 'POST',
            headers: saHeaders(),
            body: JSON.stringify({ action: 'INSPECT_USER', userId })
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.account) throw new Error(data.error || 'Could not inspect user.');
        saInspectorData = data;
        if (title) title.textContent = `${data.account.name} (@${data.account.username})`;
        if (sub) sub.textContent = `${data.account.email} · ${data.account.userId}`;
        renderSaInspectorBody();
    } catch (err) {
        body.innerHTML = `<div style="padding:20px; color:#dc2626;">${saEsc(err.message)}</div>`;
    }
}

function renderSaInspectorBody() {
    const body = document.getElementById('saInspectorBody');
    if (!body || !saInspectorData?.account) return;
    const a = saInspectorData.account;
    const pays = Array.isArray(saInspectorData.payments) ? saInspectorData.payments : [];
    const attempts = Array.isArray(saInspectorData.mockAttempts) ? saInspectorData.mockAttempts : [];
    const uid = saEsc(a.userId);
    const isSusp = a.accountStatus === 'suspended';
    const expiryDateVal = a.planExpiresAt ? String(a.planExpiresAt).slice(0, 10) : '';

    body.innerHTML = `
        <div class="sa-drawer-section">
            <h4>Account Overview</h4>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:8px; font-size:0.8rem;">
                <div><strong>Status:</strong> <span style="color:${isSusp ? '#dc2626' : '#16a34a'}; font-weight:700;">${isSusp ? 'Suspended' : 'Active'}</span>${a.isOnline ? ` · <span style="color:#16a34a;">Online (${formatSaDuration(a.onlineDurationSeconds)})</span>` : ''}</div>
                <div><strong>Auth Provider:</strong> ${saEsc(a.authProvider || 'Gmail')}</div>
                <div><strong>OTP Verified:</strong> ${a.otpVerified ? 'Yes' : 'No'}</div>
                <div><strong>Terms:</strong> ${a.termsAccepted ? `Accepted (${saEsc(a.termsVersion || 'v1')})` : 'Pending'}</div>
                <div><strong>Last Login:</strong> ${a.lastLoginAt ? new Date(a.lastLoginAt).toLocaleString() : '—'}</div>
                <div><strong>Device &amp; IP:</strong> ${saEsc(a.deviceInfo || 'Unknown')} · <code>${saEsc(a.ipAddress || '—')}</code></div>
                <div><strong>Fake Strikes:</strong> <strong style="color:${a.fakePaymentStrikes > 0 ? '#dc2626' : 'inherit'};">${a.fakePaymentStrikes || 0}/3</strong>${a.paymentBlocked ? ' (BLOCKED)' : ''}</div>
                <div><strong>Live Now:</strong> ${saEsc(a.currentSection || 'Idle')}</div>
            </div>
            ${a.suspensionReason ? `<div style="margin-top:8px; padding:8px 10px; border-radius:8px; background:rgba(220,38,38,0.1); color:#dc2626; font-size:0.8rem;"><strong>Suspension Reason:</strong> ${saEsc(a.suspensionReason)}</div>` : ''}
        </div>

        <div class="sa-drawer-section">
            <h4>Instant Plan, Expiry &amp; Access Controls</h4>
            <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(145px, 1fr)); gap:8px; margin-bottom:10px;">
                <div>
                    <label class="adm-label">Plan</label>
                    <select id="saInspPlan" class="adm-select">
                        <option value="free" ${a.plan === 'free' ? 'selected' : ''}>Free</option>
                        <option value="note" ${a.plan === 'note' ? 'selected' : ''}>Note (Rs. 500)</option>
                        <option value="gold" ${a.plan === 'gold' ? 'selected' : ''}>Padandas (Rs. 1,999)</option>
                        <option value="diamond" ${a.plan === 'diamond' ? 'selected' : ''}>Topper (Rs. 2,999)</option>
                    </select>
                </div>
                <div>
                    <label class="adm-label">Class</label>
                    <select id="saInspClass" class="adm-select">
                        <option value="class-12" ${a.classKey === 'class-12' ? 'selected' : ''}>Class 12</option>
                        <option value="class-11" ${a.classKey === 'class-11' ? 'selected' : ''}>Class 11</option>
                        <option value="class-10" ${a.classKey === 'class-10' ? 'selected' : ''}>Class 10</option>
                        <option value="after-12" ${a.classKey === 'after-12' ? 'selected' : ''}>IOE</option>
                    </select>
                </div>
                <div>
                    <label class="adm-label">Plan Expiry Date</label>
                    <input type="date" id="saInspExpiry" class="adm-input" value="${saEsc(expiryDateVal)}">
                </div>
            </div>
            <div style="display:flex; gap:14px; flex-wrap:wrap; align-items:center; margin-bottom:12px; font-size:0.82rem;">
                <label style="cursor:pointer;"><input type="checkbox" id="saInspIoe" ${a.ioeAccess || a.plan === 'diamond' ? 'checked' : ''}> IOE Access</label>
                <label style="cursor:pointer;"><input type="checkbox" id="saInspOtp" ${a.otpVerified ? 'checked' : ''}> OTP Verified</label>
                <button type="button" class="btn-adm-dark" style="padding:6px 14px; font-size:0.8rem;" onclick="saveSaInspectorProfile('${uid}')">Save Changes</button>
            </div>
            <div class="sa-action-bar">
                <button type="button" class="sa-btn-mini primary" onclick="saSendLiveAlertPrompt('${uid}', '${saEsc(a.username)}')">Send Live Alert / Pop-Up</button>
                <button type="button" class="sa-btn-mini" onclick="saSetTempPassword('${uid}', '${saEsc(a.username)}')">Set Temp One-Time Password</button>
                <button type="button" class="sa-btn-mini" onclick="saPostAction('SEND_RESET_OTP', { userId: '${uid}' })">Send Reset OTP</button>
                <button type="button" class="sa-btn-mini" onclick="saPostAction('FORCE_PASSWORD_RESET', { userId: '${uid}' })">Force Password Reset</button>
                <button type="button" class="sa-btn-mini" onclick="saPostAction('FORCE_LOGOUT_USER', { userId: '${uid}' })">Force Logout</button>
                <button type="button" class="sa-btn-mini" onclick="saPostAction('RESET_PAYMENT_STRIKES', { userId: '${uid}' }).then(() => openSaInspector('${uid}'))">Reset Strikes</button>
                <button type="button" class="sa-btn-mini ${isSusp ? '' : 'danger'}" onclick="saToggleSuspend('${uid}', '${saEsc(a.username)}', ${isSusp})">${isSusp ? 'Unsuspend' : 'Suspend / Ban'}</button>
                <button type="button" class="sa-btn-mini danger" onclick="saDeleteUser('${uid}', '${saEsc(a.username)}')">Delete Account</button>
            </div>
        </div>

        <div class="sa-drawer-section">
            <h4>Complete Activity &amp; Audit Timeline</h4>
            <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
                <input type="search" id="saTimelineSearch" class="adm-input" style="flex:1; min-width:160px; padding:6px 10px; font-size:0.8rem;" placeholder="Search timeline..." oninput="renderSaInspectorTimeline()">
                <select id="saTimelineCat" class="adm-select" style="width:auto; padding:6px 10px; font-size:0.8rem;" onchange="renderSaInspectorTimeline()">
                    <option value="all">All Events</option>
                    <option value="pdf">PDFs</option>
                    <option value="mock">Mock Tests</option>
                    <option value="payment">Payments</option>
                    <option value="protection">Protection Shields</option>
                    <option value="audit">Admin / Auth Audit</option>
                </select>
            </div>
            <div id="saInspectorTimelineMount" style="max-height:240px; overflow-y:auto;"></div>
        </div>

        <div class="sa-drawer-section">
            <h4>Mock Test Attempts (${attempts.length})</h4>
            ${attempts.length === 0 ? '<div style="font-size:0.8rem; color:var(--adm-text-muted);">No mock test attempts recorded.</div>' : `
                <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Test</th><th>Score</th><th>Status</th><th>Date</th></tr></thead><tbody>
                    ${attempts.map(m => `<tr><td>${saEsc(m.testTitle)}</td><td><strong>${m.score}/${m.total} (${m.percentage}%)</strong></td><td>${m.submitted ? 'Submitted' : 'In Progress'}</td><td><small>${m.submittedAt ? new Date(m.submittedAt).toLocaleString() : '—'}</small></td></tr>`).join('')}
                </tbody></table></div>
            `}
        </div>

        <div class="sa-drawer-section">
            <h4>Payment &amp; Receipt History (${pays.length})</h4>
            ${pays.length === 0 ? '<div style="font-size:0.8rem; color:var(--adm-text-muted);">No payment orders on record for this user.</div>' : `
                <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Order / Token</th><th>Plan &amp; Amt</th><th>Tx Code</th><th>Status</th><th>Receipt</th></tr></thead><tbody>
                    ${pays.map(p => `<tr>
                        <td><code>${saEsc(p.orderId || p.id)}</code>${p.verifyToken ? `<br><code style="color:#4f46e5;">${saEsc(p.verifyToken)}</code>` : ''}</td>
                        <td>${saEsc(p.planLabel || p.planName)} · <strong>${saEsc(p.amount)}</strong></td>
                        <td><code>${saEsc(p.txCode || p.transactionId || '—')}</code></td>
                        <td>${saEsc(p.status)}${p.flaggedFake ? ' <strong style="color:#dc2626;">(FAKE)</strong>' : ''}</td>
                        <td>${p.receiptImage ? `<a href="${p.receiptImage}" target="_blank" rel="noopener" class="sa-btn-mini">View Receipt</a>` : '—'}</td>
                    </tr>`).join('')}
                </tbody></table></div>
            `}
        </div>
    `;
    renderSaInspectorTimeline();
}

function renderSaInspectorTimeline() {
    const mount = document.getElementById('saInspectorTimelineMount');
    if (!mount || !saInspectorData?.account) return;
    const a = saInspectorData.account;
    const q = (document.getElementById('saTimelineSearch')?.value || '').trim().toLowerCase();
    const cat = document.getElementById('saTimelineCat')?.value || 'all';
    const combined = [
        ...(Array.isArray(a.activityLog) ? a.activityLog.map(x => ({ at: x.at, cat: x.type || 'view', title: x.section || x.view || 'Activity', meta: `${x.device || ''} · ${x.ip || ''}` })) : []),
        ...(Array.isArray(a.auditLog) ? a.auditLog.map(x => ({ at: x.timestamp, cat: 'audit', title: `[${x.action}] ${x.details}`, meta: x.actor || 'System' })) : [])
    ].sort((x, y) => Date.parse(y.at || 0) - Date.parse(x.at || 0));

    const filtered = combined.filter(ev => {
        if (cat !== 'all') {
            const hay = `${ev.cat} ${ev.title}`.toLowerCase();
            if (cat === 'pdf' && !/pdf|concept|key points|practice/.test(hay)) return false;
            if (cat === 'mock' && !/mock/.test(hay)) return false;
            if (cat === 'payment' && !/pay|order|strike/.test(hay)) return false;
            if (cat === 'protection' && !/shield|screenshot|capture|protection/.test(hay)) return false;
            if (cat === 'audit' && ev.cat !== 'audit') return false;
        }
        if (q && !`${ev.title} ${ev.meta}`.toLowerCase().includes(q)) return false;
        return true;
    });

    if (filtered.length === 0) {
        mount.innerHTML = '<div style="font-size:0.8rem; color:var(--adm-text-muted); padding:8px 0;">No matching timeline events.</div>';
        return;
    }
    mount.innerHTML = filtered.slice(0, 50).map(ev => `
        <div style="padding:7px 0; border-bottom:1px dashed var(--adm-border); font-size:0.78rem;">
            <div><strong>${saEsc(ev.title)}</strong></div>
            <div style="color:var(--adm-text-muted); font-size:0.72rem;">${ev.at ? new Date(ev.at).toLocaleString() : ''} &middot; ${saEsc(ev.meta)}</div>
        </div>
    `).join('');
}

async function saveSaInspectorProfile(userId) {
    const plan = document.getElementById('saInspPlan')?.value;
    const classKey = document.getElementById('saInspClass')?.value;
    const rawExp = document.getElementById('saInspExpiry')?.value || '';
    const planExpiresAt = rawExp ? new Date(rawExp + 'T23:59:59+05:45').toISOString() : '';
    const ioeAccess = Boolean(document.getElementById('saInspIoe')?.checked);
    const otpVerified = Boolean(document.getElementById('saInspOtp')?.checked);
    await saUpdateUser(userId, { plan, classKey, planExpiresAt, ioeAccess, otpVerified });
    await openSaInspector(userId);
}

function exportSaUsersCsv() {
    const list = Array.isArray(SA_DATA?.accounts) ? SA_DATA.accounts : [];
    if (!list.length) { saToast('No users to export.', 'error'); return; }
    const headers = ['UserId', 'Name', 'Username', 'Email', 'Class', 'Plan', 'IOEAccess', 'OTPVerified', 'TermsAccepted', 'Status', 'FakeStrikes', 'OnlineNow', 'CurrentSection', 'Device', 'IP', 'LastActiveAt'];
    const escCsv = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = list.map(a => [
        a.userId, a.name, a.username, a.email, a.grade || a.classKey, a.plan,
        a.ioeAccess ? 'YES' : 'NO', a.otpVerified ? 'YES' : 'NO', a.termsAccepted ? 'YES' : 'NO',
        a.accountStatus || 'active', a.fakePaymentStrikes || 0, a.isOnline ? 'ONLINE' : 'OFFLINE',
        a.currentSection || '', a.deviceInfo || '', a.ipAddress || '', a.lastActiveAt || ''
    ].map(escCsv).join(','));
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bpg-superadmin-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    saToast('Exported Users & Activity CSV.');
}

function renderSaAdmins() {
    const mount = document.getElementById('saAdminsMount');
    if (!mount || !SA_DATA) return;
    const admins = Array.isArray(SA_DATA.adminUsers) ? SA_DATA.adminUsers : [];
    if (admins.length === 0) {
        mount.innerHTML = '<div style="padding:16px; color:var(--adm-text-muted);">No delegated regular Admin accounts yet (Master Admin passkey remains active). Create one above.</div>';
        return;
    }
    mount.innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Admin</th><th>Permissions</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${admins.map(a => `
            <tr>
                <td><strong>${saEsc(a.name)}</strong><br><small>${saEsc(a.email || '—')}</small></td>
                <td><code>${saEsc((a.permissions || []).join(', '))}</code></td>
                <td><span class="adm-status-pill ${a.active !== false ? 'open' : 'locked'}">${a.active !== false ? 'Active' : 'Revoked'}</span></td>
                <td>
                    ${a.active !== false
                        ? `<button type="button" class="sa-btn-mini danger" onclick="saPostAction('REVOKE_ADMIN', { adminId: '${saEsc(a.id)}' })">Revoke</button>`
                        : `<button type="button" class="sa-btn-mini primary" onclick="saPostAction('UPDATE_ADMIN', { adminId: '${saEsc(a.id)}', active: true })">Re-Activate</button>`}
                </td>
            </tr>
        `).join('')}
    </tbody></table></div>`;
}

async function handleSaCreateAdmin(e) {
    if (e) e.preventDefault();
    const name = document.getElementById('saNewAdminName')?.value.trim();
    const email = document.getElementById('saNewAdminEmail')?.value.trim();
    const passkey = document.getElementById('saNewAdminPasskey')?.value.trim();
    const permissions = (document.getElementById('saNewAdminPerms')?.value || '').split(',').map(s => s.trim()).filter(Boolean);
    const data = await saPostAction('CREATE_ADMIN', { name, email, passkey, permissions });
    if (data && data.ok) {
        e.target.reset();
    }
}

function renderSaScheduled() {
    const mount = document.getElementById('saScheduledMount');
    if (!mount || !SA_DATA) return;
    const list = Array.isArray(SA_DATA.scheduledQueue) ? SA_DATA.scheduledQueue : [];
    if (list.length === 0) {
        mount.innerHTML = '<div style="padding:18px; color:var(--adm-text-muted);">No upcoming scheduled items.</div>';
        return;
    }
    mount.innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Title</th><th>Type</th><th>Scope</th><th>Scheduled (NPT)</th><th>Actions</th></tr></thead><tbody>
        ${list.map(it => `
            <tr>
                <td><strong>${saEsc(it.title)}</strong></td>
                <td>${saEsc(it.category)}</td>
                <td>${saEsc(it.scope)}</td>
                <td><code>${saEsc(it.publishAtNpt)}</code></td>
                <td>
                    <div class="sa-action-bar">
                        <button type="button" class="sa-btn-mini primary" onclick="saPostAction('PUBLISH_SCHEDULED_NOW', ${saEsc(JSON.stringify(it))})">Publish Now</button>
                        <button type="button" class="sa-btn-mini danger" onclick="saPostAction('CANCEL_SCHEDULE', ${saEsc(JSON.stringify(it))})">Cancel</button>
                    </div>
                </td>
            </tr>
        `).join('')}
    </tbody></table></div>`;
}

function renderSaAudit() {
    const mount = document.getElementById('saAuditMount');
    if (!mount || !SA_DATA) return;
    const pays = (SA_DATA.payments || []).slice(0, 40);
    const logs = (SA_DATA.auditLog || []).slice(0, 40);
    mount.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
            <h3 style="margin:0; font-size:0.95rem;">Payment Requests Ledger (${(SA_DATA.payments || []).length})</h3>
            <button type="button" class="sa-btn-mini danger" onclick="saPurgeAllPayments()" style="padding:6px 12px;">
                <i class="fa-solid fa-broom"></i> Purge All Old Payment Requests (Clean Slate)
            </button>
        </div>
        <div class="adm-table-wrap" style="margin-bottom:18px;"><table class="adm-table"><thead><tr><th>Order &amp; Verify Token</th><th>Student</th><th>Plan &amp; Amount</th><th>Tx Code</th><th>Status</th></tr></thead><tbody>
            ${pays.map(p => `<tr><td><code>${saEsc(p.orderId || p.id)}</code>${p.verifyToken ? `<br><code style="color:#4f46e5; font-weight:700;">${saEsc(p.verifyToken)}</code>` : ''}</td><td>${saEsc(p.fullName || p.email)}</td><td>${saEsc(p.planLabel || p.planName)} · <strong>${saEsc(p.amount)}</strong></td><td><code>${saEsc(p.txCode || p.transactionId || '—')}</code></td><td>${saEsc(p.status)}${p.flaggedFake ? ' <strong style="color:#dc2626;">(FAKE)</strong>' : ''}</td></tr>`).join('') || '<tr><td colspan="5">Payment queue is completely clean (0 records).</td></tr>'}
        </tbody></table></div>
        <h3 style="margin:0 0 8px; font-size:0.95rem;">Security Audit Log (${logs.length})</h3>
        <div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Details</th></tr></thead><tbody>
            ${logs.map(l => `<tr><td><small>${new Date(l.timestamp).toLocaleString()}</small></td><td>${saEsc(l.actor)}</td><td><code>${saEsc(l.action)}</code></td><td>${saEsc(l.details)}</td></tr>`).join('') || '<tr><td colspan="4">No audit entries yet.</td></tr>'}
        </tbody></table></div>
    `;
}

async function saPurgeAllPayments() {
    if (!confirm('Purge ALL historical payment requests to start the Payment Verification Queue fresh? All student accounts and active paid plans will remain 100% intact.')) return;
    await saPostAction('PURGE_ALL_PAYMENTS', {});
}

function renderSaSystemControls() {
    const mount = document.getElementById('saSystemControlsMount');
    if (!mount || !SA_DATA?.systemControls) return;
    const sc = SA_DATA.systemControls;
    const promoLines = (sc.promoCodes || []).map(p => `${p.code}:${p.type === 'percent' ? p.value + '%' : p.value}:${p.planKey || 'all'}`).join('\n');
    mount.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(260px, 1fr)); gap:16px;">
            <div class="adm-card" style="margin:0; background:var(--adm-bg-subtle);">
                <h3 style="margin:0 0 8px; font-size:0.96rem;">Global Auth Version (Force Re-Login)</h3>
                <p style="font-size:0.82rem; color:var(--adm-text-muted); margin:0 0 10px;">Current <code>minAuthVersion</code>: <strong>v${sc.minAuthVersion}</strong>. Bumping this immediately signs out every logged-in student and requires them to re-login with their existing username + OTP + Terms.</p>
                <button type="button" class="btn-adm-dark" style="background:#dc2626;" onclick="if(confirm('Force ALL currently signed-in students to re-login?')) saPostAction('FORCE_RELOGIN_ALL')">
                    <i class="fa-solid fa-right-from-bracket"></i> Force Re-Login All Users (v${sc.minAuthVersion + 1})
                </button>
            </div>
            <div class="adm-card" style="margin:0; background:var(--adm-bg-subtle);">
                <h3 style="margin:0 0 8px; font-size:0.96rem;">Maintenance &amp; Single-Device Enforcement</h3>
                <label style="display:flex; align-items:center; gap:8px; margin-bottom:10px; font-size:0.86rem; cursor:pointer;">
                    <input type="checkbox" id="saMaintToggle" ${sc.maintenanceMode?.enabled ? 'checked' : ''}> Enable Site Maintenance Mode
                </label>
                <label style="display:flex; align-items:center; gap:8px; margin-bottom:12px; font-size:0.86rem; cursor:pointer;">
                    <input type="checkbox" id="saSingleDeviceToggle" ${sc.singleDeviceSession !== false ? 'checked' : ''}> Enforce Single-Device Active Session
                </label>
                <label class="adm-label">Promo Codes (CODE:AMOUNT or CODE:10%:all)</label>
                <textarea id="saPromoCodesArea" class="adm-input" rows="3" style="font-family:monospace; font-size:0.8rem;">${saEsc(promoLines)}</textarea>
                <button type="button" class="btn-adm-dark" style="margin-top:10px;" onclick="saveSaSystemControls()">Save Global Controls</button>
            </div>
        </div>
    `;
}

async function saveSaSystemControls() {
    const maintEnabled = Boolean(document.getElementById('saMaintToggle')?.checked);
    const singleDeviceSession = Boolean(document.getElementById('saSingleDeviceToggle')?.checked);
    const lines = (document.getElementById('saPromoCodesArea')?.value || '').split('\n').map(s => s.trim()).filter(Boolean);
    const promoCodes = lines.map(line => {
        const [rawCode, rawVal, rawPlan] = line.split(':').map(x => (x || '').trim());
        const isPct = rawVal.endsWith('%');
        const num = parseFloat(rawVal.replace('%', '')) || 0;
        return { code: rawCode.toUpperCase(), type: isPct ? 'percent' : 'flat', value: num, planKey: (rawPlan || 'all').toLowerCase(), active: true };
    }).filter(p => p.code && p.value > 0);
    await saPostAction('UPDATE_SYSTEM_CONTROLS', {
        maintenanceMode: { ...(SA_DATA?.systemControls?.maintenanceMode || {}), enabled: maintEnabled },
        singleDeviceSession,
        promoCodes
    });
}

document.addEventListener('DOMContentLoaded', () => {
    if (SA_KEY) {
        document.getElementById('superAdminPasskeyInput').value = SA_KEY;
        handleSuperAdminLogin(null);
    }
});
