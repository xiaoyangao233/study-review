# 从这份代码学 JavaScript

这份文档不是语法教程，而是「读什么、想什么、动手改什么」。按顺序走一遍，这个项目里用到的 JS 基本就都见过了。

---

## 一、建议的阅读顺序

每步都标了「看的时候想什么」，带着问题读比从头看到尾有效得多。

### 1. `index.html` + `src/main.js`（约 10 分钟）

- `index.html` 里只有一个空 `<main id="view">`，所有界面都是 JS 建出来的。
- `main.js` 只做三件事：拿 `location.hash` 决定显示哪页、渲染顶栏、把 `state / save / go / render` 打包成 `ctx` 传给各个视图。
- 想一想：为什么视图函数都收 `(root, ctx)` 两个参数，而不是直接 import 全局变量？
  （答案：好测试、好复用；`test/browser-smoke.html` 就是自己造了个 `ctx` 跑起来的。）

### 2. `src/ui/dom.js`（15 分钟）

- `h(tag, props, ...children)` 是 30 行的「迷你 React」：创建元素、设属性、挂事件、塞子节点。
- 注意 `...children` 和 `children.flat(Infinity)`：为什么需要 flat？（因为调用处会写 `...items.map(...)` 和条件表达式，层级会嵌套。）
- 注意 `key.startsWith('on')` 那一段：`onClick` → `addEventListener('click')`。
- `renderMath` 里的 `globalThis.katex?.render`：可选链，KaTeX 没加载也不会炸。

### 3. `src/store.js`（15 分钟）

- `loadState` / `saveState` 就是 `localStorage.getItem` + `JSON.parse` 包一层 try/catch。
- `sanitizeQuestion` 是「外部数据不可信」的示范：字段类型、必填、选择题选项数量全都要校验，坏数据丢掉而不是让页面崩。
- `statsFor` 一次遍历 + `Map` 分组，是统计类代码的常见写法。
- 动手：在 Console 里执行 `localStorage.getItem('study-review:v1')` 看看原始字符串。

### 4. `src/core/text.js` → `tokenizer.js` → `parser.js`（1 小时，重点）

这是整个项目的核心，也是最像「编译原理」的部分。

- `text.js`：先做字符归一化。为什么要抢在 NFKC 前面处理 `²`？（因为 NFKC 会把 `x²` 变成 `x2`，那就成了 x 乘 2。）
- `tokenizer.js`：
  - 一个 `while (i < text.length)` 循环，每次吃掉一个 token。
  - `matchKnownWord` 为什么要按长度倒序？（`epsilon` 不能被切成 `e`+`psi`+`lon`。）
  - 为什么要判断「下一个字符不是字母数字」？（`sinx` 不能被当成 `sin`。）
  - 下标是「粘」在符号上的：`I_z` 是一个 token，不是三个。
- `parser.js`：递归下降。每个函数负责一档优先级，遇到更高优先级就调下一层：
  - `parseExpression` 管 `+ -`
  - `parseTerm` 管 `* /` 和隐式乘法
  - `parseUnary` 管正负号
  - `parsePower` 管 `^`（注意它调 `parseUnary`，所以 `2^-1`、`2^3^2` 都对）
  - `parsePrimary` 管数字、符号、函数调用、括号
- 想清楚一个例子：`-x^2` 为什么是 `-(x^2)` 而不是 `(-x)^2`？
- 动手：在 Console 里 `const { parse } = await import('/src/core/parser.js'); console.log(parse('2x^2'))`，展开看看树的形状。

### 5. `src/core/ast.js` + `evaluate.js`（20 分钟）

- `walk` 是标准的树遍历；`symbolsOf` 用 `Set` 去重。
- `evaluate` 就是一个大 switch，加上 `env`（符号 → 数值）和几个 `Math.*` 函数。
- 注意 `Math.pow(-1, 0.5)` 返回 `NaN`——判题时用它来表示「这组数算不了」。

### 6. `src/core/simplify.js`（40 分钟，值得细看）

