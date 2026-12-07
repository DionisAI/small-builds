"use strict";

const PaletteCore = (() => {
  const methods = ["none", "floyd", "atkinson", "bayer"];
  const limit = 4096;
  const integer = (value, low, high) => Number.isInteger(value) && value >= low && value <= high;
  const bounded = (value, low, high) => Number.isFinite(value) && value >= low && value <= high;
  const clamp = value => Math.max(0, Math.min(255, value));
  const defaults = () => ({colors: 16, method: "none", strength: 100});
  const makeProject = (width, height) => ({
    format: "region-palette", version: 1, width, height, background: defaults(), regions: [],
  });

  function validate(project) {
    if (!project || project.format !== "region-palette" || project.version !== 1)
      throw new Error("無法辨識專案格式或版本。");
    const {width, height, regions} = project;
    if (!integer(width, 1, limit) || !integer(height, 1, limit))
      throw new Error("圖片尺寸超出範圍。");
    if (!Array.isArray(regions) || regions.length > 127) throw new Error("區域清單無效，最多可有 127 個自訂區域。");
    const checkSettings = settings => {
      if (!settings || !integer(settings.colors, 2, 256) || !methods.includes(settings.method) ||
          !integer(settings.strength, 0, 100)) throw new Error("色數、抖動或強度設定無效。");
      return {colors: settings.colors, method: settings.method, strength: settings.strength};
    };
    const result = makeProject(width, height);
    result.background = checkSettings(project.background);
    const ids = new Set();
    let points = 0;
    for (const item of regions) {
      if (!item || !integer(item.id, 1, 2147483647) || ids.has(item.id) ||
          typeof item.name !== "string" || !item.name.trim() || item.name.length > 60)
        throw new Error("區域名稱或識別碼無效。");
      ids.add(item.id);
      const region = {id: item.id, name: item.name.trim(), kind: item.kind, settings: checkSettings(item.settings)};
      const validPoint = point => Array.isArray(point) && point.length === 2 &&
        bounded(point[0], 0, width) && bounded(point[1], 0, height);
      if (item.kind === "rect") {
        const box = item.rect;
        if (!Array.isArray(box) || box.length !== 4 || !validPoint(box.slice(0, 2)) ||
            !validPoint(box.slice(2)) || box[0] >= box[2] || box[1] >= box[3])
          throw new Error("矩形邊界無效。");
        region.rect = [...box];
      } else if (item.kind === "brush") {
        if (!bounded(item.size, 1, limit) || !Array.isArray(item.points) || !item.points.length ||
            item.points.length > 4096 || !item.points.every(validPoint))
          throw new Error("畫筆寬度或筆跡座標無效。");
        points += item.points.length;
        if (points > 32768) throw new Error("專案的筆跡點過多。");
        region.size = item.size;
        region.points = item.points.map(point => [...point]);
      } else throw new Error("未知的區域工具。");
      result.regions.push(region);
    }
    return result;
  }

  function importProject(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error("不是有效的 JSON 檔。"); }
    return validate(parsed);
  }

  function allocate(requests) {
    if (!requests.length || requests.length > 128 || !requests.every(value => integer(value, 2, 256)))
      throw new Error("區域色數無效。");
    const sum = requests.reduce((total, value) => total + value, 0);
    if (sum <= 256) return [...requests];
    const pool = 256 - 2 * requests.length;
    const weights = sum - 2 * requests.length;
    const budgets = requests.map(value => 2 + Math.floor((value - 2) * pool / weights));
    const order = requests.map((value, index) => ({index, remainder: (value - 2) * pool % weights}))
      .sort((left, right) => right.remainder - left.remainder || left.index - right.index);
    const spare = 256 - budgets.reduce((total, value) => total + value, 0);
    for (const entry of order.slice(0, spare)) budgets[entry.index]++;
    return budgets;
  }

  function* buildMask(project) {
    const {width, height} = project;
    const mask = new Uint8Array(width * height);
    for (const [offset, region] of project.regions.entries()) {
      const owner = offset + 1;
      if (region.kind === "rect") {
        const [left, top, right, bottom] = region.rect.map(value => Math.ceil(value - 0.5));
        for (let row = top; row < bottom; row++) {
          mask.fill(owner, row * width + left, row * width + right);
          if (!(row % 64)) yield;
        }
        continue;
      }
      const radius = region.size / 2;
      for (let step = 0; step < region.points.length; step++) {
        const [ax, ay] = region.points[Math.max(0, step - 1)];
        const [bx, by] = region.points[step];
        const dx = bx - ax, dy = by - ay, squared = dx * dx + dy * dy;
        const top = Math.max(0, Math.ceil(Math.min(ay, by) - radius - 0.5));
        const bottom = Math.min(height - 1, Math.floor(Math.max(ay, by) + radius - 0.5));
        for (let row = top; row <= bottom; row++) {
          const py = row + 0.5;
          const crossings = dy ? [(py - radius - ay) / dy, (py + radius - ay) / dy] : [0, 1];
          const low = Math.max(0, Math.min(...crossings)), high = Math.min(1, Math.max(...crossings));
          if (high < low) continue;
          const start = ax + dx * low, end = ax + dx * high;
          const left = Math.max(0, Math.ceil(Math.min(start, end) - radius - 0.5));
          const right = Math.min(width - 1, Math.floor(Math.max(start, end) + radius - 0.5));
          for (let col = left; col <= right; col++) {
            const px = col + 0.5;
            const along = squared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / squared)) : 0;
            if ((px - ax - along * dx) ** 2 + (py - ay - along * dy) ** 2 <= radius * radius)
              mask[row * width + col] = owner;
          }
          if (!(row % 32)) yield;
        }
        if (!(step % 32)) yield;
      }
    }
    return mask;
  }

  const colorKey = (red, green, blue, alpha) => ((red * 256 + green) * 256 + blue) * 256 + alpha;

  function box(entries) {
    const low = [255, 255, 255, 255], high = [0, 0, 0, 0];
    let weight = 0;
    for (const entry of entries) {
      weight += entry[4];
      for (let channel = 0; channel < 4; channel++) {
        low[channel] = Math.min(low[channel], entry[channel]);
        high[channel] = Math.max(high[channel], entry[channel]);
      }
    }
    const ranges = high.map((value, channel) => value - low[channel]);
    const spread = Math.max(...ranges);
    return {entries, weight, axis: ranges.indexOf(spread), priority: spread * Math.sqrt(weight)};
  }

  function medianCut(entries, budget) {
    if (entries.length <= budget) return entries.map(entry => entry.slice(0, 4));
    const boxes = [box(entries)];
    while (boxes.length < budget) {
      let chosen = 0;
      for (let index = 1; index < boxes.length; index++)
        if (boxes[index].priority > boxes[chosen].priority) chosen = index;
      const part = boxes[chosen];
      if (!part.priority) break;
      part.entries.sort((left, right) => left[part.axis] - right[part.axis]);
      let cut = 0, sum = 0;
      do { sum += part.entries[cut++][4]; }
      while (cut < part.entries.length - 1 && sum < part.weight / 2);
      boxes[chosen] = box(part.entries.slice(0, cut));
      boxes.push(box(part.entries.slice(cut)));
    }
    const unique = new Map();
    for (const part of boxes) {
      const sums = [0, 0, 0, 0];
      for (const entry of part.entries)
        for (let channel = 0; channel < 4; channel++) sums[channel] += entry[channel] * entry[4];
      const color = sums.map(sum => Math.round(sum / part.weight));
      unique.set(colorKey(...color), color);
    }
    return [...unique.values()];
  }

  function nearest(state, red, green, blue, alpha) {
    if (!alpha) return 0;
    const exact = state.exact.get(colorKey(red, green, blue, alpha));
    if (exact !== undefined) return exact;
    const bucket = ((red >> 3) << 17) | ((green >> 3) << 12) | ((blue >> 3) << 7) | (alpha >> 1);
    const known = state.cache.get(bucket);
    if (known !== undefined) return known;
    const targetRed = (red & 248) + 4, targetGreen = (green & 248) + 4, targetBlue = (blue & 248) + 4;
    let winner = 0, best = Infinity;
    for (let index = state.clear ? 1 : 0; index < state.palette.length; index++) {
      const color = state.palette[index];
      const distance = (color[0] - targetRed) ** 2 * 2 + (color[1] - targetGreen) ** 2 * 3 +
        (color[2] - targetBlue) ** 2 + (color[3] - alpha) ** 2 * 4;
      if (distance < best) { best = distance; winner = index; }
    }
    if (state.cache.size < 32768) state.cache.set(bucket, winner);
    return winner;
  }

  const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  const diffusion = {
    floyd: [[1, 0, 7 / 16], [-1, 1, 3 / 16], [0, 1, 5 / 16], [1, 1, 1 / 16]],
    atkinson: [[1, 0, 1 / 8], [2, 0, 1 / 8], [-1, 1, 1 / 8], [0, 1, 1 / 8], [1, 1, 1 / 8], [0, 2, 1 / 8]],
  };

  function* quantizeSteps(rgba, project) {
    const {width, height} = project;
    if (rgba.length !== width * height * 4) throw new Error("圖片像素與尺寸不符。");
    const settings = [project.background, ...project.regions.map(region => region.settings)];
    const budgets = allocate(settings.map(item => item.colors));
    const states = settings.map(item => ({...item, visible: 0, seen: 0, clear: false, histogram: new Map()}));
    const mask = yield* buildMask(project);
    for (let pos = 0; pos < mask.length; pos++) {
      const state = states[mask[pos]];
      if (rgba[pos * 4 + 3]) state.visible++; else state.clear = true;
      if (!(pos % 32768)) yield;
    }
    for (const state of states) state.stride = Math.max(1, Math.ceil(state.visible / 8192));
    for (let pos = 0; pos < mask.length; pos++) {
      if (!(pos % 16384)) yield;
      const state = states[mask[pos]], start = pos * 4, alpha = rgba[start + 3];
      if (!alpha || state.seen++ % state.stride) continue;
      const red = rgba[start], green = rgba[start + 1], blue = rgba[start + 2];
      const key = colorKey(red, green, blue, alpha), hit = state.histogram.get(key);
      if (hit) hit[4]++; else state.histogram.set(key, [red, green, blue, alpha, 1]);
    }
    for (const [index, state] of states.entries()) {
      state.palette = medianCut([...state.histogram.values()], budgets[index] - Number(state.clear));
      state.histogram.clear();
      if (state.clear) state.palette.unshift([0, 0, 0, 0]);
      state.exact = new Map(state.palette.map((color, spot) => [colorKey(...color), spot]));
      state.cache = new Map();
      state.global = new Int16Array(state.palette.length).fill(-1);
      yield;
    }
    const errors = Array.from({length: 3}, () => new Float32Array(width * 3));
    const palette = [], shared = new Map(), actual = states.map(() => 0);
    const pixels = new Uint8Array(mask.length);
    for (let row = 0; row < height; row++) {
      const line = errors[row % 3];
      for (let col = 0; col < width; col++) {
        const pos = row * width + col, start = pos * 4, owner = mask[pos], state = states[owner];
        const alpha = rgba[start + 3], strength = state.strength / 100;
        const shift = state.method === "bayer" ? ((bayer[(row % 4) * 4 + col % 4] + 0.5) / 16 - 0.5) * 64 * strength : 0;
        const red = clamp(rgba[start] + line[col * 3] + shift);
        const green = clamp(rgba[start + 1] + line[col * 3 + 1] + shift);
        const blue = clamp(rgba[start + 2] + line[col * 3 + 2] + shift);
        const local = nearest(state, Math.round(red), Math.round(green), Math.round(blue), alpha);
        const color = state.palette[local];
        if (state.global[local] < 0) {
          const key = colorKey(...color);
          if (!shared.has(key)) { shared.set(key, palette.length); palette.push(color); }
          state.global[local] = shared.get(key);
          actual[owner]++;
        }
        pixels[pos] = state.global[local];
        if (!alpha || !strength || !diffusion[state.method]) continue;
        for (const [dx, dy, weight] of diffusion[state.method]) {
          const x = col + dx, y = row + dy, neighbor = y * width + x;
          if (x < 0 || x >= width || y >= height || mask[neighbor] !== owner || !rgba[neighbor * 4 + 3]) continue;
          if ((dx === 2 || dy === 2) && mask[(pos + neighbor) / 2] !== owner) continue;
          const target = errors[y % 3], scale = weight * strength;
          target[x * 3] += (red - color[0]) * scale;
          target[x * 3 + 1] += (green - color[1]) * scale;
          target[x * 3 + 2] += (blue - color[2]) * scale;
        }
      }
      line.fill(0);
      yield;
    }
    return {width, height, mask, pixels, palette, actual, budgets};
  }

  function quantize(rgba, project) {
    const steps = quantizeSteps(rgba, project);
    let step;
    do { step = steps.next(); } while (!step.done);
    return step.value;
  }

  const crcTable = Uint32Array.from({length: 256}, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    return value >>> 0;
  });

  function crc32(data) {
    let value = 0xffffffff;
    for (const byte of data) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
    return (value ^ 0xffffffff) >>> 0;
  }

  function chunk(name, body) {
    const bytes = new Uint8Array(body.length + 12), view = new DataView(bytes.buffer);
    view.setUint32(0, body.length);
    bytes.set(new TextEncoder().encode(name), 4);
    bytes.set(body, 8);
    view.setUint32(body.length + 8, crc32(bytes.subarray(4, body.length + 8)));
    return bytes;
  }

  async function encodePng({width, height, pixels, palette}) {
    if (typeof CompressionStream !== "function") throw new Error("此瀏覽器缺少內建壓縮功能，請使用支援的瀏覽器。");
    const depth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
    const stride = 1 + Math.ceil(width * depth / 8), raw = new Uint8Array(stride * height);
    for (let row = 0; row < height; row++) {
      const start = row * stride + 1;
      if (depth === 8) raw.set(pixels.subarray(row * width, (row + 1) * width), start);
      else for (let col = 0; col < width; col++) {
        const bit = col * depth;
        raw[start + (bit >> 3)] |= pixels[row * width + col] << (8 - depth - bit % 8);
      }
    }
    const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream("deflate"));
    const packed = new Uint8Array(await new Response(stream).arrayBuffer());
    const header = new Uint8Array(13), view = new DataView(header.buffer);
    view.setUint32(0, width); view.setUint32(4, height); header[8] = depth; header[9] = 3;
    const chunks = [Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10), chunk("IHDR", header),
      chunk("PLTE", Uint8Array.from(palette.flatMap(color => color.slice(0, 3))))];
    const alpha = palette.map(color => color[3]);
    while (alpha.length && alpha.at(-1) === 255) alpha.pop();
    if (alpha.length) chunks.push(chunk("tRNS", Uint8Array.from(alpha)));
    chunks.push(chunk("IDAT", packed), chunk("IEND", new Uint8Array()));
    const bytes = new Uint8Array(chunks.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of chunks) { bytes.set(part, offset); offset += part.length; }
    return bytes;
  }

  return {methods, limit, defaults, makeProject, validate, importProject, allocate, medianCut,
    quantizeSteps, quantize, crc32, encodePng};
})();

if (typeof module === "object" && module.exports) module.exports = PaletteCore;
