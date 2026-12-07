# 改动指南：想改什么，从哪下手

这份文档解决一个具体问题：**你脑子里有个想法，但不知道打开哪个文件。**

先记住一句话：**改样子去 `ui/`，改判断去 `core/`，改数据去 `store.js`。**

---

## 0. 一张地图

```
你点击 / 输入
     │
     ▼
src/ui/*.js          界面：画 DOM、收事件、把状态存进 session
  practice.js          练习页（出题、提交、结果、下一题）
  library.js           题库页（表单、列表、导入导出）
  stats.js             统计页
  dom.js               h() 建元素、KaTeX 渲染
     │
     ▼
src/core/*.js        纯逻辑：不碰 DOM，node 里也能直接跑（所以能单测）
  text.js → tokenizer.js → parser.js → ast.js
  → simplify.js / latex.js / evaluate.js / judge.js
     │
     ▼
src/store.js         数据：题库和记录存进 localStorage
     │
     ▼
浏览器 localStorage
```

三条规则：

| 你要改的 | 去这里 | 改完必须做 |
| --- | --- | --- |
| 颜色、布局、文案、按钮 | `src/ui/` + `src/styles/app.css` | 刷新页面；跑一下 `/test/browser-smoke.html` |
| 判题规则、支持的写法、显示公式 | `src/core/` | `npm test`（这里一改就容易连锁反应） |
| 题目字段、存储、导入导出 | `src/store.js` | 检查老数据还能不能读 |

---

## 1. 每次改动都走这 6 步

1. **先确认现在是绿的**：`npm test`，15 组全过再动手
2. **找到最小的那个函数**：Ctrl+P 输文件名，或者 Ctrl+Shift+F 搜界面上那句话（最实用的一招——看到「载入示例题」，就全局搜「载入示例题」，直达代码）
3. **在函数上方加一行** `// TODO: 我要把这里改成 XXX`
4. **小步改**：一次别超过 20 行，改完立刻看结果
5. **再跑 `npm test`**：红了看断言的 `actual` / `expected`，那就是答案
6. **刷新浏览器**（Ctrl+F5）；UI 改动再开 `http://127.0.0.1:8123/test/browser-smoke.html` 看 20 项检查

> 心法：不要"通读代码再改"，而是"从入口顺藤摸瓜"。界面上的每个字都能搜到，搜到的那一行就是入口。

---

## 2. 「我想……」索引表

### 外观与文案

| 我想改 | 打开哪里 |
| --- | --- |
| 主色调（按钮、标签、聚焦光晕） | `src/styles/app.css` → `:root` 里的 `--accent`、`--accent-strong`、`--accent-soft` |
| 卡片圆角/阴影/间距 | `app.css` → `:root` 的 `--radius`、`--shadow`、`.card` |
| 顶栏标题、副标题、页脚 | `index.html` |
| 标签页的名字（练习/题库/统计） | `src/main.js` → `TABS` 数组 |
| 提交按钮文字 | `src/ui/practice.js` → `actionBar()` |
| 输入框下面的提示语 | `practice.js` → `answerArea()` 里的 `h('p', { class: 'answer-tip' }, ...)` |
| 空状态的文案 | `practice.js` → `emptyBankPanel()` / `noMatchPanel()` / `finishPanel()` |
| 结果面板的颜色/边框 | `app.css` → `.result-correct` / `.result-wrong` / `.badge-*` |

### 页面与流程

| 我想加/改 | 打开哪里 | 备注 |
| --- | --- | --- |
| 一个新的标签页 | `src/main.js` 的 `TABS` + `render()`，再新建 `src/ui/你的页面.js` | 页面函数签名统一是 `(root, ctx)` |
| 「上一题」按钮 | `practice.js` 的 `actionBar()` + 抄一个 `next()` 改成 `previous()` | 有完整示范，见第 3 节 A |
| 「跳过本题」 | `practice.js` → `actionBar()` + `next()` | 跳过不要记入 records |
| 出题顺序 / 只练某章 | `practice.js` → `rebuildQueue()`、`shuffle()` | 筛选条件在 `basePool()` |
| 结算面板 | `practice.js` → `finishPanel()` | |
| 记录每题用时 | `practice.js` → `submit()`，把 `Date.now()` 存进 records | 还要改 `store.addRecord` |
| 顶栏显示题库数量 | `main.js` → `renderNav()` | |

### 判题引擎

