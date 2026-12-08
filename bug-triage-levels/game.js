"use strict";

const el = id => document.getElementById(id);
const pad = value => String(value).padStart(2, "0");
const storeKey = "triage-tickets-v1";
const label = choice => categories[choice]?.[0] ?? "未分類";
let progress = fresh();
let readOnly = false;
let round = null;
let latest = null;
let drag = null;
let suppressClick = false;

function node(tag, cls, text) {
  const item = document.createElement(tag);
  item.className = cls;
  item.textContent = text;
  return item;
}

function warning(text) {
  el("warning").textContent = text;
  el("warning").hidden = !text;
}

function load() {
  try {
    const text = localStorage.getItem(storeKey);
    if (text !== null) {
      try { progress = decode(text); }
      catch {
        readOnly = true;
        warning("本機存檔損毀，現以臨時進度遊玩。可在進度管理匯入備份或確認清除舊檔。");
        return;
      }
    }
    localStorage.setItem(storeKey, encode(progress));
  } catch { warning("本機儲存不可用，這次進度僅在本頁保留。離開前可匯出 JSON。"); }
}

function save(replace = false) {
  if (replace) readOnly = false;
  if (readOnly) return;
  try { localStorage.setItem(storeKey, encode(progress)); warning(""); }
  catch { warning("本機儲存失敗，這次進度僅在本頁保留。離開前可匯出 JSON。"); }
}

function showPanel(id) {
  for (const name of ["home", "play", "result"]) el(name).hidden = name !== id;
  el("manage").hidden = id === "play";
  window.scrollTo(0, 0);
}

function home(focus = false) {
  showPanel("home");
  const count = progress.unlocked;
  el("start").textContent = `${count === 1 ? "從第 01 關開始" : `進入第 ${pad(count)} 關`}　→`;
  el("unlocked-count").textContent = `已解鎖 ${pad(count)} / ${levels.length}`;
  el("stations").replaceChildren();
  chapters.forEach((chapter, index) => {
    const group = node("section", "chapter", "");
    const title = node("h3", "", "");
    title.append(node("span", "chapter-mark", pad(index + 1)), chapter);
    const grid = node("div", "station-grid", "");
    for (const level of levels.filter(item => item.chapter === index)) {
      const button = node("button", "station", "");
      button.disabled = level.id > count;
      button.dataset.level = level.id;
      const top = node("span", "station-num", `第 ${pad(level.id)} 關`);
      top.append(node("span", "", button.disabled ? "未解鎖" : "可遊玩"));
      const best = progress.best[level.id] ?? "—";
      button.append(top, node("strong", "station-name", level.name), node("span", "station-meta", `最高 ${best} 分`));
      button.onclick = () => begin(level);
      grid.append(button);
    }
    group.append(title, grid);
    el("stations").append(group);
  });
  if (focus) el("start").focus({preventScroll: true});
}

function shuffle(cards) {
  const list = [...cards];
  for (let end = list.length - 1; end > 0; end--) {
    const other = Math.floor(Math.random() * (end + 1));
    [list[end], list[other]] = [list[other], list[end]];
  }
  return list;
}

function begin(level) {
  if (round || level.id > progress.unlocked) return;
  const cards = shuffle(level.cards);
  round = {level, cards, current: cards[0].id, choices: {}, deadline: Date.now() + level.seconds * 1000};
  showPanel("play");
  el("round-name").textContent = level.name;
  el("round-index").textContent = `第 ${pad(level.id)} 關　·　${chapters[level.chapter]}`;
  el("brief").textContent = level.brief;
  el("live").textContent = "讀完票上的線索，再選分類格。";
  el("bins").replaceChildren();
  level.bins.forEach((choice, index) => {
    const bin = node("button", "bin", "");
    bin.dataset.bin = choice;
    const copy = node("span", "", "");
    copy.append(node("strong", "", label(choice)), node("small", "", categories[choice][1]));
    bin.append(node("span", "key", index + 1), copy, node("span", "bin-count", ""));
    bin.onclick = () => assign(round.current, choice);
    el("bins").append(bin);
  });
  el("rack").replaceChildren();
  cards.forEach(card => {
    const chip = node("button", "chip", "");
    chip.dataset.card = card.id;
    chip.append(node("small", "", ""), node("strong", "", card.title));
    chip.onfocus = () => { if (round?.current !== card.id) choose(card.id); };
    chip.onclick = () => { choose(card.id); revealTicket(); };
    el("rack").append(chip);
  });
  paint();
  tick();
  round.timer = setInterval(tick, 150);
  el("round-name").focus({preventScroll: true});
}

