# 上帝之眼 fork 功能搬迁对照表

> 生成时间：2026-12-15
> 底座：上游 `origin/main` @ `cbd4b3725`（2026-12-14）
> 分支：`port/upstream-base-20261215`
> 备份：标签 `backup/pre-upstream-20261215`（打在旧 fork HEAD `b5003eb1`），是全部 fork 文件唯一的取回来源

这份表回答一个问题：**换底座之后，我自己加的东西哪些上去了、落在哪个文件、哪些没上、为什么没上。**

取回任意未搬文件：

```bash
git show backup/pre-upstream-20261215:<path> > <path>      # 只读查看
git checkout backup/pre-upstream-20261215 -- <path>        # 落地到工作区
```

---

## 一、总览

| 功能块 | 状态 | 落点 | 提交 |
|---|---|---|---|
| 国内数据源 provider | 已搬，挂载 3 / 休眠 8 | `server/providers/`、`server/providers/local.js` | `98eda514b` |
| 中国四图层（交通/台风/地震/行政区） | 已搬并接线 | `src/layers/cn*/`、`src/app/cnLayers.js` | `2ddf1f173` |
| 大陆网络本地代理出口 | 已搬并接线 | `server/standalone/local-proxy.mjs`、`server/standalone/vite.config.js` | `06118bfc1` |
| CSL 机模 + 航司涂装 | 已搬并接线 | `public/models/fleet/aircraft/csl/`、`src/data/liveryModels.js` | `51fbee79d` |
| 液态玻璃层 | 已落地后整体撤回 | 无（代码在 `db16764c8`） | `db16764c8` → `5689201fe` |
| fork 汉化层 | 未搬（被上游 i18n 取代） | — | — |
| 10 个 `gev-*` 小部件 | 未搬 | — | — |
| 启动装配 / 画面质量 / 搜索语音 / 策略类 | 未搬 | — | — |

---

## 二、已搬：逐文件

### 2.1 服务端 provider（14 个文件）

| 文件 | 用途 | 运行状态 |
|---|---|---|
| `server/providers/cn-live.js` | 五个 `/api/cn/*` 国内实时源（航班/地面/铁路…） | **已挂载** |
| `server/providers/mini-geocode.js` | 国内地理编码（`cnGeocoder`、`gev-cn-weather` 调用） | **已挂载** |
| `server/providers/mini-sources.js` | 国内源健康检查（`gev-cn-health` 60s 轮询） | **已挂载** |
| `server/providers/providers/index.js`、`send-json.js` | provider 注册与响应工具 | 被上面三个依赖 |
| `server/providers/earthquakes.js` | 地震源适配 | 休眠（未 import） |
| `server/providers/imagery.js` | 影像源适配 | 休眠 |
| `server/providers/traffic-flow.js` | 路况源适配 | 休眠 |
| `server/providers/infra-static.js` | 基础设施静态层 | 休眠 |
| `server/providers/aircraft/photo.js` | 机型照片 | 休眠 |
| `server/providers/transit-circuit.js` | 轨道/管线线型数据 | 休眠 |
| `server/providers/common/ws-proxy-agent.js` | WS 代理 agent 工具 | 休眠 |
| `server/standalone/local-proxy.mjs` | 本地代理出口探测与注入 | **已接线**（vite 插件调用） |
| `server/standalone/mini-speedup.js` | 预热脚本 | 休眠 |

挂载点：`server/providers/local.js` 第 50–52 行三条 import、117–119 行三条注册，整体 46 个具名插件。

**休眠不等于废弃**：文件已在库、有测试覆盖、`node --check` 通过，接一条 import 就能上场，无运行时开销。

### 2.2 中国四图层（20 个文件）

| 文件 | 说明 |
|---|---|
| `src/layers/cnTraffic/{index,model,records,source}.js` | 实时路况 |
| `src/layers/cnTyphoon/{index,model,records,source}.js` | 台风路径 |
| `src/layers/cnQuakes/{index,model,records,source}.js` | 地震 |
| `src/layers/cnAdmin/{index,model,records,source}.js` | 行政区划 |
| `src/app/layers/cn{Traffic,Typhoon,Quakes,Admin}.js` | 图层装配 |
| `src/app/cnLayers.js` | **新写**，四层统一装配入口 |

移植时唯一的代码改动：`import { Cesium } from '../../cesium.js'` → `import * as Cesium from 'cesium'`（7 处），因为上游 Cesium 走 npm 包而非 fork 的薄封装。

接线：`constructCatalog.js` 加 `...createApplicationCnLayers()`，四层登记进 `localOnlyLayers.js`；上游硬断言 41 → 45（改了 `constructCatalog.test.mjs`、`sourceComposition.test.mjs`）。

### 2.3 本地代理出口（2 个文件）

| 文件 | 说明 |
|---|---|
| `server/standalone/local-proxy.mjs` | 探 `7890/7897/10809/10808/1080` 五端口，命中则写 `NODE_USE_ENV_PROXY/HTTP_PROXY/HTTPS_PROXY` + `NO_PROXY` |
| `server/standalone/vite.config.js` | 插件数组首位插入 `{ name: 'gev-local-proxy', apply: 'serve', configResolved }` |

