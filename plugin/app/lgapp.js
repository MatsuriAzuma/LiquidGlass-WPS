/* Liquid Glass for WPS Presentation — ribbon side (lean: only renders a shape as glass). */
var PRESETS = {
  "标准玻璃": { r: 36, corner: 4,   bezel: 22, thickness: 54, ior: 1.52, blur: 0,  edgeBend: .82, dispersion: .22, tint: .04, spec: 1.25, shadow: .36, shadowY: 12, inner: .10, grain: 0,   opacity: 1, tintColor: [1, 1, 1],       edgeAngle: 1.25, refract: .95, mag: .025, dispDepth: .18, glowWidth: 3.4, lightDeg: -55 },
  "磨砂玻璃": { r: 28, corner: 4,   bezel: 16, thickness: 28, ior: 1.38, blur: 34, edgeBend: .45, dispersion: .08, tint: .20, spec: .75,  shadow: .34, shadowY: 10, inner: .25, grain: .32, opacity: 1, tintColor: [1, 1, 1],       edgeAngle: 1.40, refract: .38, mag: .008, dispDepth: .15, glowWidth: 3.6, lightDeg: -55 },
  "水晶高透": { r: 40, corner: 5,   bezel: 38, thickness: 88, ior: 1.68, blur: 0,  edgeBend: 1.15, dispersion: .95, tint: 0,  spec: 1.55, shadow: .44, shadowY: 16, inner: .12, grain: 0,   opacity: 1, tintColor: [1, 1, 1],       edgeAngle: 1.05, refract: 1.35, mag: .055, dispDepth: .52, glowWidth: 2.4, lightDeg: -55 },
  "烟熏深色": { r: 34, corner: 4,   bezel: 22, thickness: 52, ior: 1.50, blur: 12, edgeBend: .78, dispersion: .20, tint: .46, spec: 1.15, shadow: .52, shadowY: 14, inner: .28, grain: .08, opacity: 1, tintColor: [.07, .09, .14],  edgeAngle: 1.25, refract: .85, mag: .020, dispDepth: .20, glowWidth: 3.2, lightDeg: -55 },
  "胶囊按钮": { r: 999, corner: 2,  bezel: 16, thickness: 42, ior: 1.50, blur: 2,  edgeBend: .75, dispersion: .18, tint: .08, spec: 1.35, shadow: .32, shadowY: 8,  inner: .10, grain: 0,   opacity: 1, tintColor: [1, 1, 1],       edgeAngle: 1.30, refract: .82, mag: .020, dispDepth: .16, glowWidth: 3.0, lightDeg: -55 },
  "白雾面板": { r: 30, corner: 4,   bezel: 14, thickness: 22, ior: 1.32, blur: 28, edgeBend: .35, dispersion: 0,   tint: .52, spec: .65,  shadow: .26, shadowY: 10, inner: .15, grain: .14, opacity: 1, tintColor: [1, 1, 1],       edgeAngle: 1.50, refract: .25, mag: 0,    dispDepth: .10, glowWidth: 3.8, lightDeg: -55 },
  "冰晶":     { r: 42, corner: 5.5, bezel: 32, thickness: 72, ior: 1.60, blur: 2,  edgeBend: 1.00, dispersion: .82, tint: .24, spec: 1.50, shadow: .42, shadowY: 14, inner: .16, grain: .22, opacity: 1, tintColor: [.48, .82, 1],    edgeAngle: 1.10, refract: 1.15, mag: .040, dispDepth: .48, glowWidth: 2.5, lightDeg: -55, grainScale: 2.2 },
  "液态金属": { r: 32, corner: 4.5, bezel: 34, thickness: 78, ior: 1.65, blur: 0,  edgeBend: 1.15, dispersion: .12, tint: .54, spec: 1.95, shadow: .52, shadowY: 16, inner: .38, grain: .04, opacity: 1, tintColor: [.70, .75, .82],  edgeAngle: 1.00, refract: 1.40, mag: .075, dispDepth: .15, glowWidth: 2.1, lightDeg: -55 },
  "玻璃砖":   { r: 24, corner: 3.4, bezel: 52, thickness: 104, ior: 1.58, blur: 14, edgeBend: 1.15, dispersion: .35, tint: .12, spec: 1.05, shadow: .56, shadowY: 18, inner: .68, grain: .52, opacity: 1, tintColor: [.86, .96, .94], edgeAngle: .88,  refract: 1.18, mag: .030, dispDepth: .35, glowWidth: 2.6, lightDeg: -55, grainAngle: 90, grainScale: 2.8 }
};

