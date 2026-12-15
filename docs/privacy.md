# Privacy

When you explicitly choose a sharing action, the extension reads the current
page URL, clicked link URL or selected text and passes it to a local macOS
helper. The helper gives it to Apple's AirDrop service so you can choose a
recipient. The recipient you select receives the item through AirDrop. Shared
URLs and text can contain private information, including query parameters.

Brave may replace line breaks and tabs with spaces in the context menu.
The extension uses temporary tab access to check the selected text in the
clicked frame only when you choose a selection action. It skips
editable fields. The check uses local fingerprints of the source URL and
menu text to verify a match before returning text from the frame. If the
check fails or times out, the helper receives Brave's menu text.

If you choose **AirDrop Selection with Source**, the helper writes the text
and its source URL to one private temporary UTF-8 file. **Check AirDrop
setup** sends a diagnostic message to the local helper without page content
or recipient information.

The optional clean-link preview shows the destination, resulting URL and
removed tracking key names in a private extension tab. Its address contains
no page or link data. The candidate lives in browser memory and expires after
two minutes. This preview is available from regular browser tabs. Only your
confirmed choice goes to the helper.

If macOS does not accept plain text, the helper writes the selection to a
private temporary UTF-8 file for the transfer and removes it when the request
ends normally. A forced termination may leave the file in the macOS temporary
directory. The extension and helper do not send content to our servers, use
analytics or advertising, or access browser cookies or download history.
The local native host registration stores the extension ID and helper path.
macOS and the recipient handle the resulting AirDrop transfer.

Our use of information received from Google APIs adheres to the Chrome Web
Store User Data Policy, including the Limited Use requirements.
