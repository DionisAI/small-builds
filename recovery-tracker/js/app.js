"use strict";

(() => {
  const core = SleepCore;
  const el = id => document.getElementById(id);
  const text = (id, value) => { el(id).textContent = value; };
  const key = "minxu.sleep.v1";
  const number = value => Number(value.toFixed(1)).toLocaleString("zh-TW");
  const day = time => new Date(time).toLocaleDateString("zh-TW", { month: "numeric", day: "numeric" });
  const local = time => {
    const date = new Date(time), pad = value => String(value).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  };
  const datetime = time => local(time).replace("T", " ");
  const node = (tag, content, className) => {
    const result = document.createElement(tag);
    result.textContent = content;
    if (className) result.className = className;
    return result;
  };
  let state = core.defaults();
  let corrupt = false;
  let editing = null;
  let confirmation;

  function warning(message) {
    text("storage-warning", message);
    el("storage-warning").hidden = !message;
  }
  function load() {
    let raw;
    try { raw = localStorage.getItem(key); }
    catch { warning("無法讀取瀏覽器儲存空間。可在本頁暫用，離開前請匯出備份。"); return; }
    try {
      state = raw === null ? core.defaults() : core.importData(raw, core.defaults(), "replace", Date.now());
      corrupt = false; warning("");
    } catch {
      corrupt = true;
      warning("儲存的資料無法讀取，已保留原檔。請匯入有效備份並選擇取代，或使用清除全部重新開始。");
    }
  }
  function save(next, message, reset = false) {
    if (corrupt && !reset) throw new Error("原資料損毀，請先取代匯入或清除全部。");
    const checked = core.validate(next, Date.now());
    try {
      localStorage.setItem(key, core.serialize(checked));
      warning("");
    } catch {
      warning("無法寫入瀏覽器儲存空間。變更暫存在本頁，離開前請匯出備份。");
    }
    state = checked; corrupt = false;
    text("notice", message);
    render();
  }
  function confirmAction(title, body, button, action) {
    text("confirm-heading", title); text("confirm-copy", body); text("confirm-action", button);
    confirmation = action;
    el("confirm-dialog").showModal();
  }
  el("confirm-action").onclick = () => {
    el("confirm-dialog").close();
    try { confirmation(); } catch (error) { text("notice", error.message); }
  };
  document.querySelectorAll("[data-close]").forEach(button => {
    button.onclick = () => button.closest("dialog").close();
  });
  function renderMetrics(now) {
    const score = core.recovery(state.records, now);
    text("score", score ? score.score : "—");
    text("intensity", score ? `建議強度 · ${score.tier}` : "等待紀錄");
    text("reason", score ? score.reason : "還沒有紀錄，先新增一段睡眠，就能查看分數與建議。");
    for (const field of ["recent", "extended", "awake"]) {
      text(field, score ? `${number(score[field])} 小時` : "—");
    }
    const week = core.weekly(state.records, state.goals, now);
    text("week-range", `${day(week.start)} – ${day(core.midnight(week.start, 6))} · 週一至週日`);
    text("bedtime-note", `目標就寢時間 ${state.goals.bedtime}，前後一小時內計入。`);
    for (const [field, unit] of [["hours", "小時"], ["days", "天"]]) {
      text(`${field}-total`, `${number(week[field])} / ${state.goals[field]} ${unit}`);
      el(`${field}-progress`).max = state.goals[field];
      el(`${field}-progress`).value = week[field];
    }
  }
  function chart() {
    const svg = el("trend"), width = Math.max(200, svg.clientWidth), height = 168;
    const values = core.trend(state.records, Date.now());
    const max = Math.max(8, Math.ceil(Math.max(...values.map(value => value.hours)) / 4) * 4);
    const left = 30, base = 137, top = 16, step = (width - left - 4) / values.length;
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.replaceChildren(); el("daily").replaceChildren();
    function draw(tag, attrs, content) {
      const part = document.createElementNS(svg.namespaceURI, tag);
      for (const [name, value] of Object.entries(attrs)) part.setAttribute(name, value);
      if (content !== undefined) part.textContent = content;
      svg.append(part);
      return part;
    }
    for (const tick of [0, max / 2, max]) {
      const y = base - tick / max * (base - top);
      draw("line", { x1: left, y1: y, x2: width, y2: y, class: "gridline" });
      draw("text", { x: 0, y: y + 4 }, `${tick}h`);
    }
    values.forEach((value, index) => {
      const x = left + step * (index + .5), size = value.hours / max * (base - top);
      const date = day(value.start);
      draw("rect", { x: x - step * .29, y: base - size, width: step * .58, height: size, rx: 3,
        class: index === 13 ? "today" : "bar" });
      if ([0, 4, 8, 13].includes(index)) draw("text", { x: index === 13 ? width - 2 : x, y: 158,
        "text-anchor": index === 13 ? "end" : "middle" }, index === 13 ? "今天" : date);
      const item = node("div", "");
      item.append(node("dt", date), node("dd", `${number(value.hours)} 小時`));
      el("daily").append(item);
    });
  }
  function records() {
    const list = el("records");
    list.replaceChildren();
    text("count", `共 ${state.records.length} 段`);
    if (!state.records.length) list.append(node("p", "還沒有紀錄。按「新增睡眠」，填入開始與結束時間。", "empty"));
    for (const rec of [...state.records].reverse()) {
      const row = node("article", "", "record"), times = node("div", "");
      times.append(node("h3", `${day(rec.end)} 醒來 · ${number(core.hours(rec))} 小時`),
        node("p", `${datetime(rec.start)} → ${datetime(rec.end)}`));
      const actions = node("div", "", "record-actions");
      const edit = node("button", "編輯"), remove = node("button", "刪除");
      edit.setAttribute("aria-label", `編輯 ${datetime(rec.start)} 的睡眠`);
      remove.setAttribute("aria-label", `刪除 ${datetime(rec.start)} 的睡眠`);
      edit.onclick = () => openSleep(rec);
      remove.onclick = () => confirmAction("刪除這段睡眠？", `${datetime(rec.start)} 至 ${datetime(rec.end)}，刪除後無法復原。`,
        "刪除紀錄", () => save({ ...state, records: state.records.filter(item => item.id !== rec.id) }, "已刪除睡眠紀錄。"));
      actions.append(edit, remove);
      row.append(times, node("p", `${core.shifts[rec.shift]} · 疲勞度 ${rec.fatigue}`), actions);
      list.append(row);
    }
  }
  function render() { renderMetrics(Date.now()); records(); chart(); }
  function openSleep(rec) {
    editing = rec?.id ?? null;
    const now = Date.now(), today = new Date(now);
    today.setHours(7, 0, 0, 0);
    const end = Math.min(today.getTime(), now);
    el("start").value = local(rec?.start ?? end - 8 * core.HOUR);
    el("end").value = local(rec?.end ?? end);
    el("fatigue").value = rec?.fatigue ?? 3; el("shift").value = rec?.shift ?? "day";
    text("sleep-heading", rec ? "編輯睡眠" : "新增睡眠");
    text("sleep-error", ""); el("sleep-dialog").showModal();
  }
  el("add").onclick = () => openSleep();
  function fromInput(id, original) {
    const value = el(id).value, stamp = new Date(value).getTime();
    if (original !== undefined && local(original) === value) return original;
    if (!Number.isFinite(stamp) || local(stamp) !== value) throw new Error("此日期時間在當地時區無效，請重新選擇。");
    return stamp;
  }
  el("sleep-form").onsubmit = event => {
    event.preventDefault();
    try {
      const id = editing || [...crypto.getRandomValues(new Uint32Array(4))].map(value => value.toString(16).padStart(8,"0")).join("");
      const original = state.records.find(item => item.id === id);
      const rec = { id, start: fromInput("start", original?.start), end: fromInput("end", original?.end),
        fatigue: Number(el("fatigue").value), shift: el("shift").value };
      save({ ...state, records: [...state.records.filter(item => item.id !== id), rec] }, editing ? "已更新睡眠紀錄。" : "已新增睡眠紀錄。");
      el("sleep-dialog").close();
    } catch (error) { text("sleep-error", error.message); }
  };
  el("edit-goals").onclick = () => {
    for (const field of ["hours", "days", "bedtime"]) el(`goal-${field}`).value = state.goals[field];
    text("goals-error", ""); el("goals-dialog").showModal();
  };
  el("goals-form").onsubmit = event => {
    event.preventDefault();
    try {
      save({ ...state, goals: { hours: Number(el("goal-hours").value), days: Number(el("goal-days").value),
        bedtime: el("goal-bedtime").value } }, "已更新每週目標。");
      el("goals-dialog").close();
    } catch (error) { text("goals-error", error.message); }
  };
  el("export").onclick = () => {
    if (corrupt) { text("notice", "目前資料損毀，請先還原備份。"); return; }
    const url = URL.createObjectURL(new Blob([core.serialize(state)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = `sleep-${local(Date.now()).slice(0,10)}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  el("import").onclick = () => {
    el("import-form").reset(); text("import-error", "");
    if (corrupt) el("import-mode").value = "replace";
    el("import-dialog").showModal();
  };
  el("import-form").onsubmit = async event => {
    event.preventDefault();
    try {
      const mode = el("import-mode").value;
      const file = el("backup").files[0];
      if (!file) throw new Error("請先選擇 JSON 備份檔。");
      const next = core.importData(await file.text(), state, mode, Date.now());
      if (mode === "replace") {
        el("import-dialog").close();
        confirmAction("取代目前所有資料？", `將以備份內的 ${next.records.length} 段睡眠及每週目標取代目前資料。`,
          "取代並匯入", () => save(next, "已從備份還原紀錄與目標。", true));
      } else {
        save(next, `合併完成，目前共 ${next.records.length} 段睡眠。`); el("import-dialog").close();
      }
    } catch (error) { text("import-error", error.message); }
  };
  el("clear").onclick = () => confirmAction("清除全部資料？", "這會移除所有睡眠紀錄並重設每週目標。若要保留紀錄，請先匯出備份。",
    "清除全部資料", () => save(core.defaults(), "已清除所有紀錄並重設目標。", true));
  window.addEventListener("storage", event => {
    if (event.key === key || event.key === null) { load(); render(); }
  });
  load(); render();
  new ResizeObserver(chart).observe(el("trend"));
  setInterval(() => { renderMetrics(Date.now()); chart(); }, 60000);
})();
