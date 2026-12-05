"use strict";

function renderPackQueues() {
  const section = $("pack-queues");
  section.hidden = !activeLive || activeLive.loadedPool;
  if (section.hidden) return;
  const players = [...draft.drafters];
  $("pack-queues-empty").hidden = Boolean(players.length);
  $("pack-queues-list").replaceChildren(...players.map(([id, name]) => {
    const row = document.createElement("li");
    row.textContent = `${name}: ${draft.queues.get(id) ?? "Unavailable"}`;
    return row;
  }));
}

$("draft-status-open").addEventListener("click", () => {
  renderPickHistory();
  renderPackQueues();
  $("draft-status").showModal();
});

function render() {
  if ($("draft-status").open) {
    renderPickHistory();
    renderPackQueues();
  }
  renderPack();
  renderEditor();
  renderSubmission();
  if (complete()) $("pick-hint").textContent = "Hover any card to preview it. Use the move menu or drag to rearrange.";
}

function startWorkbench() {
  setupHistory();
  setupArrangement();
  save();
  render();
  setInterval(() => {
    if (complete()) return;
    if (!activeLive && draft.deadline <= Date.now()) confirmPick(draft.available[0], "main", true);
    else renderTimer();
  }, 250);
}

startWorkbench();
