const preview = document.querySelector<HTMLElement>("#preview")!;
const domain = document.querySelector("#domain")!;
const url = document.querySelector("#url")!;
const removed = document.querySelector("#removed")!;
const originalLink = document.querySelector<HTMLDetailsElement>("#original-link")!;
const originalUrl = document.querySelector("#original-url")!;
const cleanButton = document.querySelector<HTMLButtonElement>("#clean")!;
const originalButton = document.querySelector<HTMLButtonElement>("#original")!;
const cancelButton = document.querySelector<HTMLButtonElement>("#cancel")!;
const statusText = document.querySelector("#status")!;
const expired = "This preview expired. Open a new preview from the page or link.";
const buttons = [cleanButton, originalButton, cancelButton];
const port = chrome.runtime.connect({name: "clean-link-preview"});
let expiry: ReturnType<typeof setTimeout> | undefined;
let heartbeat: ReturnType<typeof setInterval> | undefined;

type PreviewResponse =
  | {status: "ready"; domain: string; original: string; url: string; removed: string[]; protected: boolean; expiresAt: number}
  | {status: "busy" | "current" | "requested" | "cancelled" | "expired"};

function finish(status: string) {
  clearTimeout(expiry);
  clearInterval(heartbeat);
  domain.textContent = "";
  url.textContent = "";
  removed.textContent = "";
  originalUrl.textContent = "";
  originalLink.open = false;
  preview.hidden = true;
  statusText.textContent = status;
  port.disconnect();
}

function send(message: string) {
  try {
    port.postMessage(message);
  } catch {
    finish(expired);
  }
}

port.onDisconnect.addListener(() => {
  void chrome.runtime.lastError;
  finish(expired);
});

port.onMessage.addListener((result: PreviewResponse) => {
  switch (result.status) {
    case "ready":
      domain.textContent = result.domain;
      url.textContent = result.url;
      removed.textContent = result.removed.join(", ") || "None";
      cleanButton.hidden = result.removed.length === 0;
      originalLink.hidden = cleanButton.hidden;
      if (!originalLink.hidden) originalUrl.textContent = result.original;
      statusText.textContent = result.protected
        ? "The link may contain a signature, access parameters or ambiguous encoding. Only the original is available."
        : "";
      preview.hidden = false;
      expiry = setTimeout(() => finish(expired), result.expiresAt - Date.now());
      // Opening a port alone does not reset the MV3 worker idle timer.
      heartbeat = setInterval(() => send("preview-current"), 20_000);
      break;
    case "busy":
      statusText.textContent = "Wait for the current AirDrop request to finish, then try again.";
      for (const button of buttons) button.disabled = false;
      break;
    case "requested":
      finish("Choose a recipient in the AirDrop picker. If it doesn’t open, check the extension badge.");
      break;
    case "cancelled":
      finish("Cancelled.");
      break;
    case "expired":
      finish(expired);
      break;
  }
});

function choose(message: string) {
  for (const button of buttons) button.disabled = true;
  send(message);
}

cleanButton.addEventListener("click", () => choose("preview-clean"));
originalButton.addEventListener("click", () => choose("preview-original"));
cancelButton.addEventListener("click", () => choose("preview-cancel"));
statusText.textContent = "Loading preview…";
send("preview-read");

export {};
