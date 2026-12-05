"use strict";

const picksPerPack = 4;
const practicePackCount = 3;
const pickLimit = picksPerPack * practicePackCount;
const pickDuration = 75000;

function packCards(round) {
  if (round === 0) return [0, 1, 2, 3, demoTrap, 18];
  return Array.from({ length: 6 }, (_, index) => round * 6 + index);
}

function freshDraft() {
  return { picks: [], available: packCards(0), moves: [], deadline: Date.now() + pickDuration, submitted: false };
}

function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKeys.draft));
    if (!saved?.picks || !saved?.moves || !saved?.available) return freshDraft();
    const previousZones = new Map(saved.picks.flatMap((pick) => [pick, ...(pick.members || [])])
      .map(({ id, zone }) => [String(id), zone]));
    saved.moves = saved.moves.reduceRight((moves, move) => {
      const from = move.from;
      const id = String(move.id);
      if (previousZones.has(id) && from !== previousZones.get(id)) {
        moves.push({ ...move, id, from });
        previousZones.set(id, from);
      }
      return moves;
    }, []).reverse();
    return saved;
  } catch {
    return freshDraft();
  }
}

let draft = restore();

function practiceDraftPicks() {
  return draft.picks.filter(({ addedBasic }) => !addedBasic);
}

function complete() {
  return activeLive ? draft.finished : practiceDraftPicks().length >= pickLimit;
}

function currentRound() {
  return Math.floor(practiceDraftPicks().length / picksPerPack);
}

function confirmPick(cardId, zone = "main", automatic = false, cell) {
  if (complete() || !draft.available.includes(cardId)) return;
  cell = destinationCell(zone, cell);
  if (activeLive) return activeLive.pick(cardId, zone, cell);

  const round = currentRound();
  const pick = { id: practiceDraftPicks().length, cardId, zone, pack: [...draft.available] };
  placeCards([pick], zone, cell);
  draft.picks.push(pick);
  draft.available.splice(draft.available.indexOf(cardId), 1);
  if (complete()) {
    draft.available = [];
  } else if (currentRound() !== round) {
    draft.available = packCards(currentRound());
  }
  draft.deadline = Date.now() + pickDuration;
  selected = null;
  save();
  render();
  const name = cardInfo(cardId).name;
  notice(automatic ? `Time expired. ${name} went to Main deck.` : `Picked ${name} into ${labels[zone]}.`);
}

function addPracticeBasics(cardId, quantity) {
  if (activeLive || !practiceBasics.has(cardId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) return;
  editorAction("add basic lands", () => {
    const zone = "main";
    const picks = Array.from({ length: quantity }, () => ({
      id: crypto.randomUUID(), cardId, zone, addedBasic: true,
    }));
    placeCards(picks, zone, destinationCell(zone));
    draft.picks.push(...picks);
    draft.submitted = false;
    save();
    renderEditor();
    renderSubmission();
  });
}

$("restart").addEventListener("click", () => {
  if (draft.picks.length && !window.confirm("Start over and clear this draft and deck?")) return;
  draft = freshDraft();
  chosenCards.clear();
  selected = null;
  drag = null;
  showPreview(null);
  save();
  render();
  notice("New draft started.");
});
