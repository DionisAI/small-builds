const halfTurn = Math.PI / 2;
const precision = 1e-10;

export const fields = {
  door: { title: '門洞', dims: { width: '門洞淨寬', height: '門洞淨高', depth: '門框深度（選填）' } },
  hall: { title: '直線走廊', dims: { width: '走廊淨寬', height: '走廊淨高' } },
  corner: { title: 'L 型轉角', dims: { width: '進入側淨寬', exit: '轉出側淨寬', height: '轉角淨高' } },
  stairs: { title: '樓梯', dims: { width: '梯段淨寬', height: '斜向頭頂淨空', angle: '梯段坡角' } }
};
export const landingDims = { width: '平台進入側淨寬', exit: '平台轉出側淨寬', height: '平台垂直淨高' };
export const sofaDims = { length: '長', width: '寬', height: '高' };

export function initialState() {
  return { version: 1, unit: 'cm', threshold: 5, sofa: { length: 210, width: 90, height: 82, side: false, tilt: false }, route: [] };
}

function object(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(`${label}格式錯誤`);
}

export function measure(value, label, allowZero = false) {
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0) || value > 100000) {
    throw Error(`${label}須為${allowZero ? '零或正數' : '大於零的數字'}，上限十萬公分`);
  }
  return value;
}

function dimensions(data, schema) {
  const result = {};
  for (const [key, label] of Object.entries(schema)) {
    if (key === 'angle') {
      if (!Number.isFinite(data.angle) || data.angle <= 0 || data.angle >= 90) throw Error('梯段坡角須介於 0 與 90 度之間');
      result.angle = data.angle;
    } else if (key === 'depth' && data.depth === undefined) {
      result.depth = 0;
    } else {
      result[key] = measure(data[key], label, key === 'depth');
    }
  }
  return result;
}

export function checkSofa(data) {
  object(data, '沙發');
  if (typeof data.side !== 'boolean' || typeof data.tilt !== 'boolean') throw Error('側立與傾斜必須是布林值');
  return { ...dimensions(data, sofaDims), side: data.side, tilt: data.tilt };
}

export function checkSegment(data) {
  object(data, '路段');
  if (typeof data.kind !== 'string' || !Object.hasOwn(fields, data.kind)) throw Error('無法辨識路段類型');
  if (typeof data.name !== 'string' || data.name.length > 60) throw Error('路段名稱須為六十字內的文字');
  const result = { kind: data.kind, name: data.name.trim(), ...dimensions(data, fields[data.kind].dims) };
  if (data.kind === 'stairs' && data.landing !== undefined) {
    object(data.landing, '樓梯平台');
    result.landing = dimensions(data.landing, landingDims);
  }
  return result;
}

export function checkState(data) {
  object(data, '資料');
  if (data.version !== 1) throw Error('檔案版本不支援');
  if (!['cm', 'mm'].includes(data.unit)) throw Error('單位必須是 cm 或 mm');
  if (!Array.isArray(data.route) || data.route.length > 200) throw Error('路徑須為清單，最多兩百段');
  return {
    version: 1, unit: data.unit, threshold: measure(data.threshold, '安全門檻', true),
    sofa: checkSofa(data.sofa), route: data.route.map((segment, index) => {
      try { return checkSegment(segment); }
      catch (error) { throw Error(`第 ${index + 1} 段：${error.message}`); }
    })
  };
}

export function importState(text) {
  let parsed;
  try { parsed = JSON.parse(text); }
  catch { throw Error('JSON 格式錯誤，請選擇本工具匯出的檔案'); }
  return checkState(parsed);
}

export function rating(margin, threshold) {
  if (margin < 0) return '不能通過';
  return margin >= threshold ? '能通過' : '勉強';
}

function rootBetween(start, end, fn) {
  const positiveAtStart = fn(start) > 0;
  for (let count = 0; count < 52; count++) {
    const middle = (start + end) / 2;
    if ((fn(middle) > 0) === positiveAtStart) start = middle;
    else end = middle;
  }
  return (start + end) / 2;
}

