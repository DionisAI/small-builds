"use strict";

const ui = id => document.getElementById(id);
const core = PaletteCore;
const storageKey = "region-palette-project-v1";
const tags = ["#778396", "#354fb2", "#bc4f30", "#177769", "#8b518f", "#966619"];
const tag = index => index === 0 ? tags[0] : tags[1 + (index - 1) % (tags.length - 1)];
const number = value => value.toLocaleString("zh-Hant");
let source = null, project = null, selected = 0, mode = "rect", stroke = null;
let generation = 0, loading = 0, debounceTimer, frame = 0, result = null, previewUrl = "";
let database, writes = Promise.resolve();

function message(text) {
  ui("notice").textContent = text;
  ui("notice").hidden = !text;
}

function openDatabase() {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open("region-palette-image-v1", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("images");
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("圖片資料庫被其他頁面占用。"));
    request.onsuccess = () => resolve(request.result);
  }).catch(error => { database = null; throw error; });
  return database;
}

async function stored(action, entry) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("images", action === "get" ? "readonly" : "readwrite");
    const images = tx.objectStore("images");
    const request = action === "put" ? images.put(entry, "active") : images[action]("active");
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error || new Error("圖片儲存中斷。"));
    tx.onerror = () => reject(tx.error);
  });
}

function queueWrite(action, data) {
  writes = writes.catch(() => {}).then(() => stored(action, data));
  return writes;
}

function saveSettings() {
  try { localStorage.setItem(storageKey, JSON.stringify({image: source.id, project})); }
  catch { message("設定無法保存在這個瀏覽器。離開前可從專案管理匯出 JSON。"); }
}

function blobImage(blob) {
  return new Promise((resolve, reject) => {
    const image = new Image(), url = URL.createObjectURL(blob);
    image.onload = () => resolve({image, url});
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("無法解碼圖片，請檢查檔案是否完整。")); };
    image.src = url;
  });
}

function checkDimensions(width, height) {
  if (width > core.limit || height > core.limit)
    throw new Error(`圖片為 ${width} × ${height}，每邊上限為 4096 像素，請先縮小再載入。`);
}

async function readSource(file) {
  if (file.size > 48 * 1024 * 1024) throw new Error("圖片檔案超過 48 MiB，請先縮小。");
  const head = new Uint8Array(await file.slice(0, 24).arrayBuffer());
  const chars = (...bytes) => String.fromCharCode(...bytes);
  const png = head[0] === 137 && chars(...head.slice(1, 4)) === "PNG";
  const jpeg = head[0] === 255 && head[1] === 216;
  const gif = chars(...head.slice(0, 3)) === "GIF";
  const webp = chars(...head.slice(0, 4)) === "RIFF" && chars(...head.slice(8, 12)) === "WEBP";
  if (!png && !jpeg && !gif && !webp) throw new Error("檔案不是支援的圖片。請選擇 PNG、JPEG、GIF 或 WebP。");
  if (png && head.length === 24) {
    const view = new DataView(head.buffer);
    checkDimensions(view.getUint32(16), view.getUint32(20));
  }
  const {image, url} = await blobImage(file);
  try {
    const width = image.naturalWidth, height = image.naturalHeight;
    checkDimensions(width, height);
    const full = document.createElement("canvas");
    full.width = width; full.height = height;
    const ctx = full.getContext("2d", {willReadFrequently: true});
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const scale = Math.min(1, 1200 / Math.max(width, height));
    const base = document.createElement("canvas");
    base.width = Math.max(1, Math.round(width * scale));
    base.height = Math.max(1, Math.round(height * scale));
    base.getContext("2d").drawImage(full, 0, 0, base.width, base.height);
    full.width = full.height = 1;
    return {width, height, rgba, base, name: file.name || "圖片"};
  } finally { URL.revokeObjectURL(url); }
}

function forgetPreview() {
  ui("preview").removeAttribute("src");
  ui("preview").hidden = true;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = "";
}

function install(image, settings) {
  source = image; project = settings; selected = 0; stroke = null;
  forgetPreview();
  ui("empty").hidden = true; ui("editor").hidden = false; ui("replace").hidden = false;
  ui("filename").textContent = image.name;
  ui("dimensions").textContent = `${number(image.width)} × ${number(image.height)} px`;
  ui("surface").width = image.base.width; ui("surface").height = image.base.height;
  ui("preview").style.setProperty("--source-display-width", `${image.base.width}px`);
  setTool("rect");
  controls();
  schedule(false);
}