var PRESET_ORDER = ["标准玻璃", "磨砂玻璃", "水晶高透", "烟熏深色", "胶囊按钮",
                    "白雾面板", "冰晶", "液态金属", "玻璃砖"];

var LGState = { ready: true, error: "", preset: "标准玻璃" };

function lgPreset() { return PRESETS[LGState.preset] || PRESETS["标准玻璃"]; }

function cloneParams(p) {
  var o = {};
  for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) o[k] = p[k];
  o.tintColor = (p.tintColor || [1, 1, 1]).slice();
  return o;
}

function doApply(prm, silent) {
  try {
    var p = cloneParams(prm);
    p.__preset = LGState.preset;
    LGPipeline.apply(p, function (err, info) {
      if (err) { alert(err); return; }
      if (!silent) {
        alert("完成：" + LGState.preset + "  " + info.w + "×" + info.h +
              "  " + info.ms + " ms  [" + info.renderer + "]");
      }
    });
  } catch (e) {
    alert("出错：" + ((e && e.message) || e));
  }
}

function OnApply() { doApply(lgPreset()); }

function OnRefresh() {
  try {
    var app = wps.WppApplication();
    var slide = app.ActiveWindow.View.Slide;
    var sel = app.ActiveWindow.Selection;
    if (sel && sel.Type === 2 && sel.ShapeRange.Count > 0) {
      var t = LGPipeline.resolveTarget(slide, sel.ShapeRange.Item(1));
      if (t) {
        var meta = LGPipeline.readMeta(slide, t.Id);
        if (meta && meta.params) {
          var p = cloneParams(meta.params);
          p.__preset = meta.preset || LGState.preset;
          LGState.preset = p.__preset;
          doApply(p);
          return;
        }
      }
    }
  } catch (e) { }
  doApply(lgPreset());
}

function OnPreset(control) {
  var id = "";
  if (typeof control === "string") id = control;
  else { try { id = String(control.id || control.Id || ""); } catch (e) { } }
  var m = /^lg_mat_(\d+)$/.exec(id);
  if (!m) { alert("未知预设控件：" + id); return; }
  var name = PRESET_ORDER[parseInt(m[1], 10)];
  if (!PRESETS[name]) { alert("未知预设：" + name); return; }
  LGState.preset = name;
  doApply(lgPreset());
}

function OnRemove() {
  var app = wps.WppApplication();
  var win = app.ActiveWindow;
  var slide = win.View.Slide;
  var sel = win.Selection;
  if (!sel || sel.Type !== 2 || sel.ShapeRange.Count < 1) { alert("先选中要移除的玻璃或目标形状。"); return; }
  var shp = sel.ShapeRange.Item(1);
  var target = LGPipeline.resolveTarget(slide, shp);
  var meta = target ? LGPipeline.readMeta(slide, target.Id) : null;
  var pic = target ? LGPipeline.findGlass(slide, target) : null;
  if (!meta && !pic) { alert("这不是液态玻璃。"); return; }
  var ok = LGPipeline.removeGlass(slide, shp);
  alert(ok ? "已移除玻璃并还原原填充。" : "已删除玻璃，但原填充信息缺失，请用 Ctrl+Z 撤销。");
}