- 先把加法和乘法「展平」成数组（`collectTerms` / `collectFactors`），处理完再重建树。
- `coefficientOf` 把 `2*x` 拆成 `{coef: 2, base: x}`，这样 `2x+3x` 才能合并成 `5x`。
- `rebuildSum` 里有几处细节：常数项单独累计、系数为 0 的项丢掉、首项是负数时把正项提前（否则显示成 `-a+b` 很难看）。
- `rebuildProduct` 的展开分支有个坑：数字系数在收集阶段被提出来了，展开时必须把它发回每一项，否则 `2*(x+3)` 会变成 `x+3`。（这个 bug 真出现过，测试里就有一条守着它。）
- 想一想：为什么化简**故意不**给乘法因子排序？（为了显示顺序符合书写习惯，比如保持 `E*A` 而不是 `A*E`。代价是结构判等命中率低一点，交给抽样兜底。）

### 7. `src/core/latex.js`（20 分钟）

- 输入是 AST 而不是原文，所以 `N*l/(E*A)` 才能变成 `\frac{Nl}{EA}`。
- `joinTex` 那几行解决的是 `\pi` + `r` 拼成 `\pir` 的问题——这是只有真跑过 KaTeX 才会发现的 bug，`test/latex-render.test.js` 就是为它写的。
- 想一想：为什么要自己写这个，而不是找个「文本转 LaTeX」的库？（因为要先有 AST；而且这正是练习递归 + 字符串处理的好机会。）

### 8. `src/core/judge.js`（30 分钟，最重要）

- 五个步骤都在文件头注释里，按顺序读。
- 注意 `makeRng`（mulberry32）：为什么判题要用固定种子？（同一道题每次结果稳定，测试可复现。）
- `explainMismatch` 里检测「整体差一个常数因子」：把几个样本的 `actual / expected` 都算出来，如果都一样就说明是系数背错了。这个提示比「错了」有用得多。
- 想一想：如果两个表达式只在 `x = 1` 处不等，抽样能发现吗？（很可能发现不了。这是抽样法的固有代价，文档里写进了「已知限制」。）

### 9. `src/ui/practice.js`（40 分钟）

- 模块级的 `session` 对象就是「练习页的全部状态」：当前筛选、队列、第几题、输入、结果。
- `ensureSession` 用一个「签名」判断要不要重建队列——只答了一题不能重建，否则结果就没了。
- `submit` 里：判题 → 写记录 → `ctx.save()` → `ctx.render()`。整个页面重画，简单粗暴但不容易出状态不一致的 bug。
- 单选题是个例外：它只改 class，不整页重画，否则焦点和动画都会跳。
- 找一找 `session.revealed` 控制了多少地方（输入框禁用、按钮切换、结果面板出现）。

### 10. `src/ui/library.js` + `stats.js`（30 分钟）

- 表单的 `draft` 对象：为什么输入时不重画页面，只更新 `draft`？（重画会丢焦点。）
- 只有「切换题型」这种结构性变化才 `ctx.render()`。
- `File.text()` + `Blob` + `URL.createObjectURL` 是浏览器里读写文件的固定套路，抄下来不亏。

---

## 二、JS 知识点 → 代码位置

| 知识点 | 去哪儿看 |
| --- | --- |
| ES 模块 `import/export` | 每个文件头部；`package.json` 的 `"type": "module"` |
| 箭头函数、闭包 | `practice.js` 的 `updatePreview`（捕获了 `preview` 和 `session`） |
| 递归 | `parser.js` 的四个 parse 函数、`ast.walk`、`simplify.simp` |
| 数组方法 `map/filter/find/some/every/flat` | `store.statsFor`、`practice.basePool`、`judge` 的 `filter` |
| `Map` / `Set` | `symbolsOf`、`statsFor` 的分组、`wrongIdSet` |
| 展开语法、解构 | `simplify.collectTerms`（`[...a, ...b]`）、`library.validateDraft`（`{ ...draft, choices }`） |
| 可选链 `?.`、空值合并 `??` | `dom.renderMath`、`judge`、`stats` 到处都有 |
| 模板字符串 | `judge.js` 里拼判题理由 |
| DOM：`createElement` / `append` / `classList` / `textContent` | `ui/dom.js` 全文 |
| 事件：`addEventListener`、`event.target`、`preventDefault` | `practice.js` 的输入框和 Enter、`library.js` 的表单提交 |
| 表单控件：`input/select/textarea/radio/checkbox/file` | `library.js`、`practice.js` 的 `filterBar` |
| `localStorage` + `JSON` | `store.js` |
| `Blob` + `URL.createObjectURL` + 下载 | `library.js` 的「导出 JSON」 |
| `File.text()` + `async/await` | `library.js` 的「导入 JSON」 |
| 伪随机数 | `judge.js` 的 `makeRng`（mulberry32） |
| 正则 | `text.js`、`tokenizer.js`、`latex.js` 的 `subTex` |
| 自定义错误 + `try/catch` | `core/errors.js`、`judge` 的解析兜底 |
| CSS 变量、Flex、Grid、媒体查询 | `styles/app.css`（`:root`、`.compare`、`@media`） |
| 测试 | `test/engine.test.js`（`node:test` + `assert`） |

