/* check.js: written in old-style JavaScript on purpose, so it still runs where the app itself cannot.
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
(function () {
  if (window.HTMLDialogElement && String.prototype.replaceAll && window.indexedDB) return;
  window.PearlTooOld = true;
  document.addEventListener('DOMContentLoaded', function () {
    var phone = !!window.PearlNative;
    document.body.innerHTML = '<div style="padding:32px 22px;max-width:480px;font-size:18px;line-height:1.5"><h1>One update is needed</h1><p style="margin-top:14px">' +
      (phone ? 'This phone has an old "Android System WebView". Open the Play Store, update "Android System WebView" and "Chrome", then open this app again.' : 'This browser is too old for the app. Please update it, then open the app again.') + '</p></div>';
  });
})();
