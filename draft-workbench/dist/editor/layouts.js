"use strict";

let activeEditorZone = "main";
const builtinLayouts = [
  { id: "curve", name: "Mana curve", columns: "mana", rows: "kind", order: "name" },
  { id: "colors", name: "Color overview", columns: "color", rows: "none", order: "mana" },
  { id: "color-type", name: "Color by type", columns: "color", rows: "kind", order: "mana" },
  { id: "review", name: "Deck review", columns: "none", rows: "land", order: "name" },
];
let savedLayouts = [];
try {
  const saved = JSON.parse(localStorage.getItem("deckeditor-layout-presets"));
  if (Array.isArray(saved)) savedLayouts = saved.filter((preset) => preset && typeof preset.id === "string"
    && !builtinLayouts.some(({ id }) => id === preset.id) && typeof preset.name === "string" && preset.name.trim()
    && ["mana", "color", "none"].includes(preset.columns) && ["kind", "land", "none"].includes(preset.rows)
    && ["mana", "color", "name"].includes(preset.order)).slice(0, 30);
} catch {}

function editorTargets() {
  const selection = selectedCards();
  return selection.length ? selection : orderedZone(activeEditorZone);
}

function selectEditorZone(zone) {
  chosenCards.clear();
  for (const { id } of orderedZone(zone)) chosenCards.add(String(id));
  updateArrangeControls();
}

function compareEditorCards(sort, left, right) {
  const a = cardInfo(left.cardId), b = cardInfo(right.cardId);
  if (sort === "mana" && a.manaValue !== b.manaValue) return a.manaValue - b.manaValue;
  if (sort === "color" && a.color !== b.color) return "WUBRGMC".indexOf(a.color) - "WUBRGMC".indexOf(b.color);
  return a.name.localeCompare(b.name);
}

function layoutCardKind({ type }) {
  if (/\bLand\b/i.test(type)) return 2;
  return /\bCreature\b/i.test(type) ? 0 : 1;
}

const sortProperties = { name: "name", mana: "mana value", color: "color", kind: "card type" };
const stackingSorts = [
  ["columns", "Columns", ["mana", "color"]],
  ["rows", "Rows", ["kind"]],
  ["stack", "Within stacks", ["name", "mana", "color"]],
];

function sortLabel(mode, property) {
  const label = sortProperties[property];
  if (mode === "columns" || mode === "rows") return `Group by ${label} into ${mode}`;
  return `Sort ${mode === "grid" ? "grid" : "within stacks"} by ${label}`;
}

function sortTargets(zone) {
  return chosenCards.size ? selectedCards().filter((pick) => pick.zone === zone) : orderedZone(zone);
}

