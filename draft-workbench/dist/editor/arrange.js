"use strict";

const chosenCards = new Set();
// Keep the original numeric positions for the first three rows of saved drafts.
const legacyRows = 3;
const legacyColumns = { pool: 10, main: 10, side: 3 };
const extendedCellStart = 2 ** 32;
const extendedCellStride = 2 ** 16;
let gridZones = [];
try {
  const saved = JSON.parse(localStorage.getItem("deckeditor-grid-zones"));
  if (Array.isArray(saved)) gridZones = saved.filter((zone) => Object.hasOwn(legacyColumns, zone));
} catch {}
const zoneZoom = { booster: 100, pool: 100, main: 100, side: 100 };
const placementMode = new URL(location.href || location.origin).searchParams.get("placement") === "last" ? "last" : "first";
const lastPlacement = new WeakMap();

function destinationCell(zone, cell, state = draft) {
  return cell ?? (placementMode === "last" ? lastPlacement.get(state)?.[zone] : undefined) ?? 0;
}

function setZoneZoom(zone, value) {
  zoneZoom[zone] = value;
  $("table").style.setProperty(`--zoom-${zone}`, value / 100);
  try { localStorage.setItem(storageKeys.zoom, JSON.stringify(zoneZoom)); } catch {}
}

function setupZoneZoom() {
  const table = $("table");
  try {
    const saved = JSON.parse(localStorage.getItem(storageKeys.zoom));
    for (const zone of Object.keys(zoneZoom)) {
      const value = saved?.[zone];
      if (Number.isInteger(value) && value >= 10 && value <= 200) setZoneZoom(zone, value);
    }
  } catch {}
  table.addEventListener("wheel", (event) => {
    if (!event.deltaY || event.shiftKey || event.target.closest("select, .trap-components")) return;
    const canvas = event.target.closest(".zone-cards, #pack");
    if (!canvas) return;
    const zone = canvas.id === "pack" ? "booster" : canvas.closest("[data-zone]").dataset.zone;
    event.preventDefault();
    const oldZoom = zoneZoom[zone];
    const value = Math.max(10, Math.min(200, oldZoom + (event.deltaY < 0 ? 10 : -10)));
    if (oldZoom === value) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left, y = event.clientY - rect.top;
    const left = (canvas.scrollLeft + x) * value / oldZoom - x;
    const top = (canvas.scrollTop + y) * value / oldZoom - y;
    setZoneZoom(zone, value); canvas.scrollTo({ left, top });
  }, { passive: false });
}

function orderedZone(zone, state = draft) {
  return editorPicks(state).filter((pick) => pick.zone === zone).sort((left, right) =>
    (left.order ?? Number.MAX_SAFE_INTEGER) - (right.order ?? Number.MAX_SAFE_INTEGER));
}

function selectedCards() {
  return [...chosenCards].map(findEditorPick).filter(Boolean);
}

function updateArrangeControls() {
  const selected = selectedCards();
  $("selection-count").textContent = `${selected.length} selected`;
  const selectedByZone = new Map();
  for (const { zone } of selected) selectedByZone.set(zone, (selectedByZone.get(zone) ?? 0) + 1);
  for (const counter of zones.querySelectorAll("[data-card-total]")) {
    const count = selectedByZone.get(counter.closest("[data-zone]").dataset.zone) ?? 0;
    counter.dataset.selected = count;
    counter.textContent = `${count}/${counter.dataset.cardTotal}`;
  }
  $("sort-cards").disabled = !editorTargets().length && !editorPicks().some(({ cardId }) => canExpandTrap(cardId));
  $("sort-cards").textContent = selected.length ? `Arrange ${selected.length} selected ▾` : `Arrange ${labels[activeEditorZone]} ▾`;
  updateEditorHistoryControls();
  for (const card of $("zones").querySelectorAll("[data-pick]")) {
    card.classList.toggle("chosen", chosenCards.has(card.dataset.pick));
  }
}