| 我想改 | 打开哪里 | 备注 |
| --- | --- | --- |
| 判「相等」的容差 | `core/judge.js` 顶部 `REL_TOL`（公式）/ `NUMERIC_TOL`（数值） | 改小会更严，误判风险变大 |
| 抽样组数 | `judge.js` → `WANTED_SAMPLES` / `MIN_SAMPLES` | |
| 错因提示（差几倍、符号反了） | `judge.js` → `explainMismatch()` | |
| 加一个新函数（如 `log2`） | `tokenizer.js` 的 `FUNCTIONS` + `evaluate.js` 的 `FUNCS` + `latex.js` 的 `FUNC_TEX` | 三处都要改，示范见第 3 节 B |
| 加一个新单位（kN·m 等） | `core/units.js` 的 `UNITS` 表 | 写 `['量纲', 到 SI 的系数]`，量纲名见 `DIM_NAMES` |
| 改分步题的判分规则 / 分值 | `core/judge.js` 的 `judgeMulti` / `judgeStep`；分值在题目 JSON 的 `steps[].points` | 改完记得加 `test/steps.test.js` 的断言 |
| 加/改工具（轴力、剪力…） | `core/tools.js` 的 `TOOL_GROUPS` | 工具名、符号、量纲要和单位表对得上 |
| 改计算题的分步流程 / 计分 | `core/calculation.js`、`ui/practice.js` 的 `calculationArea`；题目 JSON 的 `targets` / `unknowns` / `equations` | 规则见 [calculation.md](calculation.md) |
| 改公式步判分 | `core/target.js` 的 `judgeTargetStep`；题目 JSON 的 `given` / `targets` | 公式分和数值分是分开算的 |
| 改方程组步判分 | `core/target.js` 的 `judgeSystem`；题目 JSON 的 `unknowns` / `equations` | 残差 + 秩 + 自洽，规则见 [system.md](system.md) |
| 加一个新希腊字母 | `text.js` 的 `GREEK_UNICODE` + `tokenizer.js` 的 `GREEK_WORDS` + `latex.js` 的 `GREEK_TEX` | |
| 支持 `5%`、`千米` 之类 | `text.js` 的 `CHAR_MAP`，或 `tokenizer.js` 加规则 | 归一化是第一步 |
| 让 `σ1` 也认成 `sigma_1` | `tokenizer.js` 的希腊字母分支（`readSubscript` 调用处） | 只对希腊字母做，别动普通字母 |
| 符号名不一致时的提示 | `judge.js` → `judgeFormula()` 里 `missing` / `extra` 那段 | |
| 「没法判断」时允许自评 | `practice.js` → `resultCard()` + records 加字段 | 练习 #10 |
| 报错文案 | `core/errors.js`、`tokenizer.js` / `parser.js` 里的 `throw new ParseError(...)` | 报错带位置，别再改回去 |

### 题库与数据

| 我想加/改 | 打开哪里 | 备注 |
| --- | --- | --- |
| 加一个字段（难度、来源、标签） | `store.js` → `sanitizeQuestion()` → `library.js` 表单 → 展示处 | 有完整清单，见第 3 节 C |
| 编辑已有题目 | `library.js` 的 `draft` 回填 + `store.js` 新增 `updateQuestion()` | 练习 #5，目前只能删了重录 |
| 题库搜索 / 按章节筛选 | `library.js` → `listCard()` | 现在是按科目分组平铺 |
| 导入导出格式 | `store.js` → `exportJson()` / `importJson()` | 导入会重新生成 id，不会撞车 |
| 换存储（IndexedDB / 后端 API） | 只改 `store.js` 的 `loadState()` / `saveState()` | **保持这两个函数的签名，其他文件一行都不用动** |
| 兼容老数据 | `store.js` → `loadState()` + `sanitizeQuestion()` | 缺字段就补默认值，坏数据直接丢 |

### 统计

| 我想加 | 打开哪里 |
| --- | --- |
| 按章节 / 知识点统计 | `store.js` → `statsFor()` 加分组，`stats.js` 加一张表 |
| 错题本导出 CSV | `stats.js` → `wrongList()`，用 `Blob` 下载（抄题库页的导出） |
| 最近作答显示条数 | `store.js` → `statsFor()` 里 `slice(-12)` |
| 正确率趋势图 | `stats.js` 新写一个函数；数据从 `state.records` 按天分组 |

---

## 3. 三个完整示范

### A. 加「上一题」按钮（约 20 分钟）

**第 1 步**：在 `practice.js` 里 `next()` 旁边加：

```js
function previous(ctx) {
  if (session.index === 0) return;
  session.index -= 1;
  resetQuestionState(); // 清空输入、结果、选中项
  ctx.render();
}
```

**第 2 步**：改 `actionBar()` 的「已提交」分支：

```js
bar.append(
  h(
    'button',
    { class: 'btn btn-ghost', disabled: session.index === 0, onClick: () => previous(ctx) },
    '上一题',
  ),
);
bar.append(h('button', { class: 'btn btn-primary', onClick: () => next(ctx) }, '下一题'));
bar.append(h('button', { class: 'btn btn-ghost', onClick: () => retryCurrent(ctx) }, '重做本题'));
```

**第 3 步**：验收

- 第 2 题点「上一题」→ 回到第 1 题，输入框是空的、没有结果面板
- 第 1 题时按钮是灰的（`disabled`）
- `npm test` 仍然全过（这个改动不碰 core）

**想清楚一件事**：`session.answered` / `session.correct` 是"本轮计数"，回退不会减少它——这是有意的，不然反复重做能把正确率刷到 100%。

