"use strict";

// 純運算模組：頁面以一般 script 載入（全域 GuitarCore），測試以 node 匯入。
const GuitarCore = (() => {
  const data = typeof module === "object" && module.exports ? require("./data.js") : GuitarData;
  const { bottlenecks, questions, apps, levels } = data;
  const bottleneckIds = bottlenecks.map(item => item.id);
  const questionIds = questions.map(item => item.id);
  const appOrder = apps.map(item => item.id);
  const roleWeight = { "推薦": 3, "搭配": 2, "輔助": 1, "替代": 1 };
  const DAY = 86400000;

  function fail(message) { throw new Error(message); }
  const titleOf = id => bottlenecks.find(item => item.id === id)?.title ?? id;

  // ---------- 日期 ----------
  function parseDate(text) {
    if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
    const [y, m, d] = text.split("-").map(Number);
    const time = Date.UTC(y, m - 1, d);
    const back = new Date(time);
    if (y < 1900 || back.getUTCFullYear() !== y || back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null;
    return time;
  }
  const isValidDate = text => parseDate(text) !== null;
  const formatDate = time => new Date(time).toISOString().slice(0, 10);
  const daysBetween = (from, to) => Math.round((parseDate(to) - parseDate(from)) / DAY);
  function weekStart(text) {
    const time = parseDate(text);
    const weekday = (new Date(time).getUTCDay() + 6) % 7; // 週一為 0
    return formatDate(time - weekday * DAY);
  }
  const addDays = (text, days) => formatDate(parseDate(text) + days * DAY);

  // ---------- 自我診斷 ----------
  function diagnose(answers) {
    const given = answers && typeof answers === "object" ? answers : {};
    const missing = questions.map((q, index) => (Number.isInteger(given[q.id]) ? null : index + 1)).filter(Boolean);
    const scores = bottlenecks.map((b, order) => {
      const values = questions.filter(q => q.bottleneck === b.id).map(q => given[q.id]).filter(Number.isInteger);
      const score = values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0;
      return { id: b.id, title: b.title, score, peak: values.length ? Math.max(...values) : 0, order };
    });
    const ranked = [...scores].sort((a, b) => b.score - a.score || b.peak - a.peak || a.order - b.order);
    const result = { complete: missing.length === 0, missing, scores, ranked, primary: null, secondary: null, tiedPrimary: [], tiedSecondary: [], none: false };
    if (!result.complete) return result;
    const positive = ranked.filter(item => item.score > 0);
    if (!positive.length) { result.none = true; return result; }
    result.primary = positive[0].id;
    result.tiedPrimary = positive.filter(item => item.score === positive[0].score).map(item => item.id);
    if (positive[1]) {
      result.secondary = positive[1].id;
      result.tiedSecondary = positive.filter(item => item.id !== result.primary && item.score === positive[1].score).map(item => item.id);
    }
    return result;
  }

  // ---------- 瓶頸對應的建議與應用 ----------
  function adviceFor(id) {
    const found = bottlenecks.find(item => item.id === id);
    if (!found) fail("未知的瓶頸類別");
    return found;
  }

  function relevance(appId, primary, secondary) {
    let score = 0;
    const reasons = [];
    for (const [id, factor] of [[primary, 2], [secondary, 1]]) {
      if (!id) continue;
      for (const link of adviceFor(id).apps) {
        if (link.app !== appId) continue;
        score += factor * roleWeight[link.role];
        reasons.push({ bottleneck: id, title: titleOf(id), role: link.role, note: link.note });
      }
    }
    return { score, reasons };
  }

  function recommendApps(primary, secondary) {
    if (!primary) return [];
    return apps.map(app => ({ app, ...relevance(app.id, primary, secondary) }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score || appOrder.indexOf(a.app.id) - appOrder.indexOf(b.app.id));
  }

  // ---------- 應用比較：篩選與排序 ----------
  const levelValue = level => (Object.hasOwn(levels, level) ? levels[level] : fail(`未知的等級：${level}`));

  function filterApps(list, filters = {}) {
    const min = key => Number(filters[key] ?? 0);
    return list.filter(app =>
      levelValue(app.feedback.level) >= min("feedback") &&
      levelValue(app.diagnosis.level) >= min("diagnosis") &&
      levelValue(app.plan.level) >= min("plan") &&
      (!filters.free || filters.free === "any" || app.freeKind === filters.free) &&
      (filters.maxAnnual === undefined || filters.maxAnnual === null || filters.maxAnnual === "" || app.annual[0] <= Number(filters.maxAnnual)));
  }

  function sortApps(list, key, primary = null, secondary = null) {
    const order = app => appOrder.indexOf(app.id);
    const by = {
      report: () => 0,
      feedback: (a, b) => levelValue(b.feedback.level) - levelValue(a.feedback.level),
      diagnosis: (a, b) => levelValue(b.diagnosis.level) - levelValue(a.diagnosis.level),
      plan: (a, b) => levelValue(b.plan.level) - levelValue(a.plan.level),
      price: (a, b) => a.annual[0] - b.annual[0] || a.annual[1] - b.annual[1],
      bottleneck: (a, b) => primary ? relevance(b.id, primary, secondary).score - relevance(a.id, primary, secondary).score : 0
    }[key];
    if (!by) fail("未知的排序方式");
    return [...list].sort((a, b) => by(a, b) || order(a) - order(b));
  }

  // ---------- 練習紀錄 ----------
  // 表單與匯入共用的練習紀錄規則：日期、未來日期、時長、項目、自評。
  // 輸入必須已是正確型別（日期字串、數字時長與自評）；文字轉數字由 parseLogInput 先處理。
  // allowFuture 只在讀取本機存檔時使用：已存的紀錄即使晚於裝置日期也照常讀出。
  function checkLog(log, today, { allowFuture = false } = {}) {
    if (!allowFuture && (!today || !isValidDate(today))) fail("缺少今天的日期，無法檢查練習紀錄");
    if (typeof log.date !== "string" || !log.date.trim()) fail("請選擇練習日期");
    if (!isValidDate(log.date)) fail("日期不合法，請確認年、月、日都正確");
    if (!allowFuture && parseDate(log.date) > parseDate(today)) fail("練習日期不能晚於今天");
    if (typeof log.minutes !== "number" || !Number.isFinite(log.minutes)) fail("時長請輸入數字，例如 30");
    if (log.minutes <= 0) fail("時長必須大於 0 分鐘");
    if (!Number.isInteger(log.minutes)) fail("時長請填整數分鐘");
    if (log.minutes > 1440) fail("時長不能超過 1440 分鐘（一天）");
    if (!bottleneckIds.includes(log.category)) fail("請選擇練習項目");
    if (!Number.isInteger(log.rating) || log.rating < 1 || log.rating > 5) fail("請選擇 1 到 5 的自評");
    return { date: log.date, minutes: log.minutes, category: log.category, rating: log.rating };
  }

  // 表單：把文字欄位轉成型別後，交給 checkLog。
  function parseLogInput(input, today) {
    const date = String(input.date ?? "").trim();
    const raw = String(input.minutes ?? "").trim();
    if (!date) fail("請選擇練習日期");
    if (!raw) fail("請填寫練習時長（分鐘）");
    if (!/^[+-]?\d+(\.\d+)?$/.test(raw)) fail("時長請輸入數字，例如 30");
    const ratingText = String(input.rating ?? "").trim();
    const rating = /^\d+$/.test(ratingText) ? Number(ratingText) : NaN;
    return checkLog({ date, minutes: Number(raw), category: input.category, rating }, today);
  }

  function weekly(logs, today, maxWeeks = 8) {
    const current = weekStart(today);
    let first = current, last = current;
    for (const log of logs) {
      const start = weekStart(log.date);
      if (start < first) first = start;
      if (start > last) last = start;
    }
    const weeks = [];
    for (let start = last; start >= first && weeks.length < maxWeeks; start = addDays(start, -7)) {
      const end = addDays(start, 6);
      const items = logs.filter(log => log.date >= start && log.date <= end);
      const byCategory = Object.fromEntries(bottleneckIds.map(id => [id, 0]));
      for (const log of items) byCategory[log.category] += log.minutes;
      weeks.push({ start, end, total: items.reduce((s, log) => s + log.minutes, 0), count: items.length, byCategory, current: start === current, future: start > current });
    }
    return weeks;
  }

  function hints(logs, primary, today) {
    const result = [];
    if (primary) {
      const dates = logs.filter(log => log.category === primary && log.date <= today).map(log => log.date).sort();
      const title = titleOf(primary);
      if (!dates.length) {
        result.push({ kind: "primary-never", text: `主要瓶頸「${title}」還沒有練習紀錄。下次練琴時，可以先為它安排一小段。` });
      } else {
        const gap = daysBetween(dates.at(-1), today);
        if (gap > 7) result.push({ kind: "primary-stale", days: gap, text: `主要瓶頸「${title}」已經 ${gap} 天沒有練了。不用一次補回來，下次練琴時安排一小段就好。` });
      }
    }
    if (logs.length) {
      for (const week of weekly(logs, today)) {
        if (week.total === 0 && !week.future) {
          result.push({ kind: "zero-week", week: week.start, text: week.current
            ? `本週（${week.start} 起）目前還沒有練習紀錄。有空時排一段短練習就好。`
            : `${week.start} 起的那一週沒有練習紀錄。偶爾空一週很正常，準備好再繼續。` });
        }
      }
    }
    return result;
  }

  function formatMinutes(total) {
    const hours = Math.floor(total / 60), minutes = total % 60;
    if (!hours) return `${minutes} 分鐘`;
    return minutes ? `${hours} 小時 ${minutes} 分鐘` : `${hours} 小時`;
  }

  // ---------- 資料保存與匯入 ----------
  const emptyState = () => ({ format: "guitar-practice-tool", version: 1, answers: {}, logs: [] });

  function validateState(value, today, options = {}) {
    if (!value || typeof value !== "object" || Array.isArray(value)) fail("檔案內容不是本工具的資料格式");
    if (value.format !== "guitar-practice-tool") fail("檔案不是本工具匯出的資料");
    if (value.version !== 1) fail("不支援的資料版本");
    const extra = Object.keys(value).filter(key => !["format", "version", "answers", "logs"].includes(key));
    if (extra.length) fail(`檔案含有未知欄位：${extra.join("、")}`);
    const { answers, logs } = value;
    if (!answers || typeof answers !== "object" || Array.isArray(answers)) fail("診斷答案的格式錯誤");
    for (const [key, answer] of Object.entries(answers)) {
      if (!questionIds.includes(key)) fail(`診斷答案含有未知題目：${key}`);
      if (!Number.isInteger(answer) || answer < 0 || answer > 3) fail(`題目 ${key} 的答案必須是 0 到 3 的整數`);
    }
    if (!Array.isArray(logs)) fail("練習紀錄必須是清單");
    if (logs.length > 10000) fail("練習紀錄超過一萬筆上限");
    const ids = new Set();
    const cleanLogs = logs.map((log, index) => {
      const where = `第 ${index + 1} 筆練習紀錄`;
      if (!log || typeof log !== "object" || Array.isArray(log)) fail(`${where}格式錯誤`);
      if (typeof log.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(log.id)) fail(`${where}缺少有效識別碼`);
      if (ids.has(log.id)) fail(`${where}的識別碼重複`);
      ids.add(log.id);
      try { return { id: log.id, ...checkLog(log, today, options) }; }
      catch (error) { fail(`${where}：${error.message}`); }
    });
    return { format: "guitar-practice-tool", version: 1, answers: { ...answers }, logs: cleanLogs };
  }

  function importState(text, today) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { fail("檔案不是有效的 JSON"); }
    return validateState(parsed, today);
  }

  // ---------- 比較頁的瓶頸狀態與排序說明 ----------
  // incomplete：還沒答完；none：答完但沒有明顯瓶頸；ready：有主要瓶頸。
  function compareStatus(diag) {
    if (!diag || !diag.complete) return "incomplete";
    return diag.primary ? "ready" : "none";
  }

  function compareNote(sortKey, diag) {
    const notes = {
      report: "依報告第 2 節總表的順序排列。",
      feedback: "依聽音回饋排序：有 → 部分偏有 → 部分 → 有限 → 未確認 → 無；同級依報告順序。",
      diagnosis: "依弱項診斷排序：部分偏有 → 部分 → 無；同級依報告順序。",
      plan: "依個人化練習計畫排序：部分偏有 → 部分 → 無；同級依報告順序。",
      price: "依年繳價格級距下限由低到高排序。價格均為撰寫者知識，多數標示未確認。"
    };
    if (sortKey !== "bottleneck") {
      if (!Object.hasOwn(notes, sortKey)) fail("未知的排序方式");
      return notes[sortKey];
    }
    const status = compareStatus(diag);
    if (status === "incomplete") {
      const left = diag?.missing?.length ?? questions.length;
      return `尚未完成診斷（還有 ${left} 題），暫依報告順序排列。完成上方 12 題後，會依你的瓶頸排序。`;
    }
    if (status === "none") return "診斷已完成，但沒有看出明顯瓶頸（全部答「不像我」），所以不套用瓶頸權重，依報告順序排列。";
    return `依目前瓶頸排序：主要「${titleOf(diag.primary)}」${diag.secondary ? `、次要「${titleOf(diag.secondary)}」` : ""}。`;
  }

  // ---------- 裝置當地日期 ----------
  function localToday(now = new Date()) {
    const pad = n => String(n).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  }
  const futureLogs = (logs, today) => logs.filter(log => log.date > today).map(log => log.id);

  // ---------- 本機儲存：讀取與確認寫入 ----------
  function loadStored(storage, key) {
    let raw;
    try { if (!storage) throw new Error(); raw = storage.getItem(key); }
    catch { return { status: "unavailable", state: emptyState(), raw: null }; }
    if (raw === null) return { status: "empty", state: emptyState(), raw };
    try {
      let parsed;
      try { parsed = JSON.parse(raw); } catch { fail("檔案不是有效的 JSON"); }
      return { status: "ok", state: validateState(parsed, null, { allowFuture: true }), raw };
    } catch (error) {
      return { status: "corrupt", state: emptyState(), raw, message: error.message };
    }
  }

  // 寫入後立即讀回比對；只有讀回內容相同才算成功。
  function persist(storage, key, state) {
    const text = JSON.stringify(state);
    try {
      if (!storage) throw new Error("瀏覽器不允許使用本機儲存");
      storage.setItem(key, text);
      if (storage.getItem(key) !== text) throw new Error("寫入後讀回的內容不一致");
      return { ok: true };
    } catch (error) {
      const reason = error && error.name === "QuotaExceededError" ? "瀏覽器儲存空間已滿" : (error && error.message) || "瀏覽器拒絕寫入";
      return { ok: false, message: `無法儲存到這個瀏覽器（${reason}）。這次的變更沒有保存，請匯出 JSON 備份後再試。` };
    }
  }

  function removeStored(storage, key) {
    try {
      if (!storage) throw new Error("瀏覽器不允許使用本機儲存");
      storage.removeItem(key);
      if (storage.getItem(key) !== null) throw new Error("刪除後資料仍在");
      return { ok: true };
    } catch (error) {
      return { ok: false, message: `無法清除本機資料（${(error && error.message) || "瀏覽器拒絕寫入"}）。` };
    }
  }

  const blockedMessage = "本機存檔目前無法讀取，新的變更不會被儲存。請先匯入備份，或清除全部資料後重新開始。";

  // 把下一個狀態寫入儲存區；失敗時回傳原狀態與錯誤訊息，不產生成功訊息。
  function commit(storage, key, previous, next, { blocked = false } = {}) {
    if (blocked) return { ok: false, state: previous, message: blockedMessage };
    const saved = persist(storage, key, next);
    return saved.ok ? { ok: true, state: next } : { ok: false, state: previous, message: saved.message };
  }

  function addLog(storage, key, state, input, today, id, options = {}) {
    let entry, next;
    try {
      entry = { id, ...parseLogInput(input, today) };
      next = validateState({ ...state, logs: [...state.logs, entry] }, today, { allowFuture: true });
    } catch (error) { return { ok: false, state, message: error.message, kind: "input" }; }
    const result = commit(storage, key, state, next, options);
    if (!result.ok) return { ...result, kind: "storage" };
    return { ok: true, state: next, entry, message: `已加入：${entry.date}・${titleOf(entry.category)}・${entry.minutes} 分鐘。` };
  }

  return { data, isValidDate, daysBetween, weekStart, addDays, diagnose, adviceFor, relevance, recommendApps,
    levelValue, filterApps, sortApps, checkLog, parseLogInput, weekly, hints, formatMinutes, emptyState, validateState, importState,
    compareStatus, compareNote, localToday, futureLogs, loadStored, persist, removeStored, commit, addLog, blockedMessage };
})();

if (typeof module === "object" && module.exports) module.exports = GuitarCore;