function showSortMenu(open, context) {
  const sortOptions = $("sort-options");
  const trigger = $("sort-cards");
  if (context) {
    sortOptions.dataset.zone = activeEditorZone;
    document.body.append(sortOptions);
  } else if (sortOptions.dataset.zone) {
    delete sortOptions.dataset.zone;
    sortOptions.style.left = "";
    sortOptions.style.top = "";
    $("sort-control").append(sortOptions);
  }
  if (open) {
    const count = editorTargets().length;
    const zone = activeEditorZone;
    const zoneCount = orderedZone(zone).length;
    const fit = $("zone-menu-fit");
    const grid = $("zone-menu-grid");
    const select = $("zone-menu-select");
    for (const button of [fit, grid, select]) button.hidden = !context;
    fit.disabled = select.disabled = !zoneCount;
    grid.setAttribute("aria-pressed", String(gridZones.includes(zone)));
    $("zone-menu-scope").hidden = !context;
    $("zone-menu-scope").textContent = labels[zone];
    fit.onclick = () => { showSortMenu(false); fitEditorView(zone); };
    grid.onclick = () => { showSortMenu(false); toggleGridZone(zone); };
    select.onclick = () => { showSortMenu(false); selectEditorZone(zone); };
    renderSortActions($("zone-sort-actions"), activeEditorZone, () => {
      showSortMenu(false);
      if (!context) trigger.focus();
    });
    for (const button of sortOptions.querySelectorAll("[data-layout]")) button.disabled = !count;
    $("expand-all-traps").disabled = !editorPicks().some(({ cardId }) => canExpandTrap(cardId));
  }
  sortOptions.hidden = !open;
  trigger.setAttribute("aria-expanded", String(open && !context));
  if (context) {
    showCardMenu(sortOptions, context.x, context.y);
    if (context.keyboard) sortOptions.querySelector("button:not(:disabled):not([hidden])")?.focus();
  }
}

function draggedCards(id) {
  if (!chosenCards.has(id)) return [id];
  return zoneKeys.flatMap((zone) => orderedZone(zone))
    .filter((pick) => chosenCards.has(String(pick.id))).map((pick) => String(pick.id));
}

