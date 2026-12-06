"use strict";

const SleepCore = (() => {
  const HOUR = 3600000;
  const shifts = { day: "日班", night: "夜班", rotating: "輪班", off: "休息日" };
  const defaults = () => ({ version: 1, records: [], goals: { hours: 56, days: 5, bedtime: "23:00" } });
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const hours = record => (record.end - record.start) / HOUR;
  const byTime = (left, right) => left.start - right.start;
  const distance = (left, right) => Math.min(Math.abs(left - right), 1440 - Math.abs(left - right));
  function clock(time) {
    const date = new Date(time);
    return date.getHours() * 60 + date.getMinutes();
  }
  function midnight(time, offset = 0) {
    const date = new Date(time);
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
  }
  function total(records, start, end) {
    return records.reduce((sum, rec) =>
      sum + Math.max(0, Math.min(end, rec.end) - Math.max(start, rec.start)) / HOUR, 0);
  }
  function check(ok, message) {
    if (!ok) throw new Error(message);
  }
  function validateGoals(goals) {
    check(goals && Number.isFinite(goals.hours) && goals.hours > 0 && goals.hours <= 168,
      "每週睡眠目標須大於 0 且不超過 168 小時。");
    check(Number.isInteger(goals.days) && goals.days >= 1 && goals.days <= 7, "規律目標須為 1 至 7 天。");
    check(typeof goals.bedtime === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(goals.bedtime),
      "請填寫有效的預計就寢時間。");
    return { hours: goals.hours, days: goals.days, bedtime: goals.bedtime };
  }
  function validateRecord(rec, now) {
    check(rec && typeof rec.id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(rec.id), "睡眠紀錄缺少有效識別碼。");
    check([rec.start, rec.end].every(value => Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime())),
      "請填寫有效的開始與結束日期時間。");
    check(rec.end > rec.start, "結束時間必須晚於開始時間。");
    check(hours(rec) <= 16, "單段睡眠不能超過 16 小時，請檢查日期。");
    check(rec.end <= now, "只能記錄已結束的睡眠，請檢查結束時間。");
    check(Number.isInteger(rec.fatigue) && rec.fatigue >= 1 && rec.fatigue <= 5, "疲勞度須為 1 至 5。");
    check(typeof rec.shift === "string" && Object.hasOwn(shifts, rec.shift), "請選擇有效的班次類型。");
    return { id: rec.id, start: rec.start, end: rec.end, fatigue: rec.fatigue, shift: rec.shift };
  }
  function validate(state, now) {
    check(state && state.version === 1 && Array.isArray(state.records), "格式不符，請選擇由本工具匯出的第 1 版 JSON。");
    const goals = validateGoals(state.goals);
    const records = state.records.map(rec => validateRecord(rec, now)).sort(byTime);
    check(new Set(records.map(rec => rec.id)).size === records.length, "紀錄識別碼重複。");
    for (let index = 1; index < records.length; index++) {
      check(records[index - 1].end <= records[index].start, "睡眠時段與其他紀錄重疊，請檢查起訖時間。");
    }
    return { version: 1, records, goals };
  }
  const serialize = state => JSON.stringify(state, null, 2);
  function importData(text, current, mode, now) {
    let raw;
    try { raw = JSON.parse(text); } catch { throw new Error("無法解析 JSON，請檢查檔案內容。"); }
    const incoming = validate(raw, now);
    if (mode === "replace") return incoming;
    check(mode === "merge", "請選擇合併或取代。");
    const existing = validate(current, now);
    const known = new Map(existing.records.map(rec => [rec.id, rec]));
    for (const rec of incoming.records) {
      const previous = known.get(rec.id);
      check(!previous || JSON.stringify(previous) === JSON.stringify(rec), "同一識別碼有不同內容，無法合併。");
      known.set(rec.id, rec);
    }
    return validate({ ...existing, records: [...known.values()] }, now);
  }
  function primaryByDay(records, start, now) {
    const result = new Map();
    for (const rec of records) {
      if (rec.end < start || rec.end > now) continue;
      const day = midnight(rec.end);
      const previous = result.get(day);
      if (!previous || hours(rec) > hours(previous) ||
          (hours(rec) === hours(previous) && rec.start < previous.start)) result.set(day, rec);
    }
    return result;
  }
  function weekly(records, goals, now) {
    const start = midnight(now, -((new Date(now).getDay() + 6) % 7));
    const [hour, minute] = goals.bedtime.split(":").map(Number);
    const regular = [...primaryByDay(records, start, now).values()]
      .filter(rec => distance(clock(rec.start), hour * 60 + minute) <= 60).length;
    return { start, hours: total(records, start, now), days: regular };
  }
  function trend(records, now) {
    return Array.from({ length: 14 }, (_, index) => {
      const start = midnight(now, index - 13);
      return { start, hours: total(records, start, Math.min(now, midnight(start, 1))) };
    });
  }
  function tier(score) {
    return score < 40 ? "休息" : score < 60 ? "輕度" : score < 80 ? "中等" : "高強度";
  }
  function recovery(records, now) {
    const past = records.filter(rec => rec.end <= now).sort(byTime);
    if (!past.length) return null;
    const last = past[past.length - 1];
    const recent = total(past, now - 24 * HOUR, now);
    const extended = total(past, now - 72 * HOUR, now);
    const awake = (now - last.end) / HOUR;
    const starts = [...primaryByDay(past, midnight(now, -6), now).values()].map(rec => clock(rec.start));
    let differences = 0, pairs = 0;
    starts.forEach((start, index) => {
      for (const other of starts.slice(index + 1)) { differences += distance(start, other); pairs++; }
    });
    const spread = pairs ? differences / pairs / 60 : 0;
    const nights = new Set(past.filter(rec => rec.shift === "night" && rec.end >= midnight(now, -2))
      .map(rec => midnight(rec.end)));
    let nightPenalty = 0;
    for (const day of nights) if (nights.has(midnight(day, -1))) nightPenalty += 4;
    const factors = [
      [40 * clamp(1 - recent / 8, 0, 1), "近 24 小時登記的睡眠少於 8 小時"],
      [27 * clamp(1 - extended / 24, 0, 1), "近 72 小時登記的睡眠少於 24 小時"],
      [12 * clamp((spread - 1) / 3, 0, 1), "主睡眠的入睡時刻差異較大"],
      [14 * clamp((awake - 14) / 8, 0, 1), "距離上次睡醒已超過 14 小時"],
      [3 * (last.fatigue - 1), "最近一次記錄的疲勞度較高"],
      [nightPenalty, "相鄰班日都有夜班紀錄"]
    ];
    const score = clamp(Math.round(100 - factors.reduce((sum, factor) => sum + factor[0], 0)), 0, 100);
    const reasons = factors.filter(([points]) => points > 0).sort((left, right) => right[0] - left[0])
      .slice(0, 2).map(([, reason]) => reason);
    return { score, tier: tier(score), recent, extended, awake,
      reason: reasons.length ? reasons.join("；") + "。" : "近期睡眠量與入睡時刻平穩，最近的疲勞度也低。" };
  }
  return { HOUR, shifts, defaults, hours, midnight, total, validate, serialize, importData, weekly, trend, tier, recovery };
})();
if (typeof module !== "undefined" && module.exports) module.exports = SleepCore;
