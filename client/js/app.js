const API_URL = 'http://localhost:3000/api';

const state = {
  token: localStorage.getItem('meridian_token') || null,
  user: null,
  sites: [],
  warnedDomains: new Set(),
  globalWarned: false
};

const els = {
  nav: document.getElementById('main-nav'),
  landingView: document.getElementById('landing-view'),
  authView: document.getElementById('auth-view'),
  views: document.querySelectorAll('.view'),
  navLinks: document.querySelectorAll('.nav-btn'),
  logoutBtn: document.getElementById('logout-btn'),
  toast: document.getElementById('toast-container'),
  
  authForm: document.getElementById('auth-form'),
  authEmail: document.getElementById('auth-email'),
  authPass: document.getElementById('auth-password'),
  authError: document.getElementById('auth-error'),
  tabLogin: document.getElementById('tab-login'),
  tabReg: document.getElementById('tab-register'),
  
  circle: document.querySelector('.progress-ring__circle'),
  timeUsed: document.getElementById('total-time-used'),
  globalLimit: document.getElementById('global-daily-limit'),
  timeRemainText: document.getElementById('time-remaining-value'),
  siteListDash: document.getElementById('dashboard-site-list'),
  suggestionsBtn: document.getElementById('suggestions-list'),
  streakCount: document.getElementById('dash-streak-count'),
  redBanner: document.getElementById('persistent-red-banner'),
};

let authMode = 'login';
let chartInstance = null;
let pollInterval = null;

function formatDuration(seconds) {
  if (!seconds || seconds <= 0) return '0m';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`; // show seconds when under 1 minute
}

function updateProgressRing(usedSeconds, limitSeconds) {
  const ring = els.circle;
  if (!ring) return;
  
  const radius = ring.r?.baseVal?.value || 54;
  const circumference = 2 * Math.PI * radius;
  
  ring.style.strokeDasharray = `${circumference}`;
  
  const referenceSeconds = limitSeconds > 0 ? limitSeconds : 28800;
  const percent = Math.min(usedSeconds / referenceSeconds, 1);
  const offset = circumference - (percent * circumference);
  ring.style.strokeDashoffset = `${offset}`;

  if (limitSeconds > 0) {
      if (percent >= 0.8 && percent < 1) ring.style.stroke = 'var(--accent-amber)';
      else if (percent >= 1) ring.style.stroke = 'var(--accent-red)';
      else ring.style.stroke = 'var(--accent-cyan)';
  } else {
      ring.style.stroke = 'var(--accent-cyan)';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  
  // On app load, refresh session and save fresh token
  (async () => {
    try {
      if (typeof supabase !== 'undefined') {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (session?.access_token) {
          localStorage.setItem('meridian_token', session.access_token);
          if (typeof chrome !== 'undefined' && chrome.storage) {
            chrome.storage.local.set({ meridian_token: session.access_token });
          }
          console.log('[Meridian] Session refreshed on load');
        }
      }
    } catch(err) { console.warn('[Meridian] Session fetch bypassed:', err); }
  })();

  if (state.token) {
    localStorage.setItem('meridian_token', state.token);
    console.log('[Meridian] Auth state changed, token refreshed in localStorage');
    showView('dashboard-view');
    apiFetch('/usage/streak').then(d => {
      if (els.streakCount) els.streakCount.textContent = Math.max(0, d.current_streak);
    }).catch(e => console.warn(e));
    loadDashboardData();
    pollInterval = setInterval(loadDashboardData, 15000);
  } else {
    showView('landing-view');
  }
});

function pollData() {
  if (document.getElementById('dashboard-view').classList.contains('hidden')) return;
  loadDashboardData();
}

function showToast(msg, isError = false) {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed; bottom: 20px; right: 20px; z-index: 9999;
    background: ${isError ? 'var(--accent-red)' : 'var(--accent-amber)'};
    color: #090b10; padding: 1rem 1.5rem; border-radius: 8px; box-shadow: 0 4px 15px rgba(0,0,0,0.5);
    font-weight: bold; animation: fadeIn 0.3s;
  `;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 8000);
}

