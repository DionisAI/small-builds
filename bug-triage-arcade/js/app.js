/* 缺陷分診街機：畫面與互動。遊戲規則全部來自 core.js。 */
(function () {
  "use strict";

  const Core = globalThis.BugTriageCore;
  const LEVELS = globalThis.BugTriageLevels;
  const $ = (id) => document.getElementById(id);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  const levelErrors = Core.validateLevels(LEVELS);
  if (levelErrors.length) {
    showAlerts(["關卡資料有誤，遊戲無法開始：" + levelErrors[0]]);
    return;
  }

  /* ---------- 存檔 ---------- */

  const alerts = { storage: null, corrupt: null, write: null };
  let storage = null;
  let progress = Core.defaultProgress();

  function showAlerts(messages) {
    const box = $("storage-alert");
    box.replaceChildren();
    const list = messages.filter(Boolean);
    box.hidden = list.length === 0;
    for (const message of list) {
      if (typeof message === "string") box.append(el("p", "", message));
      else box.append(message);
    }
  }

  function refreshAlerts() {
    showAlerts([alerts.storage, alerts.corrupt, alerts.write]);
  }

  function openStorage() {
    try {
      const ls = window.localStorage;
      const probe = "bug-triage-arcade.probe";
      ls.setItem(probe, "1");
      ls.removeItem(probe);
      return ls;
    } catch (error) {
      return null;
    }
  }

  function loadProgress() {
    storage = openStorage();
    if (!storage) {
      alerts.storage = "這個瀏覽器目前無法使用 localStorage（可能是隱私模式或封鎖了網站資料）。仍然可以遊玩，但關閉或重新整理頁面後進度會消失。可以用「進度管理」匯出 JSON 自行保存。";
      refreshAlerts();
      return Core.defaultProgress();
    }
    let raw = null;
    try {
      raw = storage.getItem(Core.STORAGE_KEY);
    } catch (error) {
      raw = null;
    }
    if (raw === null) return Core.defaultProgress();
    const parsed = Core.parseProgress(raw, LEVELS);
    if (parsed.ok) return parsed.progress;
    const box = el("div", "");
    box.append(el("p", "", `存檔資料已損毀，無法讀取（${parsed.error}）目前以全新進度遊玩；完成任一關卡時會覆寫損毀的資料。`));
    const reset = el("button", "danger", "清除損毀的存檔");
    reset.type = "button";
    reset.addEventListener("click", () => {
      try { storage.removeItem(Core.STORAGE_KEY); } catch (error) { /* 已在其他提示說明 */ }
      alerts.corrupt = null;
      refreshAlerts();
    });
    box.append(reset);
    alerts.corrupt = box;
    refreshAlerts();
    return Core.defaultProgress();
  }

  function saveProgress() {
    if (!storage) return false;
    try {
      storage.setItem(Core.STORAGE_KEY, Core.serializeProgress(progress));
      alerts.corrupt = null;
      alerts.write = null;
      refreshAlerts();
      return true;
    } catch (error) {
      alerts.write = "無法寫入 localStorage（空間可能已滿或被瀏覽器封鎖），這次的進度沒有保存。請用「進度管理」匯出 JSON 備份。";
      refreshAlerts();
      return false;
    }
  }

  /* ---------- 畫面切換 ---------- */

  function showScreen(name) {
    for (const id of ["screen-home", "screen-play", "screen-result"]) {
      $(id).hidden = id !== `screen-${name}`;
    }
    document.body.dataset.screen = name;
    window.scrollTo(0, 0);
  }

  /* ---------- 首頁 ---------- */

  function groupNames(level) {
    return level.groups.map((g) => Core.GROUPS[g].label).join("＋");
  }

  function renderRules() {
    const r = Core.RULES;
    const body = $("rules-body");
    body.replaceChildren();
    const list = el("ul", "rules-list");
    const items = [
      `每張答對 +${r.pointsPerCorrect} 分；答錯或未歸類每張 −${r.penaltyPerIncorrect} 分，總分最低 0 分。`,
      `全部歸類完、正確率達 ${r.unlockAccuracy * 100}% 且在時間內完成，剩餘每秒再加 ${r.bonusPerSecond} 分。`,
      "倒數歸零時立即結算，尚未歸類的卡片算錯。",
      "正確率＝答對張數 ÷ 本關全部張數。",
      `正確率達 ${r.unlockAccuracy * 100}%（含）即解鎖下一關。`,
      "每關只保留最高分，分數比舊紀錄高才會更新。",
      "歸類後到結算前都可以把卡片退回重新分類。",
    ];
    for (const text of items) list.append(el("li", "", text));
    body.append(list);
    body.append(el("h3", "", "三條佇列"));
    const groups = el("dl", "group-defs");
    for (const group of Object.values(Core.GROUPS)) {
      const labels = group.categories.map((cat) => Core.CATEGORIES[cat].label).join("／");
      groups.append(el("dt", "", `${group.label}（${labels}）`), el("dd", "", group.question));
    }
    body.append(groups);
  }

  function renderHome() {
    const grid = $("level-grid");
    grid.replaceChildren();
    for (const level of LEVELS) {
      const unlocked = Core.isLevelUnlocked(progress, level.id);
      const best = progress.best[String(level.id)];
      const item = el("li", "");
      const button = el("button", `level${unlocked ? "" : " locked"}`);
      button.type = "button";
      button.dataset.level = String(level.id);
      button.disabled = !unlocked;
      button.append(el("span", "level-no", `第 ${level.id} 關`));
      button.append(el("strong", "level-name", level.name));
      button.append(el("span", "level-meta", `${groupNames(level)} · ${level.cards.length} 張 · ${level.time} 秒`));
      let status;
      if (!unlocked) status = `未解鎖：第 ${level.id - 1} 關正確率需達 ${Core.RULES.unlockAccuracy * 100}%`;
      else if (best === undefined) status = "尚未遊玩";
      else status = `最高分 ${best}`;
      button.append(el("span", `level-best${best !== undefined ? " has-score" : ""}`, status));
      button.setAttribute("aria-label", `第 ${level.id} 關 ${level.name}，${groupNames(level)}，${level.cards.length} 張卡片，${level.time} 秒，${status}`);
      button.addEventListener("click", () => startLevel(level.id));
      item.append(button);
      grid.append(item);
    }
    const played = Object.keys(progress.best).length;
    $("level-summary").textContent = `已解鎖 ${progress.unlocked} / ${LEVELS.length} 關，已遊玩 ${played} 關。`;
    $("onboarding").hidden = !(progress.unlocked === 1 && played === 0);
  }

  function goHome() {
    stopTimer();
    game = null;
    renderHome();
    showScreen("home");
  }

  /* ---------- 遊戲 ---------- */

  let game = null;

  function shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function startLevel(levelId) {
    const level = LEVELS[levelId - 1];
    if (!level || !Core.isLevelUnlocked(progress, levelId)) return;
    stopTimer();
    game = {
      level,
      order: shuffle(level.cards),
      categories: Core.levelCategories(level),
      placements: new Map(),
      selectedId: null,
      endAt: performance.now() + level.time * 1000,
      timerId: null,
      finished: false,
    };
    $("play-level-no").textContent = `第 ${level.id} 關 / 共 ${LEVELS.length} 關 · ${groupNames(level)}`;
    $("play-title").textContent = level.name;
    $("play-intro").textContent = level.intro;
    $("play-hint").classList.toggle("first", level.id === 1);
    setMessage("");
    renderZones();
    renderBoard();
    showScreen("play");
    tick();
    game.timerId = window.setInterval(tick, 200);
    const first = $("pool").querySelector(".card");
    if (first) first.focus({ preventScroll: true });
  }

  function stopTimer() {
    if (game && game.timerId !== null) {
      window.clearInterval(game.timerId);
      game.timerId = null;
    }
  }

  function secondsLeftExact() {
    return Math.max(0, (game.endAt - performance.now()) / 1000);
  }

  function tick() {
    if (!game || game.finished) return;
    const left = secondsLeftExact();
    const shown = Math.ceil(left);
    const timer = $("timer");
    timer.textContent = `${Math.floor(shown / 60)}:${String(shown % 60).padStart(2, "0")}`;
    timer.classList.toggle("warn", shown <= 10);
    timer.setAttribute("aria-label", `剩餘 ${shown} 秒`);
    if (left <= 0) finish(true);
  }

  function setMessage(text) {
    $("play-message").textContent = text;
  }

  function renderZones() {
    const zones = $("zones");
    zones.replaceChildren();
    zones.style.setProperty("--groups", String(game.level.groups.length));
    zones.classList.toggle("single", game.level.groups.length === 1);
    let key = 1;
    for (const groupKey of game.level.groups) {
      const group = Core.GROUPS[groupKey];
      const box = el("div", `zone-group g-${groupKey}`);
      box.append(el("h3", "zone-group-title", group.label));
      box.append(el("p", "zone-question", group.question));
      for (const cat of group.categories) {
        const button = el("button", `zone c-${cat}`);
        button.type = "button";
        button.dataset.cat = cat;
        button.dataset.key = String(key);
        button.append(el("kbd", "", String(key)), el("span", "zone-label", Core.CATEGORIES[cat].label),
          el("span", "zone-count", "0"));
        button.addEventListener("click", () => placeSelected(cat));
        box.append(button);
        key += 1;
      }
      zones.append(box);
    }
  }

  function renderBoard() {
    const pool = $("pool");
    pool.replaceChildren();
    const remaining = game.order.filter((card) => !game.placements.has(card.id));
    for (const card of remaining) pool.append(cardElement(card));
    if (!remaining.length) pool.append(el("p", "empty", "全部歸類完成！"));

    const placed = $("placed");
    placed.replaceChildren();
    for (const card of game.order) {
      if (!game.placements.has(card.id)) continue;
      const cat = game.placements.get(card.id);
      const li = el("li", "");
      const button = el("button", "placed-item");
      button.type = "button";
      button.dataset.id = card.id;
      button.append(el("span", "card-id", card.id), el("span", "placed-title", card.title),
        el("span", `tag c-${cat}`, `→ ${Core.CATEGORIES[cat].label}`));
      button.setAttribute("aria-label", `${card.id} ${card.title}，已放入${Core.CATEGORIES[cat].label}，按下退回`);
      button.addEventListener("click", () => unplace(card.id));
      li.append(button);
      placed.append(li);
    }
    $("placed-count").textContent = String(game.placements.size);
    $("placed-wrap").hidden = game.placements.size === 0;
    $("sorted-count").textContent = `已歸類 ${game.placements.size} / ${game.order.length}`;

    for (const zone of document.querySelectorAll("#zones .zone")) {
      let count = 0;
      for (const value of game.placements.values()) if (value === zone.dataset.cat) count += 1;
      zone.querySelector(".zone-count").textContent = String(count);
    }
    updateSelection();
  }

  function cardElement(card) {
    const node = el("div", "card");
    node.tabIndex = 0;
    node.dataset.id = card.id;
    node.setAttribute("role", "button");
    node.setAttribute("aria-pressed", "false");
    const top = el("div", "card-top");
    const group = Core.GROUPS[Core.cardGroup(card)];
    top.append(el("span", `queue g-${Core.cardGroup(card)}`, `佇列：${group.label}`),
      el("span", "card-id", card.id));
    const grip = el("span", "grip", "⠿");
    grip.setAttribute("aria-hidden", "true");
    grip.title = "按住拖曳";
    top.append(grip);
    node.append(top, el("h3", "card-title", card.title), el("p", "card-body", card.body));
    node.addEventListener("click", () => {
      if (suppressClick) { suppressClick = false; return; }
      toggleSelect(card.id);
    });
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        toggleSelect(card.id);
      }
    });
    node.addEventListener("pointerdown", onPointerDown);
    return node;
  }

  function toggleSelect(id) {
    if (!game || game.finished) return;
    game.selectedId = game.selectedId === id ? null : id;
    updateSelection();
    if (game.selectedId) {
      const card = game.level.cards.find((c) => c.id === id);
      setMessage(`已選取 ${card.id}「${card.title}」，請選擇類別（或按數字鍵）。`);
    } else {
      setMessage("");
    }
  }

  function updateSelection() {
    for (const node of document.querySelectorAll("#pool .card")) {
      const selected = game && node.dataset.id === game.selectedId;
      node.classList.toggle("selected", Boolean(selected));
      node.setAttribute("aria-pressed", selected ? "true" : "false");
    }
    $("zones").classList.toggle("armed", Boolean(game && game.selectedId));
  }

  function placeSelected(cat) {
    if (!game || game.finished) return;
    if (!game.selectedId) {
      setMessage("請先選一張卡片：點卡片，或用 Tab／方向鍵移到卡片上。");
      return;
    }
    place(game.selectedId, cat);
  }

  function place(id, cat) {
    if (!game || game.finished || !game.categories.includes(cat)) return;
    const poolCards = Array.from(document.querySelectorAll("#pool .card"));
    const index = poolCards.findIndex((node) => node.dataset.id === id);
    if (index === -1) return;
    game.placements.set(id, cat);
    game.selectedId = null;
    const card = game.level.cards.find((c) => c.id === id);
    setMessage(`${card.id} 已放入「${Core.CATEGORIES[cat].label}」。`);
    renderBoard();
    if (game.placements.size === game.order.length) {
      finish(false);
      return;
    }
    const rest = document.querySelectorAll("#pool .card");
    const next = rest[Math.min(index, rest.length - 1)];
    if (next) next.focus({ preventScroll: false });
  }

  function unplace(id) {
    if (!game || game.finished) return;
    game.placements.delete(id);
    const card = game.level.cards.find((c) => c.id === id);
    setMessage(`${card.id} 已退回待歸類。`);
    renderBoard();
    const node = document.querySelector(`#pool .card[data-id="${id}"]`);
    if (node) node.focus();
  }

  /* 鍵盤：數字鍵歸類、方向鍵移動、Esc 取消。 */
  document.addEventListener("keydown", (event) => {
    if (!game || game.finished || $("screen-play").hidden) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
    const focusedCard = target && target.closest ? target.closest("#pool .card") : null;
    if (/^[1-9]$/.test(event.key)) {
      const cat = game.categories[Number(event.key) - 1];
      if (!cat) return;
      event.preventDefault();
      const id = game.selectedId || (focusedCard && focusedCard.dataset.id);
      if (!id) {
        setMessage("請先選一張卡片：用 Tab 或方向鍵移到卡片上，再按數字鍵。");
        return;
      }
      place(id, cat);
    } else if (event.key === "Escape") {
      if (game.selectedId) {
        game.selectedId = null;
        updateSelection();
        setMessage("已取消選取。");
      }
    } else if (focusedCard && ["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft"].includes(event.key)) {
      const cards = Array.from(document.querySelectorAll("#pool .card"));
      const index = cards.indexOf(focusedCard);
      const step = event.key === "ArrowDown" || event.key === "ArrowRight" ? 1 : -1;
      const next = cards[index + step];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    }
  });

  /* 拖曳：pointer events，滑鼠可拖整張卡片，觸控從 ⠿ 把手拖曳以免妨礙捲動。 */
  let drag = null;
  let suppressClick = false;

  function onPointerDown(event) {
    if (!game || game.finished || event.button !== 0) return;
    if (event.pointerType !== "mouse" && !event.target.closest(".grip")) return;
    const node = event.currentTarget;
    const rect = node.getBoundingClientRect();
    drag = {
      node, id: node.dataset.id, pointerId: event.pointerId,
      startX: event.clientX, startY: event.clientY,
      offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top,
      width: rect.width, moved: false, ghost: null, over: null,
    };
    try { node.setPointerCapture(event.pointerId); } catch (error) { /* 部分瀏覽器不需要 */ }
    node.addEventListener("pointermove", onPointerMove);
    node.addEventListener("pointerup", onPointerUp);
    node.addEventListener("pointercancel", cancelDrag);
    if (event.pointerType !== "mouse") event.preventDefault();
  }

  function zoneAt(x, y) {
    const hit = document.elementFromPoint(x, y);
    return hit ? hit.closest("#zones .zone") : null;
  }

  function onPointerMove(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moved) {
      if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
      drag.moved = true;
      const ghost = drag.node.cloneNode(true);
      ghost.classList.add("ghost");
      ghost.removeAttribute("tabindex");
      ghost.setAttribute("aria-hidden", "true");
      ghost.style.width = `${Math.min(drag.width, 320)}px`;
      document.body.append(ghost);
      drag.ghost = ghost;
      drag.node.classList.add("dragging");
      document.body.classList.add("is-dragging");
    }
    drag.ghost.style.left = `${event.clientX - Math.min(drag.offsetX, 300)}px`;
    drag.ghost.style.top = `${event.clientY - drag.offsetY}px`;
    const zone = zoneAt(event.clientX, event.clientY);
    if (zone !== drag.over) {
      if (drag.over) drag.over.classList.remove("drop-target");
      if (zone) zone.classList.add("drop-target");
      drag.over = zone;
    }
  }

  function onPointerUp(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const current = drag;
    const zone = current.moved ? zoneAt(event.clientX, event.clientY) : null;
    if (current.moved) suppressClick = true;
    cleanupDrag();
    if (zone) place(current.id, zone.dataset.cat);
    else if (current.moved) setMessage("沒有放到類別上，卡片留在原處。");
    window.setTimeout(() => { suppressClick = false; }, 0);
  }

  function cancelDrag() {
    cleanupDrag();
  }

  function cleanupDrag() {
    if (!drag) return;
    const { node } = drag;
    node.removeEventListener("pointermove", onPointerMove);
    node.removeEventListener("pointerup", onPointerUp);
    node.removeEventListener("pointercancel", cancelDrag);
    try { node.releasePointerCapture(drag.pointerId); } catch (error) { /* 已釋放 */ }
    node.classList.remove("dragging");
    if (drag.ghost) drag.ghost.remove();
    if (drag.over) drag.over.classList.remove("drop-target");
    document.body.classList.remove("is-dragging");
    drag = null;
  }

  $("quit").addEventListener("click", goHome);

  /* ---------- 結算 ---------- */

  function finish(timedOut) {
    if (!game || game.finished) return;
    cleanupDrag();
    game.finished = true;
    stopTimer();
    const placements = Object.fromEntries(game.placements);
    const result = Core.evaluate(game.level, placements, { secondsLeft: secondsLeftExact(), timedOut });
    const applied = Core.applyResult(progress, result, LEVELS.length);
    progress = applied.progress;
    saveProgress();
    renderResult(result, applied);
  }

  function renderResult(result, applied) {
    const level = game.level;
    $("result-title").textContent = `第 ${level.id} 關「${level.name}」結算`;
    $("result-reason").textContent = result.timedOut
      ? `時間到！${result.unsorted} 張卡片還沒歸類，這些都算錯。`
      : "全部卡片都歸類完成。";
    $("result-score").textContent = String(result.score);
    $("result-accuracy").textContent = `${result.accuracyPercent}%`;
    $("result-correct").textContent = `${result.correct} / ${result.total}`;
    const best = progress.best[String(level.id)];
    const bestNode = $("result-best");
    bestNode.replaceChildren(String(best));
    if (applied.isNewBest) bestNode.append(el("span", "new-best", "新紀錄"));
    const r = Core.RULES;
    $("result-breakdown").textContent =
      `答對 ${result.correct} × ${r.pointsPerCorrect}，答錯 ${result.wrong} 張、未歸類 ${result.unsorted} 張各 −${r.penaltyPerIncorrect}，時間獎勵 +${result.bonus}。`;

    const unlock = $("result-unlock");
    const isLast = level.id === LEVELS.length;
    if (applied.unlockedLevel) {
      unlock.textContent = `正確率達 ${r.unlockAccuracy * 100}%，已解鎖第 ${applied.unlockedLevel} 關！`;
    } else if (result.passed && isLast) {
      unlock.textContent = "恭喜，你通過了最後一關！可以重玩各關刷新最高分。";
    } else if (result.passed) {
      unlock.textContent = "通過！下一關早已解鎖。";
    } else {
      unlock.textContent = `正確率未達 ${r.unlockAccuracy * 100}%，${isLast ? "這次沒有通過" : "下一關尚未解鎖"}。看看下面的說明再試一次。`;
    }
    unlock.classList.toggle("fail", !result.passed);

    const next = $("result-next");
    next.hidden = isLast || !Core.isLevelUnlocked(progress, level.id + 1);

    const review = $("result-review");
    const good = $("result-good");
    review.replaceChildren();
    good.replaceChildren();
    for (const item of result.items) {
      const { card } = item;
      const li = el("li", `review ${item.correct ? "ok" : "bad"}`);
      const head = el("div", "review-head");
      head.append(el("span", "card-id", card.id), el("strong", "", card.title));
      li.append(head);
      const groupLabel = Core.GROUPS[Core.cardGroup(card)].label;
      if (!item.correct) {
        const yours = item.chosen === null ? "未歸類" : `${Core.CATEGORIES[item.chosen].label}（錯）`;
        li.append(el("p", "yours", `你的答案：${yours}`));
      }
      li.append(el("p", "answer", `正確答案：${Core.CATEGORIES[card.answer].label}（佇列：${groupLabel}）`));
      li.append(el("p", "explain", `說明：${card.explain}`));
      (item.correct ? good : review).append(li);
    }
    if (!review.children.length) review.append(el("li", "review ok", "全部答對，沒有需要複習的卡片！"));
    if (!good.children.length) good.append(el("li", "review", "這次沒有答對的卡片。"));

    showScreen("result");
    $("result-title").focus();
  }

  $("result-next").addEventListener("click", () => startLevel(game.level.id + 1));
  $("result-retry").addEventListener("click", () => startLevel(game.level.id));
  $("result-home").addEventListener("click", goHome);
  $("onboarding-start").addEventListener("click", () => startLevel(1));

  /* ---------- 進度管理 ---------- */

  function setStatus(id, text, isError) {
    const node = $(id);
    node.textContent = text;
    node.classList.toggle("error", Boolean(isError));
  }

  $("export-show").addEventListener("click", () => {
    const area = $("export-text");
    area.value = Core.serializeProgress(progress);
    area.hidden = false;
    area.focus();
    area.select();
  });

  $("export-download").addEventListener("click", () => {
    const blob = new Blob([Core.serializeProgress(progress) + "\n"], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = el("a", "");
    link.href = url;
    link.download = "bug-triage-arcade-progress.json";
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  $("import-file").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 100000) {
      setStatus("import-message", "檔案太大，不像是本遊戲的存檔。", true);
      return;
    }
    try {
      $("import-text").value = await file.text();
      setStatus("import-message", `已讀入「${file.name}」，按「驗證並匯入」套用。`, false);
    } catch (error) {
      setStatus("import-message", "無法讀取這個檔案。", true);
    }
  });

  $("import-apply").addEventListener("click", () => {
    const parsed = Core.parseProgress($("import-text").value, LEVELS);
    if (!parsed.ok) {
      setStatus("import-message", `匯入失敗：${parsed.error}目前進度沒有改變。`, true);
      return;
    }
    progress = parsed.progress;
    const saved = saveProgress();
    renderHome();
    setStatus("import-message",
      `匯入成功：已解鎖 ${progress.unlocked} 關，${Object.keys(progress.best).length} 關有最高分。${saved ? "" : "但無法寫入 localStorage，重新整理後會消失。"}`,
      !saved);
  });

  $("clear-ask").addEventListener("click", () => {
    $("clear-confirm").hidden = false;
    $("clear-yes").focus();
  });
  $("clear-no").addEventListener("click", () => {
    $("clear-confirm").hidden = true;
    setStatus("clear-message", "已取消，進度沒有改變。", false);
    $("clear-ask").focus();
  });
  $("clear-yes").addEventListener("click", () => {
    progress = Core.defaultProgress();
    let ok = true;
    if (storage) {
      try { storage.removeItem(Core.STORAGE_KEY); } catch (error) { ok = false; }
    }
    alerts.corrupt = null;
    refreshAlerts();
    $("clear-confirm").hidden = true;
    $("export-text").hidden = true;
    renderHome();
    setStatus("clear-message", ok ? "已清除所有進度。" : "畫面上的進度已重設，但無法清除 localStorage。", !ok);
    $("clear-ask").focus();
  });

  /* ---------- 啟動 ---------- */

  progress = loadProgress();
  renderRules();
  renderHome();
  showScreen("home");
})();
