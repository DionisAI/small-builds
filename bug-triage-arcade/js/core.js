/*
 * 缺陷分診街機：核心邏輯。
 * 本檔不使用 DOM，瀏覽器與 Node 測試共用。
 * 瀏覽器中掛在 globalThis.BugTriageCore；Node 中以 require 取得。
 */
(function (root, factory) {
  "use strict";
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  } else {
    root.BugTriageCore = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const SAVE_FORMAT = "bug-triage-arcade-progress";
  const SAVE_VERSION = 1;
  const STORAGE_KEY = "bug-triage-arcade.progress.v1";

  const CATEGORIES = Object.freeze({
    unfixed: Object.freeze({ label: "未修復", group: "fix" }),
    fixed: Object.freeze({ label: "已修復", group: "fix" }),
    duplicate: Object.freeze({ label: "重複", group: "dup" }),
    original: Object.freeze({ label: "原始", group: "dup" }),
    valid: Object.freeze({ label: "有效", group: "triage" }),
    invalid: Object.freeze({ label: "無效", group: "triage" }),
  });

  const GROUPS = Object.freeze({
    fix: Object.freeze({
      label: "修復驗證",
      question: "依重測結果，原報告描述的問題是否已經消失？",
      categories: Object.freeze(["unfixed", "fixed"]),
    }),
    dup: Object.freeze({
      label: "查重",
      question: "這份報告和既有報告是同一個根因（重複），還是新的問題（原始）？",
      categories: Object.freeze(["duplicate", "original"]),
    }),
    triage: Object.freeze({
      label: "初篩",
      question: "這是真實、可重現且違反規格的缺陷（有效），還是設計行為、不支援的環境、使用者設定或功能需求（無效）？",
      categories: Object.freeze(["valid", "invalid"]),
    }),
  });

  const RULES = Object.freeze({
    pointsPerCorrect: 100,
    penaltyPerIncorrect: 30,
    bonusPerSecond: 5,
    unlockAccuracy: 0.6,
  });

  const ID_PATTERN = /^[A-Z]{2,4}-\d{2,6}$/;

  function isPlainObject(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  function levelCategories(level) {
    const result = [];
    for (const group of level.groups) {
      for (const category of GROUPS[group].categories) result.push(category);
    }
    return result;
  }

  function cardGroup(card) {
    return CATEGORIES[card.answer] ? CATEGORIES[card.answer].group : null;
  }

  /** 歸類判定：卡片放進的類別是否正是它唯一的正確類別。 */
  function judge(card, category) {
    return typeof category === "string" && Object.prototype.hasOwnProperty.call(CATEGORIES, category)
      && card.answer === category;
  }

  function maxScore(level) {
    return level.cards.length * RULES.pointsPerCorrect + level.time * RULES.bonusPerSecond;
  }

  /**
   * 結算一關。
   * placements：{ 卡片 id: 類別 }，沒有出現在其中的卡片視為未歸類並算錯。
   * options.secondsLeft：結算時剩餘秒數；options.timedOut：是否因時間耗盡而結算。
   * 只有全部歸類完、在時間內結束，且正確率達解鎖門檻，才會拿到時間獎勵。
   */
  function evaluate(level, placements, options) {
    const opts = options || {};
    const placed = placements || {};
    const items = level.cards.map((card) => {
      const chosen = Object.prototype.hasOwnProperty.call(placed, card.id) ? placed[card.id] : null;
      return { card, chosen, correct: chosen !== null && judge(card, chosen) };
    });
    const total = items.length;
    const correct = items.filter((item) => item.correct).length;
    const unsorted = items.filter((item) => item.chosen === null).length;
    const wrong = total - correct - unsorted;
    const accuracy = total === 0 ? 0 : correct / total;
    const timedOut = Boolean(opts.timedOut);
    const rawSeconds = Number(opts.secondsLeft);
    const secondsLeft = timedOut || !Number.isFinite(rawSeconds)
      ? 0 : Math.max(0, Math.min(level.time, Math.floor(rawSeconds)));
    const earnedBonus = unsorted === 0 && !timedOut && accuracy >= RULES.unlockAccuracy;
    const bonus = earnedBonus ? secondsLeft * RULES.bonusPerSecond : 0;
    const base = correct * RULES.pointsPerCorrect - (total - correct) * RULES.penaltyPerIncorrect;
    const score = Math.max(0, base + bonus);
    return {
      levelId: level.id, total, correct, wrong, unsorted, accuracy,
      accuracyPercent: Math.round(accuracy * 100), bonus, score, timedOut,
      passed: unlocksNext(accuracy), items,
    };
  }

  /** 解鎖規則：正確率達 60%（含）以上解鎖下一關。 */
  function unlocksNext(accuracy) {
    return typeof accuracy === "number" && accuracy >= RULES.unlockAccuracy;
  }

  function defaultProgress() {
    return { format: SAVE_FORMAT, version: SAVE_VERSION, unlocked: 1, best: {} };
  }

  function cloneProgress(progress) {
    return {
      format: SAVE_FORMAT, version: SAVE_VERSION,
      unlocked: progress.unlocked, best: Object.assign({}, progress.best),
    };
  }

  /**
   * 把一次結算套用到進度，回傳新的進度物件（不修改原物件）。
   * 最高分只在新分數嚴格更高時更新；通過時解鎖下一關（不超過總關數）。
   */
  function applyResult(progress, result, levelCount) {
    const next = cloneProgress(progress);
    const key = String(result.levelId);
    const previous = Object.prototype.hasOwnProperty.call(next.best, key) ? next.best[key] : null;
    const isNewBest = previous === null || result.score > previous;
    if (isNewBest) next.best[key] = result.score;
    let unlockedLevel = null;
    if (result.passed && result.levelId < levelCount && next.unlocked < result.levelId + 1) {
      next.unlocked = result.levelId + 1;
      unlockedLevel = next.unlocked;
    }
    return { progress: next, isNewBest, previousBest: previous, unlockedLevel };
  }

  function isLevelUnlocked(progress, levelId) {
    return Number.isInteger(levelId) && levelId >= 1 && levelId <= progress.unlocked;
  }

  /** 驗證關卡資料；回傳錯誤訊息陣列，空陣列表示通過。 */
  function validateLevels(levels) {
    const errors = [];
    if (!Array.isArray(levels) || levels.length === 0) return ["關卡資料必須是非空陣列"];
    const ids = new Set();
    const contents = new Set();
    const titles = new Set();
    levels.forEach((level, index) => {
      const where = `第 ${index + 1} 關`;
      if (!isPlainObject(level)) { errors.push(`${where} 不是物件`); return; }
      if (level.id !== index + 1) errors.push(`${where} 的 id 應為 ${index + 1}`);
      if (typeof level.name !== "string" || !level.name.trim()) errors.push(`${where} 缺少名稱`);
      if (titles.has(level.name)) errors.push(`${where} 名稱重複`);
      titles.add(level.name);
      if (!Number.isInteger(level.time) || level.time < 10) errors.push(`${where} 的時間不合法`);
      if (!Array.isArray(level.groups) || level.groups.length === 0
        || level.groups.some((g) => !Object.prototype.hasOwnProperty.call(GROUPS, g))
        || new Set(level.groups).size !== level.groups.length) {
        errors.push(`${where} 的類別組不合法`);
        return;
      }
      if (!Array.isArray(level.cards) || level.cards.length < 2) {
        errors.push(`${where} 至少要有兩張卡片`);
        return;
      }
      const allowed = new Set(levelCategories(level));
      const usedGroups = new Set();
      level.cards.forEach((card, cardIndex) => {
        const cardWhere = `${where}第 ${cardIndex + 1} 張卡片`;
        if (!isPlainObject(card)) { errors.push(`${cardWhere} 不是物件`); return; }
        if (typeof card.id !== "string" || !ID_PATTERN.test(card.id)) errors.push(`${cardWhere} 的 id 格式不合法`);
        else if (ids.has(card.id)) errors.push(`${cardWhere} 的 id ${card.id} 重複`);
        ids.add(card.id);
        for (const field of ["title", "body", "explain"]) {
          if (typeof card[field] !== "string" || card[field].trim().length < 4) {
            errors.push(`${cardWhere} 缺少 ${field}`);
          }
        }
        if (!allowed.has(card.answer)) errors.push(`${cardWhere} 的答案 ${card.answer} 不屬於本關類別`);
        else usedGroups.add(CATEGORIES[card.answer].group);
        const content = `${card.title}\n${card.body}`;
        if (contents.has(content)) errors.push(`${cardWhere} 的內容與其他卡片重複`);
        contents.add(content);
      });
      for (const group of level.groups) {
        if (!usedGroups.has(group)) errors.push(`${where} 的類別組 ${group} 沒有任何卡片`);
      }
    });
    return errors;
  }

  /** 驗證存檔物件；回傳錯誤訊息字串，null 表示合法。 */
  function validateProgress(data, levels) {
    if (!isPlainObject(data)) return "存檔必須是 JSON 物件。";
    if (data.format !== SAVE_FORMAT) return "這不是缺陷分診街機的存檔（format 欄位不符）。";
    if (data.version !== SAVE_VERSION) return `不支援的存檔版本：${String(data.version)}。`;
    const allowedKeys = ["format", "version", "unlocked", "best"];
    const extra = Object.keys(data).filter((key) => !allowedKeys.includes(key));
    if (extra.length) return `存檔有無法識別的欄位：${extra.join("、")}。`;
    const count = levels.length;
    if (!Number.isInteger(data.unlocked) || data.unlocked < 1 || data.unlocked > count) {
      return `unlocked 必須是 1 到 ${count} 的整數。`;
    }
    if (!isPlainObject(data.best)) return "best 必須是物件。";
    for (const [key, score] of Object.entries(data.best)) {
      if (!/^[1-9]\d*$/.test(key) || Number(key) > count) return `best 中的關卡編號 ${key} 不存在。`;
      if (Number(key) > data.unlocked) return `第 ${key} 關尚未解鎖，不應有最高分。`;
      const limit = maxScore(levels[Number(key) - 1]);
      if (!Number.isInteger(score) || score < 0 || score > limit) {
        return `第 ${key} 關的最高分必須是 0 到 ${limit} 的整數。`;
      }
    }
    return null;
  }

  function serializeProgress(progress) {
    const clean = cloneProgress(progress);
    const best = {};
    Object.keys(clean.best).sort((a, b) => Number(a) - Number(b)).forEach((key) => {
      best[key] = clean.best[key];
    });
    clean.best = best;
    return JSON.stringify(clean, null, 2);
  }

  /** 解析並驗證存檔文字；回傳 { ok: true, progress } 或 { ok: false, error }。 */
  function parseProgress(text, levels) {
    if (typeof text !== "string" || !text.trim()) return { ok: false, error: "內容是空的。" };
    let data;
    try {
      data = JSON.parse(text);
    } catch (error) {
      return { ok: false, error: "不是有效的 JSON 格式。" };
    }
    const problem = validateProgress(data, levels);
    if (problem) return { ok: false, error: problem };
    return { ok: true, progress: cloneProgress(data) };
  }

  return Object.freeze({
    SAVE_FORMAT, SAVE_VERSION, STORAGE_KEY, CATEGORIES, GROUPS, RULES,
    levelCategories, cardGroup, judge, maxScore, evaluate, unlocksNext,
    defaultProgress, applyResult, isLevelUnlocked, validateLevels,
    validateProgress, serializeProgress, parseProgress,
  });
});