var LG_PANE = null;
var LG_PANE_WATCH = false;
function lgPaneWatch() {
  if (LG_PANE_WATCH) return;
  LG_PANE_WATCH = true;
  setInterval(function () {
    try {
      if (!wps.FileSystem.Exists("C:\\Windows\\Temp\\lg_pane_close.flag")) return;
      wps.FileSystem.Remove("C:\\Windows\\Temp\\lg_pane_close.flag");
      if (LG_PANE) {
        try { LG_PANE.Visible = false; } catch (e) { LG_PANE = null; }
      }
    } catch (e) { }
  }, 700);
}

function OnPanel() {
  var base = location.href.substring(0, location.href.lastIndexOf("/") + 1);
  var url = base + "panel.html";
  lgPaneWatch();
  if (LG_PANE) {
    try { LG_PANE.Width = 300; } catch (eW) { }
    try { LG_PANE.Visible = true; return; } catch (e) { LG_PANE = null; }
  }
  try {
    var pane = wps.CreateTaskPane(url, "\u8bbe\u7f6e\u6db2\u6001\u73bb\u7483");
    if (!pane) { alert("\u4efb\u52a1\u7a97\u683c\u6253\u4e0d\u5f00\uff0c\u8bd5\u8bd5\u91cd\u542f WPS\u3002"); return; }
    LG_PANE = pane;
    try { pane.Width = 300; } catch (eW2) { }
    try { pane.Visible = true; } catch (e2) { }
  } catch (e) {
    alert("\u4efb\u52a1\u7a97\u683c\u6253\u4e0d\u5f00\uff1a" + e + "\n\u5730\u5740\uff1a" + url);
  }
}

function OnPing() {
  var v = [];
  v.push("glass: " + (window.LGGlass ? "ok" : "missing"));
  v.push("core: " + (window.LGCore ? "ok" : "missing"));
  v.push("pipeline: " + (window.LGPipeline ? "ok" : "missing"));
  v.push("preset: " + LGState.preset);
  try { v.push("base: " + location.href); } catch (e) { }
  try { v.push("wps: " + wps.WppApplication().Version); } catch (e) { }
  v.push("算法/预设来源：crispyDanJuan/Liquid-Glass (MIT)");
  alert("LG 自检\n\n" + v.join("\n"));
}


/* ---------------- automated self-test hook ----------------
 * If C:\Windows\Temp\lg_selftest.flag exists, run a scripted pass on WPS start
 * and write the results to C:\Windows\Temp\lg_selftest.json.
 */
var LG_SELFTEST_FLAG = "C:\\Windows\\Temp\\lg_selftest.flag";
var LG_SELFTEST_OUT = "C:\\Windows\\Temp\\lg_selftest.json";


