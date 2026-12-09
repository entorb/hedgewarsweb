// Main menu, plain HTML overlay (PLAN.md §9). Entries get wired up in Phase 6.
export function showMainMenu(): void {
  const ui = document.getElementById("ui")
  if (!ui) return
  ui.innerHTML = `
    <nav class="menu" aria-label="Main menu">
      <h1>Hedgewars</h1>
      <button type="button" disabled>Local game</button>
      <button type="button" disabled>Settings</button>
      <button type="button" disabled>Credits</button>
      <small>Unofficial web port · GPLv2</small>
    </nav>`
}
