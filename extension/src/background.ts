import {cleanLink} from "./clean-link.js";

const host = "app.braveairdrop.host";
let busy = false;

function feedback(message: string) {
  void chrome.action.setTitle({title: message});
  void chrome.action.setBadgeText({text: "!"});
}

function clearFeedback() {
  void chrome.action.setBadgeText({text: ""});
  void chrome.action.setTitle({title: "AirDrop current page"});
}
const utf8 = new TextEncoder();
type SharePayload = {url: string} | {text: string} | {text: string; url: string};

function validateURL(candidate?: string) {
  try {
    if (!candidate || utf8.encode(candidate).length > 8192) throw Error();
    const url = new URL(candidate);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw Error();
    if (utf8.encode(url.href).length > 8192) {
      feedback("AirDrop: link too long after URL encoding");
      return;
    }
    return url;
  } catch {
    feedback("AirDrop: a valid HTTP or HTTPS link without credentials is required");
  }
}

function share(kind: "url" | "text" | "selectionWithSource", value?: string, source?: string) {
  if (busy) {
    feedback("AirDrop: wait for the current request to finish");
    return;
  }
  if (!value || utf8.encode(value).length > (kind === "url" ? 8192 : 16384)) {
    feedback("AirDrop: content missing or too long");
    return;
  }
  let payload: SharePayload = {text: value};
  if (kind !== "text") {
    const candidate = kind === "url" ? value : source;
    const url = validateURL(candidate);
    if (!url) return;
    const href = url.href;
    if (kind === "selectionWithSource" && utf8.encode(value + "\n\n" + href).length > 16384) {
      feedback("AirDrop: selection and source exceed 16 KiB");
      return;
    }
    payload = kind === "url" ? {url: href} : {text: value, url: href};
  }
  busy = true;
  clearFeedback();
  const requestId = crypto.randomUUID();
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connectNative(host);
  } catch {
    busy = false;
    feedback("AirDrop: cannot connect to the macOS helper");
    return;
  }
  // shortcut: if AppKit never calls back, release the picker after five minutes.
  const timeout = setTimeout(() => {
    close();
    feedback("AirDrop: timed out waiting for macOS");
  }, 300_000);
  function close() {
    clearTimeout(timeout);
    busy = false;
    port.disconnect();
  }
  port.onDisconnect.addListener(() => {
    clearTimeout(timeout);
    const failed = chrome.runtime.lastError;
    busy = false;
    feedback(failed ? "AirDrop: check the helper installation and extension ID" : "AirDrop: helper closed unexpectedly");
  });
  const errors: Record<string, string> = {
    AIRDROP_UNAVAILABLE: "AirDrop is unavailable for this item",
    INVALID_REQUEST: kind === "selectionWithSource"
      ? "The helper rejected this share. Install the matching helper version and retry"
      : "The helper rejected this content",
    BUSY: "Another AirDrop picker is open",
    SHARE_FAILED: "macOS could not share this item"
  };
  port.onMessage.addListener((reply: unknown) => {
    if (!reply || typeof reply !== "object") return;
    const response = reply as {version?: number; requestId?: string; status?: string; error?: {code?: string}};
    if (response.version !== 1 || response.requestId !== requestId) return;
    if (response.status === "accepted") return;
    close();
    if (response.status === "shared" || response.status === "cancelled") {
      clearFeedback();
    } else {
      const code = response.error?.code ?? "";
      feedback("AirDrop: " + (Object.hasOwn(errors, code) ? errors[code] : "unexpected helper response"));
    }
  });
  try {
    port.postMessage({version: 1, requestId, action: "share", kind, payload});
  } catch {
    close();
    feedback("AirDrop: cannot send a request to the helper");
  }
}

const previewPage = chrome.runtime.getURL("preview.html");
const previewDuration = 120_000;
type PendingPreview = {
  original: URL;
  tab: Promise<chrome.tabs.Tab>;
  expiresAt: number;
  port?: chrome.runtime.Port;
  tabId?: number;
};
let pendingPreview: PendingPreview | undefined;
let previewTimeout: ReturnType<typeof setTimeout> | undefined;

function discardPreview(notify = true) {
  const port = pendingPreview?.port;
  clearTimeout(previewTimeout);
  pendingPreview = undefined;
  if (notify && port) sendPreviewStatus(port, {status: "expired"});
}

function sendPreviewStatus(port: chrome.runtime.Port, reply: object) {
  try {
    port.postMessage(reply);
  } catch {
    // The preview tab can close before the reply is sent.
  }
}

function openPreview(value: string | undefined, windowId: number) {
  const original = validateURL(value);
  if (!original) return;
  discardPreview();
  const preview: PendingPreview = {
    original,
    tab: chrome.tabs.create({url: previewPage, windowId}),
    expiresAt: Date.now() + previewDuration
  };
  pendingPreview = preview;
  void preview.tab.then(tab => {
    preview.tabId = tab.id;
  }, () => {
    if (pendingPreview !== preview) return;
    discardPreview();
    feedback("AirDrop: could not open the clean-link preview");
  });
  previewTimeout = setTimeout(() => discardPreview(), previewDuration);
}

