let requests = new Map();
let requestOrder = [];
let isRecording = true;
let counter = 1;
let selectedRequestId = null;
let isDebuggerMode = false;

// DOM Elements
const tbody = document.getElementById('requestsTbody');
const emptyState = document.getElementById('emptyState');
const detailPane = document.getElementById('detailPane');
const detailContent = document.getElementById('detailContent');
const detailTitle = document.getElementById('detailTitle');
const closeDetailBtn = document.getElementById('closeDetailBtn');
const clearBtn = document.getElementById('clearBtn');
const exportBtn = document.getElementById('exportBtn');
const recordBtn = document.getElementById('recordBtn');
const searchInput = document.getElementById('searchInput');
const typeFilter = document.getElementById('typeFilter');
const preserveLogChk = document.getElementById('preserveLogChk');
const debuggerChk = document.getElementById('debuggerChk');
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

// ==========================================
// Initialization & Listeners
// ==========================================

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'navigation_committed') {
    if (!preserveLogChk.checked) clearRequests();
  }
  else if (message.type === 'debugger_detached') {
    debuggerChk.checked = false;
    isDebuggerMode = false;
  }
  else if (isRecording && message.type === 'webRequest_event') {
    if (message.eventName.startsWith('debugger_') && isDebuggerMode) {
      handleDebuggerEvent(message.eventName, message.details);
    } else if (!message.eventName.startsWith('debugger_') && !isDebuggerMode) {
      handleWebRequestEvent(message.eventName, message.details);
    }
  }
});

// ==========================================
// Network Event Handlers
// ==========================================

function createOrGetRequest(id, url, method, type, timestamp) {
  if (url.startsWith('data:')) return null;
  if (!requests.has(id)) {
    requests.set(id, {
      id: counter++,
      requestId: id,
      url, method, type: type || 'Other',
      startTime: timestamp || Date.now(),
      statusCode: '-',
      events: []
    });
    requestOrder.push(id);
    createRow(id);
    emptyState.style.display = 'none';
  }
  return requests.get(id);
}

// Handler for quiet webRequest API
function handleWebRequestEvent(eventName, details) {
  const req = createOrGetRequest(details.requestId, details.url, details.method, details.type, details.timeStamp);
  if (!req) return;

  req.events.push({ eventName, ...details });
  
  if (eventName === 'onHeadersReceived') {
    req.statusCode = details.statusCode;
    req.statusLine = details.statusLine;
    req.responseHeaders = details.responseHeaders;
  }
  if (eventName === 'onSendHeaders') {
    req.requestHeaders = details.requestHeaders;
  }
  if (eventName === 'onCompleted' || eventName === 'onErrorOccurred') {
    req.ip = details.ip;
    req.endTime = details.timeStamp;
    req.duration = Math.round(req.endTime - req.startTime);
    if (eventName === 'onErrorOccurred') {
      req.error = details.error;
      req.statusCode = 'ERR';
    }
  }
  
  finalizeUpdate(req);
}

// Handler for noisy Debugger API
function handleDebuggerEvent(eventName, params) {
  let req;
  if (eventName === 'debugger_requestWillBeSent') {
    req = createOrGetRequest(params.requestId, params.request.url, params.request.method, params.type, params.timestamp * 1000 || Date.now());
    if (!req) return;
    req.requestHeaders = Object.entries(params.request.headers || {}).map(([name, value]) => ({name, value}));
    if (params.request.hasPostData && params.request.postData) {
      req.postData = params.request.postData;
    }
  } else {
    req = requests.get(params.requestId);
    if (!req) return;
  }
  
  if (eventName === 'debugger_responseReceived') {
    req.statusCode = params.response.status;
    req.statusLine = params.response.statusText;
    req.type = params.type;
    req.responseHeaders = Object.entries(params.response.headers || {}).map(([name, value]) => ({name, value}));
    req.ip = params.response.remoteIPAddress;
  }
  if (eventName === 'debugger_loadingFinished') {
    req.endTime = params.timestamp * 1000 || Date.now();
    req.duration = Math.round(req.endTime - req.startTime);
    req.hasBody = true; // Mark that body is available to fetch
  }
  if (eventName === 'debugger_loadingFailed') {
    req.error = params.errorText;
    req.statusCode = 'ERR';
  }
  
  finalizeUpdate(req);
}

function finalizeUpdate(req) {
  updateRow(req.requestId);
  applyFiltersToRow(req.requestId);
  if (selectedRequestId === req.requestId) {
    renderDetailView(req.requestId);
  }
}

// ==========================================
// DOM Updates & Rendering
// ==========================================

