# Testing

`npm test` builds the extension and runs the installer and Swift host in a
temporary home. It covers exact origin matching, diagnostic framing, malformed
and oversized frames, UTF-16 rejection, legacy and current setup replies,
unsupported requests, install permissions, refusing to
overwrite an existing registration, and retrying an interrupted uninstall.
Physical AirDrop tests require a nearby receiver.

On macOS 27.2 with Brave 156.1.98.63, an isolated headless profile loaded the
MV3 extension, completed a real browser-to-helper ping, and got an `accepted`
reply for a synthetic HTTPS URL. The temporary registration was removed. The
probe did not inspect the picker or select a recipient.

## Physical-device test: November 3, 2026

Unpacked 0.1.0, source commit `15c21be`, in the active Brave profile on
macOS 27.2 with Brave 156.1.98.63. The helper diagnostic passed. The user
confirmed receipt on a nearby iPhone for the successful transfers.

| Action | Result |
| --- | --- |
| Toolbar: open picker, then Cancel | Picker appeared and closed without sending. |
| Toolbar: reopen and send | iPhone received `https://example.com/`. |
| Right-click page: Share via AirDrop | iPhone received `https://example.com/`. |
| Right-click hyperlink: AirDrop Link | iPhone received the IANA link target (`https://www.iana.org/help/example-domains`), rather than the page URL. |
| Right-click selected paragraph: AirDrop Selection | **Failed.** Brave showed “AirDrop is unavailable for this item”; no picker appeared and the iPhone received nothing. |

The helper emits this error if AppKit does not provide an AirDrop service or
the service cannot handle the supplied item. The same session successfully
shared URLs, but this test did not distinguish the two native error branches.
See Apple's [item availability check](https://developer.apple.com/documentation/appkit/nssharingservice/canperform%28withitems%3A%29).

After installing the updated helper in the same profile, **AirDrop Selection
passed**. The iPhone received `AirDrop Selection.txt` and the user confirmed it
contained the exact selected Unicode text, `许可`. Commit `ae72bb3` contains
the merged fallback implementation. The original plain-text
failure above is retained as the reproduction. The local staging test checks
byte-for-byte Unicode, newline, and emoji preservation and private permissions.

Still pending: a clean-profile install, Brave
restart, simultaneous requests, missing-helper and unavailable-AirDrop
feedback, and a macOS 14 run. Images and downloaded files are deferred.

## 0.2.0 checks

On December 13, 2026 (Hong Kong), [issue #14](https://github.com/m1ngshum/brave-airdrop/issues/14)
recorded checks of `aa45b6db84c56974ab7fa91fc1a7d2a9aa6ab8b5` on macOS 27.3
with Brave 159.1.101.63. The local 0.2.0 ZIP passed integrity checks and
contained only `manifest.json`, `background.js`, `setup.html` and `setup.js`.
Its SHA-256 was `b4e11e79fdd9ee04c3fa14f31fb2ab0f5376545a9c7181b6fc1bea15243356e2`.

In a disposable headless profile, setup displayed the install command for
the running extension ID, detected a missing helper, advised updating the
0.1.0 helper from `3222a96` and confirmed the matching helper before and
after restarting Brave. Brave registered `_execute_action`. With the
registration lock held, the helper returned `BUSY` for a synthetic example.com
request. All eight Node tests at that revision, the installer checks and
the Swift staging tests passed.

A separate worker test uses a simulated helper. While a share is `accepted`,
setup reports `busy` and a second share sends no request. After `cancelled`,
setup reports `ready` and a new share reaches the helper.

### Pending 0.2.0 device checks

- Record the iOS version. Assign a shortcut in Brave's Extensions settings
  and use it on an HTTPS page. Check that it opens the same picker as the
  toolbar button.
- With the picker open, run the setup check and verify it reports busy.
  Try a second share and verify it reports busy without opening another
  picker. Cancel the first picker, retry setup and reopen the picker.
- Confirm the iPhone receives the page URL, the clicked link target and the
  exact plain selection in separate transfers using synthetic content.
- Share a multiline Unicode selection with source. Verify the iPhone receives
  one UTF-8 file containing the exact selection, two LF bytes and the page
  URL. Repeat inside an HTTPS frame and check for the frame URL. If the
  iPhone is missing, open Apple's instructions from the setup page.
