// Click the toolbar icon -> inject the collector, then the downloader, into the active tab.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab.id || !/^(https?|file):/.test(tab.url || "")) {
    flash(tab.id, "!", "#b91c1c");
    return;
  }
  try {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["collector.js", "content.js"],
    });
    flash(tab.id, "OK", "#15803d");
  } catch (err) {
    console.error("Accessibility Blueprint Exporter failed:", err);
    flash(tab.id, "!", "#b91c1c");
  }
});

function flash(tabId, text, color) {
  if (!tabId) return;
  chrome.action.setBadgeBackgroundColor({ tabId, color });
  chrome.action.setBadgeText({ tabId, text });
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: "" }), 3000);
}
