"use strict";

const cards = [
  ["Lightning Bolt", "Instant", "R"], ["Counterspell", "Instant", "U"],
  ["Llanowar Elves", "Creature", "G"], ["Swords to Plowshares", "Instant", "W"],
  ["Dark Ritual", "Instant", "B"], ["Sol Ring", "Artifact", "C"],
  ["Opt", "Instant", "U"], ["Birds of Paradise", "Creature", "G"],
  ["Go for the Throat", "Instant", "B"], ["Lightning Helix", "Instant", "M"],
  ["Serum Visions", "Sorcery", "U"], ["Raise the Alarm", "Instant", "W"],
  ["Mulldrifter", "Creature", "U"], ["Farseek", "Sorcery", "G"],
  ["Fatal Push", "Instant", "B"], ["Abrade", "Instant", "R"],
  ["Memory Lapse", "Instant", "U"], ["Blade Splicer", "Creature", "W"],
  ["Delver of Secrets", "Creature", "U"],
];
const colors = { R: "#e57e61", U: "#5bafdb", G: "#75b78b", W: "#e1cc9d", B: "#ae8cd2", C: "#b3b6c3", M: "#dbad60" };
const practiceBasics = new Map([
  ["Plains", "W"], ["Island", "U"], ["Swamp", "B"], ["Mountain", "R"], ["Forest", "G"],
].map(([name, symbol]) => {
  const type = `Basic Land — ${name}`;
  return [`b-${symbol}`, { name, type, color: "C", frameColor: symbol, manaValue: 0,
    faces: [{ name, type, oracle: `{T}: Add {${symbol}}.` }] }];
}));

const remoteCards = new Map();

function cardKey(value) {
  return /^[bpt]/.test(value) ? value : Number(value);
}

function cardInfo(id) {
  if (traps.has(id)) return { ...trapInfo(id), manaValue: Infinity };
  if (practiceBasics.has(id)) return practiceBasics.get(id);
  const remote = remoteCards.get(id);
  if (remote) return { ...remote, manaValue: remote.manaValue ?? manaValue(remote.faces[0].mana) };
  const [name, type, color] = cards[id];
  const faces = cardDetails[id].faces;
  return { name, type, color, faces, manaValue: manaValue(faces[0].mana) };
}

function cardFace(id, deck = false) {
  if (traps.has(id)) return trapFace(id, true, deck);
  const { name, type, color, frameColor = color, faces } = cardInfo(id);
  const fallback = `<span class="fallback" aria-hidden="true" style="--card-color:${colors[frameColor] || colors.C}">${escapeHtml(name)}<small>${escapeHtml(type)}</small></span>`;
  if (!faces[0].image) return fallback;
  return `${fallback}<img src="${escapeHtml(faces[0].image)}" alt="" draggable="false">`;
}

function useImageFallback(container) {
  for (const img of container.querySelectorAll("img, .trap-artwork image")) {
    img.addEventListener("error", () => img.remove(), { once: true });
    if (img.classList.contains("original-trap-art")) {
      const showOriginal = () => { img.dataset.loaded = ""; };
      img.addEventListener("load", showOriginal, { once: true });
      if (img.complete && img.naturalWidth) showOriginal();
    }
    if (img.complete && !img.naturalWidth) img.remove();
  }
}

function manaValue(mana) {
  return [...(mana || "").matchAll(/\{([^}]+)\}/g)].reduce((total, [, symbol]) =>
    total + (/^[XYZ]$/.test(symbol) ? 0 : Number.parseInt(symbol, 10) || 1), 0);
}