async function changeImage(file) {
  if (!file) return;
  const ticket = ++loading;
  try {
    const image = await readSource(file);
    if (ticket !== loading) return;
    if (source && !window.confirm("以新圖片取代目前專案？需要保留設定時，可先匯出 JSON。")) return;
    image.id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    message("");
    install(image, core.makeProject(image.width, image.height));
    saveSettings();
    await queueWrite("put", {id: image.id, file});
  } catch (error) {
    if (ticket === loading) message(source && error.name !== "Error" ?
      `圖片讀取或本機保存失敗：${error.message}` : error.message);
  }
}

async function restore() {
  const ticket = loading;
  try {
    const entry = await stored("get");
    if (!entry || ticket !== loading) return;
    const image = await readSource(entry.file);
    if (ticket !== loading) return;
    image.id = entry.id;
    let settings = core.makeProject(image.width, image.height);
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.image === image.id) {
        const checked = core.validate(saved.project);
        if (checked.width !== image.width || checked.height !== image.height) throw new Error();
        settings = checked;
      } else message("已還原圖片；此圖片沒有相符的區域設定。");
    } catch { message("本機區域設定無法讀取，已還原圖片與預設背景。"); }
    install(image, settings);
  } catch { if (ticket === loading) message("無法還原本機圖片，仍可選擇檔案開始。"); }
}

const current = () => project.regions[selected - 1];
const settings = () => selected ? current().settings : project.background;
const title = index => index ? project.regions[index - 1].name : "背景";

function ledger() {
  const limits = [project.background.colors, ...project.regions.map(item => item.settings.colors)];
  const budgets = core.allocate(limits);
  const sum = limits.reduce((total, value) => total + value, 0);
  ui("budget-note").hidden = sum <= 256;
  ui("budget-note").textContent = `設定總和 ${sum} 色，已依比例分配為 256 色。`;
  ui("region-count").textContent = `共 ${limits.length} 區`;
  const list = ui("region-list");
  while (list.children.length > limits.length) list.lastChild.remove();
  limits.forEach((cap, index) => {
    let button = list.children[index];
    if (!button) {
      button = document.createElement("button"); button.className = "region";
      button.append(document.createElement("strong"), document.createElement("small"));
      button.onclick = () => select(index);
      list.append(button);
    }
    button.style.setProperty("--tag", tag(index));
    button.setAttribute("aria-pressed", String(selected === index));
    button.firstChild.textContent = title(index);
    button.lastChild.textContent = `設定 ${cap} · 分配 ${budgets[index]} · 實用 ${result?.actual[index] ?? "—"}`;
  });
}

function controls() {
  const config = settings();
  ui("name-control").hidden = !selected;
  ui("region-name").value = title(selected);
  ui("settings-title").textContent = `${title(selected)}設定`;
  ui("colors").value = config.colors; ui("method").value = config.method;
  ui("strength").value = config.strength; ui("strength-label").textContent = `${config.strength}%`;
  ui("up").disabled = selected <= 1; ui("down").disabled = !selected || selected >= project.regions.length;
  ui("delete").disabled = !selected;
}

function select(index) {
  selected = index; controls(); ledger(); draw();
}

function setTool(tool) {
  mode = tool; stroke = null;
  ui("rectangle").setAttribute("aria-pressed", String(tool === "rect"));
  ui("brush").setAttribute("aria-pressed", String(tool === "brush"));
  ui("brush-control").hidden = tool !== "brush";
  ui("tool-hint").textContent = tool === "rect" ? "在原圖拖曳，新增一個矩形區域。" : "在原圖塗一筆，放開即新增畫筆區域。";
  draw();
}

function draw() {
  if (!source) return;
  const canvas = ui("surface"), ctx = canvas.getContext("2d");
  const scale = canvas.width / source.width;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source.base, 0, 0);
  ctx.setTransform(scale, 0, 0, canvas.height / source.height, 0, 0);
  const lineWidth = 1.7 * source.width / Math.max(1, canvas.getBoundingClientRect().width);
  const shapes = ui("overlays").checked ? project.regions.map((region, index) => [region, index + 1]) : [];
  if (stroke) shapes.push([stroke, project.regions.length + 1]);
  for (const [shape, index] of shapes) {
    ctx.save(); ctx.fillStyle = ctx.strokeStyle = tag(index); ctx.globalAlpha = .20;
    if (shape.kind === "rect") {
      const [left, top, right, bottom] = shape.rect;
      ctx.fillRect(left, top, right - left, bottom - top);
      ctx.globalAlpha = 1; ctx.lineWidth = lineWidth;
      if (selected !== index && shape !== stroke) ctx.setLineDash([3 * lineWidth, 2 * lineWidth]);
      ctx.strokeRect(left, top, right - left, bottom - top);
    } else {
      const [first] = shape.points;
      ctx.beginPath(); ctx.lineCap = ctx.lineJoin = "round";
      if (shape.points.length === 1) {
        ctx.arc(first[0], first[1], shape.size / 2, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.moveTo(...first);
        for (const point of shape.points.slice(1)) ctx.lineTo(...point);
        ctx.lineWidth = shape.size; ctx.stroke();
      }
      ctx.globalAlpha = 1; ctx.lineWidth = lineWidth; ctx.setLineDash([2 * lineWidth, 2 * lineWidth]); ctx.stroke();
    }
    ctx.restore();
  }
}