chrome.tabs.onRemoved.addListener(tabId => {
  if (pendingPreview?.tabId === tabId) discardPreview();
});

function previewAction(preview: PendingPreview, message: string) {
  if (message === "preview-current") return {status: "current"};
  if (message === "preview-cancel") {
    discardPreview(false);
    return {status: "cancelled"};
  }

  const original = preview.original.href;
  const clean = cleanLink(original);
  if (message === "preview-read") {
    return {status: "ready", domain: preview.original.host, original, ...clean, expiresAt: preview.expiresAt};
  }
  if (busy) return {status: "busy"};
  if (message === "preview-clean" && clean.removed.length === 0) return {status: "expired"};
  discardPreview(false);
  share("url", message === "preview-clean" ? clean.url : original);
  return {status: "requested"};
}

chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (port.name !== "clean-link-preview" || sender?.id !== chrome.runtime.id ||
      sender.url !== previewPage || sender.frameId !== 0 || sender.tab?.id === undefined) return;

  const tabId = sender.tab.id;
  let disconnected = false;
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    disconnected = true;
    if (pendingPreview?.port === port) discardPreview(false);
  });
  port.onMessage.addListener(async (message: unknown) => {
    if (typeof message !== "string" ||
        !["preview-read", "preview-clean", "preview-original", "preview-cancel", "preview-current"].includes(message)) return;
    const preview = pendingPreview;
    const tab = await preview?.tab.catch(() => undefined);
    if (disconnected) return;
    if (!preview || pendingPreview !== preview || tab?.id !== tabId || Date.now() >= preview.expiresAt) {
      sendPreviewStatus(port, {status: "expired"});
      return;
    }
    if (message === "preview-read" && preview.port === undefined) preview.port = port;
    if (preview.port !== port) {
      sendPreviewStatus(port, {status: "expired"});
      return;
    }
    sendPreviewStatus(port, previewAction(preview, message));
  });
});

function checkSetup(sendResponse: (status: string) => void) {
  if (busy) {
    sendResponse("busy");
    return;
  }
  const requestId = crypto.randomUUID();
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connectNative(host);
  } catch {
    sendResponse("unreachable");
    return;
  }
  busy = true;
  const timeout = setTimeout(() => finish("timeout"), 5000);
  function finish(status: string, disconnected = false) {
    clearTimeout(timeout);
    busy = false;
    if (!disconnected) port.disconnect();
    clearFeedback();
    sendResponse(status);
  }
  port.onDisconnect.addListener(() => {
    void chrome.runtime.lastError;
    finish("unreachable", true);
  });
  port.onMessage.addListener((reply: unknown) => {
    if (!reply || typeof reply !== "object") return;
    const response = reply as {version?: number; requestId?: string; status?: string; capabilities?: unknown};
    if (response.version === 1 && response.requestId === requestId && response.status === "ready") {
      const capabilities = response.capabilities;
      const supportsSource = Array.isArray(capabilities) && capabilities.includes("selectionWithSource");
      finish(supportsSource ? "ready" : "legacy");
    }
  });
  try {
    port.postMessage({version: 1, requestId, action: "ping"});
  } catch {
    finish("unreachable");
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message !== "check-setup" || sender.url !== chrome.runtime.getURL("setup.html")) return;
  checkSetup(sendResponse);
  return true;
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({id: "page", title: "Share via AirDrop", contexts: ["page"]});
  chrome.contextMenus.create({id: "clean-page", title: "Preview Clean Page Link", contexts: ["page"]});
  chrome.contextMenus.create({id: "clean-link", title: "Preview Clean Link", contexts: ["link"]});
  chrome.contextMenus.create({id: "link", title: "AirDrop Link", contexts: ["link"]});
  chrome.contextMenus.create({id: "selection", title: "AirDrop Selection", contexts: ["selection"]});
  chrome.contextMenus.create({id: "selectionWithSource", title: "AirDrop Selection with Source", contexts: ["selection"]});
  chrome.contextMenus.create({id: "setup", title: "Check AirDrop setup", contexts: ["action"]});
});
chrome.action.onClicked.addListener(tab => share("url", tab.url));
chrome.contextMenus.onClicked.addListener((info, tab) => {
  switch (info.menuItemId) {
    case "page": share("url", info.pageUrl); break;
    case "link": share("url", info.linkUrl); break;
    case "clean-page":
    case "clean-link":
      if (tab?.incognito !== false) {
        feedback("AirDrop: open the clean-link preview from a regular browser tab");
        break;
      }
      openPreview(info.menuItemId === "clean-page" ? info.pageUrl : info.linkUrl, tab.windowId);
      break;
    case "selection": share("text", info.selectionText); break;
    case "selectionWithSource":
      share("selectionWithSource", info.selectionText, info.frameId ? info.frameUrl : info.pageUrl);
      break;
    case "setup": void chrome.runtime.openOptionsPage(); break;
  }
});