function sortSubmenu(id, label, items) {
  const branch = document.createElement("div");
  branch.className = "sort-branch";
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.textContent = label;
  trigger.setAttribute("aria-controls", id);
  const panel = document.createElement("div");
  panel.id = id;
  panel.className = "sort-options sort-flyout";
  panel.hidden = true;
  panel.append(...items);
  branch.append(trigger, panel);
  trigger.setAttribute("aria-expanded", "false");

  const controls = () => [...panel.querySelectorAll(":scope > button, :scope > .sort-branch > button")];
  const hide = () => {
    trigger.setAttribute("aria-expanded", "false");
    panel.hidden = true;
  };
  const open = (focus = false) => {
    for (const sibling of branch.parentElement?.querySelectorAll(":scope > .sort-branch") || []) {
      if (sibling !== branch) sibling.closeSortSubmenu();
    }
    panel.hidden = false;
    trigger.setAttribute("aria-expanded", "true");
    if (trigger.isConnected) {
      const bounds = trigger.getBoundingClientRect();
      const left = bounds.right + panel.offsetWidth <= innerWidth - 4 ? bounds.right : bounds.left - panel.offsetWidth;
      panel.style.left = `${Math.max(4, left)}px`;
      panel.style.top = `${Math.max(4, Math.min(bounds.top, innerHeight - panel.offsetHeight - 4))}px`;
    }
    if (focus) controls()[0]?.focus();
  };
  branch.closeSortSubmenu = () => {
    if (panel.hidden) return;
    if (panel.contains(document.activeElement)) trigger.focus();
    for (const child of panel.querySelectorAll(":scope > .sort-branch")) child.closeSortSubmenu();
    hide();
  };
  trigger.onclick = () => open(true);
  trigger.addEventListener("pointerenter", (event) => { if (event.pointerType === "mouse") open(); });
  trigger.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    open(true);
  });
  branch.addEventListener("pointerleave", () => {
    if (!panel.contains(document.activeElement)) branch.closeSortSubmenu();
  });
  branch.addEventListener("focusout", (event) => {
    if (!branch.contains(event.relatedTarget)) branch.closeSortSubmenu();
  });
  panel.addEventListener("keydown", (event) => {
    if (!["Escape", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape" || event.key === "ArrowLeft") {
      trigger.focus();
      branch.closeSortSubmenu();
      return;
    }
    const buttons = controls();
    const index = buttons.indexOf(event.target);
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
      : (index + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length;
    buttons[next]?.focus();
  });
  return branch;
}

function renderSortActions(container, zone, close) {
  const targets = sortTargets(zone);
  if (targets.length < 2) {
    container.replaceChildren();
    return;
  }
  const scope = document.createElement("div");
  scope.className = "sort-scope";
  scope.textContent = chosenCards.size ? `Sort ${targets.length} selected in ${labels[zone]}` : `Sort ${labels[zone]}`;
  const actions = (mode, properties) => properties.map((property) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = `By ${sortProperties[property]}`;
    button.onclick = () => { close(); sortZone(zone, mode, property); };
    return button;
  });
  const items = gridZones.includes(zone) ? actions("grid", ["name", "mana", "color"])
    : stackingSorts.map(([mode, label, properties]) => sortSubmenu(`${container.id}-${mode}`, label, actions(mode, properties)));
  container.replaceChildren(sortSubmenu(`${container.id}-menu`, "Sort", [scope, ...items]));
}

function sortZone(zone, mode, property) {
  const targets = new Set(sortTargets(zone));
  if (targets.size < 2) return;
  return editorAction(sortLabel(mode, property).toLowerCase(), () => {
    const piles = visibleZonePiles(zone);
    if (mode === "grid") sortGrid(zone, piles, targets, property);
    else if (mode === "stack") sortWithinStacks(piles, targets, property);
    else groupAlongAxis(zone, piles, targets, mode, property);
    save(); renderEditor();
  });
}

function sortWithinStacks(piles, targets, property) {
  for (const pile of piles.values()) {
    const sorted = pile.filter((card) => targets.has(card)).sort((a, b) => compareEditorCards(property, a, b));
    let index = 0;
    const next = pile.map((card) => targets.has(card) ? sorted[index++] : card);
    if (next.some((card, order) => card !== pile[order])) next.forEach((card, order) => { card.order = order; });
  }
}

function sortGrid(zone, piles, targets, property) {
  const entries = [...piles].sort(([a], [b]) => compareDeckCells(zone, a, b));
  const sorted = entries.map(([, [card]]) => card).filter((card) => targets.has(card))
    .sort((a, b) => compareEditorCards(property, a, b));
  const { cols } = zoneDimensions(zone, piles);
  let index = 0;
  const next = entries.map(([cell, [card]], position) => {
    const destination = chosenCards.size ? cell : deckCell(zone, Math.floor(position / cols) + 1, position % cols + 1);
    return [destination, targets.has(card) ? sorted[index++] : card];
  });
  if (!next.some(([cell, card], position) => cell !== entries[position][0] || card !== entries[position][1][0])) return;
  for (const [cell, card] of next) {
    card.cell = cell;
    delete card.stack;
  }
}

