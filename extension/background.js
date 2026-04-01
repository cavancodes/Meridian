let token = null;

chrome.storage.local.get(['meridian_token'], (res) => {
  if (res.meridian_token) token = res.meridian_token;
});

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'SYNC_TOKEN') {
    chrome.storage.local.set({ meridian_token: request.token }, () => {
      console.log('[Meridian Background] Token saved:', request.token ? 'yes' : 'no');
    });
  }
  
  if (request.type === 'GET_TOKEN') {
    sendResponse({ token });
  }
  return true;
});
