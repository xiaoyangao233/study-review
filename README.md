# StudyReview

一个用来练「公式 / 答案批改」的最小可用版本（MVP）。

核心不是界面，而是**自己写的一整套解析和判等**：把 `N/A`、`M*y/I_z` 这种手写表达式切成词、解析成语法树、化简、最后判断两个表达式是不是同一个东西。KaTeX 只负责把结果排得好看，判题逻辑一行都没用它。

![方程组模式](docs/screenshot-system.png)

- 纯前端，零构建：HTML + CSS + 原生 ES 模块
- 双击 `run.bat` 就能用，离线可用（KaTeX 已放进 `vendor/`）
- 题库存在浏览器 `localStorage`，可导入 / 导出 JSON
- 题型：公式填空、数值、选择、分步、计算题（每一步自由选公式 / 方程组）
- 学习向：关键代码都有中文注释，配套 [学习路线](docs/learning-path.html)、[改动指南](docs/change-guide.html)、[架构约定](docs/architecture.md)
- 会话记录与交接：[SESSION.md](SESSION.md)

---

## 30 秒跑起来

```
双击 run.bat            →  自动打开 http://127.0.0.1:8123/
```

第一次打开题库可能为空（`data/questions.json` 默认是空的；如果放了 `data/local/questions.json` 会自动合并）。两种方式开始：

1. 去「题库」页点 **载入示例题**（8 道材料力学 / 大学物理的题）
2. 自己录一道：填题干、等号左边、标准答案，保存

自己录的题存在浏览器里；想放进题库文件，见 [题目存放](docs/storage.md)。

练习页输入答案后按 **Enter** 或点提交。

**窗口一闪就没 / 打不开？**

- 黑窗口里应该有一行 `===> http://127.0.0.1:8123/ <===`。浏览器没自动弹，就把这个地址手动粘到浏览器里。
- 窗口直接闪退：多半是 `run.bat` 被编辑器保存成了 LF 换行（cmd 只认 CRLF），用 VS Code 右下角把 `LF` 切成 `CRLF` 再保存。
- 黑窗口别关，关掉就等于停止服务；中文显示成乱码不影响使用，地址是纯 ASCII 的。

跑测试：

```
npm test                →  85 个测试，覆盖词法 / 语法 / 化简 / LaTeX / 判题 / 单位 / 计算题计分 / 分类标签 / 示例题
```

浏览器端还有三个自测页：<http://127.0.0.1:8123/test/browser-smoke.html>（基础流程，20 项检查）、<http://127.0.0.1:8123/test/calc-smoke.html>（计算题：方程组步 + 公式步）、<http://127.0.0.1:8123/test/nav-smoke.html>（不交卷跳题，草稿保留）。标题会变成 PASS / FAIL。

> 端口被占用会自动往后找 8124、8125……看黑窗口里打印的地址。
> 想不自动开浏览器：`set NO_OPEN=1` 再 `node server.js`。
> 没装 Markdown 编辑器？双击 `README.html` 或 `docs/learning-path.html`，浏览器直接看排版好的版本。

---

## 开发环境（VS Code）

用 VS Code **打开 `StudyReview` 文件夹**（不是拖单个文件），仓库里的配置会自动生效：

| 文件 | 作用 |
| --- | --- |
| `jsconfig.json` | 打开 `checkJs`，用 VS Code 自带的类型检查抓错（拼错属性名、参数传错），不用装 TypeScript |
| `.prettierrc` | 格式化规则：单引号、分号、2 空格、行宽 110 |
| `.editorconfig` | 统一缩进/换行；`*.bat` 强制 CRLF（run.bat 踩过 LF 的坑） |
| `.vscode/settings.json` | 保存时自动格式化、把 `vendor/` 排除出搜索 |
| `.vscode/extensions.json` | 推荐插件列表，打开项目会提示「全部安装」 |

第一次打开装两个插件就够了：