function groupAlongAxis(zone, piles, targets, mode, property) {
  const horizontal = mode === "columns";
  const occupied = new Set();
  const groups = new Map();
  let start = Infinity;
  for (const [cell, pile] of piles) {
    const { row, col } = deckCoordinates(zone, cell);
    if (pile.some((card) => !targets.has(card))) occupied.add(cell);
    for (const card of pile.filter((pick) => targets.has(pick))) {
      start = Math.min(start, horizontal ? col : row);
      const info = cardInfo(card.cardId);
      const key = property === "kind" ? layoutCardKind(info)
        : property === "mana" ? info.manaValue : "WUBRGMC".indexOf(info.color);
      if (!groups.has(key)) groups.set(key, new Map());
      const byLane = groups.get(key);
      const lane = horizontal ? row : col;
      if (!byLane.has(lane)) byLane.set(lane, []);
      byLane.get(lane).push(card);
    }
  }
  let axis = chosenCards.size ? start : 1;
  const cellAt = (lane) => horizontal ? deckCell(zone, lane, axis) : deckCell(zone, axis, lane);
  for (const [, group] of [...groups].sort(([a], [b]) => a - b)) {
    const lanes = [...group.keys()];
    while (lanes.some((lane) => occupied.has(cellAt(lane)))) axis++;
    for (const [lane, cards] of group) {
      const cell = cellAt(lane);
      const previous = piles.get(cell);
      cards.sort((a, b) => compareEditorCards("name", a, b));
      if (previous?.length === cards.length && cards.every((card, index) => card === previous[index])) continue;
      const stack = cards.length > 1 ? crypto.randomUUID() : undefined;
      cards.forEach((card, order) => Object.assign(card, { cell, stack, order }));
    }
    axis++;
  }
}

function applyLayout(idOrPreset) {
  const preset = typeof idOrPreset === "string" ? [...builtinLayouts, ...savedLayouts].find(({ id }) => id === idOrPreset) : idOrPreset;
  if (!preset) return;
  return editorAction(`layout: ${preset.name}`, () => {
    const targets = editorTargets();
    const ids = new Set(targets.map(({ id }) => String(id)));
    for (const zone of zoneKeys) {
      const selected = targets.filter((pick) => pick.zone === zone);
      if (!selected.length) continue;
      const occupied = new Set([...deckPiles(zone)].filter(([, pile]) => pile.some(({ id }) => !ids.has(String(id)))).map(([cell]) => cell));
      const groups = new Map();
      for (const pick of selected) {
        const info = cardInfo(pick.cardId);
        const kind = layoutCardKind(info);
        const land = kind === 2;
        const row = preset.rows === "none" ? 0 : land || preset.rows === "kind" ? kind : 0;
        const column = preset.columns === "mana" ? (land ? 0 : info.manaValue)
          : preset.columns === "color" ? Math.max(0, "WUBRGMC".indexOf(info.color)) : 0;
        const key = `${row}:${column}`;
        if (!groups.has(key)) groups.set(key, { row, column, picks: [] });
        groups.get(key).picks.push(pick);
      }
      const columns = [...new Set([...groups.values()].map(({ column }) => column))].sort((a, b) => a - b);
      for (const group of [...groups.values()].sort((a, b) => a.row - b.row || a.column - b.column)) {
        let column = columns.indexOf(group.column);
        const cellAt = (col) => deckCell(zone, group.row + 1, col + 1);
        while (occupied.has(cellAt(column))) column++;
        const cell = cellAt(column);
        occupied.add(cell);
        const stack = group.picks.length > 1 ? crypto.randomUUID() : undefined;
        group.picks.sort((a, b) => compareEditorCards(preset.order, a, b)).forEach((pick, order) => {
          Object.assign(pick, { cell, stack, order });
        });
      }
    }
    save(); renderEditor();
    notice(`Applied ${preset.name} to ${targets.length} cards.`);
  });
}

function fitEditorView(zone = activeEditorZone) {
  const canvas = zones.querySelector(`[data-zone="${zone}"] .zone-cards`);
  if (!canvas) return;
  const selected = selectedCards().filter((pick) => pick.zone === zone);
  const ids = new Set(selected.map(({ id }) => String(id)));
  const cards = [...canvas.querySelectorAll("[data-pick]")].filter((card) => !ids.size || ids.has(card.dataset.pick));
  if (!cards.length) return;
  const bounds = () => {
    const rects = cards.map((card) => card.getBoundingClientRect());
    return { left: Math.min(...rects.map((r) => r.left)), top: Math.min(...rects.map((r) => r.top)),
      right: Math.max(...rects.map((r) => r.right)), bottom: Math.max(...rects.map((r) => r.bottom)) };
  };
  for (let pass = 0; pass < 12; pass++) {
    const box = bounds();
    const ratio = Math.min((canvas.clientWidth - 16) / (box.right - box.left), (canvas.clientHeight - 16) / (box.bottom - box.top));
    if (!Number.isFinite(ratio) || ratio <= 0) return;
    const next = Math.max(10, Math.min(200, Math.floor(zoneZoom[zone] * ratio)));
    if (next === zoneZoom[zone]) break;
    setZoneZoom(zone, next);
  }
  const box = bounds(), viewport = canvas.getBoundingClientRect();
  canvas.scrollTo({ left: canvas.scrollLeft + box.left - viewport.left - 8,
    top: canvas.scrollTop + box.top - viewport.top - 8 });
}