function choose(id) {
  if (!round) return;
  round.current = id;
  paint();
}

function paint() {
  const {cards, current, choices} = round;
  const card = cards.find(item => item.id === current);
  const count = Object.keys(choices).length;
  el("ticket").dataset.card = current;
  el("serial").textContent = current;
  el("ticket-title").textContent = card.title;
  el("report").textContent = card.report;
  el("ticket-state").textContent = label(choices[current]);
  el("file-count").textContent = `已分 ${count} / ${cards.length}`;
  el("finish").disabled = count !== cards.length;
  for (const chip of el("rack").children) {
    const id = chip.dataset.card;
    chip.setAttribute("aria-pressed", String(id === current));
    chip.firstChild.textContent = `${id} · ${label(choices[id])}`;
  }
  for (const bin of el("bins").children) {
    const choice = bin.dataset.bin;
    bin.classList.toggle("chosen", choices[current] === choice);
    bin.lastChild.textContent = `${Object.values(choices).filter(value => value === choice).length} 張`;
  }
}

function secondsLeft() {
  return Math.max(0, Math.ceil((round.deadline - Date.now()) / 1000));
}

function revealTicket() {
  if (matchMedia("(max-width: 43rem)").matches && el("ticket").getBoundingClientRect().top < 58) {
    el("ticket").scrollIntoView({block: "start"});
  }
}