---

## 三、12 道练习题

难度：★ 入门，★★ 需要读懂现有代码，★★★ 要自己设计一点东西。

### ★ 1. 换主题色

改 `src/styles/app.css` 的 `:root` 里 `--accent`、`--accent-strong`、`--accent-soft`。
**验收**：按钮、公式横幅、标签、输入框聚焦光晕同时变色——体会 CSS 变量的作用。

### ★ 2. 练习页加「上一题」

改 `src/ui/practice.js`：新增 `previous(ctx)`，在 `actionBar` 里加按钮。
**注意**：第一题时禁用；回到上一题要调 `resetQuestionState()`，不能带着上次的结果。
**验收**：答完两题后回到上一题，输入框是空的、没有结果面板。

### ★ 3. 顶部显示「本机题库大小」

改 `src/main.js` 的 `renderNav`，在「题库」标签后面加上题数，比如 `题库（8）`。
**验收**：删一题、切页面，数字跟着变。

### ★★ 4. 统计页加「按章节正确率」

改 `src/ui/stats.js`：用 `Map` 按 `subject + '/' + chapter` 分组，算每题的正确率。
**提示**：`statsFor` 只给了科目维度，章节要自己从 `ctx.state.records` + `questions` 里算。
**验收**：至少有两章数据时表格显示合理；没有作答的章节显示 `—`。

### ★★ 5. 题库支持「编辑」

改 `src/ui/library.js` + `src/store.js`：
- 列表每行加「编辑」，把题目塞回 `draft` 并滚到表单
- 保存时如果是编辑，就替换而不是新增（在 store 里加 `updateQuestion`）
**验收**：改完题干，题目数量不变。

### ★★ 6. 支持 `log2` 和 `arcsin`

改 `src/core/tokenizer.js` 的 `FUNCTIONS`、`src/core/evaluate.js` 的 `FUNCS`、`src/core/latex.js` 的 `FUNC_TEX`。
**提示**：`KNOWN_WORDS` 是由 `FUNCTIONS` 自动生成、并按长度倒序排的，所以 `log2` 不会被 `log` 抢先匹配。真正的坑是**三处缺一不可**：词法（tokenizer）、求值（evaluate）、排版（latex），少改一处就会出现"能算但显示成 `\operatorname{log2}`"或者"显示对了但算不出来"。
**验收**：`log2(8)` 求值等于 3，排版显示成 `\log_{2}(8)`；测试里加断言。

### ★★ 7. `x*x` 化简成 `x^2`

改 `src/core/simplify.js` 的 `rebuildProduct`：把相同因子的出现次数统计出来，变成乘方。
**验收**：`x*x` 化简显示 `x^2`；`x*x*x` 是 `x^3`；`2*x*x` 是 `2x^2`；原有测试全过。

### ★★ 8. 让结构判等命中更多

现在 `M*y/I_z` 和 `y*M/I_z` 是靠抽样判对的（`kind: 'sample'`）。想办法让 `kind` 变成 `'structure'`。
**提示**：比较时用一个「排序后的 key」，显示仍然保留原顺序（`format()` 只用于比较，`tex()` 只用于显示）。
**验收**：`judgeFormula('M*y/I_z','y*M/I_z').kind === 'structure'`；界面显示顺序不变。

