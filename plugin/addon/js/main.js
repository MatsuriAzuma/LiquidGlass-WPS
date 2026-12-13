/* Bootstrap for the WPS add-in page.
 * The installer replaces the placeholder below with file:///<roaming>/LiquidGlass/app/.
 * If it was not replaced, the path is derived from this page's own location. */
(function () {
  function appBase() {
    var baked = "__LG_APP__";
    if (baked.indexOf("LG_APP") < 0 && baked.indexOf("file:") === 0) return baked;
    try {
      var m = /^(file:\/\/\/.*?)\/kingsoft\/wps\/jsaddons\//i.exec(String(location.href));
      if (m) return m[1] + "/LiquidGlass/app/";
    } catch (e) { }
    return null;
  }

  var base = appBase();
  if (!base) {
    try { alert("LiquidGlass: 无法定位程序目录，请重新运行安装脚本。"); } catch (e) { }
    return;
  }

  var files = [base + "glass.js", base + "pipeline.js", base + "lgapp.js"];
  var left = files.length;
  files.forEach(function (src) {
    var s = document.createElement("script");
    s.src = src;
    s.onload = function () {
      if (--left === 0) {
        try { if (window.LGApp && window.LGApp.boot) window.LGApp.boot(); } catch (e) { }
      }
    };
    s.onerror = function () {
      try { alert("LiquidGlass: 加载失败\n" + src); } catch (e) { }
    };
    (document.head || document.documentElement).appendChild(s);
  });
})();

function _lg(fn, arg) {
  try {
    if (window.LGApp && window.LGApp[fn]) return window.LGApp[fn](arg);
  } catch (e) { alert("LiquidGlass: " + e); return; }
  alert("渲染模块还没加载完，稍等一下再点。");
}
function OnAddInLoad(ribbonUI) { return true; }
function OnApply() { return _lg("apply"); }
function OnRemove() { return _lg("remove"); }
function OnPanel() { return _lg("panel"); }
function OnPreset(c) { return _lg("preset", c); }
