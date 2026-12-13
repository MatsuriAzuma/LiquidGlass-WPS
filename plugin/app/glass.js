/* Liquid Glass for WPS — shared core (geometry / params) + CPU renderer.
 *
 * Mirrors, value for value:
 *   Connect.cs : PixelScale / MarginPx / ReadGeometry / BuildCardDict / LightVector
 *   studio/engine.js : FRAG_GLASS + FRAG_MASK + FRAG_COMPOSE
 *
 * Loaded by both the ribbon page (no WebGL -> CPU) and the task pane (WebGL2).
 * ES5 only: both pages run in the same WPS CEF (Chrome 104).
 */
var LGCore = (function () {
  "use strict";

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* Connect.cs PixelScale: 最长边 2880px，像素预算 830 万。 */
  function pixelScale(swPt, shPt) {
    var maxSide = 2880.0;
    var pxPerPt = maxSide / Math.max(swPt, shPt);
    var pxW = Math.round(swPt * pxPerPt);
    var pxH = Math.round(shPt * pxPerPt);
    var budget = 8300000.0, area = pxW * pxH;
    if (area > budget) {
      var f = Math.sqrt(budget / area);
      pxPerPt *= f;
      pxW = Math.round(swPt * pxPerPt);
      pxH = Math.round(shPt * pxPerPt);
    }
    return { pxPerPt: pxPerPt, w: pxW, h: pxH, k: pxPerPt / 2.0 };
  }

  /* Connect.cs MarginPx: 只给投影留一小圈（约 7pt），不随 blur/bezel 放大。 */
  function marginPx(p, k) {
    var v = 6.0 + Math.min(Math.abs(p.shadowY || 0) * 0.5, 18.0);
    return Math.max(3.0, v * k);
  }

  function lightVector(deg) {
    var a = (deg === undefined || deg === null ? -55 : deg) * Math.PI / 180.0;
    return [Math.cos(a), Math.sin(a)];
  }

  /* Connect.cs ReadGeometry. shapeCode: 0 超椭圆(直角) 1 椭圆 2 三角 3 胶囊 4 圆角矩形 */
  function readGeometry(shp, wPt, hPt) {
    var radiusPt = -1, shapeCode = 0, shortSide = Math.min(wPt, hPt);

    /* 文本框 / 图片 / 组合：原版读不到几何 -> 用材质默认圆角 */
    var ty = -1;
    try { ty = shp.Type; } catch (e) { }
    if (ty === 17 || ty === 13 || ty === 6) return { radiusPt: -1, shapeCode: 0, ok: false };

    var t = null;
    try { t = shp.AutoShapeType; } catch (e) { return { radiusPt: -1, shapeCode: 0, ok: false }; }
    if (t === null || t === undefined || t === -2 || t === -1) {
      return { radiusPt: -1, shapeCode: 0, ok: false };
    }
    if (t === 9) { shapeCode = 1; radiusPt = shortSide / 2; }
    else if (t === 7) { shapeCode = 2; radiusPt = 0; }
    else if (t === 69) { shapeCode = 3; radiusPt = -1; }
    else if (t === 5) {
      var adj = -1;
      try { adj = Number(shp.Adjustments.Item(1)); }
      catch (e) {
        try { adj = Number(shp.Adjustments(1)); } catch (e2) { adj = -1; }
      }
      /* WPS 的 Adjustments 是空实现（恒返回 1）。拿不到就标记 -2（未知），
       * 由 pipeline 用 SaveAsPicture 量真实轮廓；量不到再退回 0.12×短边。 */
      if (!(adj >= 0) || adj > 0.55) {
        radiusPt = -2;
      } else {
        radiusPt = clamp(adj * shortSide, 0, shortSide / 2);
      }
      shapeCode = 4;
    } else if (t === 1) { radiusPt = 0; }
    return { radiusPt: radiusPt, shapeCode: shapeCode, ok: true };
  }

  /* Connect.cs BuildCardDict —— card 字典同时也是 engine.js 的输入。 */
  function buildCard(p, k, cx, cy, cardW, cardH, radiusPx, shapeCode) {
    var rr = radiusPx < 0 ? (p.r === undefined ? 36 : p.r) * k : radiusPx;
    var lim = Math.min(cardW, cardH) / 2;
    if (shapeCode === 1 || shapeCode === 3) rr = lim;
    var engineShape = shapeCode === 1 ? 1 : (shapeCode === 2 ? 2 : 0);

    /* iOS 连续平滑圆角：半径 ×1.28，接近胶囊时平滑回到正圆 n=2 */
    var cornerExp = p.corner === undefined ? 4 : p.corner;
    if (shapeCode === 4) {
      if (rr <= 0.5 || lim <= 1.0) {
        cornerExp = 2.0;
      } else {
        var ratio = rr / lim;
        var targetExp = cornerExp > 2.1 ? cornerExp : 4.0;
        if (ratio >= 0.96) {
          cornerExp = 2.0;
        } else if (ratio > 0.78) {
          var t = (ratio - 0.78) / (0.96 - 0.78);
          cornerExp = targetExp + (2.0 - targetExp) * t;
          var rBoost = 1.28 + (1.0 - 1.28) * t;
          rr = Math.min(lim, rr * rBoost);
        } else {
          cornerExp = targetExp;
          rr = Math.min(lim * 0.94, rr * 1.28);
        }
      }
    }

    return {
      x: cx, y: cy, w: cardW, h: cardH,
      r: Math.max(0, Math.min(rr, lim)),
      shape: engineShape,
      corner: cornerExp,
      bezel: (p.bezel || 0) * k,
      thickness: (p.thickness || 0) * k,
      ior: p.ior,
      blur: (p.blur || 0) * k,
      edgeBend: p.edgeBend,
      edgeAngle: p.edgeAngle,
      refract: p.refract,
      mag: p.mag,
      dispersion: p.dispersion,
      dispDepth: p.dispDepth,
      glowWidth: p.glowWidth,
      grainAngle: (p.grainAngle || 0) * Math.PI / 180.0,
      grainScale: p.grainScale,
      tint: p.tint,
      spec: p.spec,
      shadow: p.shadow,
      shadowY: Math.min((p.shadowY || 0) * k, marginPx(p, k) * 0.22),
      inner: p.inner,
      grain: p.grain,
      opacity: p.opacity === undefined ? 1 : p.opacity,
      tintColor: p.tintColor || [1, 1, 1],
      light: lightVector(p.lightDeg)
    };
  }

  /* 原版 9 套预设（Connect.cs Materials.Build 逐值）。面板页的滑杆只覆盖 13 项，
   * 其余（grainAngle / grainScale / lightDeg / opacity / ior / edgeBend）从这里补齐。 */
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

  return {
    clamp: clamp,
    pixelScale: pixelScale,
    marginPx: marginPx,
    lightVector: lightVector,
    readGeometry: readGeometry,
    buildCard: buildCard,
    PRESETS: PRESETS
  };
})();


