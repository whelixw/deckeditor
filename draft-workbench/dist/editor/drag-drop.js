"use strict";

let drag = null;

function setCardDragImage(event, payload) {
  const card = event.target.closest("[data-pick]");
  const name = payload.type === "booster" ? cardInfo(payload.id).name : card.getAttribute("aria-label");
  const count = payload.ids?.length ?? 1;
  const label = count === 1 ? name : `${count} cards`;
  const badge = document.createElement("canvas");
  const brush = badge.getContext("2d");
  if (!brush) return;
  const font = "600 13px system-ui, sans-serif";
  brush.font = font;
  badge.width = Math.min(240, Math.ceil(brush.measureText(label).width) + 20);
  badge.height = 26;
  brush.fillStyle = "#292e33";
  brush.fillRect(0, 0, badge.width, badge.height);
  brush.strokeStyle = "#8cc9f0";
  brush.strokeRect(.5, .5, badge.width - 1, badge.height - 1);
  brush.fillStyle = "#e3e7eb";
  brush.font = font;
  brush.textBaseline = "middle";
  brush.fillText(label, 10, badge.height / 2, badge.width - 20);
  event.dataTransfer.setDragImage(badge, 8, 8);
}

function startDrag(event, payload) {
  drag = payload;
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData("text/plain", String(payload.id));
  setCardDragImage(event, payload);
  document.body.classList.add("deck-dragging");
}

pack.addEventListener("dragstart", (event) => {
  if (event.target.closest(trapInspectionControl)) {
    event.preventDefault();
    return;
  }
  const card = event.target.closest("[data-card]");
  if (card) startDrag(event, { type: "booster", id: cardKey(card.dataset.card) });
});
zones.addEventListener("dragstart", (event) => {
  const row = event.target.closest("[data-pick]");
  if (row && !event.target.closest("select,button")) {
    startDrag(event, { type: "picked", id: row.dataset.pick, ids: draggedCards(row.dataset.pick) });
  } else {
    event.preventDefault();
  }
});
zones.addEventListener("dragover", (event) => {
  const zone = event.target.closest("[data-zone]");
  const slot = event.target.closest("[data-cell]");
  if (!zone || !slot || !drag) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "move";
  zone.classList.add("over");
  const lastSlot = zones.querySelector(".slot-target");
  if (lastSlot !== slot) lastSlot?.classList.remove("slot-target");
  slot.classList.add("slot-target");
});
zones.addEventListener("dragleave", (event) => {
  const zone = event.target.closest("[data-zone]");
  if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("over");
  const slot = event.target.closest(".slot-target");
  if (slot && !slot.contains(event.relatedTarget)) slot.classList.remove("slot-target");
});
zones.addEventListener("drop", (event) => {
  const zone = event.target.closest("[data-zone]");
  const slot = event.target.closest("[data-cell]");
  if (!zone || !slot || !drag) return;
  event.preventDefault();
  zone.classList.remove("over");
  slot.classList.remove("slot-target");
  const cell = Number(slot.dataset.cell);
  if (drag.type === "booster") confirmPick(drag.id, zone.dataset.zone, false, cell);
  else arrangeDrop(drag.ids, zone.dataset.zone, cell);
  drag = null;
});
document.addEventListener("drop", () => document.body.classList.remove("deck-dragging"));
document.addEventListener("dragend", () => {
  document.body.classList.remove("deck-dragging");
  drag = null;
  for (const zone of zones.querySelectorAll(".over")) zone.classList.remove("over");
  zones.querySelector(".slot-target")?.classList.remove("slot-target");
});
