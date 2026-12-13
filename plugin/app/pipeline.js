/* Liquid Glass for WPS — apply pipeline v4.
 *
 * 目标：与 GitHub 原版 v5.0（crispydanJuan/Liquid-Glass）呈现一致。
 * 几何 / 留边 / 卡片参数照 Connect.cs（PixelScale / MarginPx / ReadGeometry /
 * BuildCardDict）逐值移植；渲染走原版 engine.js（面板页有 WebGL2），没有
 * WebGL 的加载项页走 glass.js（engine.js 的逐行 CPU 移植）。
 *
 * 配对：WPS 的 Tags 读取不可靠 -> 形状名 "液态玻璃@<目标Id>" + 落盘元数据表。
 */
/* 加载原版 GL 渲染器（仅可见页面有 WebGL2；失败则回落到 CPU 实现） */
(function () {
  try {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("lgEngineScript")) return;
    var sc = document.createElement("script");
    sc.id = "lgEngineScript";
    sc.src = lgAppBase() + "engine.js?v=" + Date.now();
    sc.onload = function () { window.LG_ENGINE_READY = !!window.LiquidGlass; };
    sc.onerror = function () { window.LG_ENGINE_READY = false; };
    document.head.appendChild(sc);
  } catch (e) { }
})();

var LGPipeline = (function () {
  "use strict";

  var GLASS_PREFIX = "液态玻璃@";
  var busy = false;

  function tmpDir() {
    var t = "";
    try { t = wps.FileSystem.tmpdir(); } catch (e) { }
    if (!t) t = "C:\\Windows\\Temp";
    return String(t).replace(/[\\\/]+$/, "");
  }

  function metaPath() { return tmpDir() + "\\lg_meta.json"; }

  function glassName(id) { return GLASS_PREFIX + id; }

  function isGlassName(name) { return String(name || "").indexOf(GLASS_PREFIX) === 0; }

  function orderIndex(slide, id) {
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      if (slide.Shapes.Item(i).Id === id) return i;
    }
    return -1;
  }

  function findById(slide, id) {
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      var s = slide.Shapes.Item(i);
      if (s.Id === id) return s;
    }
    return null;
  }

  function slideKey(slide) {
    var id = 0;
    try { id = slide.SlideID; } catch (e) { }
    if (id) return "id" + id;
    try { return "ix" + slide.SlideIndex; } catch (e) { return "ix0"; }
  }

  /* ---------------- metadata sidecar ---------------- */

  function loadAll() {
    var raw = null;
    try { raw = wps.FileSystem.ReadFile(metaPath()); } catch (e) { }
    if (!raw) return {};
    try { var o = JSON.parse(raw); return o || {}; } catch (e) { return {}; }
  }

  function saveAll(obj) {
    try { wps.FileSystem.WriteFile(metaPath(), JSON.stringify(obj)); } catch (e) { }
  }

  function metaKey(slide, tid) { return slideKey(slide) + "@" + tid; }
  /* ---------------- 接管原版 deck 的玻璃 ----------------
   * 原版把参数存在形状的 Tag 里（p:custDataLst/p:tags -> ppt/tags/tagN.xml），
   * WPS 的 Tags API 读不回来，所以直接从 pptx 文件里解析。
   */

  function readMeta(slide, tid) {
    var m = loadAll()[metaKey(slide, tid)];
    if (m && m.glass) {
      var g0 = null;
      try { g0 = findById(slide, m.glass); } catch (e) { }
      var nm0 = "";
      try { nm0 = g0 ? String(g0.Name) : ""; } catch (e) { }
      if (!g0 || nm0 !== glassName(tid)) m = null;   /* 形状 id 被复用 -> 旧元数据作废 */
    }
    if (m) return m;
    /* 临时目录被清掉 / 换机器：从玻璃图片的 AlternativeText 里恢复 */
    var want = glassName(tid), g = null;
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      var sh = slide.Shapes.Item(i), nm = "";
      try { nm = String(sh.Name); } catch (e) { }
      if (nm === want) { g = sh; break; }
    }
    if (!g) return null;
    var raw = readTag(g, "LG_Data");
    if (!raw) return null;
    try {
      var o = JSON.parse(raw);
      if (o && o.params) { o.__fromTag = true; return o; }
    } catch (e) { }
    return null;
  }

  function writeMeta(slide, tid, m) {
    var all = loadAll();
    all[metaKey(slide, tid)] = m;
    saveAll(all);
  }

  function dropMeta(slide, tid) {
    var all = loadAll();
    delete all[metaKey(slide, tid)];
    saveAll(all);
  }

  /* 尽力写 Tags（对齐原版；WPS 里可能读不回来，配对不依赖它） */

  function tagWrite(shp, name, value) {
    try { shp.Tags.Add(name, value); } catch (e) { }
    /* WPS 的 AddPicture 会把 AlternativeText 设成临时文件名；这里覆盖成我们的元数据，
     * 这样文件换台电脑/清了临时目录也能认出玻璃（Tags 在 WPS 里读不回来）。 */
    try {
      if (name === "LG_Data") shp.AlternativeText = "LG1:" + value;
      else if (!shp.AlternativeText) shp.AlternativeText = "LG1:" + value;
    } catch (e) { }
  }

  function readTag(shp, name) {
    var v = null;
    try { v = shp.Tags(name); } catch (e) { }
    if (!v) {
      try {
        var n = shp.Tags.Count;
        for (var i = 1; i <= n; i++) {
          var t = shp.Tags.Item(i);
          var nm = "";
          try { nm = String(t.Name); } catch (e2) { }
          if (nm === name) { try { v = String(t.Value); } catch (e3) { } }
          if (!v && t && typeof t === "string" && t.indexOf("LG1:") === 0 && name === "LG_Data") v = t;
        }
      } catch (e4) { }
    }
    if (!v && name === "LG_Data") {
      try { var a = shp.AlternativeText; if (a && a.indexOf("LG1:") === 0) v = a.substring(4); } catch (e5) { }
    }
    return v ? v : null;
  }

  /* ---------------- shape helpers ---------------- */

  function findGlass(slide, target) {
    var tid = target.Id;
    var m = readMeta(slide, tid);
    if (m && m.glass) {
      var g = findById(slide, m.glass);
      var nmg = "";
      try { nmg = g ? String(g.Name) : ""; } catch (e) { }
      if (g && nmg === glassName(tid)) return g;
    }
    var want = glassName(tid);
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      var s = slide.Shapes.Item(i);
      var nm = "";
      try { nm = String(s.Name); } catch (e) { }
      if (nm === want) return s;
    }
    /* 原版 deck：玻璃图叫 LiquidGlass，位置 = 目标向左上各让出留边 */
    try {
      var tl = Number(target.Left), tt = Number(target.Top);
      var tw = Number(target.Width), th = Number(target.Height);
      for (var oi = 1; oi <= slide.Shapes.Count; oi++) {
        var os = slide.Shapes.Item(oi), onm = "";
        try { onm = String(os.Name); } catch (e2) { }
        var ol = Number(os.Left), ot = Number(os.Top), ow = Number(os.Width), oh = Number(os.Height);
        if (Math.abs(ol - (tl - 6)) <= 5 && Math.abs(ot - (tt - 6)) <= 5 &&
            Math.abs(ow - (tw + 12)) <= 8 && Math.abs(oh - (th + 12)) <= 8) return os;
      }
    } catch (e3) { }
    return null;
  }

  function countGlass(slide) {
    var n = 0;
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      var nm = "";
      try { nm = String(slide.Shapes.Item(i).Name); } catch (e) { }
      if (isGlassName(nm)) n++;
    }
    return n;
  }

  function unselectAll() {
    try {
      var w = wps.WppApplication().ActiveWindow;
      if (w && w.Selection) w.Selection.Unselect();
    } catch (e) { }
  }

  function selection() {
    var app = wps.WppApplication();
    var win = app.ActiveWindow;
    if (!win) return null;
    var sel = win.Selection;
    if (!sel || sel.Type !== 2 || sel.ShapeRange.Count < 1) return null;
    return { app: app, win: win, slide: win.View.Slide, list: sel.ShapeRange, count: sel.ShapeRange.Count };
  }

  /* 选中的可能是玻璃图片 -> 换算回目标形状 */

  function resolveTarget(slide, shp) {
    var nm = "";
    try { nm = String(shp.Name); } catch (e) { }
    if (isGlassName(nm)) {
      var m = null;
      var tid = parseInt(nm.substring(GLASS_PREFIX.length), 10);
      if (tid) m = readMeta(slide, tid);
      if (!m) {
        var keys = loadAll(), k;
        for (k in keys) {
          if (keys[k] && keys[k].glass === shp.Id) { m = keys[k]; break; }
        }
      }
      if (m && m.tid) {
        var t = findById(slide, m.tid);
        if (t) return t;
      }
      return null;
    }
    return shp;
  }

  /* ---------------- backdrop capture ---------------- */
  /* 藏：所有玻璃 + 目标形状 + Z 序在它上面的一切。截完立刻还原。 */

  function isProductName(nm) {
    nm = String(nm || "");
    return nm.indexOf("液态玻璃动画") === 0 || nm === "液态玻璃页面切换" || nm === "液态玻璃开场";
  }

  /* 截图隐藏规则（照 Connect.cs）：
   * - 目标及以上全藏；
   * - 玻璃只藏“目标那一层及以上”的，下面的玻璃保留（叠放时上层玻璃要把下层折进去）；
   * - 动画/切换产物一律藏；
   * - 没目标（默认卡片）时藏掉非满版形状，得到干净背景。 */

  function captureHide(slide, target) {
    var tIdx = target ? orderIndex(slide, target.Id) : 0;
    var SW = 0, SH = 0;
    try {
      var ps = wps.WppApplication().ActivePresentation.PageSetup;
      SW = Number(ps.SlideWidth); SH = Number(ps.SlideHeight);
    } catch (e) { }
    var stash = [];
    for (var i = 1; i <= slide.Shapes.Count; i++) {
      var s = slide.Shapes.Item(i);
      var nm = "";
      try { nm = String(s.Name); } catch (e) { }
      var hide = false;
      if (isProductName(nm)) hide = true;
      else if (isGlassName(nm)) {
        var gtid = parseInt(String(nm).substring(GLASS_PREFIX.length), 10);
        hide = (tIdx === 0) || (i >= tIdx) || (target && gtid === target.Id);
      }
      else if (tIdx > 0) hide = (i >= tIdx);
      else {
        var w = 0, h = 0;
        try { w = Number(s.Width); h = Number(s.Height); } catch (e) { }
        hide = !(SW > 0 && w >= SW * 0.92 && h >= SH * 0.92);
      }
      if (!hide) continue;
      var v = -1;
      try { v = s.Visible; } catch (e) { }
      stash.push({ shp: s, v: v });
      try { s.Visible = 0; } catch (e) { }
    }
    return stash;
  }

  function captureRestore(stash) {
    for (var i = 0; i < stash.length; i++) {
      try { stash[i].shp.Visible = stash[i].v; } catch (e) { }
    }
  }

  /* ---------------- fill backup / restore (Connect.cs FillState) ---------------- */

  function fillState(shp) {
    var st = { fillV: 1, fillRgb: 0, fillTr: 0, lineV: 1, lineRgb: 0, vis: -1 };
    try { st.fillV = shp.Fill.Visible; } catch (e) { }
    try { st.fillRgb = shp.Fill.ForeColor.RGB; } catch (e) { }
    try { st.fillTr = shp.Fill.Transparency; } catch (e) { }
    try { st.lineV = shp.Line.Visible; } catch (e) { }
    try { st.lineRgb = shp.Line.ForeColor.RGB; } catch (e) { }
    try { st.vis = shp.Visible; } catch (e) { }
    return st;
  }

  function restoreLook(shp, st) {
    if (!shp || !st) return;
    try { shp.Visible = st.vis; } catch (e) { }
    try {
      shp.Fill.Visible = st.fillV;
      if (st.fillV) {
        shp.Fill.ForeColor.RGB = st.fillRgb;
        shp.Fill.Transparency = st.fillTr;
      }
    } catch (e) { }
    try {
      shp.Line.Visible = st.lineV;
      if (st.lineV) shp.Line.ForeColor.RGB = st.lineRgb;
    } catch (e) { }
  }
  /* Connect.cs ApplyTargetLook：有文字 -> 整块隐藏填充；没文字 -> 100% 透明实心（仍可点中） */

  function applyTargetLook(shp) {
    var hasText = false;
    try { hasText = (shp.HasTextFrame !== 0) && (shp.TextFrame.HasText !== 0); } catch (e) { }
    if (hasText) {
      try { shp.Fill.Solid(); shp.Fill.ForeColor.RGB = 0xFFFFFF; shp.Fill.Transparency = 1; } catch (e) { }
      try { shp.Fill.Visible = 0; } catch (e) { }
      try { shp.Line.Visible = 0; } catch (e) { }
      return;
    }
    var ok = false;
    try {
      shp.Fill.Visible = -1;
      shp.Fill.Solid();
      shp.Fill.ForeColor.RGB = 0xFFFFFF;
      shp.Fill.Transparency = 1;
      shp.Line.Visible = 0;
      ok = true;
    } catch (e) { }
    if (!ok) { try { shp.Visible = 0; } catch (e) { } }
  }

  /* ---------------- z-order ---------------- */

  function placeBehind(slide, target, pic) {
    for (var g = 0; g < 300; g++) {
      var tIdx = orderIndex(slide, target.Id);
      var pIdx = orderIndex(slide, pic.Id);
      if (tIdx < 0 || pIdx < 0) return;
      if (pIdx === tIdx - 1) return;

      var above = pIdx > tIdx;
      /* Office 常量：2 = 前移一层，3 = 后移一层；个别 WPS 版本方向相反，按索引变化纠正 */
      var cmd = above ? 3 : 2;
      try { pic.ZOrder(cmd); } catch (e) { return; }
      var after = orderIndex(slide, pic.Id);
      if (after === pIdx) {
        try { pic.ZOrder(above ? 2 : 3); } catch (e) { return; }
        if (orderIndex(slide, pic.Id) === pIdx) return;
      }
    }
  }

  /* ---------------- 精确圆角半径 ----------------
   * WPS 的 Adjustments 是空实现（恒 1），改用 Shape.SaveAsPicture 导轮廓，
   * 在左上角找 45° 点：offset = r(1-1/√2) -> r；再按 轮廓宽/形状宽 换算回 pt。
   */
  var RCACHE = window.LG_RCACHE || (window.LG_RCACHE = {});

  function analyzeRadius(img, wPt, hPt) {
    var iw = img.naturalWidth, ih = img.naturalHeight;
    if (!iw || !ih) return -1;
    /* 大形状先缩到 <=1200px 再量：半径按同一比例换算，结果不变，避免几十 MB 的 ImageData */
    var shrink = Math.min(1, 1200 / Math.max(iw, ih));
    var w = Math.max(2, Math.round(iw * shrink)), h = Math.max(2, Math.round(ih * shrink));
    var c = document.createElement("canvas");
    c.width = w; c.height = h;
    var g = c.getContext("2d");
    g.drawImage(img, 0, 0, w, h);
    var d = g.getImageData(0, 0, w, h).data;
    var TH = 250;
    var minX = w, minY = h, maxX = -1, maxY = -1;
    for (var y = 0; y < h; y++) {
      var row = y * w * 4;
      for (var x = 0; x < w; x++) {
        if (d[row + x * 4 + 3] >= TH) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < 0) return -1;
    var bw = maxX - minX + 1;
    if (bw < 4) return -1;
    var scale = bw / Math.abs(wPt);
    if (!(scale > 0)) return -1;
    var limit = Math.min(maxY - minY, Math.round(bw * 0.5));
    var dy45 = -1, prevDx = null, prevY = -1;
    for (var yy = 0; yy <= limit; yy++) {
      var r2 = (minY + yy) * w * 4, left = -1;
      var maxX2 = Math.min(limit, maxX - minX);
      for (var xx = 0; xx <= maxX2; xx++) {
        if (d[r2 + (minX + xx) * 4 + 3] >= TH) { left = xx; break; }
      }
      if (left < 0) continue;
      var dx = left - yy;
      if (dx <= 0) {
        if (prevDx !== null && prevDx > 0) dy45 = prevY + prevDx / (prevDx - dx);
        else dy45 = yy;
        break;
      }
      prevDx = dx; prevY = yy;
    }
    if (dy45 <= 0) return 0;
    var rPx = dy45 / 0.2928932188;
    var rPt = rPx / scale;
    var lim = Math.min(Math.abs(wPt), Math.abs(hPt)) / 2;
    var out = Math.max(0, Math.min(rPt, lim));
    try {
      if (window.LG_RADIUS_DEBUG) {
        wps.FileSystem.AppendFile("C:\\Windows\\Temp\\lg_radius_dbg.txt",
          "img=" + w + "x" + h + " bbox=" + minX + "," + minY + "," + maxX + "," + maxY +
          " bw=" + bw + " scale=" + scale.toFixed(3) + " dy45=" + dy45 +
          " rPt=" + out.toFixed(2) + " wPt=" + wPt + " hPt=" + hPt + "\n");
      }
    } catch (e) { }
    return out;
  }

  function measureRadius(shp, wPt, hPt, meta, cb) {
    var key = "r" + shp.Id + "@" + Math.round(wPt * 10) + "x" + Math.round(hPt * 10);
    if (RCACHE[key] !== undefined) { cb(RCACHE[key]); return; }
    if (meta && meta.rr >= 0 && meta.rrSrc === "measure" && meta.rect &&
        Math.abs(meta.rect[2] - wPt) < 0.5 && Math.abs(meta.rect[3] - hPt) < 0.5) {
      RCACHE[key] = meta.rr; cb(meta.rr); return;
    }
    var rot = 0;
    try { rot = Math.abs(Number(shp.Rotation) || 0); } catch (e) { }
    if (rot > 0.5) { cb(-1); return; }
    var fillVisible = true;
    try { fillVisible = (shp.Fill.Visible !== 0); } catch (e) { }
    if (!fillVisible) {
      /* 填充已经被藏起来，导不出轮廓：按尺寸比例沿用上次量到的值 */
      if (meta && meta.rr >= 0 && meta.rect) {
        var sOld = Math.min(meta.rect[2], meta.rect[3]);
        var sNew = Math.min(wPt, hPt);
        if (sOld > 0.5 && sNew > 0.5) { cb(meta.rr * sNew / sOld); return; }
      }
      cb(-1); return;
    }
    var path = tmpDir() + "\\lg_shape_" + Date.now() + ".png";
    try { shp.SaveAsPicture(path); } catch (e) { cb(-1); return; }
    var ab = null;
    try { ab = wps.FileSystem.ReadFileAsArrayBuffer(path); } catch (e) { cb(-1); return; }
    function go(buf) {
      var blob = new Blob([buf], { type: "image/png" });
      var img = new Image();
      img.onload = function () {
        var r = -1;
        try { r = analyzeRadius(img, wPt, hPt); } catch (e) { r = -1; }
        try { URL.revokeObjectURL(img.src); } catch (e) { }
        if (r >= 0) RCACHE[key] = r;
        cb(r);
      };
      img.onerror = function () { cb(-1); };
      img.src = URL.createObjectURL(blob);
    }
    if (ab && ab.then) ab.then(go, function () { cb(-1); }); else go(ab);
  }

  /* 重烤本页所有玻璃（背景/图层变了之后手动兜底） */



  function renderGL(card, bgCanvas) {
    var stage = document.createElement("canvas");
    stage.width = Math.max(2, Math.round(card.cw));
    stage.height = Math.max(2, Math.round(card.ch));
    var eng = new LiquidGlass(stage);
    eng.configure(stage.width, stage.height);
    eng.setBackground({ type: "image", el: bgCanvas });
    eng.setCards([card]);
    eng.render(0, { present: false });
    var shot = eng.capture({ alpha: true });
    eng.dispose();
    return shot;
  }

  function renderCPU(card, bgCanvas) {
    var w = bgCanvas.width, h = bgCanvas.height;
    var ctx = bgCanvas.getContext("2d");
    var sharp = ctx.getImageData(0, 0, w, h);
    var blurData = sharp;
    if ((card.blur || 0) > 0.4) {
      var bc = document.createElement("canvas");
      bc.width = w; bc.height = h;
      var bx = bc.getContext("2d");
      bx.filter = "blur(" + card.blur + "px)";
      bx.drawImage(bgCanvas, 0, 0);
      blurData = bx.getImageData(0, 0, w, h);
    }
    var out = LGGlass.render(card, sharp, blurData);
    var res = document.createElement("canvas");
    res.width = w; res.height = h;
    res.getContext("2d").putImageData(out, 0, 0);
    return res;
  }

  /* 面板页只覆盖 13 项滑杆；缺的（grainAngle / grainScale / lightDeg / ior /
   * opacity / edgeBend）从预设表补齐，保证和功能区同一套参数。 */

  function mergePreset(p) {
    if (!p) return p;
    var base = (p.__preset && window.LGCore && LGCore.PRESETS) ? LGCore.PRESETS[p.__preset] : null;
    if (!base) return p;
    var out = {}, k;
    for (k in base) out[k] = base[k];
    for (k in p) {
      if (p[k] === undefined || p[k] === null) continue;
      if (typeof p[k] === "number" && !isFinite(p[k])) continue;
      out[k] = p[k];
    }
    out.tintColor = (p.tintColor || base.tintColor || [1, 1, 1]).slice();
    if (typeof window !== "undefined" && window.LG_EXTRA) {
      for (k in window.LG_EXTRA) {
        if (Object.prototype.hasOwnProperty.call(window.LG_EXTRA, k) && window.LG_EXTRA[k] !== undefined) out[k] = window.LG_EXTRA[k];
      }
    }
    return out;
  }

  /* 把 target 的原生动画复制到玻璃上。
   * WPS 的 PickupAnimation/ApplyAnimation 实际作用在“当前选中对象”上，
   * 所以必须先把玻璃选中；做完再还原用户原来的选区。 */

  function apply(params, cb) {
    if (busy) { cb("上一个还在处理，稍等一下再点。"); return; }
    params = mergePreset(params);
    var ctx = selection();
    var slide = null, pres = null, app = null;
    if (ctx) {
      app = ctx.app; slide = ctx.slide; pres = app.ActivePresentation;
    } else {
      try {
        app = wps.WppApplication();
        pres = app.ActivePresentation;
        slide = app.ActiveWindow.View.Slide;
      } catch (e) { cb("请切到普通视图，并停在要加玻璃的那一页。"); return; }
    }

    var targets = [];
    if (ctx) {
      for (var i = 1; i <= ctx.count; i++) {
        var t = resolveTarget(slide, ctx.list.Item(i));
        if (t) targets.push(t);
      }
    }

    busy = true;
    var t0 = Date.now();
    var idx = 0, lastInfo = null;

    if (!targets.length) {
      var hadGlassSel = false;
      if (ctx) {
        for (var gi = 1; gi <= ctx.count; gi++) {
          var gn = "";
          try { gn = String(ctx.list.Item(gi).Name); } catch (e) { }
          if (isGlassName(gn)) hadGlassSel = true;
        }
      }
      if (hadGlassSel) {
        busy = false;
        cb("选中的是玻璃，但它的元数据丢了（临时目录被清过，或这块玻璃来自别的文件）。请点「刷新背景」或对目标形状重新应用一次。");
        return;
      }
    }

    if (!targets.length) {
      busy = false;
      cb("\u8bf7\u5148\u9009\u4e2d\u8981\u5e94\u7528\u73bb\u7483\u7684\u5f62\u72b6\u3002");
      return;
    }

    function step() {
      if (idx >= targets.length) { busy = false; cb(null, lastInfo); return; }
      var target = targets[idx++];
      try {
        applyOne(slide, pres, target, params, null, function (err, info) {
          if (err) { busy = false; cb(err); return; }
          lastInfo = info;
          lastInfo.total = Date.now() - t0;
          setTimeout(step, 30);
        });
      } catch (eStep) {
        busy = false;
        cb("\u5e94\u7528\u5931\u8d25\uff1a" + eStep);
      }
    }
    step();
  }

  function applyOne(slide, pres, target, params, rect, cb) {
    /* 不适合的目标：组合/图片/表格 —— 强行应用会破坏内容 */
    try {
      var tp = -1;
      try { tp = Number(target.Type); } catch (eTp) { }
      if (tp === 6) {
        cb("这是一个组合：玻璃会把组合里的内容遮住。请先取消组合，再对其中的形状分别应用。");
        return;
      }
      if (tp === 13) {
        cb("这是一张图片：图片本身不透明，玻璃放在它后面看不到效果。请对图片上方的形状使用。");
        return;
      }
      if (tp === 19 || tp === 20) {
        cb("这是一个表格：表格不能透空，玻璃看不到效果。");
        return;
      }
    } catch (eG) { }

    var t0 = Date.now();
    var ps;
    try { ps = LGCore.pixelScale(pres.PageSetup.SlideWidth, pres.PageSetup.SlideHeight); }
    catch (e) { cb("取页面尺寸失败：" + e); return; }
    var k = ps.k, px = ps.pxPerPt;

    var wPt, hPt, lPt, tPt;
    if (target) {
      try {
        wPt = Number(target.Width); hPt = Number(target.Height);
        lPt = Number(target.Left); tPt = Number(target.Top);
      } catch (e) { cb("读形状尺寸失败：" + e); return; }
    } else {
      lPt = rect.left; tPt = rect.top; wPt = rect.width; hPt = rect.height;
    }
    if (!(wPt > 1) || !(hPt > 1)) { cb("形状太小。"); return; }

    var geom = target ? LGCore.readGeometry(target, wPt, hPt) : { radiusPt: -1, shapeCode: 0, ok: false };
    var m = LGCore.marginPx(params, k);

    var x0 = Math.round(lPt * px - m), y0 = Math.round(tPt * px - m);
    var x1 = Math.round((lPt + wPt) * px + m), y1 = Math.round((tPt + hPt) * px + m);
    x0 = Math.max(0, x0); y0 = Math.max(0, y0);
    x1 = Math.min(ps.w, x1); y1 = Math.min(ps.h, y1);
    var cw = x1 - x0, ch = y1 - y0;
    if (cw < 8 || ch < 8) { cb("形状太小或超出页面。"); return; }

    function proceed() {
    var cardW = wPt * px, cardH = hPt * px;
    var cx = (lPt + wPt / 2) * px - x0;
    var cy = (tPt + hPt / 2) * px - y0;
    var rrPt = geom.radiusPt;
    if (rrPt < -1.5) {
      var pm = target ? readMeta(slide, target.Id) : null;
      if (pm && pm.rr >= 0) rrPt = pm.rr; else rrPt = -1;
    }
    var radiusPx = rrPt < 0 ? -1 : rrPt * px;
    var card = LGCore.buildCard(params, k, cx, cy, cardW, cardH, radiusPx, geom.shapeCode);
    card.cw = cw; card.ch = ch;

    var oldPic = target ? findGlass(slide, target) : null;
    var oldMeta = target ? readMeta(slide, target.Id) : null;
    var backup = target ? ((oldMeta && oldMeta.backup) || fillState(target)) : null;

    var tmp = tmpDir();
    var stamp = Date.now() + "_" + (target ? target.Id : "v");
    var bgPath = tmp + "\\lg_bg_" + stamp + ".png";
    var outPath = tmp + "\\lg_pic_" + stamp + ".png";

    var stash = captureHide(slide, target);
    var exported = true;
    try { slide.Export(bgPath, "PNG", ps.w, ps.h); }
    catch (e) { exported = false; }
    captureRestore(stash);
    if (!exported) { cb("导出当前页失败。"); return; }

    var ab = null;
    try { ab = wps.FileSystem.ReadFileAsArrayBuffer(bgPath); }
    catch (e) { cb("读导出图失败：" + e); return; }
    if (ab && ab.then) ab.then(go); else go(ab);

    function go(buf) {
      var blob = new Blob([buf], { type: "image/png" });
      var img = new Image();
      img.onload = function () { try { draw(img); } catch (e) { cb("渲染失败：" + ((e && e.message) || e)); } };
      img.onerror = function () { cb("背景图解码失败。"); };
      img.src = URL.createObjectURL(blob);
    }

    function draw(img) {
      var crop = document.createElement("canvas");
      crop.width = cw; crop.height = ch;
      crop.getContext("2d").drawImage(img, -x0, -y0);
      try { URL.revokeObjectURL(img.src); } catch (e) { }

      var shot = null, usedGL = false;
      if (window.LiquidGlass) {
        try { shot = renderGL(card, crop); usedGL = true; window.LG_LAST_RENDER = "gl"; }
        catch (e) { window.LG_LAST_RENDER = "gl-fail:" + ((e && e.message) || e); shot = null; }
      }
      if (!shot) {
        shot = renderCPU(card, crop);
        if (!window.LiquidGlass) window.LG_LAST_RENDER = "cpu";
      }

      if (looksBlank(shot)) { cb("渲染结果异常（空白/纯白），已保留旧玻璃。"); return; }
      var b64 = shot.toDataURL("image/png").split(",")[1];
      try { wps.FileSystem.writeAsBinaryString(outPath, atob(b64)); }
      catch (e) { cb("写图片失败：" + e); return; }

      var pic = null;
      try {
        pic = slide.Shapes.AddPicture(outPath, 0, -1,
          x0 / px, y0 / px, cw / px, ch / px);
      } catch (e) { cb("插入玻璃图片失败：" + ((e && e.message) || e)); return; }
      if (!pic) { cb("插入玻璃图片返回空。"); return; }
      try { pic.LockAspectRatio = 0; } catch (e) { }
      try { if (target) pic.Name = glassName(target.Id); else pic.Name = "液态玻璃"; } catch (e) { }
      try { pic.Line.Visible = 0; } catch (e) { }

      if (oldPic) { try { oldPic.Delete(); } catch (e) { } }
      if (target) {
        placeBehind(slide, target, pic);
        if (!oldMeta) applyTargetLook(target);   /* 原版只在首次应用时清目标填充 */
        /* 把目标形状的原生动画复制到玻璃上：玻璃跟着形状一起飞入/放大/退出，
         * 时序与触发方式完全一致（折射图在运动中保持烘焙状态）。 */
      }

      if (target) {
        var info = {
          v: 4, preset: params.__preset || "", params: params, backup: backup,
          glass: pic.Id, tid: target.Id, sid: slideKey(slide),
          rect: [lPt, tPt, wPt, hPt],
          mg: m / px,
          pad: [(lPt - x0 / px), (tPt - y0 / px), ((x0 + cw) / px - (lPt + wPt)), ((y0 + ch) / px - (tPt + hPt))],
          rr: geom.radiusPt, rrSrc: geom.radiusPt < -1.5 ? "" : (geom.__measured ? "measure" : "geom"),
          sh: geom.shapeCode, png: outPath, renderer: usedGL ? "gl" : "cpu",
          originId: (oldMeta && oldMeta.originId) ? oldMeta.originId
            : ("o" + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36))
        };
        /* 保留已录动画的关联：换图不丢视频，并让新图保持隐藏（原版同行为） */
        if (oldMeta && oldMeta.media) {
          var still = null;
          try { still = findById(slide, oldMeta.media); } catch (e) { }
          if (still) {
            info.media = oldMeta.media;
            info.mediaPath = oldMeta.mediaPath;
            info.anim = oldMeta.anim;
            try { pic.Visible = 0; } catch (e) { }
          }
        }
        writeMeta(slide, target.Id, info);
        try { target.Tags.Add("LG_Applied", "1"); } catch (e) { }
        try { target.Tags.Add("LG_OwnerKey", slideKey(slide) + ":" + target.Id); } catch (e) { }
        try { target.Tags.Add("LG_Params", JSON.stringify(params)); } catch (e) { }
        tagWrite(pic, "LG_Data", JSON.stringify(info));
        try { unselectAll(); } catch (e) { }
      }

      cb(null, {
        w: cw, h: ch, ms: Date.now() - t0, created: true,
        glassId: pic.Id, glassCount: countGlass(slide),
        renderer: usedGL ? "gl" : "cpu", png: outPath, preset: params.__preset || ""
      });
    }
    }

    if (target && geom.shapeCode === 4 && geom.radiusPt < -1.5) {
      measureRadius(target, wPt, hPt, readMeta(slide, target.Id), function (rr) {
        if (rr >= 0) { geom.radiusPt = rr; geom.__measured = true; }
        proceed();
      });
    } else {
      proceed();
    }
  }

  /* 复制粘贴兜底：孤儿玻璃（名字解析出的目标已有别的玻璃 / 没有元数据）且正上方
   * 刚好有一个同尺寸、还没玻璃的形状 -> 重新按那个形状贴一块，然后删掉孤儿。
   * 只在几何完全对得上时才动手，避免误伤用户内容。 */


  function removeGlass(slide, shp) {
    if (!slide || !shp) return false;
    var target = resolveTarget(slide, shp);
    if (!target) target = shp;
    var meta = readMeta(slide, target.Id);
    var pic = findGlass(slide, target);

    /* 录过动画的：连视频一起删掉 */
    if (meta && meta.media) {
      var md = findById(slide, meta.media);
      if (md) { try { md.Delete(); } catch (e) { } }
    }

    if (meta && meta.backup) restoreLook(target, meta.backup);
    else { try { target.Fill.Visible = -1; } catch (e) { } }

    if (pic) { try { pic.Delete(); } catch (e) { } }
    dropMeta(slide, target.Id);
    try { unselectAll(); } catch (e) { }
    return !!meta;
  }

  /* ---------------- 从 pptx 读取动画方向/路径 ----------------
   * WPS 的 JSAPI 读不到方向、路径、曲线；这里用 （纯 JS 的 ZIP+inflate+timing 解析）
   * 直接读当前 pptx 里的 <p:timing>，只用来补“语义”（方向/路径/类别），
   * 触发/时长/延迟仍以 WPS API 为准（更可信）。
   */
  function looksBlank(cv) {
    try {
      var t = document.createElement("canvas");
      t.width = 32; t.height = 32;
      var g = t.getContext("2d");
      g.drawImage(cv, 0, 0, 32, 32);
      var d = g.getImageData(0, 0, 32, 32).data;
      var n = 32 * 32, aSum = 0, lSum = 0, l2 = 0;
      for (var i = 0; i < n; i++) {
        var o = i * 4;
        aSum += d[o + 3];
        var lum = (d[o] * 0.2126 + d[o + 1] * 0.7152 + d[o + 2] * 0.0722);
        lSum += lum; l2 += lum * lum;
      }
      var aMean = aSum / n, mean = lSum / n;
      var sd = Math.sqrt(Math.max(0, l2 / n - mean * mean));
      if (aMean < 2) return true;
      if (sd < 2.5 && mean > 235) return true;
      return false;
    } catch (e) { return false; }
  }

  /* 默认卡片：放到“满版背景之上、其余内容之下”（照原版 SendBehindText） */


  return {
    apply: apply,
    removeGlass: removeGlass,
    findGlass: findGlass,
    readMeta: readMeta,
    resolveTarget: resolveTarget
  };
})();