/* ------------------------------------------------------------------
 * CPU glass renderer — exact port of engine.js FRAG_GLASS/MASK/COMPOSE.
 * Input : card (same dict as engine.js), sharp & blur ImageData of the
 *         whole crop (card center given in crop pixels).
 * Output: ImageData of the crop (cw x ch, straight alpha, shadow baked).
 * ------------------------------------------------------------------ */
var LGGlass = (function () {
  "use strict";

  function ss(e0, e1, x) {
    var t = (x - e0) / (e1 - e0);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }
  function cl01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }

  /* ---- SDFs (identical to engine.js) ---- */
  function sdShape(px, py, bx, by, r, n) {
    if (r > Math.min(bx, by) * 0.995) n = 2.0;
    var qx = Math.abs(px) - bx + r, qy = Math.abs(py) - by + r;
    if (qx <= 0 && qy <= 0) return Math.max(qx, qy) - r;
    var mqx = qx > 0 ? qx : 0, mqy = qy > 0 ? qy : 0;
    var k, gradLen = 1.0;
    if (Math.abs(n - 2.0) < 0.01) {
      return Math.min(Math.max(qx, qy), 0.0) + Math.sqrt(mqx * mqx + mqy * mqy) - r;
    }
    if (Math.abs(n - 4.0) < 0.01) {
      var q2x = mqx * mqx, q2y = mqy * mqy;
      var q4x = q2x * q2x, q4y = q2y * q2y;
      k = Math.sqrt(Math.sqrt(q4x + q4y));
      if (mqx > 1e-5 && mqy > 1e-5 && k > 1e-5) {
        var g6 = q4x * q2x + q4y * q2y;
        gradLen = Math.min(1, Math.max(0.80, Math.sqrt(g6) / (k * k * k)));
      }
    } else {
      var ne = Math.max(n, 1.01);
      var pxp = mqx > 0 ? Math.pow(mqx, ne) : 0;
      var pyp = mqy > 0 ? Math.pow(mqy, ne) : 0;
      var s = pxp + pyp;
      k = s > 0 ? Math.pow(s, 1.0 / ne) : 0;
      if (mqx > 1e-5 && mqy > 1e-5 && k > 1e-5) {
        var gx = Math.pow(mqx / k, ne - 1.0);
        var gy = Math.pow(mqy / k, ne - 1.0);
        gradLen = Math.min(1, Math.max(0.75, Math.sqrt(gx * gx + gy * gy)));
      }
    }
    var rawD = Math.min(Math.max(qx, qy), 0.0) + k - r;
    return (qx > 0 && qy > 0) ? (rawD / gradLen) : rawD;
  }

  function sdEllipse(px, py, ax, ay) {
    ax = Math.max(ax, 1e-4); ay = Math.max(ay, 1e-4);
    var k1 = Math.sqrt((px / ax) * (px / ax) + (py / ay) * (py / ay));
    var k2 = Math.sqrt((px / (ax * ax)) * (px / (ax * ax)) + (py / (ay * ay)) * (py / (ay * ay)));
    if (k2 < 1e-6) return -Math.min(ax, ay);
    return (k1 - 1.0) * k1 / k2;
  }

  function sdTriangle(px, py, bx, by) {
    var p0x = 0, p0y = -by, p1x = -bx, p1y = by, p2x = bx, p2y = by;
    var e0x = p1x - p0x, e0y = p1y - p0y;
    var e1x = p2x - p1x, e1y = p2y - p1y;
    var e2x = p0x - p2x, e2y = p0y - p2y;
    var v0x = px - p0x, v0y = py - p0y;
    var v1x = px - p1x, v1y = py - p1y;
    var v2x = px - p2x, v2y = py - p2y;
    var s = (e0x * e2y - e0y * e2x) >= 0 ? 1 : -1;

    var best = Infinity, cross = 0;
    var ax0 = v0x, ay0 = v0y, ax1 = v1x, ay1 = v1y, ax2 = v2x, ay2 = v2y;
    var exs = [e0x, e1x, e2x], eys = [e0y, e1y, e2y];
    var vxs = [ax0, ax1, ax2], vys = [ay0, ay1, ay2];
    for (var i = 0; i < 3; i++) {
      var vx = vxs[i], vy = vys[i], ex = exs[i], ey = eys[i];
      var t = (vx * ex + vy * ey) / Math.max(ex * ex + ey * ey, 1e-6);
      t = t < 0 ? 0 : (t > 1 ? 1 : t);
      var qx = vx - ex * t, qy = vy - ey * t;
      var d2 = qx * qx + qy * qy;
      if (d2 < best) { best = d2; cross = s * (vx * ey - vy * ex); }
    }
    return -Math.sqrt(best) * (cross >= 0 ? 1 : -1);
  }

  function sdShapeEx(px, py, bx, by, r, n, shape) {
    if (shape > 1.5) return sdTriangle(px, py, bx, by);
    if (shape > 0.5) return sdEllipse(px, py, bx, by);
    return sdShape(px, py, bx, by, r, n);
  }

  function gradRect(px, py, bx, by, r, n) {
    if (r > Math.min(bx, by) * 0.995) n = 2.0;
    var qx = Math.abs(px) - bx + r, qy = Math.abs(py) - by + r;
    var sx = px < 0 ? -1 : 1, sy = py < 0 ? -1 : 1;
    if (qx > 0 && qy > 0) {
      var gx, gy;
      if (Math.abs(n - 2.0) < 0.01) {
        var l = Math.sqrt(qx * qx + qy * qy);
        return [qx / l * sx, qy / l * sy];
      }
      if (Math.abs(n - 4.0) < 0.01) {
        gx = qx * qx * qx; gy = qy * qy * qy;
      } else {
        var nm1 = Math.max(n - 1.0, 0.01);
        gx = Math.pow(qx, nm1); gy = Math.pow(qy, nm1);
      }
      var L = Math.sqrt(gx * gx + gy * gy);
      if (L <= 1e-6) return [0, -1];
      return [gx / L * sx, gy / L * sy];
    }
    if (qx > 0) return [sx, 0];
    if (qy > 0) return [0, sy];
    return (qx > qy) ? [sx, 0] : [0, sy];
  }

  function gradShape(px, py, bx, by, r, n, shape) {
    if (shape < 0.5) return gradRect(px, py, bx, by, r, n);
    if (shape < 1.5) {
      var ax = Math.max(bx, 1e-4), ay = Math.max(by, 1e-4);
      var gx2 = px / (ax * ax), gy2 = py / (ay * ay);
      var L2 = Math.sqrt(gx2 * gx2 + gy2 * gy2);
      return L2 > 1e-6 ? [gx2 / L2, gy2 / L2] : [0, -1];
    }
    var eps = 0.75;
    var dx = sdShapeEx(px + eps, py, bx, by, r, n, shape) - sdShapeEx(px - eps, py, bx, by, r, n, shape);
    var dy = sdShapeEx(px, py + eps, bx, by, r, n, shape) - sdShapeEx(px, py - eps, bx, by, r, n, shape);
    var L3 = Math.sqrt(dx * dx + dy * dy);
    return L3 > 1e-5 ? [dx / L3, dy / L3] : [0, -1];
  }

  /* ---- bilinear sample of an ImageData (straight, non-premultiplied) ---- */
  function sampler(img) {
    var w = img.width, h = img.height, d = img.data;
    var maxX = w - 1.001, maxY = h - 1.001;
    return function (px, py, out) {
      var x = px < 0 ? 0 : (px > maxX ? maxX : px);
      var y = py < 0 ? 0 : (py > maxY ? maxY : py);
      var x0 = x | 0, y0 = y | 0;
      var x1 = x0 + 1 < w ? x0 + 1 : x0;
      var y1 = y0 + 1 < h ? y0 + 1 : y0;
      var tx = x - x0, ty = y - y0;
      var o00 = (y0 * w + x0) * 4, o10 = (y0 * w + x1) * 4;
      var o01 = (y1 * w + x0) * 4, o11 = (y1 * w + x1) * 4;
      var w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
      out[0] = (d[o00] * w00 + d[o10] * w10 + d[o01] * w01 + d[o11] * w11) / 255;
      out[1] = (d[o00 + 1] * w00 + d[o10 + 1] * w10 + d[o01 + 1] * w01 + d[o11 + 1] * w11) / 255;
      out[2] = (d[o00 + 2] * w00 + d[o10 + 2] * w10 + d[o01 + 2] * w01 + d[o11 + 2] * w11) / 255;
    };
  }

  function hash21(x, y) {
    var fx = x * 123.34, fy = y * 456.21;
    fx -= Math.floor(fx); fy -= Math.floor(fy);
    var d = fx * (fx + 45.32) + fy * (fy + 45.32) + 45.32 * 45.32;
    fx += d; fy += d;
    fx -= Math.floor(fx); fy -= Math.floor(fy);
    var v = fx * fy;
    return v - Math.floor(v);
  }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    var a = hash21(ix, iy), b = hash21(ix + 1, iy);
    var c = hash21(ix, iy + 1), d = hash21(ix + 1, iy + 1);
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  }

  function render(card, sharp, blurImg) {
    var W = sharp.width, H = sharp.height;
    var out = new ImageData(W, H);
    var od = out.data;

    var halfW = Math.max(1, card.w || 1) * 0.5;
    var halfH = Math.max(1, card.h || 1) * 0.5;
    var minHalf = Math.min(halfW, halfH);
    var radius = Math.max(0, Math.min(card.r != null ? card.r : 36, minHalf));
    var bezel = Math.max(1.0, Math.min(card.bezel != null ? card.bezel : 18, Math.max(minHalf * 0.55, 1.0)));
    var ior = card.ior != null ? card.ior : 1.5;
    var thickness = card.thickness != null ? card.thickness : 40;
    var iorK = Math.max(0.25, Math.min(2.2, (ior - 1.0) / 0.52));
    var thickK = (thickness / 40.0) * iorK;
    var bandW = bezel * 1.45;
    if (radius > 1.0) bandW = Math.min(bandW, radius * 0.95);
    bandW = Math.max(bandW, 0.001);
    var depth = Math.max(0.0, Math.min(1.0, card.dispDepth != null ? card.dispDepth : 0.0));
    var reachPx = 6.0 + (Math.max(bandW * 3.4, 12.0) - 6.0) * depth;
    var disp = card.dispersion != null ? card.dispersion : 0.35;
    var splitPx = Math.min(disp * (7.0 + 15.0 * depth) * thickK, minHalf * 0.45);
    var gAngle = card.grainAngle || 0.0;
    var gc_ = Math.cos(gAngle), gs_ = Math.sin(gAngle);
    var rot = card.rot || 0;
    var rc_ = rot ? Math.cos(rot) : 1.0, rs_ = rot ? Math.sin(rot) : 0.0;

    var shape = card.shape != null ? card.shape : 0;
    var corner = card.corner != null ? card.corner : 4.0;
    var magK = (card.mag != null ? card.mag : 0.013) * thickK;
    var blurOn = (card.blur || 0) > 0.4;
    var edgeMax = Math.max(Math.max(bandW, reachPx), Math.max(bezel * 1.35, 2.7));

    var tint = card.tint || 0;
    var tc = card.tintColor || [1, 1, 1];
    var tmax = Math.max(tc[0], Math.max(tc[1], tc[2]));
    var tmin = Math.min(tc[0], Math.min(tc[1], tc[2]));
    var colored = cl01(((tmax - tmin) + (1 - tmax)) * 1.4);
    var tintTrans = cl01(tint * 1.15) * 0.92;
    var tintBody = cl01(tint * 0.72) * 0.85;
    var satBoost = blurOn ? 1.12 : 1.05;
    var brightGain = blurOn ? 1.012 : 1.005;
    var brightBias = blurOn ? 0.004 : 0.0;

    var spec = card.spec != null ? card.spec : 0.85;
    var inner = card.inner != null ? card.inner : 0.5;
    var glowW = card.glowWidth != null ? card.glowWidth : 3.2;
    var refractV = card.refract != null ? card.refract : 1.0;
    var edgeBend = card.edgeBend != null ? card.edgeBend : 0.85;
    var edgeAngle = card.edgeAngle != null ? card.edgeAngle : 1.15;
    var grainAmt = card.grain || 0;
    var grainScale = Math.max(card.grainScale || 1.31, 0.2);
    var opacity = card.opacity === undefined ? 1 : card.opacity;
    var shadowA = card.shadow || 0, shadowY = card.shadowY || 0;
    var L = card.light || [-0.55, -0.83];
    var ln = Math.sqrt(L[0] * L[0] + L[1] * L[1]) || 1;
    var lx = L[0] / ln, ly = L[1] / ln;

    var sharpSample = sampler(sharp);
    var blurSample = blurOn ? sampler(blurImg && blurImg.width ? blurImg : sharp) : null;
    var sampleFn = blurOn ? blurSample : sharpSample;

    var cx = card.x || 0, cy = card.y || 0;
    var col = [0, 0, 0], sc = [0, 0, 0];
    var shadR = 0.012, shadG = 0.016, shadB = 0.035;

    for (var y = 0; y < H; y++) {
      var pyAbs = y + 0.5;
      for (var x = 0; x < W; x++) {
        var pxAbs = x + 0.5;
        var px = pxAbs - cx, py = pyAbs - cy;
        var pScrX = px, pScrY = py;
        if (rs_ !== 0) {
          px = pScrX * rc_ + pScrY * rs_;
          py = -pScrX * rs_ + pScrY * rc_;
        }
        var sd = sdShapeEx(px, py, halfW, halfH, radius, corner, shape);
        var idx = (y * W + x) * 4;

        var bodyA = (1.0 - ss(-0.75, 0.75, sd)) * opacity;

        /* ---- 投影（mask 的 G 通道；边缘 AA 带也算） ---- */
        var shadA = 0.0;
        if (bodyA < 0.999 && shadowA > 0.002 && sd < 48.0 + Math.abs(shadowY)) {
          var sdd = sdShapeEx(px, py - shadowY, halfW, halfH, radius, corner, shape);
          var d = sdd > 0 ? sdd : 0;
          var tight = Math.exp(-(d * d) * (1.0 / 72.0));
          var soft = Math.exp(-(d * d) * (1.0 / 392.0));
          shadA = shadowA * (soft * 0.45 + tight * 0.42);
          var edgeD = Math.min(Math.min(pxAbs, W - pxAbs), Math.min(pyAbs, H - pyAbs));
          shadA *= ss(0.0, 24.0, edgeD);
          if (shadA < 0.002) shadA = 0.0;
        }

        if (bodyA <= 0.001 && shadA <= 0.0) { od[idx + 3] = 0; continue; }

        /* ---- 玻璃本体 ---- */
        if (bodyA > 0.001) {
          var dist = sd < 0 ? -sd : 0;

          if (dist >= edgeMax) {
            var offx0 = -pScrX * magK, offy0 = -pScrY * magK;
            sampleFn(pxAbs + offx0, pyAbs + offy0, col);
          } else {
            var t = Math.min(dist / bezel, 1.0);
            var band = 1.0 - ss(0.0, 1.0, t);
            var g = gradShape(px, py, halfW, halfH, radius, corner, shape);
            var gScrX, gScrY;
            if (rs_ !== 0) {
              gScrX = g[0] * rc_ - g[1] * rs_;
              gScrY = g[0] * rs_ + g[1] * rc_;
            } else { gScrX = g[0]; gScrY = g[1]; }

            var ur = Math.min(dist / bandW, 1.0);
            var omu = 1.0 - ur;
            var v2 = omu * omu, v4 = v2 * v2;
            var hh = Math.pow(Math.max(1e-4, 1.0 - v4), 0.25);
            var slope = omu > 0 ? Math.pow(omu, 1.15 + edgeAngle) / (hh * hh * hh + 0.28) : 0.0;
            var tanI = slope * edgeBend * 1.65 * thickK * refractV;
            var sinI = tanI / Math.sqrt(1.0 + tanI * tanI);
            var sinT = sinI / Math.max(1.05, ior);
            var cosT = Math.sqrt(Math.max(0.04, 1.0 - sinT * sinT));
            var bendPx = bezel * 1.18 * Math.min(2.2, 0.55 + 0.45 * thickK * refractV) * ((sinI - sinT) / cosT);
            bendPx = Math.min(bendPx, minHalf * 0.52);

            var offx = -gScrX * bendPx - pScrX * magK;
            var offy = -gScrY * bendPx - pScrY * magK;

            var dispSlope = 0.35 + 0.65 * Math.min(slope, 1.5);
            var dispPx = splitPx * (1.0 - ss(reachPx * 0.22, reachPx, dist)) * dispSlope;

            if (dispPx > 0.05) {
              var dx = -gScrX * dispPx, dy = -gScrY * dispPx;
              sampleFn(pxAbs + offx + dx, pyAbs + offy + dy, sc); col[0] = sc[0];
              sampleFn(pxAbs + offx, pyAbs + offy, sc); col[1] = sc[1];
              sampleFn(pxAbs + offx - dx, pyAbs + offy - dy, sc); col[2] = sc[2];
            } else {
              sampleFn(pxAbs + offx, pyAbs + offy, col);
            }

            if (blurOn) {
              var lt = Math.min(dist / (bezel * 1.35), 1.0);
              if (lt < 0.999) {
                var lensBand = Math.pow(Math.max(1.0 - lt, 0.0), 0.9) * 0.85;
                var lensX = pxAbs - gScrX * bendPx * 1.35 - pScrX * magK;
                var lensY = pyAbs - gScrY * bendPx * 1.35 - pScrY * magK;
                if (dispPx > 0.05) {
                  var ddx = -gScrX * dispPx, ddy = -gScrY * dispPx;
                  sharpSample(lensX + ddx, lensY + ddy, sc); var sr = sc[0];
                  sharpSample(lensX, lensY, sc); var sg = sc[1];
                  sharpSample(lensX - ddx, lensY - ddy, sc); var sb = sc[2];
                  col[0] += (sr - col[0]) * lensBand;
                  col[1] += (sg - col[1]) * lensBand;
                  col[2] += (sb - col[2]) * lensBand;
                } else {
                  sharpSample(lensX, lensY, sc);
                  col[0] += (sc[0] - col[0]) * lensBand;
                  col[1] += (sc[1] - col[1]) * lensBand;
                  col[2] += (sc[2] - col[2]) * lensBand;
                }
              }
            }

            if (band > 0.001) {
              var innerDark = band * (0.25 + 0.75 * Math.max(gScrY, 0));
              var f = 1.0 - inner * 0.14 * innerDark;
              col[0] *= f; col[1] *= f; col[2] *= f;

              var ndl = gScrX * lx + gScrY * ly;
              var litS = ndl > 0 ? Math.pow(ndl, 1.55) : 0;
              var litO = ndl < 0 ? Math.pow(-ndl, 2.20) : 0;
              var fres = Math.pow(band, glowW);
              var glow0 = fres * spec * (0.04 + 0.52 * litS + 0.24 * litO);
              col[0] += glow0; col[1] += glow0; col[2] += glow0;

              if (dist < 1.65) {
                var rim = (1.0 - ss(0.0, 1.60, dist)) * spec * (0.12 + 0.68 * litS + 0.34 * litO);
                col[0] += rim; col[1] += rim; col[2] += rim;
              }
              if (dist < 2.8 && gScrY < 0) {
                var topRim = (1.0 - ss(0.0, 2.75, dist)) * (-gScrY) * spec * 0.16;
                col[0] += topRim; col[1] += topRim; col[2] += topRim;
              }
            }
          }

          /* 材质：提饱和 + 物理滤色着色（shader 中位于分支之后，两条路径都生效） */
          var lum = col[0] * 0.2126 + col[1] * 0.7152 + col[2] * 0.0722;
          col[0] = (lum + (col[0] - lum) * satBoost) * brightGain + brightBias;
          col[1] = (lum + (col[1] - lum) * satBoost) * brightGain + brightBias;
          col[2] = (lum + (col[2] - lum) * satBoost) * brightGain + brightBias;

          var wc0 = col[0] + (tc[0] * (0.40 + 0.95 * lum) - col[0]) * tint;
          var wc1 = col[1] + (tc[1] * (0.40 + 0.95 * lum) - col[1]) * tint;
          var wc2 = col[2] + (tc[2] * (0.40 + 0.95 * lum) - col[2]) * tint;
          if (colored > 0.001 && tint > 0.001) {
            var tr = col[0] * (1 - tintTrans + tc[0] * tintTrans);
            var tg = col[1] * (1 - tintTrans + tc[1] * tintTrans);
            var tb = col[2] * (1 - tintTrans + tc[2] * tintTrans);
            var bk = 0.35 + 0.55 * lum;
            tr += (tc[0] * bk - tr) * tintBody;
            tg += (tc[1] * bk - tg) * tintBody;
            tb += (tc[2] * bk - tb) * tintBody;
            col[0] = wc0 + (tr - wc0) * colored;
            col[1] = wc1 + (tg - wc1) * colored;
            col[2] = wc2 + (tb - wc2) * colored;
          } else { col[0] = wc0; col[1] = wc1; col[2] = wc2; }

          /* grain（shader 中两条路径之后统一叠加） */
          if (grainAmt > 0.001) {
            var rx = gc_ * px - gs_ * py, ry = gs_ * px + gc_ * py;
            var gpx = rx * 0.140 / grainScale, gpy = ry * 0.075 / grainScale;
            var nz = (vnoise(gpx, gpy) * 0.62 + vnoise(gpx * 2.35 + 7.3, gpy * 2.35 + 7.3) * 0.38 - 0.5) * 0.15 * grainAmt;
            col[0] += nz; col[1] += nz; col[2] += nz;
          }
        }

        /* ---- 合成（FRAG_COMPOSE：直通 alpha） ---- */
        var outA = bodyA + shadA * (1.0 - bodyA);
        if (outA <= 0.001) { od[idx + 3] = 0; continue; }
        var r0, g0, b0;
        if (bodyA >= 0.999) {
          r0 = col[0]; g0 = col[1]; b0 = col[2];
        } else if (bodyA <= 0.001) {
          r0 = shadR; g0 = shadG; b0 = shadB;
        } else {
          var ia = 1.0 / outA;
          r0 = (col[0] * bodyA + shadR * shadA * (1.0 - bodyA)) * ia;
          g0 = (col[1] * bodyA + shadG * shadA * (1.0 - bodyA)) * ia;
          b0 = (col[2] * bodyA + shadB * shadA * (1.0 - bodyA)) * ia;
        }
        od[idx] = r0 < 0 ? 0 : (r0 > 1 ? 255 : (r0 * 255) | 0);
        od[idx + 1] = g0 < 0 ? 0 : (g0 > 1 ? 255 : (g0 * 255) | 0);
        od[idx + 2] = b0 < 0 ? 0 : (b0 > 1 ? 255 : (b0 * 255) | 0);
        od[idx + 3] = (outA * 255) | 0;
      }
    }
    return out;
  }

  return { render: render };
})();