export function cornerClearance(length, width, entry, exit) {
  let limit = Math.min(entry, exit) - width;
  if (width >= 1.5 * length) return limit;
  const left = Math.asin(2 * width / (3 * length)) / 2;
  const right = halfTurn - left;
  function derivative(angle) {
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    return exit - entry + (cosine - sine) * (width - length * (1 + sine * cosine));
  }
  if (derivative(left) < 0 && derivative(right) > 0) {
    const turn = rootBetween(left, right, derivative);
    const cosine = Math.cos(turn), sine = Math.sin(turn);
    limit = Math.min(limit, (entry * cosine + exit * sine - width - length * sine * cosine) / (cosine + sine));
  }
  return limit;
}

function poses(sofa) {
  const { length, width, height } = sofa;
  const bases = [[length, width, height, '直立']];
  if (sofa.side) bases.push([length, height, width, '側立']);
  if (sofa.tilt) bases.push([width, height, length, '豎起長邊']);
  return bases.flatMap(([along, across, up, label]) => [
    { along, across, up, label }, { along: across, across: along, up, label: `${label}・橫向送入` }
  ]);
}

function constraints(segment, pose, across, up, parallel) {
  const slope = (segment.angle || 0) * Math.PI / 180;
  const requiredHeight = parallel ? up : up * Math.cos(slope) + pose.along * Math.sin(slope);
  let horizontal = segment.kind === 'corner'
    ? cornerClearance(pose.along, across, segment.width, segment.exit)
    : segment.width - across;
  let vertical = segment.height - requiredHeight;
  let widthLimit = segment.kind === 'corner' ? '平面轉彎' : '淨寬';
  let heightLimit = segment.kind === 'stairs' ? '斜向頭頂淨空' : '淨高';
  if (segment.landing) {
    const platform = cornerClearance(pose.along, across, segment.landing.width, segment.landing.exit);
    if (platform < horizontal) { horizontal = platform; widthLimit = '平台轉彎'; }
    if (segment.landing.height - up < vertical) { vertical = segment.landing.height - up; heightLimit = '平台淨高'; }
  }
  return { horizontal, vertical, margin: Math.min(horizontal, vertical), limit: horizontal <= vertical ? widthLimit : heightLimit };
}

export function evaluate(sofaInput, segmentInput) {
  const sofa = checkSofa(sofaInput), segment = checkSegment(segmentInput);
  let best;
  for (const pose of poses(sofa)) {
    const inclines = sofa.tilt && segment.kind === 'stairs' ? [false, true] : [false];
    for (const parallel of inclines) {
      function sample(angle) {
        const sine = Math.sin(angle), cosine = Math.cos(angle);
        const across = pose.across * cosine + pose.up * sine;
        const up = pose.up * cosine + pose.across * sine;
        const check = constraints(segment, pose, across, up, parallel);
        if (!best || check.margin > best.margin + precision) {
          best = { margin: check.margin, limit: check.limit, pose: pose.label, roll: angle * 180 / Math.PI, parallel, across, up };
        }
        return check.horizontal - check.vertical;
      }
      sample(0);
      if (!sofa.tilt) continue;
      const end = Math.PI / 4;
      const points = [0, Math.atan2(pose.up, pose.across), Math.atan2(pose.across, pose.up), end]
        .filter(angle => angle <= end).sort((first, second) => first - second);
      for (let index = 1; index < points.length; index++) {
        const start = points[index - 1], stop = points[index];
        const first = sample(start), last = sample(stop);
        if (first * last < 0) sample(rootBetween(start, stop, sample));
      }
    }
  }
  best.margin = Math.round(best.margin / precision) * precision;
  return best;
}

export function assess(state) {
  const valid = checkState(state);
  const results = valid.route.map(segment => {
    const result = evaluate(valid.sofa, segment);
    return { ...result, status: rating(result.margin, valid.threshold) };
  });
  const tightest = results.reduce((winner, item, index) => winner < 0 || item.margin < results[winner].margin ? index : winner, -1);
  return { results, tightest };
}
