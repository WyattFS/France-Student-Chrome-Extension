// © France Student — Service worker : ouverture du panneau latéral et menu contextuel.
import { ensureOriginRule } from "./lib/api.js";
ensureOriginRule();

chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "fs-ask-selection",
      title: "Demander à France Student : « %s »",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "fs-ask-page",
      title: "Résumer cette page avec France Student",
      contexts: ["page"],
    });
  });
});

chrome.runtime.onStartup.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab) return;
  const pending =
    info.menuItemId === "fs-ask-selection"
      ? { text: `Explique ce passage :\n\n« ${info.selectionText} »`, attachPage: false }
      : { text: "Résume cette page en points clés.", attachPage: true };
  await chrome.storage.session.set({ pendingPrompt: { ...pending, at: Date.now() } });
  try {
    await chrome.sidePanel.open({ tabId: tab.id });
  } catch (_) {
    /* le panneau est peut-être déjà ouvert */
  }
});