/* ---------------- ribbon icons (base64 PNG, 64x64) ---------------- */
var LG_ICONS = {
  "LGApply": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABz0lEQVR4nO2aPU7DMBSAX6KElSUMcIAeAjaOUZYUVeIAb6EnYPIBkCrapT0GGxyiB4ChWVibIchIRlaAKo5j+5m8T6r6MzT5vrrpzwsAwzAMwzAMw0RF0zRv8mL7PCmMnBRGTgIRcWzJJ0ly0ec5M5sdKjeHPfilJrECSv/iP1hN868Ys22d64+vb07OnAYoW/Ivzx8FBGC3LN7l9WRenV9dn1Z9IyR95UOJH0MP0TVCZit/dxu+w+NT9b1fMsJqmguAw75LhNR0Y9Tk2/thujLTvgc9KvISvITFblks+hysU5MNqbpU5KW4vKj7KsJkXj14+R4QCl3algxGKh7dbwF0IB/FCnAlTj4AOhYnGwA9iZMLgJbi4hU6f/SRCoCBxIMHwMDiwQIgEXHvAXCAg9vQ8l4CUBV3HgCJizsNgMTe594CYETigwbACMUHCYARi1sFwH8gHuSLkCAk7jWAICjuJYAgLO78LzERgbxxgC5/O0vxUPJqQtSeFVoHWP8yYmpHCCmuy+t0GY1lphuSq0DJy2sKQxJd3uTVN54ON01zr26bTF8oT4cT0wCzbY36YxTG5N7OD6B0hshfOD9DhGoIU3GGYRiGYRiGYRgYM59Uv8R/1UmMtgAAAABJRU5ErkJggg==",
  "LGRemove": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABi0lEQVR4nO2ay20CMRRFbYsCSE+MkhogUQqAZcrIkhSA+NSQaOiJ6cCRoyHyBsZ/v2fu2bCBwefIb5DwCAEAAAAAAHhyWSx0zOeVaEBea718uACXUX7e96uYCEo0IG8Yuu4YMg5KNCJvXp/OZ+l7PRmzmO3+O+oG5Mtq9ylSyhskB/Ep+eP7x//7Nm8vMmuArSW/fn2O2kGuDF13c9vP+/5vDV+HHx0SQYbIlxJ3lbe5hnCNoFqSt9fnOqZKECVEPgTJ7W5v3/BcmBoFJYiRUt6Fmc+bc8//1LZfe1zL/lVgsQOGQjNPMsBQSZ5EgJry1QPUlq8agIJ8tQBU5KsEoCRfPAA1+aIBKMoXC0BVvkgAyvLZA1CXzxqAg3y2AFzkswTgJJ88ADf5pAE4yicLwFU+SQDO8tEBuMtHBWhBPjhAK/IG58VeD0fu/W9PRd7nfHDme/FRcklVPtsIbMaaY90TVXnf02Hp+wX2OaEZByryRZ4PqPmEiCvZnxChGsJXHAAAAAAAAADEI/MLosxueNjfF+sAAAAASUVORK5CYII=",
  "LGPanel": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABVUlEQVR4nO3YwXHCMBAF0L87XJKW5ALSRDpIC3CAFuggB1pIAVBHukiOcPU4DDax1tr1/nc09gySZcv/A0RERERJCZwq+5/r8Nhl9yqrn4ByZ+CWE6EINvhnzgu1AspgUOfty59zusNv9ZWgcOje4B8dDz8BpXf3xwbZ/73Go7CZeuLx86vaczd0+v7/tY/+18f7m4RYAS0pklMkJ3Bi6ouwvxWudhvsBvv92PFVrIBnt7Van8MKR6YOqmYWECRPg+lJ9jso0fO8q5dgaZDn55Loed7lNnheMM+7mIDSMM+76ANORnl+LvYB0T6FW1AkJ9HzvMsV0C2Y5+eS6Hne1Qq4NMjzc0n2NJieRJuB2itLEIRVz6AIwLJnEDhn3TMoArHoGRSOLdEzbDzkdquegX1A9EdgCYrkBM5Z9wyKQCx6BkEAlj2DIgDLnkEQDHsGIiIiQiU30sm1k8H4YeQAAAAASUVORK5CYII=",
  "LGMat": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAYAAACqaXHeAAABP0lEQVR4nO3ZsU3EQBQE0PEInaACCqAIEKIOCK8JUiJSmiCEOhCCIiiACkBOjCY7nYzlXa8PpJmXnc7/r+ffRX+BiIiIiPDU1RQNw/BWfWDXXfx1/11HpQfo5a7uv85L63brp15S35+9blfrv4+HDC+q/+0XXhpeVF/yD+Ihw08NoUX4miEQ5ghzhDnCHGGOMEeYI8wR5ghzhDnCHGGOMMe5D2rJ8HJ38t7iUPXZX1ro88flY5P+6jN3KcKSxi2GMBa+5RBKwov9TjDCXFdTZH8v0N+ernov8HT9/X/vBfoF4UX1U/cCS8KL6le7F+gXhp8aQovwNUMgzBHmCHOEOcIcYY4wR5gjzBHmCHOEOcIcYY5zH9SSYfPw2WRvrz5j9wI3z8dN+qvPavcCm4VDGAvfcggl4cV+JxgREREBVz8v/ca/RWG3EAAAAABJRU5ErkJggg=="
};