function deckPiles(zone, state = draft, mergeCollisions = false) {
  const groups = new Map();
  for (const pick of orderedZone(zone, state)) {
    const key = pick.stack || `card-${pick.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(pick);
  }
  const placed = new Map();
  const waiting = [];
  for (const pile of groups.values()) {
    const cell = pile[0].cell;
    if (!Number.isSafeInteger(cell) || cell < 0) {
      waiting.push(pile);
    } else if (!placed.has(cell)) {
      placed.set(cell, pile);
    } else if (mergeCollisions) {
      const existing = placed.get(cell);
      const stack = existing[0].stack || pile[0].stack || crypto.randomUUID();
      existing.push(...pile);
      for (const pick of existing) pick.stack = stack;
    } else {
      waiting.push(pile);
    }
  }
  let cell = 0;
  for (const pile of waiting) {
    while (placed.has(cell)) cell += 1;
    placed.set(cell, pile);
  }
  for (const [position, pile] of placed) {
    for (const pick of pile) pick.cell = position;
  }
  return placed;
}

function deckCoordinates(zone, cell) {
  if (cell >= extendedCellStart) {
    const offset = cell - extendedCellStart;
    return { row: legacyRows + 1 + Math.floor(offset / extendedCellStride), col: 1 + offset % extendedCellStride };
  }
  const cols = legacyColumns[zone];
  const overflow = cell - cols * legacyRows;
  return overflow < 0
    ? { row: Math.floor(cell / cols) + 1, col: cell % cols + 1 }
    : { row: overflow % legacyRows + 1, col: cols + Math.floor(overflow / legacyRows) + 1 };
}

function deckCell(zone, row, col) {
  const cols = legacyColumns[zone];
  if (row > legacyRows) return extendedCellStart + (row - legacyRows - 1) * extendedCellStride + col - 1;
  if (col <= cols) return (row - 1) * cols + col - 1;
  return cols * legacyRows + (col - cols - 1) * legacyRows + row - 1;
}

function compareDeckCells(zone, left, right) {
  const a = deckCoordinates(zone, left), b = deckCoordinates(zone, right);
  return a.row - b.row || a.col - b.col;
}

function zoneDimensions(zone, piles, state = draft) {
  const size = state.zoneSizes?.[zone];
  let rows = Number.isSafeInteger(size?.manualRows) && size.manualRows > 0 ? size.manualRows : 1;
  let cols = Number.isSafeInteger(size?.manualCols) && size.manualCols > 0 ? size.manualCols : 1;
  for (const cell of piles.keys()) {
    const { row, col } = deckCoordinates(zone, cell);
    rows = Math.max(rows, row);
    cols = Math.max(cols, col);
  }
  return { rows, cols };
}

function reserveZoneExtension(zone, cell, edge, state = draft) {
  const { row, col } = deckCoordinates(zone, cell);
  const sizes = state.zoneSizes ||= {};
  const size = sizes[zone] ||= {};
  if (edge !== "column") size.manualRows = row;
  if (edge !== "row") size.manualCols = col;
}

function clearOccupiedZoneExtensions(state) {
  if (!state.zoneSizes) return;
  for (const { zone, cell } of editorPicks(state)) {
    const size = state.zoneSizes[zone];
    if (!size || !Number.isSafeInteger(cell) || cell < 0) continue;
    const { row, col } = deckCoordinates(zone, cell);
    if (row >= size.manualRows) delete size.manualRows;
    if (col >= size.manualCols) delete size.manualCols;
  }
}

function toggleGridZone(zone) {
  gridZones = gridZones.includes(zone) ? gridZones.filter((item) => item !== zone) : gridZones.concat(zone);
  try { localStorage.setItem("deckeditor-grid-zones", JSON.stringify(gridZones)); } catch {}
  renderEditor();
  zones.querySelector(`[data-grid-zone="${zone}"]`)?.focus();
}

function nextGridCell(zone, cell, cols) {
  const { row, col } = deckCoordinates(zone, cell);
  return col < cols ? deckCell(zone, row, col + 1) : deckCell(zone, row + 1, 1);
}

function gridPiles(zone, piles, cols) {
  const slots = new Map([...piles].map(([cell, pile]) => [cell, [pile[0]]]));
  for (const [cell, pile] of [...piles].sort(([a], [b]) => compareDeckCells(zone, a, b))) {
    let next = cell;
    for (const card of pile.slice(1)) {
      do { next = nextGridCell(zone, next, cols); } while (slots.has(next));
      slots.set(next, [card]);
    }
  }
  return slots;
}

function visibleZonePiles(zone, stacks = deckPiles(zone)) {
  return gridZones.includes(zone) ? gridPiles(zone, stacks, zoneDimensions(zone, stacks).cols) : stacks;
}

function placeGridCards(picks, zone, cell, piles, state) {
  const oldCols = zoneDimensions(zone, piles, state).cols;
  const cols = Math.max(oldCols, deckCoordinates(zone, cell).col);
  const slots = gridPiles(zone, piles, oldCols);
  for (const [position, [card]] of slots) {
    if (picks.includes(card)) slots.delete(position);
  }
  const incoming = [...picks];
  let next = cell;
  for (const card of incoming) {
    const displaced = slots.get(next)?.[0];
    if (displaced) incoming.push(displaced);
    slots.set(next, [card]);
    next = nextGridCell(zone, next, cols);
  }
  for (const [position, [pick]] of slots) {
    if (pick.zone !== zone) changeZone(pick, zone, state);
    pick.cell = position;
    delete pick.stack;
  }
}

function changeZone(pick, zone, state) {
  state.moves.push({ id: String(pick.id), from: pick.zone, order: pick.order, stack: pick.stack, cell: pick.cell });
  pick.zone = zone;
  delete pick.order;
  delete pick.stack;
  delete pick.cell;
  state.submitted = false;
}

function placeCards(picks, zone, cell, state = draft) {
  if (!picks.length) return;
  const piles = deckPiles(zone, state);
  if (gridZones.includes(zone)) placeGridCards(picks, zone, cell, piles, state);
  else placeStackCards(picks, zone, cell, piles.get(cell) || [], state);
  if (!lastPlacement.has(state)) lastPlacement.set(state, {});
  lastPlacement.get(state)[zone] = cell;
}

function placeStackCards(picks, zone, cell, pile, state) {
  const remaining = pile.filter((pick) => !picks.includes(pick));
  const stack = remaining[0]?.stack || (remaining.length + picks.length > 1
    ? pile[0]?.stack || crypto.randomUUID() : undefined);
  let order = orderedZone(zone, state).reduce((maximum, pick) => Math.max(maximum, pick.order ?? -1), -1);
  for (const pick of remaining) {
    pick.stack = stack;
    if (pick.order === undefined) pick.order = ++order;
  }
  for (const pick of picks) {
    if (pick.zone !== zone) changeZone(pick, zone, state);
    Object.assign(pick, { zone, cell, stack, order: ++order });
  }
}

function arrangeDrop(ids, zone, cell = destinationCell(zone)) {
  if (!editorActionDepth) return editorAction("arrange cards", () => arrangeDrop(ids, zone, cell));
  const picks = ids.map(findEditorPick).filter(Boolean);
  if (!picks.length) return;
  placeCards(picks, zone, cell);
  draft.submitted = false;
  save();
  renderEditor();
  renderSubmission();
  notice(`Placed ${picks.length === 1 ? "1 card" : `${picks.length} cards`} in ${labels[zone]}.`);
}

function setupSelectionBox(canvasRoot) {
  const overlay = $("selection-box");
  let gesture;
  canvasRoot.addEventListener("pointerdown", (event) => {
    const canvas = event.target.closest(".zone-cards");
    if (!canvas || event.button !== 0 || event.pointerType === "touch" || event.target.closest("[data-pick], button")) return;
    if (event.target === canvas) {
      const rect = canvas.getBoundingClientRect();
      if (event.clientX >= rect.left + canvas.clientWidth || event.clientY >= rect.top + canvas.clientHeight) return;
    }
    $("card-actions").hidden = true;
    showSortMenu(false);
    gesture = {
      canvas,
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      previous: event.ctrlKey || event.metaKey || event.shiftKey ? [...chosenCards] : [],
    };
    canvas.setPointerCapture(event.pointerId);
  });
  document.addEventListener("pointermove", (event) => {
    if (gesture?.pointer !== event.pointerId) return;
    const { canvas, x, y, previous } = gesture;
    if (!canvas.isConnected) {
      gesture = null;
      overlay.hidden = true;
      return;
    }
    if (overlay.hidden && Math.hypot(event.clientX - x, event.clientY - y) < 5) return;
    const bounds = canvas.getBoundingClientRect();
    const endX = Math.max(bounds.left, Math.min(event.clientX, bounds.right));
    const endY = Math.max(bounds.top, Math.min(event.clientY, bounds.bottom));
    const left = Math.min(x, endX);
    const top = Math.min(y, endY);
    const right = Math.max(x, endX);
    const bottom = Math.max(y, endY);
    Object.assign(overlay.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
    overlay.hidden = false;
    chosenCards.clear();
    for (const id of previous) chosenCards.add(id);
    for (const card of canvas.querySelectorAll("[data-pick]")) {
      const rect = card.getBoundingClientRect();
      const visibleBottom = card.nextElementSibling?.getBoundingClientRect().top ?? rect.bottom;
      if (left < rect.right && right > rect.left && top < visibleBottom && bottom > rect.top) {
        chosenCards.add(card.dataset.pick);
      }
    }
    updateArrangeControls();
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    document.addEventListener(name, (event) => {
      if (gesture?.pointer !== event.pointerId) return;
      if (name === "pointerup" && overlay.hidden && !gesture.previous.length) {
        chosenCards.clear();
        updateArrangeControls();
      }
      gesture = null;
      overlay.hidden = true;
    });
  }
}

function showCardMenu(menu, x, y) {
  menu.hidden = false;
  menu.style.left = `${Math.max(4, Math.min(x + 5, innerWidth - menu.offsetWidth - 4))}px`;
  menu.style.top = `${Math.max(4, Math.min(y + 5, innerHeight - menu.offsetHeight - 4))}px`;
}

function setupCardActions() {
  const menu = $("card-actions");
  let anchor;
  const close = () => {
    menu.hidden = true;
    anchor?.querySelector(".card-menu-toggle")?.setAttribute("aria-expanded", "false");
  };
  document.addEventListener("pointerdown", (event) => { if (!menu.contains(event.target)) close(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !menu.hidden) { close(); anchor?.focus(); }
  });
  return (card, x, y, keyboard = false) => {
    anchor = card;
    const clicked = findEditorPick(card.dataset.pick);
    if (!clicked) return;
    if (!chosenCards.has(String(clicked.id))) {
      chosenCards.clear(); chosenCards.add(String(clicked.id)); updateArrangeControls();
    }
    const selection = selectedCards();
    const ids = selection.map(({ id }) => String(id));
    const pick = selection.length === 1 ? selection[0] : null;
    const standaloneChoice = pick && isStandaloneTrapChoice(pick.cardId);
    const origin = standaloneChoice ? { trap: pick, choicePath: "root" } : pick && trapOrigin(pick);
    $("card-action-scope").textContent = `Actions for ${ids.length} selected ${ids.length === 1 ? "card" : "cards"}`;
    showSortMenu(false);
    const moves = $("card-action-move"); moves.replaceChildren();
    for (const zone of zoneKeys.filter((zone) => selection.some((pick) => pick.zone !== zone))) {
      const move = document.createElement("button"); move.type = "button";
      move.textContent = `Move ${ids.length} selected to ${labels[zone]}`;
      move.onclick = () => { close(); arrangeDrop(ids, zone); }; moves.append(move);
    }
    const unstack = $("card-action-unstack");
    unstack.hidden = !selection.some(({ stack }) => stack);
    unstack.onclick = () => { close(); editorAction("unstack selection", () => {
      for (const pick of selection.filter(({ stack }) => stack)) {
        delete pick.stack;
        delete pick.cell;
      }
      for (const zone of new Set(selection.map(({ zone }) => zone))) deckPiles(zone);
      save(); renderEditor();
    }); };
    const expandable = selection.filter(({ cardId }) => canExpandTrap(cardId));
    const coveredChoice = pick && isTrapChoice(pick.cardId) && card.nextElementSibling;
    const trap = $("card-action-trap"); trap.hidden = !coveredChoice && !expandable.length;
    trap.textContent = coveredChoice ? "Bring choices to front" : "Expand selected traps";
    trap.onclick = () => { close(); editorAction(coveredChoice ? "bring choices to front" : "expand traps", () => {
      if (coveredChoice) {
        const cards = orderedZone(pick.zone).filter((entry) => entry !== pick).concat(pick);
        cards.forEach((entry, index) => { entry.order = index; }); save(); renderEditor();
      } else for (const entry of expandable) resolveTrap(entry, {});
    }); };
    const options = $("card-action-options"); options.replaceChildren();
    if (origin?.choicePath) {
      const paths = pick.path ? pick.path.split(".").map((_, index, parts) => parts.slice(0, index + 1).join(".")) : [origin.choicePath];
      for (const path of paths) {
        const choice = trapChoiceNode(origin.trap, path);
        if (choice?.[0] !== "AnyNode") continue;
        choice[1].forEach(([option], index) => {
          if (String(index) === origin.trap.choices?.[path]) return;
          const button = document.createElement("button"); button.type = "button";
          button.textContent = `${standaloneChoice || (path === pick.path && isTrapChoice(pick.cardId)) ? "Choose" : "Reselect"} ${trapSummary(option)}`;
          button.onclick = () => { close(); chooseTrapOption(origin.trap, path, index); }; options.append(button);
        });
      }
    }
    // Capture branch targets before any collapse changes member IDs.
    const plans = selection.flatMap((member) => {
      const origin = trapOrigin(member);
      return origin ? [{ trap: origin.trap, member, path: trapCollapsePath(origin.trap, member) }] : [];
    }).filter((plan, index, all) => !all.some((other, otherIndex) => other.trap === plan.trap
      && (other.path === plan.path ? otherIndex < index : !other.path || (plan.path && plan.path.startsWith(`${other.path}.`)))));
    const collapse = $("card-action-collapse"); collapse.hidden = !plans.length;
    collapse.textContent = ids.length > 1 ? "Collapse selected traps / choices" : plans[0]?.path ? "Collapse choice" : "Collapse trap";
    collapse.onclick = () => { close(); editorAction("collapse traps", () => {
      for (const plan of plans) collapseTrap(plan.trap, plan.member);
    }); };
    const added = selection.filter(({ addedPrinting, addedBasic }) => addedPrinting || addedBasic);
    const remove = $("card-action-remove-basic"); remove.hidden = !added.length;
    remove.textContent = `Remove ${added.length} selected added ${added.length === 1 ? "basic" : "basics"}`;
    remove.onclick = () => { close(); editorAction("remove added basics", () => {
      const removed = new Set(added.map(({ id }) => String(id)));
      draft.picks = draft.picks.filter(({ id }) => !removed.has(String(id)));
      for (const id of removed) chosenCards.delete(id);
      draft.submitted = false; save(); renderEditor(); renderSubmission();
    }); };
    renderSortActions($("card-sort-actions"), clicked.zone, close);
    for (const button of menu.querySelectorAll("[data-layout]")) {
      button.onclick = () => { close(); applyLayout(button.dataset.layout); };
    }
    $("card-action-fit").onclick = () => { close(); for (const zone of new Set(selection.map(({ zone }) => zone))) fitEditorView(zone); };
    anchor.querySelector(".card-menu-toggle")?.setAttribute("aria-expanded", "true");
    showCardMenu(menu, x, y);
    if (keyboard) menu.querySelector("button:not([hidden])")?.focus();
  };
}

function setupPaneDividers() {
  const table = $("table");
  const desktop = document.querySelector(".desktop");
  const poolToggle = $("pool-reopen");
  let poolCollapsed = false;
  try { poolCollapsed = localStorage.getItem("deckeditor-pool-collapsed") === "true"; } catch {}
  function setPoolCollapsed(collapsed) {
    poolCollapsed = collapsed;
    table.classList.toggle("pool-collapsed", collapsed);
    $("booster-divider").setAttribute("aria-valuetext", collapsed ? "Pool collapsed" : "Pool open");
    if (collapsed && activeEditorZone === "pool") {
      activeEditorZone = "main";
      updateArrangeControls();
    }
    try { localStorage.setItem("deckeditor-pool-collapsed", String(collapsed)); } catch {}
  }
  setPoolCollapsed(poolCollapsed);
  poolToggle.addEventListener("click", () => {
    setPoolCollapsed(false);
    zones.querySelector("[data-pool-collapse]")?.focus();
  });
  zones.addEventListener("click", (event) => {
    if (!event.target.closest("[data-pool-collapse]")) return;
    setPoolCollapsed(true);
    poolToggle.focus();
  });
  const bind = (id, axis, initial, minimum, maximum, apply, { bounds = table, collapsible = false } = {}) => {
    const handle = $(id);
    const key = `deckeditor-${id}`;
    let ratio = initial;
    const set = (value) => {
      ratio = Math.min(maximum, Math.max(minimum, value));
      apply(ratio);
      handle.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
    };
    const persist = () => { try { localStorage.setItem(key, String(ratio)); } catch {} };
    try {
      const saved = Number(localStorage.getItem(key));
      if (saved >= minimum && saved <= maximum) ratio = saved;
    } catch {}
    handle.setAttribute("aria-valuemin", String(minimum * 100));
    handle.setAttribute("aria-valuemax", String(maximum * 100));
    set(ratio);
    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      handle.focus();
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener("pointermove", (event) => {
      if (!handle.hasPointerCapture(event.pointerId)) return;
      const rect = bounds.getBoundingClientRect();
      const next = axis === "x" ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height;
      if (collapsible) setPoolCollapsed(next >= .88);
      if (!collapsible || !poolCollapsed) set(next);
    });
    handle.addEventListener("lostpointercapture", persist);
    handle.addEventListener("keydown", (event) => {
      const previous = axis === "x" ? "ArrowLeft" : "ArrowUp";
      const next = axis === "x" ? "ArrowRight" : "ArrowDown";
      if (![previous, next, "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      if (collapsible && (event.key === "End" || (event.key === next && ratio >= maximum))) {
        setPoolCollapsed(true);
        return;
      }
      if (collapsible) setPoolCollapsed(false);
      set(event.key === "Home" ? minimum : event.key === "End" ? maximum : ratio + (event.key === next ? .03 : -.03));
      persist();
    });
  };
  const tracks = (first, second) => (ratio) => {
    table.style.setProperty(first, `${ratio}fr`);
    table.style.setProperty(second, `${1 - ratio}fr`);
  };
  bind("deck-divider", "x", .75, .22, .85, tracks("--main-track", "--side-track"));
  bind("pool-divider", "y", .50, .20, .80, tracks("--upper-track", "--lower-track"));
  bind("booster-divider", "x", .75, .25, .85, (ratio) => table.style.setProperty("--booster-share", `${ratio * 100}%`), { collapsible: true });
  if (desktop) bind("inspector-divider", "x", .83, .56, .88,
    (ratio) => desktop.style.setProperty("--inspector-share", `${(1 - ratio) * 100}%`), { bounds: desktop });
}

function setupCanvasPanning() {
  const table = $("table");
  let gesture;
  table.addEventListener("pointerdown", (event) => {
    if (event.button !== 1) return;
    const canvas = event.target.closest(".zone-cards, #pack");
    if (!canvas) return;
    event.preventDefault();
    gesture = { canvas, id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.classList.add("panning");
    canvas.setPointerCapture(event.pointerId);
  });
  table.addEventListener("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { canvas, x, y } = gesture;
    canvas.scrollLeft += x - event.clientX;
    canvas.scrollTop += y - event.clientY;
    gesture.x = event.clientX;
    gesture.y = event.clientY;
  });
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
    document.addEventListener(name, (event) => {
      if (gesture?.id !== event.pointerId || (name === "pointerup" && event.button !== 1)) return;
      gesture.canvas.classList.remove("panning");
      gesture = null;
    });
  }
  table.addEventListener("auxclick", (event) => {
    if (event.button === 1 && event.target.closest(".zone-cards, #pack")) event.preventDefault();
  });
}

function setupArrangement() {
  setupLayoutControls();
  setupPaneDividers();
  setupZoneZoom();
  setupCanvasPanning();
  const controls = $("deck-actions-toggle");
  const deckActionsKey = "deckeditor-deck-actions";
  const setDeckActions = (visible) => {
    document.body.classList.toggle("deck-controls-hidden", !visible);
    controls.setAttribute("aria-pressed", String(visible));
  };
  let deckActionsVisible = true;
  try { deckActionsVisible = localStorage.getItem(deckActionsKey) !== "false"; } catch {}
  setDeckActions(deckActionsVisible);
  controls.addEventListener("click", () => {
    const visible = document.body.classList.contains("deck-controls-hidden");
    setDeckActions(visible);
    try { localStorage.setItem(deckActionsKey, String(visible)); } catch {}
    if (!visible) showSortMenu(false);
  });
  const keepTop = $("keep-card-top");
  try { keepTop.checked = localStorage.getItem(storageKeys.keepCardTop) === "true"; } catch {}
  document.body.classList.toggle("keep-card-top", keepTop.checked);
  keepTop.addEventListener("change", () => {
    document.body.classList.toggle("keep-card-top", keepTop.checked);
    try { localStorage.setItem(storageKeys.keepCardTop, String(keepTop.checked)); } catch {}
  });
  const names = $("show-card-names");
  try { names.checked = localStorage.getItem("deckeditor-show-card-names") === "true"; } catch {}
  const showNames = () => document.body.classList.toggle("show-card-names", names.checked);
  showNames();
  names.addEventListener("change", () => {
    showNames();
    try { localStorage.setItem("deckeditor-show-card-names", String(names.checked)); } catch {}
    renderPack();
    renderEditor();
    if (traps.has(previewed)) renderPreview();
    if ($("draft-status").open) renderPickHistory();
  });
  setupSelectionBox($("zones"));
  const openActions = setupCardActions();
  function setTrapChoosing(row, enabled) {
    row.classList.toggle("choosing-trap", enabled);
    row.querySelector(".choose-trap")?.setAttribute("aria-pressed", String(enabled));
  }
  function selectCard(event, toggle, optionArtwork = false) {
    const row = event.target.closest("[data-pick]");
    if (!row || (!optionArtwork && event.target.closest("select,button"))) return;
    const id = row.dataset.pick;
    if (!toggle && !chosenCards.has(id)) chosenCards.clear();
    if (toggle && chosenCards.has(id)) chosenCards.delete(id);
    else chosenCards.add(id);
    updateArrangeControls();
    return row;
  }
  $("zones").addEventListener("click", (event) => {
    const extension = event.target.closest("[data-extension]");
    const grid = event.target.closest("[data-grid-zone]");
    if (extension) {
      const zone = extension.closest("[data-zone]").dataset.zone;
      reserveZoneExtension(zone, Number(extension.dataset.cell), extension.dataset.extension);
      save(); renderEditor();
      if (event.detail === 0) zones.querySelector(`[data-zone="${zone}"] [data-extension="${extension.dataset.extension}"]`)?.focus();
      return;
    }
    if (grid) {
      toggleGridZone(grid.dataset.gridZone);
      return;
    }
    const row = event.target.closest("[data-pick]");
    if (!row && event.pointerType === "touch" && event.target.closest(".zone-cards")
      && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      chosenCards.clear();
      updateArrangeControls();
    }
    const clicked = row && findEditorPick(row.dataset.pick);
    if (row && event.target.closest(".card-menu-toggle")) {
      event.stopPropagation(); openActions(row, event.clientX, event.clientY, event.detail === 0); return;
    }
    const toggle = event.ctrlKey || event.metaKey || event.shiftKey;
    const standaloneChoice = clicked && isStandaloneTrapChoice(clicked.cardId);
    const namedChoice = clicked && names.checked && isTrapChoice(clicked.cardId);
    const chooseButton = event.target.closest(".choose-trap");
    if ((standaloneChoice && chooseButton) || ((standaloneChoice || namedChoice) && !toggle && !event.target.closest("button"))) {
      chosenCards.clear();
      openActions(row, event.clientX, event.clientY, event.detail === 0);
      return;
    }
    if (clicked && isTrapChoice(clicked.cardId) && event.target.closest(".choose-trap")) {
      event.stopPropagation();
      const enabled = !row.classList.contains("choosing-trap");
      setTrapChoosing(row, enabled);
      if (enabled && event.detail === 0) row.querySelector("[data-trap-option]")?.focus();
      return;
    }
    const option = event.target.closest("[data-trap-option]");
    if (option && clicked && (standaloneChoice || isTrapChoice(clicked.cardId))) {
      event.stopPropagation();
      if (event.ctrlKey || event.metaKey) {
        selectCard(event, true, true);
        return;
      }
      if (!event.shiftKey && (standaloneChoice || names.checked || !row.classList.contains("choosing-trap"))) return;
      const origin = standaloneChoice ? { trap: clicked, choicePath: "root" } : trapOrigin(clicked);
      if (origin?.choicePath) chooseTrapOption(origin.trap, origin.choicePath, Number(option.dataset.trapOption));
      return;
    }
    if (row && event.target.closest(".inspect-trap")) {
      event.preventDefault(); event.stopPropagation();
      if (clicked && canExpandTrap(clicked.cardId)) resolveTrap(clicked, {});
      return;
    }
    if (event.shiftKey && clicked && canExpandTrap(clicked.cardId)
      && !event.target.closest("select, .trap-component-toggle")) {
      event.preventDefault(); event.stopPropagation(); resolveTrap(clicked, {}); return;
    }
    const selectedRow = selectCard(event, toggle);
    if (selectedRow && !toggle && names.checked && clicked && canExpandTrap(clicked.cardId)) {
      openActions(selectedRow, event.clientX, event.clientY);
    }
  });
  $("zones").addEventListener("contextmenu", (event) => {
    const row = event.target.closest("[data-pick]");
    const pane = !row && event.target.closest("[data-zone]");
    if (!row && !pane) return;
    event.preventDefault();
    const keyboard = !event.clientX && !event.clientY;
    const bounds = keyboard && event.target.getBoundingClientRect();
    const x = bounds ? bounds.left : event.clientX;
    const y = bounds ? bounds.bottom : event.clientY;
    if (row) {
      openActions(row, x, y, keyboard);
    } else {
      $("card-actions").hidden = true;
      activeEditorZone = pane.dataset.zone;
      updateArrangeControls();
      showSortMenu(true, { x, y, keyboard });
    }
  });
  for (const type of ["pointerout", "focusout"]) {
    $("zones").addEventListener(type, (event) => {
      const row = event.target.closest(".choosing-trap");
      if (row && !row.contains(event.relatedTarget)) setTrapChoosing(row, false);
    });
  }
  $("zones").addEventListener("keydown", (event) => {
    const choosing = event.target.closest(".choosing-trap");
    if (event.key === "Escape" && choosing) {
      event.preventDefault();
      event.stopPropagation();
      setTrapChoosing(choosing, false);
      choosing.querySelector(".choose-trap")?.focus();
      return;
    }
    if (!["Space", "Enter"].includes(event.code) || !event.target.closest("[data-pick]") || event.target.closest("select,button")) return;
    event.preventDefault();
    const row = selectCard(event, event.code === "Space");
    if (row && event.code === "Enter") {
      const bounds = row.getBoundingClientRect();
      openActions(row, bounds.right, bounds.top, true);
    }
  });
  $("sort-cards").addEventListener("click", () => {
    showSortMenu($("sort-options").hidden || Boolean($("sort-options").dataset.zone));
    if (!$("sort-options").hidden) $("sort-options").querySelector("button:not(:disabled)")?.focus();
  });
  $("expand-all-traps").addEventListener("click", () => {
    showSortMenu(false);
    const expandable = editorPicks().filter(({ cardId }) => canExpandTrap(cardId));
    if (!expandable.length) return;
    editorAction("expand all traps", () => {
      for (const entry of expandable) resolveTrap(entry, {}, undefined, true);
      finishTrapEdit(`Expanded ${expandable.length} ${expandable.length === 1 ? "trap" : "traps"}.`);
    });
    if ($("sort-cards").disabled) $("undo").focus();
    else $("sort-cards").focus();
  });
  document.addEventListener("click", (event) => {
    if (!$("sort-control").contains(event.target) && !$("sort-options").contains(event.target)) showSortMenu(false);
  });
  document.addEventListener("pointerdown", (event) => {
    const menu = $("sort-options");
    if (menu.dataset.zone && !menu.contains(event.target) && !$("sort-control").contains(event.target)) showSortMenu(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || $("sort-options").hidden) return;
    const zone = $("sort-options").dataset.zone;
    showSortMenu(false);
    if (zone) zones.querySelector(`[data-zone="${zone}"] .zone-cards`)?.focus();
    else $("sort-cards").focus();
  });
}