function createRow(requestId) {
  const req = requests.get(requestId);
  const tr = document.createElement('tr');
  tr.id = `row-${requestId}`;
  
  let displayUrl = req.url;
  try {
    const urlObj = new URL(req.url);
    displayUrl = urlObj.pathname + urlObj.search;
    if (displayUrl === '/') displayUrl = urlObj.hostname;
  } catch(e) {}

  tr.innerHTML = `
    <td class="col-id">${req.id}</td>
    <td class="col-method">${req.method}</td>
    <td class="col-status status-cell">${req.statusCode}</td>
    <td class="col-type">${req.type || ''}</td>
    <td class="col-time time-cell">-</td>
    <td class="col-url" title="${req.url}">${displayUrl}</td>
  `;
  
  tr.addEventListener('click', () => selectRequest(requestId));
  tbody.appendChild(tr);
}

function updateRow(requestId) {
  const req = requests.get(requestId);
  const tr = document.getElementById(`row-${requestId}`);
  if (!tr) return;

  const statusCell = tr.querySelector('.status-cell');
  statusCell.textContent = req.statusCode;
  statusCell.className = 'col-status status-cell';
  
  if (req.statusCode >= 400 || req.statusCode === 'ERR') statusCell.classList.add('status-error');
  else if (req.statusCode >= 200 && req.statusCode < 300) statusCell.classList.add('status-success');
  else if (req.statusCode >= 300 && req.statusCode < 400) statusCell.classList.add('status-redirect');

  const timeCell = tr.querySelector('.time-cell');
  timeCell.textContent = req.duration !== undefined ? `${req.duration}ms` : '...';
}

function selectRequest(requestId) {
  if (selectedRequestId) {
    const oldTr = document.getElementById(`row-${selectedRequestId}`);
    if (oldTr) oldTr.classList.remove('selected');
  }
  selectedRequestId = requestId;
  const newTr = document.getElementById(`row-${requestId}`);
  if (newTr) newTr.classList.add('selected');
  
  // Always default to headers tab when opening a new request
  tabBtns.forEach(b => b.classList.remove('active'));
  tabContents.forEach(c => c.classList.remove('active'));
  document.querySelector('[data-tab="tab-headers"]').classList.add('active');
  document.getElementById('tab-headers').classList.add('active');

  renderDetailView(requestId);
  detailPane.classList.remove('hidden');
}

async function renderDetailView(requestId) {
  const req = requests.get(requestId);
  if (!req) return;
  detailTitle.textContent = req.url;
  
  // Render Headers
  let html = `
    <div class="detail-section">
      <h4>General</h4>
      <table class="kv-table">
        <tr><td class="key">Request URL:</td><td>${req.url}</td></tr>
        <tr><td class="key">Request Method:</td><td>${req.method}</td></tr>
        <tr><td class="key">Status Code:</td><td>${req.statusCode} ${req.statusLine || ''}</td></tr>
        <tr><td class="key">Remote Address:</td><td>${req.ip || '-'}</td></tr>
        <tr><td class="key">Type:</td><td>${req.type}</td></tr>
        ${req.duration ? `<tr><td class="key">Duration:</td><td>${req.duration}ms</td></tr>` : ''}
        ${req.error ? `<tr><td class="key">Error:</td><td class="status-error">${req.error}</td></tr>` : ''}
      </table>
    </div>
  `;
  if (req.responseHeaders) {
    html += `<div class="detail-section"><h4>Response Headers</h4><table class="kv-table">
      ${req.responseHeaders.map(h => `<tr><td class="key">${h.name}:</td><td>${h.value}</td></tr>`).join('')}
    </table></div>`;
  }
  if (req.requestHeaders) {
    html += `<div class="detail-section"><h4>Request Headers</h4><table class="kv-table">
      ${req.requestHeaders.map(h => `<tr><td class="key">${h.name}:</td><td>${h.value}</td></tr>`).join('')}
    </table></div>`;
  }
  document.getElementById('tab-headers').innerHTML = html;

  // Render Payload (Request body)
  const payloadTab = document.getElementById('tab-payload');
  if (req.postData) {
    payloadTab.innerHTML = `<div class="detail-section"><h4>Request Payload</h4><pre class="code-block">${escapeHtml(req.postData)}</pre></div>`;
  } else {
    payloadTab.innerHTML = `<div class="empty-tab">No request payload available.</div>`;
  }

  // Render Response Body
  const respTab = document.getElementById('tab-response');
  if (isDebuggerMode && req.hasBody) {
    respTab.innerHTML = `<div class="empty-tab">Loading response...</div>`;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'get_response_body', requestId });
      if (res.error) {
        respTab.innerHTML = `<div class="empty-tab">Failed to load body: ${res.error}</div>`;
      } else {
        const bodyStr = res.base64Encoded ? atob(res.body) : res.body;
        respTab.innerHTML = `<pre class="code-block">${escapeHtml(bodyStr)}</pre>`;
      }
    } catch (e) {
      respTab.innerHTML = `<div class="empty-tab">Failed to load body.</div>`;
    }
  } else if (isDebuggerMode) {
    respTab.innerHTML = `<div class="empty-tab">Response body not available yet.</div>`;
  } else {
    respTab.innerHTML = `<div class="empty-tab">No response body available.<br><br>Enable "Capture Payloads (Advanced)" to see response bodies for future requests.</div>`;
  }
}

