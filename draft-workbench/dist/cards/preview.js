"use strict";

let previewed = null;
let previewComponent = null;
let pinnedTrapComponent = null;
let previewMode = "auto";

function showPreview(id, component = null) {
  if (id === previewed && component === previewComponent) return;
  if (id !== previewed) pinnedTrapComponent = null;
  previewed = id;
  previewComponent = component;
  renderPreview();
}

function renderFace(container, face) {
  if (!face.image) {
    container.innerHTML = "<figure><figcaption></figcaption></figure>";
    container.querySelector("figcaption").textContent = face.name;
    return;
  }
  container.innerHTML = '<figure><div class="preview-face"><img draggable="false"></div><figcaption></figcaption></figure>';
  const image = container.querySelector("img");
  image.addEventListener("error", () => image.closest(".preview-face").hidden = true, { once: true });
  image.src = face.image;
  image.alt = face.name;
  container.querySelector("figcaption").textContent = face.name;
}

function renderOracle(container, faces) {
  container.innerHTML = faces.map((face) => `<article class="oracle">
    <strong>${escapeHtml([face.name, face.mana].filter(Boolean).join("  "))}</strong>
    <div class="type">${escapeHtml(face.type || "")}</div>
    <div class="rules">${escapeHtml(face.oracle || "")}</div>
    <div class="stats">${escapeHtml(face.stats || "")}</div>
  </article>`).join("");
}

function previewPrinting() {
  const trap = traps.get(previewed);
  return trap ? previewComponent ?? trapComponents(trap.tree)[0] : previewed;
}

function renderPreview() {
  const upper = $("preview-primary");
  const lower = $("preview-secondary");
  const upperTitle = $("preview-primary-title");
  const lowerTitle = $("preview-secondary-title");
  const isTrap = traps.has(previewed);
  const isAuto = previewMode === "auto";
  const showTrap = isTrap && (isAuto || previewMode === "trap");
  $("preview-secondary-drawer").hidden = !showTrap && !(isAuto && previewed !== null && !isTrap);

  const printing = previewPrinting();
  if (showTrap) {
    lowerTitle.textContent = trapInfo(previewed).name;
    showTrapPreview(previewed, printing);
  }
  if (printing === null || printing === undefined) {
    upperTitle.textContent = "Card";
    upper.innerHTML = printing === null ? "<p>Hover over a card to preview it here.</p>" : "";
    return;
  }

  const faces = cardInfo(printing).faces;
  const [front, back] = faces;
  if (isAuto || showTrap) {
    upperTitle.textContent = isTrap ? "Trap component" : back ? "Front face" : "Card";
    renderFace(upper, front);
    if (!isTrap) {
      lowerTitle.textContent = back ? "Back face" : "Oracle text";
      if (back) renderFace(lower, back);
      else renderOracle(lower, faces);
    }
  } else if (previewMode === "back" && back) {
    upperTitle.textContent = "Back face";
    renderFace(upper, back);
  } else if (!showTrap) {
    upperTitle.textContent = "Oracle text";
    renderOracle(upper, faces);
  }
  if (remoteCards.has(printing)) loadCardDetails(printing);
}

$("preview-modes").addEventListener("click", (event) => {
  const selectedMode = event.target.closest("button[data-mode]");
  if (!selectedMode) return;
  previewMode = selectedMode.dataset.mode;
  for (const button of $("preview-modes").querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button === selectedMode));
  }
  renderPreview();
});
$("preview-secondary").addEventListener("click", (event) => {
  const component = event.target.closest("button[data-component]");
  if (!component || !traps.has(previewed)) return;
  pinnedTrapComponent = cardKey(component.dataset.component);
  showPreview(previewed, pinnedTrapComponent);
});

let pointerPosition;
function previewCard(event) {
  const card = event.target.closest("[data-preview]");
  if (!card) return;
  const component = event.target.closest("[data-component]");
  const id = cardKey(card.dataset.preview);
  const member = component ? cardKey(component.dataset.component) : id === previewed ? pinnedTrapComponent : null;
  showPreview(id, member);
  if (event.type === "click" && component?.closest(".trap-components")) pinnedTrapComponent = member;
}

for (const name of ["pointerover", "focusin", "click"]) $("table").addEventListener(name, previewCard);
document.addEventListener("pointermove", (event) => {
  pointerPosition = [event.clientX, event.clientY];
  if (event.shiftKey && event.target.closest("[data-component]")) previewCard(event);
});
function updateTrapOverlay(enabled) {
  document.body.classList.toggle("inspect-components", enabled);
  const target = pointerPosition && document.elementFromPoint(...pointerPosition);
  if (target) previewCard({ target });
}
document.addEventListener("keydown", (event) => {
  if (event.key === "Shift" && !event.repeat) updateTrapOverlay(true);
});
document.addEventListener("keyup", (event) => {
  if (event.key === "Shift") updateTrapOverlay(false);
});
window.addEventListener("blur", () => document.body.classList.remove("inspect-components"));