- `esbenp.prettier-vscode` —— 保存自动格式化（不装的话保存不会变格式）
- `usernamehw.errorlens` —— 错误直接显示在出错行行尾

想手动跑一遍类型检查（需要 Node）：

```
npx -p typescript tsc -p jsconfig.json --noEmit
```

现在这个配置下是 **0 个错误**。以后想给某个文件加强检查，可以在文件顶部加一行 `// @ts-check`。

---

## 现在能做什么

| 能力 | 说明 |
| --- | --- |
| 公式题 | 输入 `N/A`、`M*y/I_z`、`b*h^3/12`、`2*pi*r` 之类，判「写法不同但等价」 |
| 数值题 | 输入一个数，按相对误差 1e-6 比较 |
| 选择题 | 选项本身也支持公式写法，会排版显示 |
| **分步大题** | 一题拆成多个得分点（数值 / 公式 / 选型），逐步判、给总分和过程分；支持题图和可展开的标准解法 |
| **计算题** | 有 `targets` 的题；**每一步自由选公式或方程组**，提交步骤不立刻给分，点「完成本题」后统一判分。公式步选工具+位置、写完整等式和数值；方程组步用同一套工具栏选未知量、写任意方程、填值。步骤可单独删除 |
| **做题过程** | 顶部「← 上一题 / 下一题 →」随时跳，**不交卷也能跳**；每道题的输入、步骤、已判结果按题目 id 保留，跳回来接着做 |
| **分类与筛选** | 练习页按科目 / 章节 / 题型筛；题库按「科目 → 章节」分组；卡片带题型、章节、知识点标签 |
| **题库存放** | 公开题库 `data/questions.json` + 私有 `data/local/questions.json`（gitignore）；启动时按稳定 id 合并，记录仍本地；`npm run validate` 校验 |
| **方程组判分** | 代标准解查方程对不对、对未知量求秩查够不够、代你自己的数查自洽；错方程 / 多余方程扣分；对 B 点取矩不再要求题目列出 |
| **单位** | 数值步骤按题目单位判：写 `1765 mm^2`、`1.765e-3 m^2` 或只写 `1765` 都算对；量纲不对会指出来 |
| 判题反馈 | 正确 / 错误 / 部分正确 / **没法自动判断**；错误时给反例代入表；整体差常数因子会点出来 |
| 题库 | 手动录题、删题、导入 / 导出 JSON（带 id 会更新而不是重复）、一键示例题 |
| 统计 | 总正确率、分科目正确率、最近作答、错题本（可一键只练错题） |

---

## 目录结构