function showView(viewId) {
  els.views.forEach(v => v.classList.add('hidden'));
  document.getElementById(viewId).classList.remove('hidden');
  
  if (viewId === 'landing-view') {
    document.body.classList.add('is-landing');
    document.body.classList.remove('is-dashboard');
    if (els.nav) els.nav.classList.add('hidden');
  } else if (viewId === 'auth-view') {
    document.body.classList.remove('is-landing');
    document.body.classList.add('is-dashboard');
    if (els.nav) els.nav.classList.add('hidden');
  } else {
    document.body.classList.remove('is-landing');
    document.body.classList.add('is-dashboard');
    if (els.nav) els.nav.classList.remove('hidden');
    els.navLinks.forEach(l => l.classList.toggle('active', l.dataset.target === viewId));
  }
}

function setupEventListeners() {
  els.navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const target = e.target.dataset.target;
      showView(target);
      if (target === 'dashboard-view') loadDashboardData();
      if (target === 'sites-view') loadSitesData();
      if (target === 'reports-view') loadReportsData();
      if (target === 'badges-view') loadBadgesData();
    });
  });

  if (els.tabLogin) {
    els.tabLogin.addEventListener('click', () => {
      authMode = 'login';
      els.tabLogin.style.borderBottomColor = 'var(--accent-cyan)';
      els.tabLogin.style.color = 'var(--text-primary)';
      els.tabReg.style.borderBottomColor = 'transparent';
      els.tabReg.style.color = 'var(--text-secondary)';
      els.authError.textContent = '';
      document.getElementById('auth-submit').textContent = 'Log In';
    });
  }
  if (els.tabReg) {
    els.tabReg.addEventListener('click', () => {
      authMode = 'register';
      els.tabReg.style.borderBottomColor = 'var(--accent-cyan)';
      els.tabReg.style.color = 'var(--text-primary)';
      els.tabLogin.style.borderBottomColor = 'transparent';
      els.tabLogin.style.color = 'var(--text-secondary)';
      els.authError.textContent = '';
      document.getElementById('auth-submit').textContent = 'Register';
    });
  }

  function goToAuth(mode) {
    authMode = mode;
    if (els.tabLogin && els.tabReg) {
       els.tabLogin.style.borderBottomColor = mode === 'login' ? 'var(--accent-cyan)' : 'transparent';
       els.tabLogin.style.color = mode === 'login' ? 'var(--text-primary)' : 'var(--text-secondary)';
       els.tabReg.style.borderBottomColor = mode === 'register' ? 'var(--accent-cyan)' : 'transparent';
       els.tabReg.style.color = mode === 'register' ? 'var(--text-primary)' : 'var(--text-secondary)';
       document.getElementById('auth-submit').textContent = mode === 'login' ? 'Log In' : 'Register';
    }
    els.authError.textContent = '';
    showView('auth-view');
  }

  document.getElementById('landing-get-started')?.addEventListener('click', (e) => { e.preventDefault(); goToAuth('register'); });
  document.getElementById('landing-login')?.addEventListener('click', (e) => { e.preventDefault(); goToAuth('login'); });
  document.getElementById('landing-signup')?.addEventListener('click', (e) => { e.preventDefault(); goToAuth('register'); });
  document.getElementById('footer-login')?.addEventListener('click', (e) => { e.preventDefault(); goToAuth('login'); });
  document.getElementById('footer-signup')?.addEventListener('click', (e) => { e.preventDefault(); goToAuth('register'); });

  if (els.authForm) {
    els.authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const endpoint = authMode === 'login' ? '/auth/login' : '/auth/register';
      try {
        const res = await fetch(`${API_URL}${endpoint}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: els.authEmail.value, password: els.authPass.value })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Authentication failed');
        const auth_token = data.session?.access_token || data.access_token;
        
        if (authMode === 'register' && !auth_token) {
          throw new Error('Success! Check email to verify, or disable "Confirm email" in Supabase Auth settings.');
        }
        if (!auth_token) throw new Error('Token missing.');
        
        state.token = auth_token;
        localStorage.setItem('meridian_token', state.token);
        console.log('[Meridian] Token saved to localStorage for extension');
        apiFetch('/usage/streak').then(d => {
          if (els.streakCount) els.streakCount.textContent = Math.max(0, d.current_streak);
        }).catch(e => console.warn(e));
        showView('dashboard-view');
        loadDashboardData();
        if(pollInterval) clearInterval(pollInterval);
        pollInterval = setInterval(loadDashboardData, 15000);
      } catch (err) { els.authError.textContent = err.message; }
    });
  }

  if (els.logoutBtn) {
    els.logoutBtn.addEventListener('click', () => {
      state.token = null;
      localStorage.removeItem('meridian_token');
      if(pollInterval) clearInterval(pollInterval);
      showView('landing-view');
    });
  }

  document.getElementById('add-site-btn')?.addEventListener('click', () => {
    document.getElementById('site-form').reset();
    document.getElementById('site-id').value = '';
    document.getElementById('site-modal').classList.remove('hidden');
  });
  document.getElementById('site-cancel')?.addEventListener('click', () => {
    document.getElementById('site-modal').classList.add('hidden');
  });
  document.getElementById('site-form')?.addEventListener('submit', saveSite);
}

async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${state.token}` };
  const res = await fetch(`${API_URL}${path}`, { ...options, headers });
  if (res.status === 401) {
    els.logoutBtn.click();
    throw new Error('Unauthorized');
  }
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

async function loadDashboardData() {
  try {
    const [limitsRes, usageRes, sitesRes, suggRes] = await Promise.all([
      apiFetch('/limits').catch(() => ({})),
      apiFetch('/usage/daily').catch(() => ([])),
      apiFetch('/sites').catch(() => ([])),
      apiFetch('/suggestions').catch(() => ({ suggestions: ["Drink Water", "Stretch", "Read Physical Book", "Go for a walk"] }))
    ]);
    state.sites = sitesRes;

    const limitMins = limitsRes.global_daily_limit_mins || null;
    if (limitMins && els.globalLimit) els.globalLimit.textContent = `${limitMins}`;
    else if (els.globalLimit) els.globalLimit.textContent = `--`;

    const totalSeconds = usageRes.reduce((acc, curr) => acc + (curr.duration_seconds || 0), 0);
    const totalMins = Math.floor(totalSeconds / 60);
    
    if (els.timeUsed) els.timeUsed.textContent = formatDuration(totalSeconds);

    let globalPct = 0;
    if (limitMins) {
      const remainingSecs = Math.max(0, (limitMins * 60) - totalSeconds);
      if (els.timeRemainText) {
         els.timeRemainText.innerHTML = `You have <span class="highlight text-cyan" style="font-weight: 600;">${Math.floor(remainingSecs / 3600)}h ${Math.floor((remainingSecs % 3600) / 60)}m</span> remaining today`;
      }
      globalPct = totalMins / limitMins;
      
      if (globalPct >= 1) {
          if (els.redBanner) els.redBanner.classList.remove('hidden');
      } else {
          if (els.redBanner) els.redBanner.classList.add('hidden');
      }
      
      if (globalPct >= 0.8 && globalPct < 1 && !state.globalWarned) {
          showToast("You've used 80% of your daily limit.");
          state.globalWarned = true;
      }
    } else {
      if (els.timeRemainText) els.timeRemainText.innerHTML = `<span style="border-bottom: 1px dashed var(--border-subtle); padding-bottom: 2px;">No limit set yet — add one in Sites</span>`;
    }

    updateProgressRing(totalSeconds, limitMins ? limitMins * 60 : 0);

    const suggEl = document.getElementById('suggestions-list');
    if(suggEl) suggEl.innerHTML = suggRes.suggestions.slice(0, 4).map(s => `<div class="activity-pill">${s}</div>`).join('');

    if (sitesRes.length === 0) {
       els.siteListDash.innerHTML = `
         <div class="text-center" style="padding: 3rem 1rem; border: 1px dashed var(--border-subtle); border-radius: 12px;">
           <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="color: var(--text-muted); margin-bottom: 1rem;"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
           <p class="text-muted" style="margin: 0; font-size: 0.95rem;">No sites tracked right now.</p>
         </div>`;
    } else {
       const siteMap = {};
       sitesRes.forEach(s => siteMap[s.domain] = s);
       
       els.siteListDash.innerHTML = usageRes.length === 0 ? `
         <div class="text-center" style="padding: 3rem 1rem; border: 1px dashed var(--border-subtle); border-radius: 12px;">
           <p class="text-muted" style="margin: 0; font-size: 0.95rem;">No usage recorded today.</p>
         </div>` : usageRes.slice(0, 5).map(u => {
          const sC = siteMap[u.domain];
          const uM = Math.floor(u.duration_seconds/60);
          const uM_display = formatDuration(u.duration_seconds);
          let p = 0;
          if (sC && sC.daily_limit_mins) {
             p = Math.min(100, (uM / sC.daily_limit_mins) * 100);
             if (p >= 80 && p < 100 && !state.warnedDomains.has(u.domain)) {
                showToast(`You have used 80% of your limit for ${u.domain}.`);
                state.warnedDomains.add(u.domain);
             }
          } else {
             p = 100; // Uncapped fills full track purely visual
          }
          return `
            <div class="site-row">
              <div class="site-row-header">
                <span class="site-row-domain">${u.domain}</span>
                <span class="site-row-time">${uM_display}</span>
              </div>
              <div class="site-row-track">
                <div class="site-row-fill" style="width: ${sC && sC.daily_limit_mins ? p : 50}%; background: ${p >= 100 && sC && sC.daily_limit_mins ? 'var(--accent-red)' : 'var(--accent-cyan)'}"></div>
              </div>
            </div>`;
       }).join('');
    }

  } catch(e) { console.warn(e); }
}

async function loadSitesData() {
  try {
    const data = await apiFetch('/sites');
    state.sites = data;
    const tb = document.getElementById('sites-table-body');
    if (data.length === 0) {
      tb.innerHTML = `<tr><td colspan="3" class="text-center" style="padding: 4rem 1rem;"><svg width="32" height="32" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24" style="color: var(--text-muted); margin-bottom: 1rem;"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v16m8-8H4"/></svg><p class="text-muted" style="margin: 0;">No sites configured</p></td></tr>`;
      return;
    }
    tb.innerHTML = data.map(s => `
      <tr>
        <td style="padding-left: 1.5rem; font-weight: 500; color: #fff;">${s.domain}</td>
        <td>
          <span class="site-pill">D: ${s.daily_limit_mins || '∞'}m</span>
          <span class="site-pill">W: ${s.weekly_limit_mins || '∞'}m</span>
        </td>
        <td style="text-align: right; padding-right: 1.5rem;">
          <button class="btn-icon" title="Edit" onclick="editSite('${s.id}')">
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"/></svg>
          </button>
          <button class="btn-icon delete" title="Delete" onclick="deleteSite('${s.id}')">
            <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"/></svg>
          </button>
        </td>
      </tr>
    `).join('');
  } catch(e) { }
}

window.editSite = (id) => {
  const site = state.sites.find(s => s.id === id);
  if (!site) return;
  document.getElementById('site-id').value = site.id;
  document.getElementById('site-domain').value = site.domain;
  document.getElementById('site-name').value = site.display_name;
  document.getElementById('site-daily').value = site.daily_limit_mins || '';
  document.getElementById('site-weekly').value = site.weekly_limit_mins || '';
  document.getElementById('modal-title').textContent = 'Edit Tracked Site';
  document.getElementById('site-modal').classList.remove('hidden');
};

window.deleteSite = async (id) => {
  if(!confirm("Delete this site?")) return;
  await apiFetch(`/sites/${id}`, { method: 'DELETE' });
  loadSitesData();
};

function normalizeDomain(input) {
  try {
    if (input.includes('://') || input.startsWith('www.')) {
      const url = new URL(input.startsWith('http') ? input : 'https://' + input);
      return url.hostname.replace(/^www\./, '').toLowerCase().trim();
    }
    return input.replace(/^www\./, '').toLowerCase().trim().replace(/\/$/, '');
  } catch {
    return input.replace(/^www\./, '').toLowerCase().trim().replace(/\/$/, '');
  }
}

async function saveSite(e) {
  e.preventDefault();
  const id = document.getElementById('site-id').value;
  const rawDomain = document.getElementById('site-domain').value;
  const domain = normalizeDomain(rawDomain);
  const payload = {
    domain: domain,
    display_name: document.getElementById('site-name').value,
    daily_limit_mins: parseInt(document.getElementById('site-daily').value) || null,
    weekly_limit_mins: parseInt(document.getElementById('site-weekly').value) || null
  };
  try {
    if (id) await apiFetch(`/sites/${id}`, { method: 'PUT', body: JSON.stringify(payload) });
    else await apiFetch(`/sites`, { method: 'POST', body: JSON.stringify(payload) });
    document.getElementById('site-modal').classList.add('hidden');
    loadSitesData();
  } catch(err) { alert(err.message); }
}

async function loadReportsData() {
  try {
    const data = await apiFetch('/usage/weekly');
    const ctx = document.getElementById('usageChart');
    if(!ctx) return;
    
    // Sort table by descending total duration
    const tableRows = data.by_site.sort((a,b) => b.total_seconds - a.total_seconds).map(s => `<tr><td style="font-weight: 500; color: #fff;">${s.domain}</td><td style="color: var(--text-secondary);">${formatDuration(s.total_seconds)}</td></tr>`).join('');
    document.getElementById('reports-table-body').innerHTML = tableRows || `<tr><td colspan="2" class="text-center text-muted">No data available for the week.</td></tr>`;

    const labels = data.by_day.map(d => d.date);
    const chartData = data.by_day.map(d => Math.floor(d.total_seconds / 60));

    if (chartInstance) chartInstance.destroy();
    chartInstance = new Chart(ctx.getContext('2d'), {
      type: 'bar',
      data: {
        labels,
        datasets: [{ label: 'Usage (minutes)', data: chartData, backgroundColor: 'rgba(34,211,238,0.15)', borderColor: '#22d3ee', borderWidth: 1, borderRadius: 4 }]
      },
      options: { 
         responsive: true, 
         plugins: { legend: { display: false } }, 
         scales: { 
            y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: 'rgba(255,255,255,0.4)', padding: 10 } }, 
            x: { grid: { display: false }, ticks: { color: 'rgba(255,255,255,0.4)', padding: 10 } } 
         } 
      }
    });
  } catch(e) {}
}

async function loadBadgesData() {
  try {
    const data = await apiFetch('/badges');
    const grid = document.getElementById('badges-container');
    grid.innerHTML = data.map(b => `
      <div class="badge-card ${b.earned ? 'earned' : 'locked'}">
        <div class="badge-icon">
           <svg width="40" height="40" fill="currentColor" stroke="none" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
        </div>
        <div class="badge-title">${b.name}</div>
        <div class="badge-desc">${b.description}</div>
      </div>
    `).join('');
  } catch(e) {}
}
