"use strict";

function renderEditor() {
  $("card-actions").hidden = true;
  if ($("sort-options").dataset.zone) showSortMenu(false);
  $("selection-box").hidden = true;
  const scroll = new Map([...zones.querySelectorAll("[data-zone]")].map((pane) => {
    const canvas = pane.querySelector(".zone-cards");
    return [pane.dataset.zone, { left: canvas.scrollLeft, top: canvas.scrollTop }];
  }));
  $("total").textContent = activeLive ? `${draft.picks.length} cards` : `${practiceDraftPicks().length} / ${pickLimit} picked`;
  updateEditorHistoryControls();
  $("export").disabled = !deckPrintings().length && !hasUnresolvedDeckTraps();
  zones.innerHTML = zoneKeys.map((zone) => {
    const grid = gridZones.includes(zone);
    const piles = visibleZonePiles(zone);
    const { rows, cols } = zoneDimensions(zone, piles);
    const count = orderedZone(zone).length;
    const poolCollapse = zone === "pool" && !complete() ? '<button type="button" data-pool-collapse aria-label="Collapse Pool" title="Collapse Pool">›</button>' : "";
    function renderCard({ id, cardId }) {
      const { name } = cardInfo(cardId);
      const trapControl = !traps.has(cardId) ? "" : isStandaloneTrapChoice(cardId)
        ? '<button type="button" class="inspect-trap choose-trap" aria-haspopup="true" aria-controls="card-actions">Choose</button>'
        : isTrapChoice(cardId)
        ? '<button type="button" class="inspect-trap choose-trap" aria-pressed="false">Choose</button>'
        : '<button type="button" class="inspect-trap expand-trap" title="Expand this trap into deck cards">Expand</button>';
      return `<div class="card${chosenCards.has(String(id)) ? " chosen" : ""}" tabindex="0" aria-label="${escapeHtml(name)}" draggable="true" data-pick="${id}" data-preview="${cardId}">
        ${cardFace(cardId, true)}
        ${trapControl}
        <button type="button" class="card-menu-toggle" aria-label="Selection actions" aria-haspopup="true" aria-expanded="false" aria-controls="card-actions"></button>
      </div>`;
    }
    const slots = Array.from({ length: (rows + 1) * (cols + 1) }, (_, index) => {
      const row = Math.floor(index / (cols + 1)) + 1, col = index % (cols + 1) + 1;
      const cell = deckCell(zone, row, col);
      if (row > rows || col > cols) {
        const edge = row > rows && col > cols ? "both" : row > rows ? "row" : "column";
        const label = edge === "both" ? "Add row and column" : `Add ${edge}`;
        const tab = edge === "both" || row === 1 || col === 1 ? "" : ' tabindex="-1"';
        return `<button type="button" class="deck-slot zone-extension" data-cell="${cell}" data-extension="${edge}" aria-label="${label}" title="${label}"${tab}>+</button>`;
      }
      const pile = piles.get(cell);
      const stackRows = pile?.length > 1 ? `repeat(${pile.length - 1}, var(--stack-step)) auto` : "auto";
      return `<div class="deck-slot" data-cell="${cell}">${pile ? `<div class="pile" style="grid-template-rows:${stackRows}">${pile.map(renderCard).join("")}</div>` : ""}</div>`;
    }).join("");
    const rowDepths = Array(rows + 1).fill(1);
    for (const [cell, pile] of piles) {
      const { row } = deckCoordinates(zone, cell);
      rowDepths[row - 1] = Math.max(rowDepths[row - 1], pile.length);
    }
    const rowHeights = rowDepths.map((depth) => `calc(var(--slot-width) / .717 + ${depth - 1} * var(--stack-step))`).join(" ");
    return `<section class="zone pane zone-${zone}" data-zone="${zone}" aria-label="${labels[zone]}">
      <header class="pane-bar"><h2>${labels[zone]}</h2><button type="button" data-fit-zone="${zone}" title="Fit cards in view (F)">Fit</button><button type="button" data-grid-zone="${zone}" aria-pressed="${grid}" title="Switch between stacks and one card per cell">Grid</button><span class="deck-zone-count" data-card-total="${count}" title="Selected / total">0/${count}</span>${poolCollapse}</header>
      <div class="canvas zone-cards" tabindex="0" aria-label="${labels[zone]} cards" style="--columns:${cols + 1};grid-template-rows:${rowHeights}">${slots}</div>
    </section>`;
  }).join("");
  useImageFallback(zones);
  for (const pane of zones.querySelectorAll("[data-zone]")) {
    const position = scroll.get(pane.dataset.zone);
    if (position) pane.querySelector(".zone-cards").scrollTo(position);
  }
  updateArrangeControls();
}

function renderSubmission() {
  const hasMainDeck = deckPrintings().some(({ zone }) => zone === "main");
  $("submit").disabled = draft.submitted || (!hasMainDeck && !hasUnresolvedDeckTraps())
    || Boolean(activeLive && !activeLive.canSubmit);
  $("submit").textContent = activeLive
    ? (draft.submitted ? "Deck submitted" : "Submit deck")
    : (draft.submitted ? "Demo deck submitted" : "Submit demo deck");
}

$("undo").addEventListener("click", () => replayEditorAction("undo"));
$("redo").addEventListener("click", () => replayEditorAction("redo"));

function checkDeckTraps() {
  if (!hasUnresolvedDeckTraps()) return true;
  notice("Resolve traps in Main deck and Sideboard, or move them to Pool.");
  return false;
}

$("submit").addEventListener("click", () => {
  if (!complete() || $("submit").disabled || !checkDeckTraps()) return;
  if (!deckPrintings().some(({ zone }) => zone === "main")) return;
  if (activeLive) return void activeLive.submit();
  draft.submitted = true;
  save();
  renderSubmission();
  notice("Demo submission recorded in this browser.");
});