```
StudyReview/
├─ run.bat                 双击启动（调用 node server.js）
├─ server.js               90 行静态文件服务器：给浏览器发文件、自动开浏览器
├─ index.html              页面骨架：顶栏 + <main id="view">
├─ package.json            只用来声明 "type": "module" 和两个 npm script
├─ jsconfig.json           VS Code 类型检查（checkJs: true）
├─ .prettierrc             格式化规则；.prettierignore 排除生成文件
├─ .editorconfig           缩进/换行约定（.bat 强制 CRLF）
├─ .vscode/                推荐插件 + 保存自动格式化
├─ SESSION.md              会话记录与交接（决策、坑、未决问题）
│
├─ src/
│  ├─ main.js              入口：hash 路由（#practice / #library / #stats）
│  ├─ store.js             题库读写（localStorage）、增删、导入导出、统计
│  ├─ sample.js            8 道示例题
│  │
│  ├─ core/                ★ 判题引擎，和浏览器无关，node 也能直接跑
│  │  ├─ text.js           输入归一化：全角括号、×、x²、σ → sigma
│  │  ├─ tokenizer.js      词法分析：字符串 → token 数组
│  │  ├─ parser.js         语法分析：token → AST（递归下降）
│  │  ├─ ast.js            遍历、取符号、格式化
│  │  ├─ evaluate.js       代值求值（判题抽样、数值题都用它）
│  │  ├─ units.js          单位表 + 换算（kN、mm^2、MPa…）
│  │  ├─ tools.js          工具清单（轴力/剪力/弯矩/应力…全量候选）
│  │  ├─ target.js         公式/方程组判分：公式 → 数值 → 诊断
│  │  ├─ calculation.js    ★ 计算题：量的池子 + 分步计分（公式/方程组）
│  │  ├─ question.js       题型标签与筛选分类
│  │  ├─ simplify.js       化简：常数折叠、合并同类项、单向展开
│  │  ├─ latex.js          AST → LaTeX 字符串（自己写，不是调库）
│  │  └─ judge.js          ★ 判等：结构比较 + 随机取样；多步题按得分点判
│  │
│  ├─ ui/
│  │  ├─ dom.js            h() 建元素、KaTeX 渲染、toast
│  │  ├─ practice.js       练习页（计算题分步：公式/方程组 → 步骤卡 → 完成）
│  │  ├─ library.js        题库页（表单 + 列表 + 导入导出）
│  │  └─ stats.js          统计页
│  └─ styles/app.css       全部样式，配色变量集中在 :root
│
├─ data/
│  ├─ questions.json       公开题库（提交）
│  └─ local/               私有题库（gitignore，放学校题）
│     └─ questions.json
│
├─ import/                 题目截图 + 导入用的 JSON
│  ├─ 轴向拉伸与压缩-1.json  分步题（8 个得分点）
│  ├─ 轴向拉伸与压缩-目标版.json  计算题（4 个可判目标，公式步）
│  ├─ 简支梁-方程组.json    计算题（2 个方程 + 2 个未知量，公式/方程组步都能走）
│  └─ *.png                题目 / 答案截图（本地用，不提交到公开仓库）
│
├─ test/
│  ├─ engine.test.js       引擎单元测试（node --test）
│  ├─ steps.test.js        多步题 + 单位判分的测试
│  ├─ calculation.test.js  计算题量池 + 分步计分测试
│  ├─ question.test.js     题型标签 / 筛选分类测试
│  ├─ bank.test.js         题库文件合并 / 稳定 id 导入测试
│  ├─ latex-render.test.js 用 node:vm 跑 KaTeX，确认生成的 LaTeX 不报错
│  ├─ browser-smoke.html   浏览器端基础流程自测（真 DOM、真点击）
│  ├─ calc-smoke.html      计算题分步流程自测（方程组步 + 公式步）
│  └─ nav-smoke.html       不交卷跳题 / 草稿保留自测
│
├─ vendor/katex/           本地 KaTeX（js + css + woff2 字体，离线可用）
├─ docs/
│  ├─ learning-path.md     读代码顺序、JS 知识点对照、12 道练习题
│  ├─ learning-path.html   上面这份文档的网页版（双击可看）
│  ├─ change-guide.md      ★ 想改功能时查的表：需求 → 文件 → 函数
│  ├─ change-guide.html    上面这份的网页版
│  ├─ architecture.md      ★ 模块边界硬规则（测试会检查）
│  ├─ tools.md             工具清单（按材料力学章节）
│  ├─ calculation.md       ★ 计算题：分步公式/方程组 + 计分规则
│  ├─ system.md            方程组的判分规则（残差 + 秩 + 自洽）
│  ├─ storage.md           题目存放：文件题库 + 本地记录 + 导入合并规则
│  ├─ ideas.md             想法记录（AI 生成题图 + 截线放置等）
│  └─ screenshot-system.png README 里的截图（方程组模式）
├─ tools/build-docs.ps1    md → html（改了文档跑一下，需要 Node）
├─ README.html             README 的网页版
```

---

## 判题是怎么做的

