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
    let href: string;
    try {
      if (!candidate || utf8.encode(candidate).length > 8192) throw Error();
      const url = new URL(candidate);
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) throw Error();
      href = url.href;
    } catch {
      feedback("AirDrop: a valid HTTP or HTTPS link without credentials is required");
      return;
    }
    if (utf8.encode(href).length > 8192) {
      feedback("AirDrop: link too long after URL encoding");
      return;
    }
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
  chrome.contextMenus.create({id: "link", title: "AirDrop Link", contexts: ["link"]});
  chrome.contextMenus.create({id: "selection", title: "AirDrop Selection", contexts: ["selection"]});
  chrome.contextMenus.create({id: "selectionWithSource", title: "AirDrop Selection with Source", contexts: ["selection"]});
  chrome.contextMenus.create({id: "setup", title: "Check AirDrop setup", contexts: ["action"]});
});
chrome.action.onClicked.addListener(tab => share("url", tab.url));
chrome.contextMenus.onClicked.addListener(info => {
  switch (info.menuItemId) {
    case "page": share("url", info.pageUrl); break;
    case "link": share("url", info.linkUrl); break;
    case "selection": share("text", info.selectionText); break;
    case "selectionWithSource":
      share("selectionWithSource", info.selectionText, info.frameId ? info.frameUrl : info.pageUrl);
      break;
    case "setup": void chrome.runtime.openOptionsPage(); break;
  }
});
