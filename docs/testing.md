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

A disposable headless Brave profile loaded the candidate and displayed the
install command for its running extension ID. The check reported a missing
helper, then confirmed a ping after installing the candidate helper in that
profile. Brave registered the `_execute_action` command.

- Open the setup check while the share picker is visible. Verify it reports
  busy, then cancel the picker and retry the check.
- Assign a shortcut in the browser's Extensions settings. Use it on an HTTPS
  page and verify the same picker opens as when clicking the toolbar button.
- With a nearby iPhone, share a selection with source and verify that one file
  arrives containing the exact selected multiline Unicode text, two LF bytes
  and its URL. Repeat for text in an HTTPS frame and test plain selection
  separately. If the iPhone is missing, open Apple's instructions from the
  setup page.

### December 13, 2026 verification

On macOS 27.3 with Brave 159.1.101.63, an isolated headless profile loaded
the four-file 0.2.0 archive built from `aa45b6d`. Setup detected a missing
helper, prompted for an update with the older `3222a96` helper and confirmed
the matching helper before and after a browser restart. Holding the native
registration lock produced a correlated `BUSY` reply for a synthetic URL.
[Issue #14](https://github.com/m1ngshum/brave-airdrop/issues/14) tracks the
remaining interactive shortcut, picker and iPhone checks.

## Clean-link preview

- Right-click a page or hyperlink and open the corresponding clean-link
  preview. Verify the destination, URL and removed names. On a tracked
  link, share each choice with a nearby iPhone and compare the exact
  received URL against the respective candidate.
- Repeat with a signed URL containing a tracking key. Confirm the preview
  offers only the original and the received URL retains all parameters.
- Cancel or close a preview and verify no picker opens. Verify the extension
  tab address, browser history and logs contain no previewed URL.