/* 加载原版 GL 渲染器（仅可见页面有 WebGL2；失败则回落到 CPU 实现） */
(function () {
  try {
    if (typeof document === "undefined" || !document.head) return;
    if (document.getElementById("lgEngineScript")) return;
    var sc = document.createElement("script");
    sc.id = "lgEngineScript";
    sc.src = lgAppBase() + "engine.js?v=" + Date.now();
    sc.onload = function () { window.LG_ENGINE_READY = !!window.LiquidGlass; };
    sc.onerror = function () { window.LG_ENGINE_READY = false; };
    document.head.appendChild(sc);
  } catch (e) { }
})();

/* ---------- panel page: make "\u5173\u95ed\u9762\u677f" actually close the task pane ---------- */
(function () {
  try {
    var isPanel = false;
    try { isPanel = !!document.getElementById("sections"); } catch (e) { }
    if (!isPanel) return;
    setTimeout(function () {
      var b = document.getElementById("close");
      if (!b) return;
      b.onclick = function () {
        try { wps.FileSystem.WriteFile("C:\\Windows\\Temp\\lg_pane_close.flag", "1"); } catch (e) { }
        var st = document.getElementById("status");
        if (st) st.textContent = "\u5df2\u5173\u95ed";
      };
    }, 600);
  } catch (e) { }
})();
