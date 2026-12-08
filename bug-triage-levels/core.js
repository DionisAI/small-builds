"use strict";

const campaignLevels = typeof module === "object" && module.exports ? require("./levels.js").levels : levels;

function judge(card, choice) {
  return choice === card.answer;
}

function cardAfterAssignment(cards, choices, assigned, advance) {
  if (!advance) return assigned;
  return cards.find(card => !choices[card.id])?.id ?? assigned;
}

function dropIndex(x, y, rectangles) {
  return rectangles.findIndex(rect => x >= rect.left && x < rect.right && y >= rect.top && y < rect.bottom);
}

function edgeScroll(y, height, firstStop, lastStop, elapsedMs) {
  if (y < 0 || y >= height || elapsedMs <= 0) return 0;
  const band = Math.min(55, height / 3);
  const maxStep = Math.min(elapsedMs, 40) * 0.5;
  if (y < band && firstStop < y) {
    return -Math.min(y - firstStop, Math.ceil(maxStep * (1 - y / band)));
  }
  const fromBottom = height - y;
  if (fromBottom < band && lastStop > y) {
    return Math.min(lastStop - y, Math.ceil(maxStep * (1 - fromBottom / band)));
  }
  return 0;
}

function settle(level, choices, seconds) {
  const misses = level.cards.filter(card => !judge(card, choices[card.id]));
  const total = level.cards.length;
  const correct = total - misses.length;
  const remaining = Math.max(0, Math.min(level.seconds, Math.floor(seconds)));
  const bonus = correct ? remaining * 2 : 0;
  return {correct, total, misses, accuracy: correct * 100 / total, passed: correct * 5 >= total * 3,
          remaining, bonus, score: correct * 100 + bonus};
}

function fresh() {
  return {format: "triage-tickets", version: 1, unlocked: 1, best: {}};
}

function record(progress, level, result) {
  if (level.id > progress.unlocked) throw new Error("此關尚未解鎖。");
  const unlocked = result.passed ? Math.max(progress.unlocked, Math.min(level.id + 1, campaignLevels.length))
                                 : progress.unlocked;
  return {...progress, unlocked, best: {...progress.best,
    [level.id]: Math.max(progress.best[level.id] ?? 0, result.score)}};
}

function decode(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("檔案不是有效的 JSON。"); }
  if (!data || data.format !== "triage-tickets" || data.version !== 1 ||
      Object.keys(data).sort().join(",") !== "best,format,unlocked,version") {
    throw new Error("存檔格式或版本不符。");
  }
  if (!Number.isInteger(data.unlocked) || data.unlocked < 1 || data.unlocked > campaignLevels.length ||
      !data.best || Array.isArray(data.best) || typeof data.best !== "object") {
    throw new Error("解鎖關卡或最高分欄位有誤。");
  }
  for (const [key, score] of Object.entries(data.best)) {
    const level = campaignLevels[Number(key) - 1];
    if (!level || key !== String(level.id) || level.id > data.unlocked ||
        !Number.isInteger(score) || score < 0 || score > level.cards.length * 100 + level.seconds * 2) {
      throw new Error("最高分超出可用關卡或分數範圍。");
    }
  }
  for (const level of campaignLevels.slice(0, data.unlocked - 1)) {
    if ((data.best[level.id] ?? 0) < Math.ceil(level.cards.length * 0.6) * 100) {
      throw new Error("已解鎖關卡缺少前一關的通關成績。");
    }
  }
  return data;
}

function encode(progress) {
  return JSON.stringify(decode(JSON.stringify(progress)), null, 2);
}

if (typeof module === "object" && module.exports) {
  module.exports = {judge, cardAfterAssignment, dropIndex, edgeScroll, settle, fresh, record, decode, encode};
}
