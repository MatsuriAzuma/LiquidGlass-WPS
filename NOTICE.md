# 原创性与第三方说明

本项目（液态玻璃 WPS 演示加载项）是 [crispyDanJuan/Liquid-Glass](https://github.com/crispyDanJuan/Liquid-Glass)
（PowerPoint C# 加载项，MIT）的 **WPS 演示 JS 加载项移植版**。下面逐项说明来源，便于核对。

## 一、代码与资源

| 部分 | 来源 | 说明 |
|---|---|---|
| `plugin/app/engine.js` | 移植自原项目 | WebGL2 渲染器；SDF 轮廓、折射采样、色散、菲涅尔亮边、投影与颗粒噪声的算法与原版保持一致 |
| `plugin/app/glass.js` | 移植自原项目 | 上述渲染器的 CPU 实现，并承载几何 / 留边 / 预设工具（`LGCore`） |
| `plugin/app/pipeline.js` | 本仓库编写 | WPS 加载项特有的应用/移除、整页底图捕获、元数据（玻璃图「可选文字」+ 边车缓存）、图层顺序与还原 |
| `plugin/app/lgapp.js` | 本仓库编写 | 功能区回调、9 套预设参数表、内置自检钩子 |
| `plugin/addon/` | 本仓库编写 | 加载项外壳：`index.html`、`panel.html`、`ribbon.xml`、`js/main.js` |
| 9 套预设参数 | 移植自原项目 | 标准玻璃 / 磨砂玻璃 / 水晶高透 / 烟熏深色 / 胶囊按钮 / 白雾面板 / 冰晶 / 液态金属 / 玻璃砖 |
| 功能区图标 | 使用 WPS 内置 `imageMso` | 不随包分发位图；`docs/images/` 里的图仅用于 README 展示 |

## 二、为什么是「截图 → 离屏渲染 → 插回图片」这条管线

这不是可以随便换的实现选择，而是 WPS 演示加载项的能力边界决定的：JS 加载项**不能**在幻灯片上叠加可编程的实时图层，
既拿不到页面合成的绘制回调，也不能接管渲染。要让玻璃真正压在背景上、文字又浮在玻璃之上，只剩这一条路：

1. 临时隐藏目标形状及其上方图层，把当前页导出成位图；
2. 用渲染器算出这块玻璃的像素；
3. 把结果作为图片插回页面，夹在背景与文字之间；
4. 把参数与绑定信息存进玻璃图片的「可选文字」，下次改参数时据此找回这张底图重算。

本项目的具体做法：不依赖额外运行时（直接用加载项自带的 CEF 跑 WebGL2，失败时退回 CPU 实现）、
不常驻外部进程；参数与绑定信息跟着玻璃图片走，换一台电脑或临时目录被清理后仍可恢复。

## 三、预设与参数

- **9 套预设**的数值来自原项目 `LGCore.PRESETS`，未做重新调参；
- **参数面板**的 15 项是原项目参数集的子集，字段名保持一致（`bezel` `refract` `thickness` `mag`
  `blur` `dispersion` `dispDepth` `edgeAngle` `tint` `spec` `glowWidth` `grain` `grainScale`
  `shadow` `inner` `lightDeg`），仅按 WPS 的交互习惯重新组织了分组与滑条范围。

## 四、第三方组件

| 组件 | 用途 | 许可 |
|---|---|---|
| [crispyDanJuan/Liquid-Glass](https://github.com/crispyDanJuan/Liquid-Glass) | 渲染算法、预设参数、几何与留边公式 | MIT |
| WPS 演示自带 CEF / WebGL2 / Canvas2D | 渲染运行时 | 随宿主提供，不随包分发 |

本项目不引入第三方 JavaScript 库，`plugin/` 下的 8 个文件即全部运行时依赖。

## 五、二次开发

- 保留 `LICENSE` 与 `NOTICE.md`；
- 本项目按 MIT 授权，可自由修改、分发、商用；
- 若再次移植到其它办公软件，请一并保留上游项目与本文件的署名。