// ==========================================
// Filtering & Searching
// ==========================================

function applyFiltersToRow(requestId) {
  const req = requests.get(requestId);
  const tr = document.getElementById(`row-${requestId}`);
  if (!req || !tr) return;

  const query = searchInput.value.toLowerCase();
  const typeFilterVal = typeFilter.value.toLowerCase();
  
  let matchSearch = true;
  if (query) {
    matchSearch = req.url.toLowerCase().includes(query) || req.method.toLowerCase().includes(query);
  }
  
  let matchType = true;
  if (typeFilterVal !== 'all') {
    const t = (req.type || '').toLowerCase();
    if (typeFilterVal === 'fetch/xhr') matchType = t === 'xmlhttprequest' || t === 'fetch';
    else if (typeFilterVal === 'document') matchType = t === 'main_frame' || t === 'sub_frame' || t === 'document';
    else if (typeFilterVal === 'stylesheet') matchType = t === 'stylesheet';
    else if (typeFilterVal === 'script') matchType = t === 'script';
    else if (typeFilterVal === 'image') matchType = t === 'image';
    else if (typeFilterVal === 'media') matchType = t === 'media';
    else if (typeFilterVal === 'websocket') matchType = t === 'websocket';
    else matchType = !['xmlhttprequest', 'fetch', 'main_frame', 'sub_frame', 'document', 'stylesheet', 'script', 'image', 'media', 'websocket'].includes(t);
  }

  if (matchSearch && matchType) {
    tr.classList.remove('hidden-row');
  } else {
    tr.classList.add('hidden-row');
  }
}

function applyAllFilters() {
  requestOrder.forEach(id => applyFiltersToRow(id));
}

searchInput.addEventListener('input', applyAllFilters);
typeFilter.addEventListener('change', applyAllFilters);

// ==========================================
// UI Event Listeners
// ==========================================

tabBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    tabBtns.forEach(b => b.classList.remove('active'));
    tabContents.forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
  });
});

debuggerChk.addEventListener('change', async (e) => {
  const enable = e.target.checked;
  const res = await chrome.runtime.sendMessage({ type: 'toggle_debugger', enable });
  if (res && res.success) {
    isDebuggerMode = enable;
    clearRequests(); // Clear log when switching modes
  } else {
    e.target.checked = false; // Revert if failed
    alert("Failed to attach debugger: " + (res.error || 'Unknown error'));
  }
});

function clearRequests() {
  requests.clear();
  requestOrder = [];
  tbody.innerHTML = '';
  counter = 1;
  emptyState.style.display = 'block';
  detailPane.classList.add('hidden');
}
clearBtn.addEventListener('click', clearRequests);

closeDetailBtn.addEventListener('click', () => {
  detailPane.classList.add('hidden');
  if (selectedRequestId) {
    const tr = document.getElementById(`row-${selectedRequestId}`);
    if (tr) tr.classList.remove('selected');
    selectedRequestId = null;
  }
});

recordBtn.addEventListener('click', () => {
  isRecording = !isRecording;
  if (isRecording) {
    recordBtn.textContent = 'Recording (ON)';
    recordBtn.classList.add('recording');
  } else {
    recordBtn.textContent = 'Recording (OFF)';
    recordBtn.classList.remove('recording');
  }
});

exportBtn.addEventListener('click', async () => {
  exportBtn.disabled = true;
  const originalText = exportBtn.textContent;
  
  try {
    const exportData = [];
    const requestArray = Array.from(requests.values());
    
    for (let i = 0; i < requestArray.length; i++) {
      const req = requestArray[i];
      // Clone the request object for export
      const exportReq = { ...req }; 
      
      // If we are in debugger mode and the body is available, fetch it for the export
      if (isDebuggerMode && req.hasBody) {
        exportBtn.textContent = `Exporting... (${i + 1}/${requestArray.length})`;
        try {
          const res = await chrome.runtime.sendMessage({ type: 'get_response_body', requestId: req.requestId });
          if (!res.error) {
            exportReq.responseBody = res.body;
            exportReq.responseBodyIsBase64 = res.base64Encoded || false;
          } else {
            exportReq.responseBodyError = res.error;
          }
        } catch (e) {
          exportReq.responseBodyError = e.message;
        }
      }
      exportData.push(exportReq);
    }
    
    exportBtn.textContent = 'Saving file...';
    const data = JSON.stringify(exportData, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    chrome.downloads.download({
      url: url,
      filename: `network_export_${Date.now()}.json`
    }, () => {
      URL.revokeObjectURL(url);
    });
  } catch (err) {
    console.error("Export failed", err);
    alert("Failed to export: " + err.message);
  } finally {
    exportBtn.disabled = false;
    exportBtn.textContent = originalText;
  }
});

// Utilities
function escapeHtml(unsafe) {
  return (unsafe || '').toString()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
