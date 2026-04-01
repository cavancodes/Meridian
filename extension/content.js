const API_BASE = 'http://localhost:3000';

// Listen for token updates from the web app
if (window.location.href.includes('localhost:3000')) {
  // Initial sync on page load
  const token = localStorage.getItem('meridian_token');
  if (token) {
    chrome.storage.local.set({ meridian_token: token });
    console.log('[Meridian] Token synced on load');
  }
  
  // Also listen for storage changes (token refresh)
  window.addEventListener('storage', (e) => {
    if (e.key === 'meridian_token' && e.newValue) {
      chrome.storage.local.set({ meridian_token: e.newValue });
      console.log('[Meridian] Token refreshed in extension storage');
    } else if (e.key === 'meridian_token' && !e.newValue) {
      chrome.storage.local.remove('meridian_token');
    }
  });
}

let token = null;

chrome.storage.local.get('meridian_token', ({ meridian_token }) => {
  if (!meridian_token) return; // user not logged in
  token = meridian_token;
  checkBlockOnLoad();
  initTracker();
});

async function checkBlockOnLoad() {
    if (!token) return;
    const domain = window.location.hostname.replace(/^www\./, '').toLowerCase().trim();
    try {
        const res = await fetch(`${API_BASE}/api/usage/status?domain=${domain}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        });
        const data = await res.json();
        if (data.blocked) {
            window.location.href = `${API_BASE}/blocked.html?site=${domain}`;
        }
    } catch(err) { console.error('[Meridian] Status fetch failed:', err); }
}

function initTracker() {
  let isActive = !document.hidden;
  let sessionStart = isActive ? Date.now() : null;
  let accumulatedSeconds = 0;
  
  function getDomain() {
    return window.location.hostname.replace(/^www\./, '').toLowerCase().trim();
  }
  
  function updateState() {
    const currentlyActive = !document.hidden;
    if (currentlyActive && !isActive) {
       sessionStart = Date.now();
    } else if (!currentlyActive && isActive && sessionStart) {
       accumulatedSeconds += Math.floor((Date.now() - sessionStart) / 1000);
       sessionStart = null;
    }
    isActive = currentlyActive;
  }
  
  document.addEventListener('visibilitychange', updateState);
  
  async function flush(isUnload = false) {
    updateState(); // Capture any active time right now
    if (isActive) sessionStart = Date.now(); // reset time cursor
    
    if (accumulatedSeconds <= 0) return;
    
    // Normalize domain on frontend
    const payload = {
      domain: getDomain(),
      duration_seconds: accumulatedSeconds,
      timestamp: Date.now()
    };
    
    console.log('[Meridian Tracker] Ping sent:', { domain: payload.domain, duration_seconds: payload.duration_seconds });
    accumulatedSeconds = 0; // reset local buffer immediately
    
    const url = `${API_BASE}/api/usage/log`;
    
    if (isUnload) {
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      navigator.sendBeacon(`${url}?token=${token}`, blob);
    } else {
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify(payload)
      })
      .then(res => res.json())
      .then(data => {
        console.log('[Meridian] Log response:', data);
        if (data.blocked) {
          window.location.href = `${API_BASE}/blocked.html?site=${payload.domain}`;
        }
      })
      .catch(err => console.error('[Meridian] Fetch failed:', err));
    }
  }
  
  // Every 10 seconds
  setInterval(() => {
    if (accumulatedSeconds >= 3) flush(false);
  }, 10000);
  
  // Unload protection
  window.addEventListener('beforeunload', () => flush(true));
  window.addEventListener('unload', () => flush(true));
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'BLOCK') {
    window.location.href = `${API_BASE}/blocked.html?site=${request.domain}`;
  }
});