function tick() {
  if (!round) return;
  const seconds = secondsLeft();
  el("clock").textContent = `剩 ${Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
  el("clock").classList.toggle("urgent", seconds <= 15);
  if (!seconds) finish(true);
}

function assign(id, choice, advance = true) {
  if (!round || !round.level.bins.includes(choice)) return;
  if (!secondsLeft()) { finish(true); return; }
  round.choices[id] = choice;
  round.current = cardAfterAssignment(round.cards, round.choices, id, advance);
  paint();
  let message = "票已分完，可以改判或結算。";
  if (el("finish").disabled) {
    message = advance ? `接下來是 ${round.current}。` : "再按數字鍵可改判，按 Tab 或方向鍵換票。";
  }
  el("live").textContent = `${id} → ${label(choice)}。${message}`;
  if (!advance) el("rack").querySelector(`[data-card="${id}"]`).focus();
  else if (el("finish").disabled) revealTicket();
}

function finish(expired = false) {
  if (!round) return;
  const remaining = secondsLeft();
  if (!expired && remaining && el("finish").disabled) return;
  const {level, choices} = round;
  clearInterval(round.timer);
  endDrag();
  if (el("leave-dialog").open) el("leave-dialog").close();
  const result = settle(level, choices, remaining);
  const old = progress.unlocked;
  progress = record(progress, level, result);
  save();
  latest = level;
  round = null;
  showPanel("result");
  el("result-level").textContent = `第 ${pad(level.id)} 關　·　${level.name}`;
  el("verdict").textContent = result.passed ? "本班通關" : "再練一班";
  const next = levels[level.id];
  let note;
  if (progress.unlocked > old) note = `已解鎖第 ${pad(next.id)} 關「${next.name}」。`;
  else if (!next && result.passed) note = "全線二十關已通過！";
  else if (next && next.id <= progress.unlocked) note = `下一關「${next.name}」先前已解鎖。`;
  else note = `本次未達 60% 通關線。${next ? "下一關仍待解鎖。" : "可再次挑戰終點班。"}`;
  el("unlock-note").textContent = `${expired || !remaining ? "時間到，自動結算。" : "提前交班。"}${note}`;
  el("score").textContent = result.score;
  el("accuracy").textContent = `${Number(result.accuracy.toFixed(1))}%`;
  el("bonus").textContent = `+${result.bonus}`;
  el("summary").textContent = `答對 ${result.correct} / ${result.total} 張　·　剩餘 ${remaining} 秒　·　本站最高 ${progress.best[level.id]} 分`;
  el("next").hidden = !next || next.id > progress.unlocked;
  if (next) el("next").textContent = `下一關：${next.name} →`;
  el("miss-count").textContent = `${result.misses.length} 張`;
  el("misses").replaceChildren();
  for (const card of result.misses) {
    const row = node("article", "miss", "");
    row.append(node("h3", "", `${card.id}　${card.title}`),
      node("p", "correction", `你的分類：${label(choices[card.id])}　正確：${label(card.answer)}`),
      node("p", "", card.reason));
    el("misses").append(row);
  }
  if (!result.misses.length) el("misses").append(node("p", "", "全部分對，沒有錯票。"));
  el("verdict").focus({preventScroll: true});
}

function endDrag() {
  if (!drag) return;
  const {frame, target, pointer, over} = drag;
  drag = null;
  cancelAnimationFrame(frame);
  if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
  over?.classList.remove("over");
  el("ghost").hidden = true;
  document.body.classList.remove("dragging");
}

function binUnderPointer(x, y) {
  const bins = [...el("bins").children];
  const index = dropIndex(x, y, bins.map(bin => bin.getBoundingClientRect()));
  const bin = bins[index];
  return bin?.contains(document.elementFromPoint(x, y)) ? bin : null;
}

function markDropTarget() {
  const over = binUnderPointer(drag.x, drag.y);
  if (over === drag.over) return;
  drag.over?.classList.remove("over");
  over?.classList.add("over");
  drag.over = over;
}

function scrollDrag(now) {
  if (!drag) return;
  drag.frame = 0;
  const bins = el("bins");
  const first = bins.firstElementChild.getBoundingClientRect();
  const last = bins.lastElementChild.getBoundingClientRect();
  const elapsed = drag.lastTime === null ? 1000 / 60 : now - drag.lastTime;
  const step = edgeScroll(drag.y, innerHeight, first.top + 1, last.bottom - 1, elapsed);
  if (!step) return;
  const before = window.scrollY;
  window.scrollBy(0, step);
  markDropTarget();
  if (window.scrollY !== before) {
    drag.lastTime = now;
    drag.frame = requestAnimationFrame(scrollDrag);
  }
}

document.addEventListener("pointerdown", event => {
  const target = event.target.closest("[data-card]");
  if (!round || drag || !target || !event.isPrimary || event.button !== 0) return;
  drag = {target, id: target.dataset.card, pointer: event.pointerId, x: event.clientX, y: event.clientY,
          moved: false, frame: 0, over: null, lastTime: null};
  target.setPointerCapture(event.pointerId);
});
document.addEventListener("pointermove", event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const {clientX: x, clientY: y} = event;
  if (!drag.moved && Math.hypot(x - drag.x, y - drag.y) < 7) return;
  drag.moved = true;
  drag.x = x;
  drag.y = y;
  el("ghost").hidden = false;
  el("ghost").textContent = drag.id;
  const ghostLeft = Math.min(x + 8, innerWidth - el("ghost").offsetWidth);
  el("ghost").style.transform = `translate(${ghostLeft}px, ${y - 28}px)`;
  document.body.classList.add("dragging");
  markDropTarget();
  if (!drag.frame) {
    drag.lastTime = null;
    drag.frame = requestAnimationFrame(scrollDrag);
  }
});
document.addEventListener("pointerup", event => {
  if (!drag || drag.pointer !== event.pointerId) return;
  const {moved, id} = drag;
  const bin = moved ? binUnderPointer(event.clientX, event.clientY) : null;
  endDrag();
  if (moved) {
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 0);
    if (bin) assign(id, bin.dataset.bin);
  }
});
document.addEventListener("click", event => {
  if (suppressClick) { event.preventDefault(); event.stopPropagation(); }
}, true);
function cancelPointer(event) {
  if (drag?.pointer === event.pointerId && drag.target === event.target) endDrag();
}
document.addEventListener("lostpointercapture", cancelPointer);
document.addEventListener("pointercancel", cancelPointer);
window.addEventListener("blur", endDrag);
document.addEventListener("keydown", event => {
  if (!round || el("leave-dialog").open || event.ctrlKey || event.altKey || event.metaKey || event.repeat) return;
  const index = round.cards.findIndex(card => card.id === round.current);
  const directions = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1};
  if (event.key in directions) {
    event.preventDefault();
    const offset = (index + directions[event.key] + round.cards.length) % round.cards.length;
    choose(round.cards[offset].id);
    el("rack").children[offset].focus();
  } else if ("12345".includes(event.key) && event.key.length === 1) {
    event.preventDefault();
    const id = event.target.closest("[data-card]")?.dataset.card ?? round.current;
    assign(id, round.level.bins[Number(event.key) - 1], false);
  } else if (["Enter", " "].includes(event.key) && event.target.closest("[data-card]")) {
    event.preventDefault();
    el("bins").firstChild.focus();
  }
});
document.addEventListener("visibilitychange", tick);

el("ticket").onclick = () => choose(round.current);
el("finish").onclick = () => finish();
el("start").onclick = () => begin(levels[progress.unlocked - 1]);
el("retry").onclick = () => begin(latest);
el("next").onclick = () => begin(levels[latest.id]);
el("result-home").onclick = () => home(true);
el("leave").onclick = () => el("leave-dialog").showModal();
el("stay").onclick = () => el("leave-dialog").close();
el("quit").onclick = () => {
  clearInterval(round.timer); endDrag(); round = null; el("leave-dialog").close(); home(true);
};
function showStorageInfo() {
  const hint = Object.keys(progress.best).length ? "" : "尚無成績，從第 01 關開始即可留下第一筆紀錄。";
  el("storage-info").textContent = `${hint}已解鎖 ${progress.unlocked} 關。匯入有效存檔會取代目前進度。`;
}
el("manage").onclick = () => {
  showStorageInfo();
  el("storage-message").textContent = el("warning").textContent;
  el("confirm-clear").hidden = true;
  el("storage").showModal();
};
el("close-storage").onclick = () => el("storage").close();
el("export").onclick = () => {
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([encode(progress)], {type: "application/json"}));
  link.href = url;
  link.download = "triage-progress.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  el("storage-message").textContent = "已建立進度 JSON 檔。";
};
el("import").onclick = () => el("file").click();
el("file").onchange = async () => {
  const file = el("file").files[0];
  if (!file) return;
  try {
    if (file.size > 65536) throw new Error("檔案超過 64 KiB。");
    progress = decode(await file.text());
    save(true);
    home();
    showStorageInfo();
    el("storage-message").textContent = el("warning").textContent || "進度已匯入。";
  } catch (error) { el("storage-message").textContent = `匯入失敗：${error.message}`; }
  el("file").value = "";
};
el("clear").onclick = () => { el("confirm-clear").hidden = false; el("cancel-clear").focus(); };
el("cancel-clear").onclick = () => { el("confirm-clear").hidden = true; el("clear").focus(); };
el("yes-clear").onclick = () => {
  progress = fresh(); save(true); home(); el("storage").close(); el("start").focus();
};

load();
home();