### ★★ 9. 支持百分号

`5%` → `0.05`。改 `src/core/text.js`（或 tokenizer）。
**验收**：数值题标准答案 `5%`，输入 `0.05` 判对；输入 `5` 判错。

### ★★★ 10. 「没法自动判断」时允许自评

改 `src/ui/practice.js`：`result.verdict === 'unknown'` 时显示「我认为对 / 我认为错」两个按钮，选了之后更新这条记录（`records` 里加 `manual: true`）。
**验收**：统计页能区分自动判对和自评对；自评的题也进错题本逻辑。

### ★★★ 11. 试卷模式

新增 `src/ui/paper.js` 和 `#paper` 路由：
- `state.papers: [{id, title, questionIds}]`
- 按顺序出题，最后给「得分 + 逐题结果」
**提示**：练习页的 `session` 逻辑可以复用大半，但「答完立刻给反馈」要改成「交卷后统一给」。
**验收**：一张 5 题的卷子，交卷后能看到每题对错和总分。

### ★★★ 12. 把判题放到 Web Worker

新建 `src/core/judge.worker.js`，把 `judgeFormula` 做成异步调用，`practice.js` 改成 `await`。
**目的**：理解主线程 / Worker 的边界，以及为什么「纯函数好搬」。
**验收**：判题仍然正确；在 Console 里 `performance.now()` 对比一下有没有意义（数据量小时可能没差别，想清楚为什么）。

---

## 四、调试技巧

**1. 直接在 Console 里玩引擎**

```js
const { judgeFormula } = await import('/src/core/judge.js');
console.table(judgeFormula('M*y/I_z', 'y*M/Iz'));
judgeFormula('2*N/A', '4*N/A').reason;   // 看「差常数因子」提示
```

**2. 看语法树**

```js
const { parse } = await import('/src/core/parser.js');
console.log(JSON.stringify(parse('2x^2 + 1'), null, 2));
```

**3. 看原始存储**

```js
JSON.parse(localStorage.getItem('study-review:v1'));
```

**4. 断点**

Chrome F12 → Sources → 打开 `src/core/judge.js`，在 `if (!closeTo(...))` 那行下断点，然后去做一道错题，看每一次代入的值。

**5. 先写测试再改**

改 `core/` 之前，先在 `test/engine.test.js` 里写一条会失败的断言，改到它通过。比在浏览器里手点十遍快得多。

---

## 五、如果要把引擎搬到 C++

这份代码是照着「能直接翻译」写的，几个对应关系：

| JS | C++ 建议 |
| --- | --- |
| `tokenize()` 返回对象数组 | `struct Token { enum Type; std::string text; double value; size_t pos; }`，用 `std::vector<Token>` |
| AST 对象 `{type, left, right}` | `struct Node { enum Kind; std::string name; double value; std::unique_ptr<Node> left, right; std::vector<std::unique_ptr<Node>> args; }` |
| `Map` / `Set` | `std::unordered_map` / `std::unordered_set` |
| `evaluate(ast, env)` | `double eval(const Node&, const std::unordered_map<std::string,double>&)` |
| `Math.pow` | `std::pow` |
| `mulberry32` | `std::mt19937` + `std::uniform_real_distribution` |
| 抛异常 `ParseError` | 自定义 `struct ParseError : std::runtime_error`，带 `pos` |
| `JSON.stringify` | 引一个单头文件 JSON 库（nlohmann/json） |
| 浏览器 `fetch` | 用 cpp-httplib 之类的轻量库开 `POST /api/judge` |

**顺序建议**：先只搬 `tokenizer + parser + evaluate`（能算数值就行），跑通 `N/A` → 1；再加 `simplify` 和抽样判等；最后再包 HTTP。每搬一个模块，用 JS 那边的 `test/engine.test.js` 当验收清单——同一批断言，两边都要过。

一个提醒：C++ 里字符串是 UTF-8 字节，中文报错文案没问题，但 `σ` 这种字符的「一个字符」和 JS 的「一个 code point」不是一回事，下标解析要按字节边界处理（或者干脆只支持 ASCII 希腊字母名，把 Unicode 输入在前端就归一化掉）。