副作用：上游断言切片起点变化，`src/tooling/viteBuild.test.mjs:158` `.slice(5,-8)` → `.slice(6,-8)`。

### 2.4 CSL 机模 + 航司涂装

| 文件 | 说明 |
|---|---|
| `public/models/fleet/aircraft/csl/*.glb` | 28 个家族机身，约 8 MB，字节原样复制 |
| `public/models/fleet/catalog.json` | 150 模型；新条目由 GLB 顶点包围盒重算，换轴 `[glTF x, glTF z, glTF y]` |
| `public/models/fleet/types.json` | 138 条 ICAO 型别指回 28 个机身 |
| `tools/build-csl-fleet.mjs` | **新写**生成器（`--dry` 只报告；幂等；不注入旋转） |
| `src/data/liveryModels.js` + `.test.mjs` | **新写**涂装桥：`bytesKey = family:ICAO`、懒加载、失败一整个会话不重试 |
| `src/data/aircraftType.js` | 28 条 url 改指 `/models/fleet/aircraft/csl/<family>.glb` |
| `src/data/{airlineRegistry,liveryRegistry,liveryManifest}.js` | 航司与涂装清单 |
| `src/data/fleetTrailAnchors.js` | 尾迹锚点重算，补 28 条 |
| `public/models/liveries/`（3376 文件 / 1.16 GB） | 本地资产，`.gitignore` 排除，不进 git |

关键约定（踩过坑，记下来）：上游 GLB 本身就是标准 glTF **Y-up**（机头 −X、Y 向上），Cesium 载入时自行 Y-up → 世界 Z-up。`catalog.json` 的 `min/max` 只是**换轴记录** `[glTF x, glTF z, glTF y]`，索引 2 才是「上」。所以 CSL 资产**不需要任何旋转**——中途给 28 模型 + 3375 涂装注入 `+90°` 的那版已整体回退。

硬证据：`a320` 的 `clearance` 实测 5.6443，与 fork `MODEL_ASSETS.bellyM` 完全一致。

---

## 三、已撤回：液态玻璃层

20 个文件曾经落地（`db16764c8`，+7500 行，80/80 测试绿），随后整体 `git revert`（`5689201fe`）。

| 文件 | 说明 |
|---|---|
| `src/lc/{index,controller,layout,render,morph,gpu,interaction,dock-overlay,collapse-port,cards,app-adapter}.js` | 装配与渲染 |
| `src/lc/material.css`（33 KB） | 三层材质：卡壳高光/外投影、`#gev-edge-lens` 折射、内容零 fill |
| `src/lc/tokens.json`、4 个 `*.test.mjs` | token 与测试 |
| `src/bridge.js` + `bridge.test.mjs` | ESM ↔ classic script 单例出口 |
| `public/gev-edge-lens.js` | 边缘折射 canvas |

**为什么撤**：`material.css` 的特异性预算按 **ID** 设计（`:is(#data-panel,…).gev-lc` = (1,1,0)），而上游面板重写成 `panelChrome / panelRails / layerPanel / rail` 一套，**只有 class、没有稳定 ID**（全量扫过 `src/ui`，`id=` 里没有面板根节点）。按原 CSS 接线会以 (1,1,0) 压死上游 (0,1,0) 的面板样式，伤的不只是玻璃，连上游自己的悬停/描边/折叠态都会被打掉。

要接就得先重算整层特异性（33 KB、40+ 条 `:is(...)` 规则逐条核对），属于需要边改边在浏览器验证的活。用户权衡后决定**不要玻璃**。

取回：`git show db16764c8:src/lc/material.css` 等。

---

## 四、未搬：清单与理由

### 4.1 汉化层（被上游 i18n 取代）

| 文件 | 理由 |
|---|---|
| `src/gev-cn.js`（606 行 DOM 字典 + MutationObserver） | 上游已有 `src/i18n/locales/zh-CN.json`（4885 键、96.8% 含中文、596 个 UI 文件走 `t()`）。fork 那套靠观察 DOM 改文本，会与 Vue/i18n 的渲染互相抢，且永远追不上新文案 |
| `src/gev-cn-dict.js` | 同上，字典源 |
| `public/gev-cn.css` | 汉化配套排版微调，上游中文字体栈已覆盖 |

### 4.2 `gev-*` 小部件（12 个，依赖 fork 旧 DOM 契约）

`src/gev-cn-weather.js`、`gev-cn-health.js`、`gev-dossier.js`、`gev-perf.js`、`gev-graphics.js`、`gev-panel-win.js`、`gev-layer-limits.js`、`gev-autolocate.js`、`gev-locate.js`、`gev-fork-widgets.js`、`public/gev-fix.css`、`public/gev-panel-win.css`、`public/gev-responsive.css`、`public/gev-lc-config.js`

理由：这些部件按 fork 旧面板的 DOM ID 取值/挂载，上游面板体系重构后 ID 全变；搬过去要么空转要么报错。注意 `gev-cn-weather`/`gev-cn-health` 的后端（`mini-geocode`/`mini-sources`）**已经搬好并挂载**，将来若重写部件，后端不用再动。

