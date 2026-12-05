"use strict";

const labels = { pool: "Pool", main: "Main deck", side: "Sideboard" };
const zoneKeys = Object.keys(labels);

const $ = (id) => document.getElementById(id);
const pack = $("pack");
const zones = $("zones");

const storageKeys = {
  draft: document.body.dataset.draftStorageKey || "deckeditor-workbench-v1",
  zoom: document.body.dataset.zoomStorageKey || "deckeditor-zone-zoom",
  keepCardTop: document.body.dataset.keepCardTopStorageKey || "deckeditor-keep-card-top",
};

let activeLive = null;
let storageAvailable = true;

function escapeHtml(value) {
  return String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function save() {
  try {
    if (activeLive) activeLive.save();
    else {
      clearOccupiedZoneExtensions(draft);
      localStorage.setItem(storageKeys.draft, JSON.stringify(draft));
    }
  } catch {
    storageAvailable = false;
    $("notice").textContent = "Browser storage is unavailable.";
  }
}

function notice(message) {
  $("notice").textContent = message + (storageAvailable ? "" : " Browser storage is unavailable.");
}