function OnGetImage(control) {
  try {
    var id = "";
    if (typeof control === "string") id = control;
    else id = String(control.Id || control.id || "");
    if (LG_ICONS[id]) return LG_ICONS[id];
    if (id.indexOf("lg_mat_") === 0) return LG_ICONS.LGMat;
  } catch (e) { }
  return "";
}

/* ---------------- self-test (inert unless lg_selftest.flag exists) ---------------- */
(function () {
  try {
    if (typeof wps === "undefined") return;
    if (!wps.FileSystem.Exists("C:\\Windows\\Temp\\lg_selftest.flag")) return;

    function out(o) {
      try { wps.FileSystem.WriteFile("C:\\Windows\\Temp\\lg_selftest.json", JSON.stringify(o)); } catch (e) { }
      try { wps.FileSystem.Remove("C:\\Windows\\Temp\\lg_selftest.flag"); } catch (e) { }
    }
    function glassCount(sl) {
      var n = 0;
      for (var i = 1; i <= sl.Shapes.Count; i++) {
        var nm = "";
        try { nm = String(sl.Shapes.Item(i).Name); } catch (e) { }
        if (nm.indexOf("\u6db2\u6001\u73bb\u7483") === 0) n++;
      }
      return n;
    }

    var tries = 0;
    var iv = setInterval(function () {
      var sl = null;
      try { sl = wps.WppApplication().ActiveWindow.View.Slide; } catch (e) { }
      if (!sl) { if (++tries > 80) { clearInterval(iv); out({ steps: [{ step: "fatal", res: { err: "no slide" } }] }); } return; }
      clearInterval(iv);

      var res = { steps: [] };
      function push(step, data) { res.steps.push({ step: step, res: data }); }

      var SW = 960, SH = 540;
      try { var ps = wps.WppApplication().ActivePresentation.PageSetup; SW = Number(ps.SlideWidth); SH = Number(ps.SlideHeight); } catch (e) { }
      var target = null, bestArea = -1;
      for (var i = 1; i <= sl.Shapes.Count; i++) {
        var sh = sl.Shapes.Item(i), nm = "";
        try { nm = String(sh.Name); } catch (e) { }
        if (nm.indexOf("\u6db2\u6001\u73bb\u7483") === 0) continue;
        var tp = -1, w = 0, h = 0;
        try { tp = Number(sh.Type); w = Number(sh.Width); h = Number(sh.Height); } catch (e) { }
        if (tp === 13 || tp === 6 || tp === 19) continue;
        if (SW > 0 && w >= SW * 0.92 && h >= SH * 0.92) continue;   /* 全屏背景不适合当测试目标 */
        if (w * h > bestArea) { bestArea = w * h; target = sh; }
      }
      if (!target) { push("fatal", { err: "no usable shape" }); out(res); return; }

      var base = PRESETS[PRESET_ORDER[0]], prm = {}, k;
      for (k in base) prm[k] = base[k];
      prm.tintColor = (base.tintColor || [1, 1, 1]).slice();
      prm.__preset = PRESET_ORDER[0];

      try { target.Select(); } catch (e) { }
      var t0 = Date.now();
      LGPipeline.apply(prm, function (err, info) {
        push("apply", { err: err || "", ms: Date.now() - t0, w: info ? info.w : 0, h: info ? info.h : 0 });
        var tg = LGPipeline.resolveTarget(sl, target);
        var g = tg ? LGPipeline.findGlass(sl, tg) : null;
        var m = tg ? LGPipeline.readMeta(sl, tg.Id) : null;
        push("verify", {
          glass: !!g, meta: !!m, bezel: m && m.params ? m.params.bezel : null,
          fillHidden: tg ? (function () { try { return Number(tg.Fill.Visible) === 0; } catch (e) { return "err"; } })() : null,
          count: glassCount(sl)
        });
        var ok = LGPipeline.removeGlass(sl, target);
        push("remove", { ok: !!ok, count: glassCount(sl) });
        push("verify2", { count: glassCount(sl) });
        out(res);
      });
    }, 500);
  } catch (e) { }
})();