function pointerPoint(event) {
  const bounds = ui("surface").getBoundingClientRect();
  const coord = (value, size) => Math.round(Math.max(0, Math.min(size, value)) * 100) / 100;
  return [coord((event.clientX - bounds.left) * source.width / bounds.width, source.width),
    coord((event.clientY - bounds.top) * source.height / bounds.height, source.height)];
}

function extend(event) {
  const point = pointerPoint(event);
  if (stroke.kind === "rect") {
    const [x, y] = stroke.start;
    stroke.rect = [Math.min(x, point[0]), Math.min(y, point[1]), Math.max(x, point[0]), Math.max(y, point[1])];
  } else {
    const last = stroke.points.at(-1);
    if (stroke.points.length < 4096 && (point[0] !== last[0] || point[1] !== last[1])) stroke.points.push(point);
  }
}

ui("surface").onpointerdown = event => {
  if (!source || stroke || !event.isPrimary || event.button !== 0) return;
  if (project.regions.length >= 127) { message("已達 127 個自訂區域上限。"); return; }
  const point = pointerPoint(event);
  stroke = mode === "rect" ? {kind: mode, start: point, rect: [...point, ...point]} :
    {kind: mode, size: Number(ui("brush-size").value), points: [point]};
  stroke.pointer = event.pointerId;
  ui("surface").setPointerCapture(event.pointerId); draw();
};
ui("surface").onpointermove = event => {
  if (stroke?.pointer !== event.pointerId) return;
  extend(event);
  if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); });
};
ui("surface").onpointerup = event => {
  if (stroke?.pointer !== event.pointerId) return;
  extend(event);
  const shape = stroke; stroke = null;
  if (shape.kind === "rect" && (shape.rect[0] === shape.rect[2] || shape.rect[1] === shape.rect[3])) { draw(); return; }
  if (shape.kind === "brush" && shape.points.length + project.regions.reduce((sum, item) => sum + (item.points?.length || 0), 0) > 32768) {
    message("專案的筆跡點已達上限，請縮短筆跡或移除區域。"); draw(); return;
  }
  const ids = new Set(project.regions.map(region => region.id));
  let id = 1;
  while (ids.has(id)) id++;
  const region = {id, name: `${shape.kind === "rect" ? "矩形" : "畫筆"} ${id}`, kind: shape.kind, settings: core.defaults()};
  if (shape.kind === "rect") region.rect = shape.rect;
  else { region.size = shape.size; region.points = shape.points; }
  project.regions.push(region); selected = project.regions.length;
  controls(); schedule();
};
ui("surface").onpointercancel = () => { stroke = null; draw(); };

function schedule(persist = true) {
  const ticket = ++generation;
  clearTimeout(debounceTimer); result = null;
  ui("bytes").textContent = ui("total-colors").textContent = "—";
  ui("bytes").removeAttribute("data-bytes");
  ui("download").disabled = true;
  ui("preview-state").textContent = "更新中…";
  ui("swatches").replaceChildren();
  if (persist) saveSettings();
  ledger(); draw();
  debounceTimer = setTimeout(() => calculate(ticket), 140);
}