```
用户输入 "M*y/Iz"           标准答案 "M*y/I_z"
        │                          │
        ├── normalizeText ─────────┤   全角/×/上标/希腊字母统一
        ├── tokenize ──────────────┤   切成 idents / ops / parens
        ├── parse ─────────────────┤   递归下降 → AST
        │                          │
        ├── 符号集合比较 ───────────┤   不一样 → 直接判错，并说清差哪个符号
        ├── simplify + 比字符串 ────┤   完全一致 → 结构等价，判对
        ├── 纯数值？直接算 ─────────┤   两边都没字母 → 比数值
        └── 代入 24 组随机数 ───────┘   每组都相等 → 判对
                                      任意一组明显不等 → 判错 + 反例
                                      能算的组数 < 6 → 「没法自动判断」
```

几个设计取舍，值得理解：

1. **不比字符串，比函数**。`N/A`、`N/A*1`、`N*(1/A)` 是同一个函数，所以判对。
2. **抽样而不是全符号推导**。全符号化简（分数、根式、三角恒等）非常难写；而随机取 24 组数几乎不可能让错误公式恰好相等。代价是：只在个别点不等的表达式可能漏判（见「已知限制」）。
3. **宁可不判，也不乱判**。总踩定义域（比如全是负数的 sqrt）时就返回「没法自动判断」，而不是猜。
4. **固定随机种子**。同一道题每次判题结果稳定，测试可复现，学生也不会看到忽对忽错。
5. **符号名必须一致**。`M*y/I_p` 和 `M*y/I_z` 判错并提示「标准答案里还有 I_z」。这是故意的：考试里符号写错本来就该扣分，而且能给出很具体的反馈。

---

## 答案书写规则

| 想写 | 就写 | 说明 |
| --- | --- | --- |
| 乘 | `N*A`、`N A`、`N*A` 都行 | 连写、空格、`*` 等价；`2x` 也是 2 乘 x |
| 除 | `N/A`、`\frac` 那样不必 | 支持 `N/(E*A)`、`N/E/A`（左结合） |
| 乘方 | `h^3`、`x^-1` | 右结合：`2^3^2 = 2^(3^2)` |
| 根号 | `sqrt(2)`、`sqrt(b^2-4*a*c)` | 必须带括号 |
| 函数 | `sin(x)`、`cos`、`tan`、`ln`、`log`（以 10 为底）、`lg`、`exp`、`abs` | 必须带括号 |
| 希腊字母 | `sigma`、`tau`、`epsilon` 或直接 `σ`、`τ`、`ε` | 两种写法会被认成同一个符号 |
| 下标 | `I_z`、`sigma_1`、`epsilon_0`、`tau_max` | 下划线后面接字母/数字 |
| 常数 | `pi` 或 `π` | 目前只有这一个内置常数 |
| 数字 | `3`、`3.14`、`.5`、`1e-3` | 支持科学计数法 |
| 等号 | 写不写都行 | 写了 `σ = N/A` 只取右边 |

**常见坑**

- `bh` 是 `b` 乘 `h`，不是名字叫 `bh` 的符号。多字母的符号只有希腊字母名（`sigma`）能整体识别。
- `I_z` 和 `Iz` 不是同一个东西：后者会被读成 `I` 乘 `z`。所以符号提示里给了可点击的小按钮，点一下就是标准写法。
- `sin^2(x)` 这种写法不支持（`^` 作用在函数名上没意义）。要写 `sin(x)^2`。
- 不认识 `∫`、`∑`、`f'(x)`、矩阵、单位（`18 kN·m` 的数值题只填 `18`）。

---

## 数据长什么样

一道公式题：

```json
{
  "type": "formula",
  "subject": "材料力学",
  "chapter": "扭转",
  "kp": "最大切应力",
  "prompt": "写出圆轴扭转时横截面上的最大切应力公式。",
  "lhs": "τ_max",
  "answer": "T/W_p",
  "symbols": "T=扭矩; W_p=抗扭截面系数"
}
```

一道选择题：

```json
{
  "type": "choice",
  "subject": "材料力学",
  "prompt": "第一强度理论的相当应力是？",
  "choices": ["sigma_1", "sigma_1 - sigma_3"],
  "answerIndex": 0
}
```

