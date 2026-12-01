import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {runInNewContext} from "node:vm";

test("selection actions share the chosen content and attribute frames correctly", () => {
  let click;
  const requests = [];
  const event = {addListener() {}};
  const chrome = {
    contextMenus: {onClicked: {addListener(fn) { click = fn; }}},
    action: {onClicked: event, setTitle() {}, setBadgeText() {}},
    runtime: {
      onMessage: event, onInstalled: event,
      connectNative() {
        let reply;
        return {
          onMessage: {addListener(fn) { reply = fn; }}, onDisconnect: event, disconnect() {},
          postMessage(request) {
            requests.push(request);
            reply({version: 1, requestId: request.requestId, status: "cancelled"});
          }
        };
      }
    }
  };
  runInNewContext(readFileSync("dist/background.js", "utf8"),
    {chrome, crypto, URL, TextEncoder, setTimeout, clearTimeout});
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
