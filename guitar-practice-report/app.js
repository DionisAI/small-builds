"use strict";

(() => {
  const core = GuitarCore;
  const { bottlenecks, questions, answerLabels, apps, source, summary, conclusion } = core.data;
  const storageKey = "guitar-practice-tool-v1";
  const byId = id => document.getElementById(id);
  const titleOf = id => bottlenecks.find(item => item.id === id).title;
  let state = core.emptyState();
  let corrupt = false;
  let picked = [];

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.append(rich(String(text)));
    return node;
  }
  // 把「未確認」字樣標成醒目記號
  function rich(text) {
    const frag = document.createDocumentFragment();
    text.split(/(未確認)/).forEach(part => {
      if (!part) return;
      if (part === "未確認") frag.append(Object.assign(document.createElement("mark"), { className: "unconfirmed", textContent: part }));
      else frag.append(part);
    });
    return frag;
  }
  // 「今天」一律是裝置當地日期；表單、匯入與週彙整都用這一個函式。
  const today = () => core.localToday();
  const storage = (() => { try { return window.localStorage; } catch { return null; } })();

  // ---------- 保存 ----------
  function warn(message) { byId("storage-warning").textContent = message; byId("storage-warning").hidden = !message; }
  function load() {
    const loaded = core.loadStored(storage, storageKey);
    state = loaded.state;
    if (loaded.status === "unavailable") warn("這個瀏覽器不允許使用本機儲存，變更都無法保存。請改用允許本機儲存的瀏覽器設定。");
    if (loaded.status === "corrupt") {
      corrupt = true;
      warn(`本機資料無法讀取（${loaded.message}），原資料已保留不覆寫；在匯入備份或清除全部資料之前，新的變更不會儲存。`);
    }
  }
  // 寫入並讀回確認。成功才更新 state；失敗回傳錯誤訊息，呼叫端不得顯示成功。
  function commit(next) {
    const result = core.commit(storage, storageKey, state, next, { blocked: corrupt });
    state = result.state;
    return result;
  }
  function renderDateWarning() {
    const future = core.futureLogs(state.logs, today());
    byId("date-warning").hidden = !future.length;
    byId("date-warning").textContent = future.length
      ? `有 ${future.length} 筆紀錄的日期晚於這台裝置的今天（${today()}），請核對裝置的日期與時區。這些紀錄照常顯示、彙整、匯出與保存。`
      : "";
  }

  // ---------- 1. 自我診斷 ----------
  function buildQuestions() {
    const list = byId("question-list");
    list.replaceChildren();
    questions.forEach(q => {
      const item = el("li");
      item.dataset.q = q.id;
      const group = el("div", "choices");
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", q.text);
      answerLabels.forEach((label, value) => {
        const option = el("label");
        const input = document.createElement("input");
        input.type = "radio"; input.name = q.id; input.value = value;
        input.checked = state.answers[q.id] === value;
        input.onchange = () => {
          const result = commit({ ...state, answers: { ...state.answers, [q.id]: value } });
          if (!result.ok) { warn(`答案沒有儲存：${result.message}`); buildQuestions(); renderDiagnosis(false); return; }
          item.classList.remove("missing");
          renderDiagnosis(false);
        };
        option.append(input, label);
        group.append(option);
      });
      item.append(el("p", "qtext", q.text), group);
      list.append(item);
    });
  }

  function adviceBlock(id, tag, tied) {
    const advice = core.adviceFor(id);
    const box = el("article");
    box.append(el("span", "tag", tag), el("h3", "", `${advice.title}（報告 ${advice.section}）`));
    if (tied.length > 1) box.append(el("p", "note", `與「${tied.filter(x => x !== id).map(titleOf).join("、")}」同分，依同分規則排定。`));
    box.append(el("p", "note", "常見症狀："));
    const symptoms = el("ul"); advice.symptoms.forEach(s => symptoms.append(el("li", "", s))); box.append(symptoms);
    box.append(el("p", "", `報告建議：${advice.recommend}`));
    const reasons = el("ul"); advice.reasons.forEach(r => reasons.append(el("li", "", r))); box.append(reasons);
    return box;
  }

  function renderDiagnosis(explicit) {
    const result = core.diagnose(state.answers);
    const done = questions.length - result.missing.length;
    byId("diag-progress").textContent = `已作答 ${done} / ${questions.length}`;
    const out = byId("diag-result");
    byId("diag-error").textContent = "";
    document.querySelectorAll("#question-list li").forEach(li => li.classList.remove("missing"));
    if (!result.complete) {
      out.replaceChildren();
      if (explicit) {
        byId("diag-error").textContent = `還有 ${result.missing.length} 題沒有作答：第 ${result.missing.join("、")} 題。`;
        result.missing.forEach(n => byId("question-list").children[n - 1].classList.add("missing"));
        byId("question-list").children[result.missing[0] - 1].scrollIntoView({ block: "center" });
      } else if (!done) {
        out.append(el("p", "empty", "還沒有作答。回答完 12 題後，這裡會顯示主要與次要瓶頸。"));
      }
      renderCompare(); renderLog();
      return result;
    }
    out.replaceChildren();
    if (result.none) {
      out.append(el("p", "empty", "每一題都選了「不像我」，看不出明顯瓶頸。可以參考報告的總體結論，或改天重新作答。"),
        el("p", "callout", conclusion));
    } else {
      const verdict = el("div", "verdict");
      verdict.append(adviceBlock(result.primary, "主要瓶頸", result.tiedPrimary));
      if (result.secondary) verdict.append(adviceBlock(result.secondary, "次要瓶頸", result.tiedSecondary));
      else verdict.append(el("article", "", "只有一類瓶頸得分，沒有次要瓶頸。"));
      out.append(verdict);
      out.append(el("h3", "", "適合的應用（依報告第 4、5 節）"));
      const recs = el("div", "recs");
      core.recommendApps(result.primary, result.secondary).forEach(({ app, reasons }) => {
        const line = el("div", "rec");
        line.append(el("strong", "", app.name), document.createTextNode("："),
          rich(reasons.map(r => `${r.title}・${r.role}（${r.note}）`).join("；")));
        recs.append(line);
      });
      out.append(recs, el("p", "note", `${source.note}。報告總結：${summary[2]}`));
      out.append(el("p", "callout", conclusion));
    }
    const scores = el("div", "scores");
    scores.append(el("p", "note", "各類平均分數（0–3）。同分時，先比單題最高分，再依報告第 4 節順序。"));
    result.ranked.forEach(item => {
      const row = el("div", "score-row");
      const track = el("div", "track"); const fill = el("span"); fill.style.width = `${item.score / 3 * 100}%`; track.append(fill);
      row.append(el("span", "", item.title), track, el("span", "", item.score.toFixed(1)));
      scores.append(row);
    });
    out.append(scores);
    renderCompare(); renderLog();
    return result;
  }

  byId("diag-form").onsubmit = event => {
    event.preventDefault();
    const result = renderDiagnosis(true);
    if (result.complete) byId("diag-result").scrollIntoView({ block: "start" });
  };
  byId("diag-reset").onclick = () => {
    if (!Object.keys(state.answers).length) return;
    if (!confirm("清空所有診斷答案？練習紀錄不受影響。")) return;
    const result = commit({ ...state, answers: {} });
    if (!result.ok) warn(`答案沒有清空：${result.message}`);
    buildQuestions(); renderDiagnosis(false);
  };

  // ---------- 2. 應用比較 ----------
  const levelClass = level => `level l${Math.floor(core.levelValue(level))}`;
  function dimension(label, info) {
    const dt = el("dt", "", label), dd = el("dd");
    dd.append(el("span", levelClass(info.level), info.level), rich(info.text));
    return [dt, dd];
  }

  function renderCompare() {
    const diag = core.diagnose(state.answers);
    const filters = { feedback: byId("f-feedback").value, diagnosis: byId("f-diagnosis").value, plan: byId("f-plan").value,
      free: byId("f-free").value, maxAnnual: byId("f-price").value };
    const sortKey = byId("f-sort").value;
    const list = core.sortApps(core.filterApps(apps, filters), sortKey, diag.primary, diag.secondary);
    byId("compare-count").textContent = `${list.length} / ${apps.length} 款`;
    byId("compare-note").textContent = core.compareNote(sortKey, diag);
    byId("compare-note").dataset.status = core.compareStatus(diag);
    const box = byId("app-list");
    box.replaceChildren();
    if (!list.length) box.append(el("p", "empty", "沒有符合條件的應用，請放寬篩選條件。"));
    list.forEach(app => {
      const card = el("article", "app-card");
      card.append(el("h3", "", app.name), el("span", "stale", `${source.note}（查核日期 ${source.checked}）`));
      if (app.highlight) card.append(el("p", "fit", app.highlight));
      if (diag.primary) {
        const rel = core.relevance(app.id, diag.primary, diag.secondary);
        if (rel.reasons.length) card.append(el("p", "fit", `對你的瓶頸：${rel.reasons.map(r => `${r.title}・${r.role}`).join("；")}`));
      }
      const dl = el("dl");
      dl.append(...dimension("聽音回饋", app.feedback), ...dimension("弱項診斷", app.diagnosis), ...dimension("個人化練習計畫", app.plan),
        el("dt", "", "平台與使用方式"), el("dd", "", app.platform),
        el("dt", "", "免費範圍"), el("dd", "", app.free),
        el("dt", "", "付費範圍與價格級距（截至查核日期）"), el("dd", "", app.paid),
        el("dt", "", "適合誰"), el("dd", "", app.fit));
      card.append(dl);
      const pick = el("label", "pick"), box2 = document.createElement("input");
      box2.type = "checkbox"; box2.checked = picked.includes(app.id);
      box2.onchange = () => {
        if (box2.checked) {
          if (picked.length >= 3) { box2.checked = false; byId("compare-note").textContent = "並排比較最多三款，請先取消其中一款。"; return; }
          picked.push(app.id);
        } else picked = picked.filter(id => id !== app.id);
        renderSide();
      };
      pick.append(box2, `加入並排比較`);
      card.append(pick);
      box.append(card);
    });
    renderSide();
  }

  function renderSide() {
    const out = byId("side-by-side");
    out.replaceChildren();
    if (!picked.length) return;
    const chosen = picked.map(id => apps.find(app => app.id === id));
    out.append(el("h3", "", `並排比較（${chosen.length} 款）`), el("p", "note", `${source.note}（查核日期 ${source.checked}）。`));
    const grid = el("div", "grid-compare");
    grid.style.gridTemplateColumns = `repeat(${chosen.length}, minmax(0, 1fr))`;
    const rows = [
      ["應用", app => app.name],
      ["聽音回饋", app => `${app.feedback.level}：${app.feedback.text}`],
      ["弱項診斷", app => `${app.diagnosis.level}：${app.diagnosis.text}`],
      ["個人化練習計畫", app => `${app.plan.level}：${app.plan.text}`],
      ["平台與使用方式", app => app.platform],
      ["免費範圍", app => app.free],
      ["付費與價格級距", app => app.paid],
      ["對中級的優點", app => app.pros.join(" ")],
      ["對中級的缺點", app => app.cons.join(" ")]
    ];
    rows.forEach(([label, get]) => {
      const head = el("div", "rowhead", label); head.style.gridColumn = "1 / -1"; grid.append(head);
      chosen.forEach(app => grid.append(el("div", "", get(app))));
    });
    out.append(grid);
  }
  ["f-feedback", "f-diagnosis", "f-plan", "f-free", "f-price", "f-sort"].forEach(id => { byId(id).onchange = renderCompare; });

  // ---------- 3. 練習紀錄 ----------
  function buildCategories() {
    const select = byId("log-category");
    select.replaceChildren(el("option", "", "請選擇"));
    select.firstChild.value = "";
    bottlenecks.forEach(b => { const o = el("option", "", b.title); o.value = b.id; select.append(o); });
    const primary = core.diagnose(state.answers).primary;
    if (primary) select.value = primary;
  }

  function renderLog() {
    const now = today();
    renderDateWarning();
    const logs = state.logs;
    byId("log-count").textContent = `${logs.length} 筆`;
    byId("log-date").max = now;
    const diag = core.diagnose(state.answers);
    if (!byId("log-category").value && diag.primary) byId("log-category").value = diag.primary;
    const hints = byId("hints");
    hints.replaceChildren();
    core.hints(logs, diag.primary, now).forEach(h => hints.append(el("p", "hint", h.text)));
    if (!diag.primary && logs.length) hints.append(el("p", "note", "完成自我診斷後，這裡也會提醒主要瓶頸多久沒練。"));
    const weekly = byId("weekly");
    weekly.replaceChildren();
    if (!logs.length) {
      weekly.append(el("p", "empty", "還沒有練習紀錄。在上方填寫日期、時長、項目和自評後按「加入紀錄」，這裡就會按週彙整。"));
    } else {
      const weeks = el("div", "weeks");
      core.weekly(logs, now).forEach(week => {
        const card = el("div", "week"), head = el("div", "week-head");
        head.append(el("span", "", `${week.start} – ${week.end}${week.current ? "（本週）" : week.future ? "（晚於裝置日期）" : ""}`), el("span", "", `總計 ${core.formatMinutes(week.total)}`));
        card.append(head);
        const dist = el("div", "dist");
        bottlenecks.forEach(b => {
          const minutes = week.byCategory[b.id];
          if (!minutes) return;
          const row = el("div", "score-row"), track = el("div", "track"), fill = el("span");
          fill.style.width = `${minutes / week.total * 100}%`; track.append(fill);
          row.append(el("span", "", b.title), track, el("span", "", `${Math.round(minutes / week.total * 100)}%`));
          dist.append(row);
        });
        if (!week.total) dist.append(el("p", "note", "這週沒有練習紀錄。"));
        card.append(dist);
        weeks.append(card);
      });
      weekly.append(weeks);
    }
    const list = byId("log-list");
    list.replaceChildren();
    if (!logs.length) list.append(el("li", "note", "目前沒有紀錄。"));
    [...logs].sort((a, b) => b.date.localeCompare(a.date)).forEach(log => {
      const item = el("li");
      const remove = el("button", "", "刪除");
      remove.type = "button";
      remove.setAttribute("aria-label", `刪除 ${log.date} 的紀錄`);
      remove.onclick = () => {
        if (!confirm(`刪除 ${log.date}「${titleOf(log.category)}」${log.minutes} 分鐘的紀錄？`)) return;
        const result = commit({ ...state, logs: state.logs.filter(x => x.id !== log.id) });
        byId("log-ok").textContent = "";
        byId("log-error").textContent = result.ok ? "" : `沒有刪除：${result.message}`;
        renderLog();
      };
      const note = log.date > now ? "（此紀錄日期晚於裝置日期，請核對裝置時間）" : "";
      item.append(el("span", "", `${log.date}・${titleOf(log.category)}・${log.minutes} 分鐘・自評 ${log.rating}${note}`), remove);
      list.append(item);
    });
  }

  byId("log-form").onsubmit = event => {
    event.preventDefault();
    byId("log-error").textContent = ""; byId("log-ok").textContent = "";
    const dateInput = byId("log-date");
    if (dateInput.validity.badInput) { byId("log-error").textContent = "日期不合法，請確認年、月、日都正確"; return; }
    const id = Array.from(crypto.getRandomValues(new Uint32Array(3)), n => n.toString(36)).join("");
    const result = core.addLog(storage, storageKey, state, { date: dateInput.value, minutes: byId("log-minutes").value,
      category: byId("log-category").value, rating: byId("log-rating").value }, today(), id, { blocked: corrupt });
    if (!result.ok) { byId("log-error").textContent = result.kind === "storage" ? `沒有加入：${result.message}` : result.message; return; }
    state = result.state;
    byId("log-minutes").value = ""; byId("log-rating").value = "";
    byId("log-ok").textContent = result.message;
    renderLog();
  };

  // ---------- 資料管理 ----------
  function dataMessage(text) { byId("data-message").textContent = text; }
  byId("export").onclick = () => {
    if (corrupt) { dataMessage("本機資料損毀，無法匯出。請先匯入備份或清除全部資料。"); return; }
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob); link.download = `guitar-practice-${today()}.json`;
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    dataMessage(`已匯出 ${state.logs.length} 筆練習紀錄與 ${Object.keys(state.answers).length} 題診斷答案。`);
  };
  byId("import").onclick = () => byId("import-file").click();
  byId("import-file").onchange = async event => {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 2000000) throw new Error("檔案超過 2 MB");
      const next = core.importState(await file.text(), today());
      const result = core.commit(storage, storageKey, state, next);
      if (!result.ok) throw new Error(result.message.replace(/。$/, ""));
      state = next; corrupt = false; warn("");
      buildQuestions(); buildCategories(); renderDiagnosis(false);
      dataMessage(`已匯入 ${state.logs.length} 筆練習紀錄與 ${Object.keys(state.answers).length} 題診斷答案，並已儲存在這個瀏覽器。`);
    } catch (error) { dataMessage(`匯入失敗：${error.message}。目前的資料沒有變動。`); }
  };
  byId("clear").onclick = () => {
    if (!confirm("清除所有診斷答案與練習紀錄？此動作無法復原，建議先匯出備份。")) return;
    const removed = core.removeStored(storage, storageKey);
    if (!removed.ok) { dataMessage(`清除失敗：${removed.message}目前的資料沒有變動。`); return; }
    state = core.emptyState(); corrupt = false; warn(""); picked = [];
    buildQuestions(); buildCategories(); renderDiagnosis(false);
    dataMessage("已清除全部資料，回到初始狀態。");
  };

  // ---------- 啟動 ----------
  load();
  byId("log-date").value = today();
  buildQuestions(); buildCategories();
  byId("f-sort").value = "bottleneck";
  renderDiagnosis(false);
})();