async function calculate(ticket) {
  try {
    const steps = core.quantizeSteps(source.rgba, project);
    let step;
    while (ticket === generation) {
      const until = performance.now() + 10;
      do { step = steps.next(); } while (!step.done && performance.now() < until);
      if (step.done) break;
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    if (ticket !== generation) return;
    const quantized = step.value;
    const bytes = await core.encodePng(quantized);
    if (ticket !== generation) return;
    const blob = new Blob([bytes], {type: "image/png"});
    const {url} = await blobImage(blob);
    if (ticket !== generation) { URL.revokeObjectURL(url); return; }
    const previous = previewUrl; previewUrl = url;
    ui("preview").src = url; ui("preview").hidden = false;
    if (previous) URL.revokeObjectURL(previous);
    result = {blob, actual: quantized.actual};
    ui("preview-state").textContent = "已更新";
    ui("bytes").textContent = `${number(bytes.byteLength)} B`;
    ui("bytes").dataset.bytes = bytes.byteLength;
    ui("total-colors").textContent = `${quantized.palette.length} 色`;
    ui("download").disabled = false;
    const chips = quantized.palette.map(color => {
      const chip = document.createElement("i");
      chip.style.backgroundColor = `rgba(${color[0]},${color[1]},${color[2]},${color[3] / 255})`;
      chip.title = `RGBA ${color.join(", ")}`; return chip;
    });
    ui("swatches").replaceChildren(...chips); ledger();
  } catch (error) {
    if (ticket === generation) { ui("preview-state").textContent = "輸出失敗"; message(error.message); }
  }
}

function reorder(delta) {
  const index = selected - 1;
  const destination = index + delta;
  if (index < 0 || destination < 0 || destination >= project.regions.length) return;
  const [item] = project.regions.splice(index, 1);
  project.regions.splice(destination, 0, item); selected += delta; controls(); schedule();
}

ui("rectangle").onclick = () => setTool("rect");
ui("brush").onclick = () => setTool("brush");
ui("brush-size").oninput = () => { ui("brush-label").textContent = `${ui("brush-size").value} px`; };
ui("overlays").onchange = draw;
ui("up").onclick = () => reorder(-1);
ui("down").onclick = () => reorder(1);
ui("delete").onclick = () => {
  if (!selected) return;
  project.regions.splice(selected - 1, 1); selected--; controls(); schedule();
};
ui("region-name").onchange = () => {
  if (!selected) return;
  current().name = ui("region-name").value.trim() || current().name;
  controls(); ledger(); saveSettings();
};
ui("colors").oninput = () => {
  if (ui("colors").value && ui("colors").validity.valid) {
    settings().colors = Number(ui("colors").value); schedule();
  }
};
ui("colors").onchange = () => {
  ui("colors").value = Math.min(256, Math.max(2, Math.round(Number(ui("colors").value)) || 2));
  if (settings().colors !== Number(ui("colors").value)) ui("colors").oninput();
};
ui("method").onchange = () => { settings().method = ui("method").value; schedule(); };
ui("strength").oninput = () => {
  settings().strength = Number(ui("strength").value);
  ui("strength-label").textContent = `${settings().strength}%`; schedule();
};

function download(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

ui("download").onclick = () => { if (result) download(result.blob, source.name.replace(/\.[^.]+$/, "") + "-indexed.png"); };
ui("open-image").onclick = ui("replace").onclick = () => ui("image-file").click();
ui("image-file").onchange = () => { changeImage(ui("image-file").files[0]); ui("image-file").value = ""; };
let dragDepth = 0;
document.addEventListener("dragenter", event => {
  if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); dragDepth++; document.body.classList.add("dropping"); }
});
document.addEventListener("dragover", event => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });
document.addEventListener("dragleave", () => { if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove("dropping"); } });
document.addEventListener("drop", event => {
  event.preventDefault(); dragDepth = 0; document.body.classList.remove("dropping");
  if (!ui("projects").open) changeImage(event.dataTransfer.files[0]);
});

ui("project-menu").onclick = () => {
  ui("export").disabled = ui("import").disabled = !project;
  ui("confirmation").hidden = true;
  ui("project-message").textContent = project ? "" : "載入圖片後即可匯入或匯出設定。";
  ui("projects").showModal();
};
ui("close-menu").onclick = () => ui("projects").close();
ui("export").onclick = () => {
  download(new Blob([JSON.stringify(project, null, 2)], {type: "application/json"}), "region-project.json");
  ui("project-message").textContent = "已匯出專案設定。";
};
ui("import").onclick = () => ui("json-file").click();
ui("json-file").onchange = async () => {
  const file = ui("json-file").files[0], target = source;
  if (!file) return;
  try {
    if (file.size > 4 * 1024 * 1024) throw new Error("專案檔超過 4 MiB。");
    const parsed = core.importProject(await file.text());
    if (!source || source !== target || parsed.width !== source.width || parsed.height !== source.height)
      throw new Error("專案尺寸與目前圖片不符。");
    project = parsed; selected = 0; controls(); schedule();
    ui("project-message").textContent = "已套用專案設定。";
  } catch (error) { ui("project-message").textContent = `匯入失敗：${error.message}`; }
  ui("json-file").value = "";
};
ui("clear").onclick = () => { ui("confirmation").hidden = false; ui("cancel-clear").focus(); };
ui("cancel-clear").onclick = () => { ui("confirmation").hidden = true; ui("clear").focus(); };
ui("confirm-clear").onclick = async () => {
  ++loading; ++generation; clearTimeout(debounceTimer);
  source = null; project = null; result = null; stroke = null; selected = 0;
  forgetPreview(); ui("surface").width = ui("surface").height = 1;
  ui("empty").hidden = false; ui("editor").hidden = true; ui("replace").hidden = true;
  ui("projects").close();
  const deleted = queueWrite("delete");
  let issue = "";
  try { localStorage.removeItem(storageKey); } catch { issue = "區域設定無法清除。"; }
  try { await deleted; } catch { issue += "圖片資料庫無法清除。"; }
  message(issue || "已清除圖片與區域設定。");
};
restore();
