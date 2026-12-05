"use strict";

let selected = null;
let selectedBoosterIndex = -1;

function renderPack() {
  $("booster-actions").hidden = true;
  const round = currentRound();
  $("progress").innerHTML = activeLive ? "" : Array.from({ length: practicePackCount }, (_, index) =>
    `<span class="${index < round ? "done" : index === round ? "active" : ""}">${index < round ? "✓ " : ""}Pack ${index + 1}</span>`
  ).join("");
  $("draft-panel").hidden = complete();
  $("complete-panel").hidden = !complete();
  $("table").classList.toggle("finished", complete());
  if (complete()) {
    pack.replaceChildren();
    return;
  }
  const packNumber = activeLive ? draft.round : round + 1;
  const packTotal = activeLive ? draft.packTotal : practicePackCount;
  const packLabel = packNumber ? `Pack ${packNumber}${packTotal ? ` of ${packTotal}` : ""}` : "";
  const pickLabel = activeLive
    ? (draft.available.length ? `Pick ${draft.picks.length + 1}` : "Waiting for booster")
    : `Pick ${practiceDraftPicks().length % picksPerPack + 1} / ${picksPerPack}`;
  $("pack-label").textContent = [packLabel, pickLabel].filter(Boolean).join(" · ");
  pack.innerHTML = draft.available.map((id) => {
    const name = escapeHtml(cardInfo(id).name);
    if (traps.has(id)) {
      return `<div class="booster-card card" data-card="${id}" data-preview="${id}" draggable="true">
        <button type="button" class="booster-trap-pick" aria-label="${name}" aria-pressed="false">${trapFace(id, false)}</button>
        ${trapComponentSelector(id)}
        <button type="button" class="inspect-trap" aria-expanded="false" title="Preview this trap without picking it">Preview</button>
      </div>`;
    }
    return `<button type="button" class="booster-card card" data-card="${id}" data-preview="${id}" draggable="true" aria-label="${name}" aria-pressed="false">${cardFace(id)}</button>`;
  }).join("");
  renderPackGhosts();
  pack.style.setProperty("--pack-count", Math.max(1, pack.children.length));
  useImageFallback(pack);
  renderSelection();
  renderTimer();
}

function renderSelection() {
  for (const [index, card] of [...pack.children].entries()) {
    const control = card.querySelector(".booster-trap-pick") || card;
    control.setAttribute("aria-pressed", String(index === selectedBoosterIndex && cardKey(card.dataset.card) === selected));
  }
  $("pick").disabled = selected === null || Boolean(activeLive?.pending);
  $("pick-hint").textContent = selected === null
    ? "Double-click to pick. Right-click for pick destinations."
    : `${cardInfo(selected).name} selected · Drag to a cell to place it there.`;
}

function renderTimer() {
  if (!Number.isFinite(draft.deadline)) {
    $("timer").textContent = "";
    return;
  }
  const seconds = Math.max(0, Math.ceil((draft.deadline - Date.now()) / 1000));
  $("timer").textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  $("timer").classList.toggle("urgent", seconds <= 10);
}

const trapInspectionControl = ".trap-component-toggle, .trap-components, .inspect-trap";
function toggleTrapInspection(card) {
  const toggle = card?.querySelector(".trap-component-toggle");
  if (!toggle) return;
  const opened = toggle.getAttribute("aria-expanded") === "true";
  toggle.setAttribute("aria-expanded", String(!opened));
  toggle.setAttribute("aria-label", opened ? "Show trap components" : "Hide trap components");
  const button = card.querySelector(".inspect-trap");
  if (button) {
    button.textContent = opened ? "Preview" : "Close preview";
    button.setAttribute("aria-expanded", String(!opened));
    button.title = opened ? "Show component preview for this card" : "Hide component preview for this card";
  }
}
$("table").addEventListener("click", (event) => {
  const toggle = event.target.closest(".trap-component-toggle, #pack .inspect-trap");
  if (!toggle) return;
  toggleTrapInspection(toggle.closest("[data-preview]"));
});
$("table").addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !event.target.closest(trapInspectionControl)) return;
  const toggle = event.target.closest("[data-preview]")?.querySelector(".trap-component-toggle");
  if (toggle?.getAttribute("aria-expanded") !== "true") return;
  toggle.click();
  event.target.closest("[data-preview]")?.querySelector(".inspect-trap")?.focus();
});
pack.addEventListener("click", (event) => {
  if (event.target.closest(trapInspectionControl)) return;
  const card = event.target.closest("[data-card]");
  selected = card ? cardKey(card.dataset.card) : null;
  selectedBoosterIndex = card ? [...pack.children].indexOf(card) : -1;
  renderSelection();
});
pack.addEventListener("dblclick", (event) => {
  if (event.target.closest(trapInspectionControl)) return;
  const card = event.target.closest("[data-card]");
  if (!card) return;
  const id = cardKey(card.dataset.card);
  if (event.shiftKey && traps.has(id)) return;
  confirmPick(id);
});
$("pick").addEventListener("click", () => confirmPick(selected));

const boosterActions = $("booster-actions");
let boosterActionCard;
pack.addEventListener("contextmenu", (event) => {
  const card = event.target.closest("[data-card]");
  if (!card || activeLive?.pending) return;
  event.preventDefault();
  boosterActionCard = card;
  selected = cardKey(card.dataset.card);
  selectedBoosterIndex = [...pack.children].indexOf(card);
  renderSelection();
  const keyboard = !event.clientX && !event.clientY;
  const bounds = keyboard && card.getBoundingClientRect();
  showCardMenu(boosterActions, bounds ? bounds.left : event.clientX, bounds ? bounds.bottom : event.clientY);
  boosterActions.querySelector("button")?.focus();
});
boosterActions.addEventListener("click", (event) => {
  const zone = event.target.closest("[data-pick-zone]")?.dataset.pickZone;
  if (!zone) return;
  boosterActions.hidden = true;
  confirmPick(selected, zone);
  if (activeLive?.pending) boosterActionCard?.focus();
  else (pack.querySelector(".booster-trap-pick, button.booster-card") || $("draft-status-open")).focus();
});
document.addEventListener("pointerdown", (event) => {
  if (!boosterActions.hidden && !boosterActions.contains(event.target)) boosterActions.hidden = true;
});
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || boosterActions.hidden) return;
  boosterActions.hidden = true;
  (boosterActionCard?.querySelector(".booster-trap-pick") || boosterActionCard)?.focus();
});