- `symbols` 用分号分隔，练习时会变成可点击的符号按钮。
- 导出的 JSON 里是 `{ version, exportedAt, questions }`，导入只加题、不覆盖，id 会重新生成。
- 作答记录 `records: [{questionId, at, verdict, userText}]` 留在浏览器里，不参与导出。

---

## 测试

```
npm test
```

覆盖：

- `text.js` 的归一化、`tokenizer` 的切词、`parser` 的优先级 / 右结合 / 隐式乘法 / 报错文案
- `simplify` 的合并同类项、去冗余、展开，以及「化简前后数值不变」的属性测试
- `latex` 生成的字符串，以及在 `node:vm` 里真跑一遍 KaTeX 渲染
- `judge` 的等价判对（`M*y/I_z` vs `y*M/I_z`、`N*l/(E*A)` vs `N*l/E/A`）、判错、差常数因子提示、语法错误、数值题、选择题
- 8 道示例题「拿标准答案自判为对」

改完引擎记得 `npm test`；浏览器流程改动后打开 `/test/browser-smoke.html` 看一眼。

---

## 已知限制

- 符号名严格区分大小写和下划线（`E` ≠ `e`，`I_z` ≠ `Iz`）。
- 抽样判等对「几乎处处相等、个别点不等」的表达式可能误判；定义域不一致时可能给「没法自动判断」。
- 三角函数、对数只做数值比较，不做恒等式化简（`sin(x)^2+cos(x)^2` vs `1` 能判对，但显示不会化简成 1）。
- 不支持：积分号、求和号、导数撇号、不等式、分段函数、复数。
- 单位表只收了工科常用单位（见 `src/core/units.js`），表里没有的单位会说「不认识」，不会瞎猜。
- 计算题的公式步必须写成完整等式（`F_N1 = ……`），只写右边会被判错——这是按"和考试一致"的要求做的。
- 计算题分步：步骤提交后不能单独删除，只能「重做本题」整题清空；方程组步的秩按标准解处线性化算，非线性方程只在附近成立。
- 目标模式暂不支持「选型」这种文本答案（80×6 之类），选型继续用分步大题。
- 分步大题里，前面算错不会自动"带过去"：后面步骤仍按标准值判，所以一步错会连锁扣分（标准解法可以展开对照）。
- 题库在浏览器本地，换浏览器 / 清缓存就没了；想带着走请用导出 JSON。
- 没有多用户、没有云端同步（这是下一步的事）。

---

## 下一步

**先把学习任务做掉**：见 [学习路线](docs/learning-path.html)（[Markdown 源文件](docs/learning-path.md)），里面有 12 道从易到难的练习，每道都写了改哪个文件、验收标准是什么。

**然后接 C++ 后端**（你提到的方向）。现在的结构就是按「以后换后端」准备的：

1. `src/core/*` 是纯函数、不碰 DOM，可以 1:1 搬到 C++（`tokenizer.cpp` / `parser.cpp` / `simplify.cpp` / `judge.cpp`）。
2. 抽一个接口出来，比如：

   ```
   POST /api/judge
   { "answer": "M*y/I_z", "user": "y*M/Iz", "type": "formula" }
   →  { "verdict": "correct", "kind": "sample", "reason": "…", "samples": [...] }
   ```

   前端只改 `practice.js` 里 `judgeQuestion(...)` 那一处，本地判题保留做离线兜底。
3. 题库再往后挪到后端（SQLite 或一个 JSON 文件），前端 `store.js` 换成 `fetch`。

**再往后的盘子**（你最初说的「知识点、试卷、资料」）：

- 知识点：一题可以挂多个 `kp`，统计按 `kp` 聚合，做「知识点掌握度」
- 试卷：`papers: [{id, title, questionIds, timeLimit}]`，练习页加一个「整卷模式」
- 资料：题目关联笔记 / 讲义链接，或者直接支持 Markdown 资料页
