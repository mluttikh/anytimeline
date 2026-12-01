// The "Mouse and keys" panel (?): what each gesture and key does, for the tools on offer.

import type { Tool } from "./toolbar";

type Row = [string, string];

export function helpSections(tools: Tool[], fullscreen: boolean, tree = false): [string, Row[]][] {
  const sections: [string, Row[]][] = [
    [
      "Every tool",
      [
        ["Wheel", "zoom time (after a click into the plot, or with Ctrl/⌘)"],
        ["Shift + wheel", "scroll lanes"],
        ["Hold Space + drag", "pan"],
        ["Drag on the time axis", "zoom to that range (Select: select it)"],
        ["Double-click on the time axis", "zoom to the interval between its two ticks there"],
        ["Click the axis' date", "type a range to go to (the key g too)"],
        ["Hover", "the event's details"],
        ["Click a mark", "its card: every column, to copy, and its link (Esc closes it)"],
        ["Hover an event on a route, a span, a task", "what it is joined to stays, the rest fades (a click keeps it)"],
      ],
    ],
    [
      "Pan",
      [
        ["Drag", "move through time and lanes"],
        ["Shift + drag", "zoom to a time range"],
        ["Shift/Ctrl/⌘ + click", "add or remove an event"],
        ["Alt + click", "remove an event"],
        ["Double-click", "the whole timeline"],
      ],
    ],
    [
      "Zoom",
      [
        ["Drag", "zoom to a time range"],
        ["Click", "zoom in 2×"],
        ["Alt + click", "zoom out 2×"],
      ],
    ],
  ];
  if (tools.includes("select")) {
    sections.push([
      "Select",
      [
        ["Drag", "select the events in a box"],
        ["Click", "select an event"],
        ["Shift/Ctrl/⌘", "add to the selection"],
        ["Alt", "remove from it"],
        ["Ctrl/⌘ Z · Shift+Ctrl/⌘ Z", "undo · redo a change of the selection"],
      ],
    ]);
  }
  sections.push([
    "Overview strip (under the lanes, once zoomed in)",
    [
      ["Drag the window", "move through time"],
      ["Drag an edge of it", "zoom in or out (a small window: the grips beside it)"],
      ["Wheel", "zoom around the view's middle"],
      ["Drag elsewhere", "show that range"],
      ["Click", "go there · double-click: the whole timeline"],
    ],
  ]);
  sections.push([
    "Measure",
    [
      ["Drag", "from a mark's start or end to another's: the time between"],
      ["Shift + drag", "to or from a free time"],
      ["Double-click a bar", "its length"],
      ["Click a measure's time", "its menu: place it, edit its text, remove it (right-click too)"],
      ["Drag a measure's time", "move it to another level, place or lane, or into the band above or below the lanes"],
      ["Drag a selected measure's ends", "to other edges (its line moves it too)"],
      ["↑ · ↓ · 0 · Enter", "with a measure selected: a level up · down, back to automatic, edit its text"],
      ["Hover a measure's time", "both times, and the time between exactly"],
    ],
  ]);
  sections.push([
    "Lanes",
    [
      ["Right-click a lane", "pin it to the top · hide it (the header's “hidden” shows them again)"],
      ["Click a lane's pin", "unpin it"],
    ],
  ]);
  if (tree) {
    sections.push([
      "Lanes in a tree",
      [
        ["Click a name with ▸ / ▾", "fold or unfold the lanes under it"],
        ["Alt + click", "with every level under it"],
        ["Double-click a name", "zoom to it and everything under it"],
        ["[ · ]", "fold all · unfold all"],
      ],
    ]);
  }
  sections.push([
    "Keys",
    [
      ["p · z · s", "Pan · Zoom · Select"],
      ["t", "Time / Order"],
      ["0", "the whole timeline (a measure selected: back to automatic)"],
      ["Backspace", "previous view"],
      ["g", "go to a range you type: 14:00 to 14:30, last 2 h, Oct 12"],
      ["+ · −", "zoom in · out"],
      ["← → ↑ ↓", "pan time · scroll lanes (↑ ↓ with a measure selected: its level)"],
      ["Esc", fullscreen ? "leave full screen (the browser's)" : "cancel a box, then clear the selection"],
      ["d", "spread overlapping events, or not"],
      ["/ · Ctrl/⌘ F", "find text or lanes (Enter · Shift+Enter: next · previous)"],
      ["lane: in the box", "only the lanes whose names hold the rest (Enter: hide the others)"],
      [". · ,", "the next · previous mark in the lane"],
      ["F", "fit the view to that mark"],
      ["a", "annotate: drag over a time range, or click a time"],
      ["c", "on a mark, then on another: an arrow between them"],
      ["m", "on one end, then on the other: measure the time between"],
      ["M", "on a bar: measure its length"],
      ["> · <", "move a measure's second end to the next · previous edge"],
      ["e", "export an image: copy, download or save"],
      ["l · f · ?", "legend · full screen · this help"],
      ["Tab", "the marks, the toolbar, then the legend: one stop each, the arrows move inside (Home · End)"],
      ["In the marks", "↓ enters: lanes, a lane's marks · ↑ leaves · ← → move · Enter selects · Space folds · Shift+F10: the lane's menu · Esc"],
    ],
  ]);
  return sections;
}

export function buildHelp(tools: Tool[], fullscreen: boolean, onClose: () => void, tree = false, renderer?: string): HTMLElement {
  const panel = document.createElement("div");
  panel.className = "atl-help";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Mouse and keys");
  panel.tabIndex = -1;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "atl-button atl-help-close";
  close.textContent = "Close";
  close.addEventListener("click", (e) => {
    e.stopPropagation();
    onClose();
  });
  const title = document.createElement("div");
  title.className = "atl-help-title";
  title.textContent = "Mouse and keys";
  panel.append(close, title);
  const columns = document.createElement("div");
  columns.className = "atl-help-columns";
  for (const [heading, rows] of helpSections(tools, fullscreen, tree)) {
    const section = document.createElement("section");
    const h = document.createElement("h4");
    h.textContent = heading;
    section.append(h);
    for (const [k, v] of rows) {
      const row = document.createElement("div");
      row.className = "atl-help-row";
      const kk = document.createElement("kbd");
      kk.textContent = k;
      const vv = document.createElement("span");
      vv.textContent = v;
      row.append(kk, vv);
      section.append(row);
    }
    columns.append(section);
  }
  panel.append(columns);
  if (renderer) {
    // a fact for developers, out of the header
    const foot = document.createElement("div");
    foot.className = "atl-help-foot";
    foot.textContent = `Drawn with ${renderer}`;
    panel.append(foot);
  }
  panel.addEventListener("pointerdown", (e) => e.stopPropagation());
  panel.addEventListener("wheel", (e) => e.stopPropagation());
  return panel;
}