### 4.3 启动装配（6 个）

`src/bootstrap.js`、`src/cesium.js`、`src/cesium-boot.js`、`src/boot-defer.js`、`src/boot-timeline.js`、`src/bridge.js`

理由：上游把启动链重写（含延迟目录加载、Cesium 走 npm 包），fork 这套是围绕自己的 `cesium.js` 薄封装和加载时序写的，搬过去会与上游启动链争抢初始化顺序。

### 4.4 画面质量与底图（7 个）

`src/maps/baseTilePrefetch.js`、`google3d.js`、`imagery.js`、`sourcePreference.js`、`terrain.js`、`tileWarmup.js`、`sourceFactories.test.mjs`

理由：上游影像/地形管线已重写并自带瓦片预热与源偏好逻辑，fork 版本是同一职责的旧实现，并存会出现两套抢同一 layer 的现象。

### 4.5 搜索与语音（4 个）

`src/search/cnGeocoder.js` + test、`src/voice/gevActionRadio.js`、`src/voice/voiceLocationIds.js`

理由：与 4.2 同因——语音指令表绑定 fork 旧 UI 的 ID 与动作名；地理编码器本身可复用，但它当前只服务于已撤的 `gev-cn-*` 部件，等有新的国内搜索 UI 时再单独搬（后端 `mini-geocode` 已就绪）。

### 4.6 策略与工具类（6 个）

`src/rightRailPolicy.js` + test、`src/visualStylePolicy.js`、`src/cctvFocusPolicy.js` + test、`src/locationStatus.js` + test、`src/cyberSonarGpu.js` + test

理由：都是对上游同名职责区域的**旧实现**（右栏排布、视觉风格、CCTV 聚焦、定位状态、声呐 GPU 效果），上游新版已包含对应能力；搬进来等于用两套策略互相覆盖。

### 4.7 覆盖物与杂项（3 个）

`src/overlays/worldOverlayPrimitives.js`、`worldOverlayAllocation.worker.mjs` + test、`src/layers/cn*/ownership.test.mjs`（4 个）

理由：覆盖物分配 worker 已被上游的场景管理取代；`ownership.test.mjs` 断言的是 fork 目录结构（`src/layers/cnXxx/` 的归属规则），在新底座下路径与注册方式已变，搬测试会因路径断言失败，功能侧由 `constructCatalog` 的 41→45 断言覆盖。

### 4.8 服务端 CCTV 适配器（10 个，已删除）

`server/providers/cctv/` 下 `au-ca-west`、`ee-de`、`es-hk`、`finland-bc-texas`、`fl-a22-houston`、`nyc-toronto`、`uk-ca-east`、`us-de-wa`、`us-west`、`vegvesen`

理由：逐条核对后与上游单体式 `cctv/sources.js` **功能 100% 重复**，`git rm` 处理。文件仍在标签里，需要时可取回。

### 4.9 小程序相关（1 个，已迁出仓库）

`server/providers/mini-flights.js`、`wx-cloud/`

理由：小程序开发已彻底放弃。代码搬到 `D:\Hermes\gods-eye-miniprogram-server\`（含 `docs/` 两份工程档案），主工程不再保留。注意 `mini-flights.js` 在 fork 里本来就是死路由（被先注册的 `openSkyProxy` 抢占）。

### 4.10 Python 涂装管线（7 个，未搬）

`tools/import_csl.py`、`paint_all.py`、`paint_livery.py`、`bake_csl_liveries.py`、`build_airline_logos.py`、`download_airline_logos.py`、`build-livery-glb.mjs`、`build-livery-manifest.mjs`

理由：这套是「从 CSL 素材烘焙涂装 GLB」的旧管线，已被现成涂装资产（3376 个 GLB）+ `tools/build-csl-fleet.mjs` 取代。Python 链在新底座下没有入口。

---

## 五、仍未决

1. **8 个休眠服务端文件**：`earthquakes.js`、`imagery.js`、`traffic-flow.js`、`infra-static.js`、`aircraft/photo.js`、`transit-circuit.js`、`mini-speedup.js`、`common/ws-proxy-agent.js`。当前决定：**留着**（已提交、未挂载、零开销），要用时接一条 import。
2. **`npm ci` 拦截的 install 脚本**：`puppeteer`（不下载 Chromium，用已有缓存）、`vue-demi`（postinstall 未跑，理论上影响 Vue 版本导出切换）。构建与单测都过，运行时建议真机点几下确认。
3. **`C:\Users\13680\doubao-work\local-god`** 那份克隆仍落后上游 8286 提交、仍含已摘出的小程序代码，未处理。

---

## 六、验证基线

| 项 | 结果 |
|---|---|
| `npm run build` | 通过（47.8 s，退出码 0） |
| 关键单测（catalog / sourceComposition / viteBuild / fleetModels / liveryModels / aircraftType） | 67/67 |
| 涂装/机模视觉核验 | 数值侧已证（a320 clearance 5.6443、垂尾 +X）；真机 3D 已由用户确认通过 |
| 工作区 | 干净，无未跟踪文件 |