function setupLayoutControls() {
  const loadPreset = (id) => {
    const preset = [...builtinLayouts, ...savedLayouts].find((preset) => preset.id === id) || builtinLayouts[0];
    for (const key of ["name", "columns", "rows", "order"]) $(`layout-${key}`).value = preset[key];
    $("layout-delete").disabled = !savedLayouts.some(({ id }) => id === preset.id);
  };
  const listPresets = (id = "curve") => {
    $("layout-preset").replaceChildren(...[...builtinLayouts, ...savedLayouts].map((preset) => {
      const option = document.createElement("option"); option.value = preset.id; option.textContent = preset.name; return option;
    }));
    $("layout-preset").value = id;
    loadPreset(id);
  };
  const formPreset = () => ({ name: $("layout-name").value.trim(), columns: $("layout-columns").value,
    rows: $("layout-rows").value, order: $("layout-order").value });
  $("layout-presets-open").addEventListener("click", () => {
    showSortMenu(false); listPresets();
    $("layout-scope").textContent = selectedCards().length ? `Applies to ${selectedCards().length} selected cards.` : `Applies to all cards in ${labels[activeEditorZone]}.`;
    $("layout-status").textContent = ""; $("layout-dialog").showModal();
  });
  $("layout-preset").addEventListener("change", () => loadPreset($("layout-preset").value));
  $("layout-form").addEventListener("submit", (event) => {
    event.preventDefault(); const preset = formPreset(); if (!preset.name) return;
    applyLayout(preset); $("layout-dialog").close();
  });
  const persist = () => {
    try { localStorage.setItem("deckeditor-layout-presets", JSON.stringify(savedLayouts)); return true; }
    catch { $("layout-status").textContent = "Browser storage is unavailable; preset changes could not be saved."; return false; }
  };
  $("layout-save").addEventListener("click", () => {
    const preset = formPreset(); if (!preset.name) { $("layout-name").focus(); return; }
    const existing = savedLayouts.find(({ id }) => id === $("layout-preset").value);
    if (!existing && savedLayouts.length >= 30) { $("layout-status").textContent = "Delete a saved preset before adding another (maximum 30)."; return; }
    const id = existing?.id || crypto.randomUUID();
    savedLayouts = savedLayouts.filter((item) => item.id !== id).concat({ ...preset, id });
    if (persist()) { listPresets(id); $("layout-status").textContent = "Preset saved."; }
  });
  $("layout-delete").addEventListener("click", () => {
    savedLayouts = savedLayouts.filter(({ id }) => id !== $("layout-preset").value);
    if (persist()) { listPresets(); $("layout-status").textContent = "Saved preset deleted."; }
  });
  $("sort-options").addEventListener("click", (event) => {
    const id = event.target.closest("[data-layout]")?.dataset.layout;
    if (id) { showSortMenu(false); applyLayout(id); }
  });
  for (const name of ["pointerdown", "focusin"]) zones.addEventListener(name, (event) => {
    const zone = event.target.closest("[data-zone]")?.dataset.zone;
    if (zone) { activeEditorZone = zone; updateArrangeControls(); }
  });
  zones.addEventListener("click", (event) => {
    const zone = event.target.closest("[data-fit-zone]")?.dataset.fitZone;
    if (zone) fitEditorView(zone);
  });
  document.addEventListener("keydown", (event) => {
    if (event.target.closest("input,textarea,select,dialog,[contenteditable=true]")) return;
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "a") {
      if (event.target.closest("#draft-panel, .card-view-sidebar")) return;
      event.preventDefault();
      selectEditorZone(activeEditorZone);
    } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "z") {
      event.preventDefault(); replayEditorAction(event.shiftKey ? "redo" : "undo");
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey && event.key.toLowerCase() === "f") {
      event.preventDefault(); fitEditorView();
    }
  });
}
