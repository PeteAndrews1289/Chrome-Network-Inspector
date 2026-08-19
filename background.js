// Configure the side panel to open on action click
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch((error) => console.error(error));

const filter = { urls: ["<all_urls>"] };
const extraInfoSpecReq = ["requestHeaders", "extraHeaders"];
const extraInfoSpecRes = ["responseHeaders", "extraHeaders"];

let debugTarget = null;
let isDebuggerAttached = false;

// Broadcast network events to the side panel if it's open
function broadcast(eventName, details) {
  chrome.runtime.sendMessage({
    type: 'webRequest_event',
    eventName,
    details
  }).catch(() => {
    // Expected error when side panel is closed
  });
}

// -------------------------------------------------------------
// WebNavigation - For Auto-clearing the log
// -------------------------------------------------------------
chrome.webNavigation.onCommitted.addListener((details) => {
  // Only trigger on top-level frame navigation
  if (details.frameId === 0) {
    chrome.runtime.sendMessage({
      type: 'navigation_committed',
      tabId: details.tabId
    }).catch(() => {});
  }
});

// -------------------------------------------------------------
// WebRequest API - Default mode (Headers only)
// -------------------------------------------------------------
chrome.webRequest.onBeforeRequest.addListener(
  (details) => { if (!isDebuggerAttached) broadcast('onBeforeRequest', details) },
  filter
);
chrome.webRequest.onSendHeaders.addListener(
  (details) => { if (!isDebuggerAttached) broadcast('onSendHeaders', details) },
  filter, extraInfoSpecReq
);
chrome.webRequest.onHeadersReceived.addListener(
  (details) => { if (!isDebuggerAttached) broadcast('onHeadersReceived', details) },
  filter, extraInfoSpecRes
);
chrome.webRequest.onCompleted.addListener(
  (details) => { if (!isDebuggerAttached) broadcast('onCompleted', details) },
  filter
);
chrome.webRequest.onErrorOccurred.addListener(
  (details) => { if (!isDebuggerAttached) broadcast('onErrorOccurred', details) },
  filter
);

// -------------------------------------------------------------
// Debugger API - Advanced Mode (Payloads)
// -------------------------------------------------------------
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'toggle_debugger') {
    handleDebuggerToggle(message.enable).then(sendResponse);
    return true; // Keep channel open for async response
  } 
  else if (message.type === 'get_response_body') {
    getResponseBody(message.requestId).then(sendResponse);
    return true; // Keep channel open for async response
  }
});

async function handleDebuggerToggle(enable) {
  if (enable && !isDebuggerAttached) {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error("No active tab found");
      
      debugTarget = { tabId: tab.id };
      await chrome.debugger.attach(debugTarget, "1.3");
      await chrome.debugger.sendCommand(debugTarget, "Network.enable");
      isDebuggerAttached = true;
      return { success: true };
    } catch (err) {
      console.error("Debugger attach failed:", err);
      isDebuggerAttached = false;
      return { success: false, error: err.message };
    }
  } else if (!enable && isDebuggerAttached) {
    try {
      await chrome.debugger.detach(debugTarget);
    } catch (err) {
      console.error("Debugger detach failed:", err);
    } finally {
      isDebuggerAttached = false;
      debugTarget = null;
    }
    return { success: true };
  }
  return { success: true };
}

chrome.debugger.onEvent.addListener((source, method, params) => {
  if (method === "Network.requestWillBeSent") {
    broadcast('debugger_requestWillBeSent', params);
  } else if (method === "Network.responseReceived") {
    broadcast('debugger_responseReceived', params);
  } else if (method === "Network.loadingFinished") {
    broadcast('debugger_loadingFinished', params);
  } else if (method === "Network.loadingFailed") {
    broadcast('debugger_loadingFailed', params);
  }
});

chrome.debugger.onDetach.addListener((source, reason) => {
  isDebuggerAttached = false;
  debugTarget = null;
  chrome.runtime.sendMessage({ type: 'debugger_detached', reason }).catch(() => {});
});

async function getResponseBody(requestId) {
  if (!isDebuggerAttached || !debugTarget) return { error: "Debugger not attached" };
  try {
    const response = await chrome.debugger.sendCommand(debugTarget, "Network.getResponseBody", { requestId });
    return { body: response.body, base64Encoded: response.base64Encoded };
  } catch (err) {
    console.error("Failed to get response body:", err);
    return { error: err.message };
  }
}
