import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {runInNewContext} from "node:vm";

function loadWorker(onRequest) {
  const listeners = {};
  const toolbar = {};
  const event = {addListener() {}};
  const chrome = {
    contextMenus: {onClicked: {addListener(fn) { listeners.click = fn; }}},
    action: {
      onClicked: event,
      setTitle({title}) { toolbar.title = title; },
      setBadgeText({text}) { toolbar.badge = text; }
    },
    runtime: {
      getURL: path => "chrome-extension://example/" + path,
      onMessage: {addListener(fn) { listeners.check = fn; }},
      onInstalled: event,
      connectNative() {
        let reply;
        return {
          onMessage: {addListener(fn) { reply = fn; }}, onDisconnect: event, disconnect() {},
          postMessage(request) { onRequest(request, reply); }
        };
      }
    }
  };
  runInNewContext(readFileSync("dist/background.js", "utf8"),
    {chrome, crypto, URL, TextEncoder, setTimeout, clearTimeout});
  return {...listeners, toolbar};
}

test("selection actions share the chosen content and attribute frames correctly", () => {
  const requests = [];
  const {click} = loadWorker((request, reply) => {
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

test("setup distinguishes older helpers and ignores unrelated ping replies", () => {
  const setup = "chrome-extension://example/setup.html";
  let capabilities;
  const {check} = loadWorker(({requestId, action}, reply) => {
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

test("an accepted share blocks setup and a second share until cancellation", () => {
  const actions = [];
  const results = [];
  let cancel;
  const {click, check, toolbar} = loadWorker(({action, requestId}, reply) => {
    actions.push(action);
    const response = {version: 1, requestId};
    if (action === "ping") {
      reply({...response, status: "ready", capabilities: ["selectionWithSource"]});
      return;
    }
    reply({...response, status: "accepted"});
    if (actions.length === 1) cancel = () => reply({...response, status: "cancelled"});
    else reply({...response, status: "shared"});
  });
  const share = () => click({menuItemId: "selection", selectionText: "許可\n🐱"});
  const setup = {url: "chrome-extension://example/setup.html"};
  const run = () => check("check-setup", setup, status => results.push(status));

  share();
  run();
  share();
  try {
    assert.deepEqual(toolbar, {title: "AirDrop: wait for the current request to finish", badge: "!"});
  } finally {
    cancel();
  }
  assert.deepEqual(toolbar, {title: "AirDrop current page", badge: ""});
  run();
  share();
  assert.deepEqual(results, ["busy", "ready"]);
  assert.deepEqual(actions, ["share", "ping", "share"]);
});
