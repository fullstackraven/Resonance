import { note, presets, valid, type Tuning } from "./music";
import { type read } from "./store";
import { el, icon, escape } from "./ui";
type State = ReturnType<typeof read>;
function options(
  values: (string | number)[],
  selected: string | number,
  labels?: string[],
) {
  return values
    .map(
      (v, i) =>
        `<option value="${v}" ${v === selected ? "selected" : ""}>${labels?.[i] ?? v}</option>`,
    )
    .join("");
}
export function library(
  s: State,
  all: () => Tuning[],
  save: () => void,
  activate: (t: Tuning) => void,
) {
  const search = el("search") as HTMLInputElement;
  const dialog = document.querySelector("dialog")!;
  const form = el("editor") as HTMLFormElement;
  let filter = "All";
  const filters = [
    "All",
    "Guitar",
    "Bass",
    "Ukulele",
    "Custom",
    "Favorites",
    "Recent",
  ];
  function render() {
    el("filters").innerHTML = filters
      .map((f) => `<button aria-pressed="${filter === f}">${f}</button>`)
      .join("");
    const list = all();
    const rows =
      filter === "Recent"
        ? s.recent.flatMap((id) => list.filter((t) => t.id === id))
        : list.filter(
            (t) =>
              filter === "All" ||
              filter === t.group ||
              (filter === "Favorites" && s.favorites.includes(t.id)),
          );
    let group = "";
    const normalize = (v: string) =>
      v.toLowerCase().replaceAll("♯", "#").replaceAll("♭", "b");
    el("results").innerHTML =
      rows
        .map((t) => {
          const notes = t.notes
            .map((m) =>
              note(
                m,
                s.notation === "Flats" || (s.notation === "Auto" && t.flats),
              ),
            )
            .join(" ");
          if (
            !normalize(t.group + " " + t.name + " " + notes).includes(
              normalize(search.value.trim()),
            )
          )
            return "";
          const heading = group !== t.group ? `<h3>${t.group}</h3>` : "";
          group = t.group;
          const name = escape(t.name);
          return (
            heading +
            `<div class="row" data-id="${t.id}"><button class="pick" data-action="pick">${name}${s.active === t.id ? " ✓" : ""}<small>${notes}</small></button>
<button data-action="favorite" aria-label="Favorite ${name}" aria-pressed="${s.favorites.includes(t.id)}">${icon("star")}</button>
<button data-action="copy" aria-label="Duplicate ${name}">${icon("copy")}</button>
${t.group === "Custom" ? `<button data-action="edit" aria-label="Edit ${name}">${icon("edit")}</button>` : ""}</div>`
          );
        })
        .join("") || "<p>No tunings found.</p>";
  }
  function edit(t: Tuning, existing = false, blank = false) {
    const notes = [...t.notes];
    const numbers = Array.from({ length: 62 }, (_, i) => 23 + i);
    form.innerHTML = `<h2 id="editorTitle">${existing ? "Edit" : "New"} tuning</h2>
<label>Name<input required maxlength="48" pattern=".*\\S.*" id="name" value="${blank ? "" : escape((t.name + (existing ? "" : " copy")).slice(0, 48))}"></label>
<label>Strings<select id="count">${options([4, 5, 6, 7, 8], notes.length)}</select></label>
<div id="assign"></div>
<button class="primary">Save tuning</button><button type="button" id="cancel">Cancel</button>
${existing ? '<button type="button" id="delete">Delete tuning</button>' : ""}`;
    const assign = () => {
      const count = Number((el("count") as HTMLSelectElement).value);
      el("assign").innerHTML = Array.from(
        { length: count },
        (_, i) =>
          `<label>String ${count - i}<select data-i="${i}">${options(
            numbers,
            notes[i] ?? 40,
            numbers.map((m) => note(m, s.notation === "Flats")),
          )}</select></label>`,
      ).join("");
    };
    assign();
    el("assign").onchange = (e) => {
      const input = e.target as HTMLSelectElement;
      notes[Number(input.dataset.i)] = Number(input.value);
    };
    el("count").onchange = assign;
    el("cancel").onclick = () => dialog.close();
    if (existing)
      el("delete").onclick = () => {
        if (!confirm("Delete this custom tuning?")) return;
        s.custom = s.custom.filter((item) => item.id !== t.id);
        s.favorites = s.favorites.filter((id) => id !== t.id);
        s.recent = s.recent.filter((id) => id !== t.id);
        if (s.active === t.id) s.active = presets[0].id;
        save();
        dialog.close();
        render();
      };
    form.onsubmit = (e) => {
      e.preventDefault();
      const custom = {
        id: existing ? t.id : "custom-" + Date.now(),
        name: (el("name") as HTMLInputElement).value.trim(),
        notes: Array.from(
          form.querySelectorAll<HTMLSelectElement>("#assign select"),
          (b) => Number(b.value),
        ),
        group: "Custom",
      };
      if (!valid(custom)) return;
      s.custom = [custom, ...s.custom.filter((item) => item.id !== custom.id)];
      dialog.close();
      activate(custom);
    };
    dialog.showModal();
  }
  el("create").onclick = () => edit(presets[0], false, true);
  search.oninput = render;
  el("filters").onclick = (e) => {
    if (e.target instanceof HTMLButtonElement) {
      filter = e.target.textContent!;
      render();
      el("filters")
        .querySelector<HTMLButtonElement>("[aria-pressed=true]")
        ?.focus();
    }
  };
  el("results").onclick = (e) => {
    const btn = (e.target as Element).closest("button");
    if (!btn) return;
    const t = all().find((t) => t.id === btn.parentElement!.dataset.id)!;
    switch (btn.dataset.action) {
      case "pick":
        activate(t);
        break;
      case "favorite":
        s.favorites = s.favorites.includes(t.id)
          ? s.favorites.filter((id) => id !== t.id)
          : [...s.favorites, t.id];
        save();
        render();
        break;
      case "copy":
        edit(t);
        break;
      case "edit":
        edit(t, true);
    }
  };
  return () => {
    filter = "All";
    search.value = "";
    render();
  };
}