### B. 支持 `log2`（约 30 分钟）

**改三个文件，每个一行**：

```js
// 1. src/core/tokenizer.js
export const FUNCTIONS = new Set(['sqrt', 'sin', 'cos', 'tan', 'ln', 'log', 'log2', 'lg', 'exp', 'abs']);

// 2. src/core/evaluate.js 的 FUNCS
log2: { arity: 1, fn: Math.log2 },

// 3. src/core/latex.js 的 FUNC_TEX
log2: '\\log_{2}',
```

**不用动的部分**：`KNOWN_WORDS` 是从 `FUNCTIONS` 自动生成的，而且按长度倒序排过，所以 `log2` 不会被 `log` 抢先匹配。这个是 tokenizer 已经处理好的细节。

**加测试**（`test/engine.test.js`）：

```js
assert.equal(value('log2(8)'), 3);
assert.equal(tex(parse('log2(8)')), '\\log_{2}\\left(8\\right)');
```

**验收**：`npm test` 全过；练习页输入 `log2(8)` 预览显示成 log₂(8)，标准答案写 `log2(8)` 也能判对。

### C. 加「难度」字段（清单，约 40 分钟）

按这个顺序改，中间不会出现"页面崩了但不知道哪一步"：

1. `store.js` → `sanitizeQuestion()` 里加一行：
   ```js
   difficulty: Math.min(5, Math.max(1, Number(raw.difficulty) || 1)),
   ```
   （`sanitizeQuestion` 是白名单式赋值，不加这行，字段会被丢掉）
2. `library.js` → `draft` 加 `difficulty: 1`；`formCard()` 里加一个 1–5 的 `select`，`onChange` 写进 `draft`
3. `library.js` → `listCard()` 的 chips 里显示难度
4. `practice.js` → `questionCard()` 的 chips 里显示难度
5. 导入导出不用改：`exportJson()` 是整体展开，新字段自动带上
6. `npm test` + 刷新页面，存一道题看能不能读回来

---

## 4. 调试三招

**① 在浏览器 Console 里直接玩判题**

```js
const { judgeFormula } = await import('/src/core/judge.js');
judgeFormula('M*y/I_z', 'y*M/Iz');      // 看 verdict 和 reason
judgeFormula('2*N/A', '4*N/A').reason;  // 看"差 2 倍"的提示
```

**② 看语法树长什么样**

```js
const { parse } = await import('/src/core/parser.js');
console.log(JSON.stringify(parse('2x^2 + 1'), null, 2));
```

**③ 看原始存储**

```js
JSON.parse(localStorage.getItem('study-review:v1'));
```

另外：F12 → Sources → 在 `judge.js` 的 `if (!closeTo(...))` 那行下断点，做一道错题，看每一组代入值。

---

## 5. 六个坑

1. **`core/` 里不能出现 `document` / `window`**。这些文件要能在 node 里跑（测试依赖这一点）。要操作 DOM，把结果传回 `ui/` 再画。
2. **改 store 结构要兼容旧数据**。`sanitizeQuestion` 是白名单，加了字段记得在那里补默认值，否则老题目读出来没这个字段。
3. **KaTeX 必须在 module 之前加载**。`index.html` 里 `katex.min.js` 那行在 `main.js` 之前，顺序别调。
4. **别动 `vendor/`**。里面是原样的 KaTeX 发行文件，改了升级会很痛苦。
5. **`run.bat` 必须 CRLF**。上次双击闪退就是编辑器把它存成了 LF；`.editorconfig` 已经写了规则，但换编辑器后仍要留意。
6. **改判题一定跑 `npm test`，改 UI 一定开 smoke 页**。这两道保险花不了 10 秒，能省你半小时。

还有一个不是坑但容易误会：**`session` 是模块级变量，刷新页面就重置**。当前做到第几题不跨刷新保存，这是有意的简化。

---

## 6. 和 C++ 的接口在哪

`src/core/` 就是为移植准备的：全是纯函数、不碰 DOM、没有第三方依赖。

| JS | C++ 对应 | 难度 |
| --- | --- | --- |
| `core/text.js` | `text.cpp`（字符归一化） | ★ |
| `core/tokenizer.js` | `tokenizer.cpp` | ★★ |
| `core/parser.js` | `parser.cpp`（递归下降直接翻译） | ★★ |
| `core/evaluate.js` | `evaluate.cpp`（`std::pow`、`std::sqrt`） | ★ |
| `core/simplify.js` | `simplify.cpp`（递归 + 规范化） | ★★★ |
| `core/judge.js` | `judge.cpp`（随机数用 `std::mt19937`） | ★★★ |

**移植验收标准**：`test/engine.test.js` 里每一条断言，C++ 版本都要过。同一批用例、两种语言，才能证明搬得对。

再往上就是 `POST /api/judge`：前端只改 `practice.js` 里 `judgeQuestion(...)` 那一行，本地判题留作离线兜底。
