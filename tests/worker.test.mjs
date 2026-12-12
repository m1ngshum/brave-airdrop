import assert from "node:assert/strict";
import {test} from "node:test";

async function loadWorker(t, onRequest) {
  const listeners = {};
  const event = {addListener() {}};
  const chrome = {
    contextMenus: {onClicked: {addListener(fn) { listeners.click = fn; }}},
    action: {onClicked: event, setTitle() {}, setBadgeText() {}},
    tabs: {onRemoved: event},
    runtime: {
      getURL: path => "chrome-extension://example/" + path,
      onMessage: {addListener(fn) { listeners.check = fn; }},
      onInstalled: event, onConnect: event,
      connectNative() {
        let reply;
        return {
          onMessage: {addListener(fn) { reply = fn; }}, onDisconnect: event, disconnect() {},
          postMessage(request) { onRequest(request, reply); }
        };
      }
    }
  };
  globalThis.chrome = chrome;
  t.after(() => { delete globalThis.chrome; });
  // Each test needs fresh listeners and module state.
  await import("../dist/background.js?test=" + encodeURIComponent(t.name));
  return listeners;
}

test("selection actions share the chosen content and attribute frames correctly", async t => {
  const requests = [];
  const {click} = await loadWorker(t, (request, reply) => {
    requests.push(request);
    reply({version: 1, requestId: request.requestId, status: "cancelled"});
  });
  const selectionText = "許可\n🐱";
  const pageUrl = "https://example.com/article";
  const frameUrl = "https://example.org/embed";
  const info = {menuItemId: "selectionWithSource", pageUrl, selectionText};
  click(info);
  click({...info, frameId: 2, frameUrl});
  click({...info, frameId: 2});
  click({...info, frameId: 2, frameUrl: "about:blank"});
  click({...info, menuItemId: "selection", frameId: 2, frameUrl});
  assert.deepEqual(requests.map(({kind, payload}) => [kind, {...payload}]), [
    ["selectionWithSource", {text: selectionText, url: pageUrl}],
    ["selectionWithSource", {text: selectionText, url: frameUrl}],
    ["text", {text: selectionText}]
  ]);
});

test("setup distinguishes older helpers and ignores unrelated ping replies", async t => {
  const setup = "chrome-extension://example/setup.html";
  let capabilities;
  const {check} = await loadWorker(t, ({requestId, action}, reply) => {
    assert.equal(action, "ping");
    reply({version: 1, requestId: "unrelated", status: "ready"});
    reply({version: 1, requestId, status: "ready", capabilities});
  });
  const results = [];
  const run = () => check("check-setup", {url: setup}, status => results.push(status));
  run();
  capabilities = ["selectionWithSource"];
  run();
  assert.deepEqual(results, ["legacy", "ready"]);
});
