# 模块边界与职责

这份文档规定「每个模块只做自己的事」。它不是建议，是**测试会检查的硬规则**（`test/architecture.test.js`，`npm test` 会跑）。

## 分层

```
index.html / server.js          入口 + 静态文件服务
        │
   src/main.js                  组装层：路由、把能力注入 ctx
        │
   src/ui/*.js                  界面层：DOM、事件、页面状态
        │
   src/store.js                 数据层：localStorage、校验、统计
        │
   src/core/*.js                内核层：纯函数（解析、化简、单位、判题）
```

依赖只能**从上往下**，不能反过来，也不能横向乱连。

## 每个模块的职责

| 模块 | 只负责 | 不负责 |
| --- | --- | --- |
| `core/text.js` `tokenizer.js` `parser.js` `ast.js` | 把文本变成语法树 | 不知道题目、不知道页面 |
| `core/evaluate.js` `simplify.js` `latex.js` | 求值、化简、生成 LaTeX | 不修改数据、不存储 |
| `core/units.js` | 单位表与换算 | 不决定"这题用什么单位" |
| `core/judge.js` `core/target.js` `core/tools.js` | 判题、公式/方程组判分、工具清单 | 不碰 DOM、不读写存储 |
| `core/calculation.js` | 计算题的「量的池子」与分步计分 | 不判题、不碰 DOM |
| `core/question.js` | 题型显示标签与筛选分类 | 不判题、不碰 DOM |
| `store.js` | 题库读写、题库文件合并、字段校验、导入导出、统计 | 不渲染、不判题 |
| `ui/dom.js` | `h()` 建元素、KaTeX 渲染、toast | 不知道任何业务 |
| `ui/practice.js` | 练习页状态机与交互 | 不直接判题（调 core）、不直接存（调 store） |
| `ui/library.js` | 题库表单、列表、导入导出交互 | 不绕过 store 改数据 |
| `ui/stats.js` | 统计展示 | 不直接跳页（通过 `ctx.startWrongOnly`） |
| `main.js` | 路由、装配、注入 `ctx` | 不写业务逻辑 |
| `server.js` | 静态文件 + 打开浏览器 | 不处理任何业务请求 |

## 硬规则（测试强制）

1. **core 只能 import core**
2. **core 里不能出现** `document` / `window` / `localStorage` / `sessionStorage`
3. **store.js 只能 import core**，不能碰 DOM
4. **ui 只能 import**：`./dom.js`、`../core/*`、`../store.js`、`../sample.js`
5. **ui 之间不准互相 import**（跨页能力由 `main.js` 通过 `ctx` 注入）
6. **ui 不准直接读写** `localStorage`（必须走 store）
7. **main.js 不准 import 非 store/sample/ui 的东西**
8. **server.js 只能 import `node:` 模块**
9. **src/ 内部不能有循环依赖**

违反任何一条，`npm test` 会打印「哪个文件、哪条 import 越界」。

## 运行时接线

```js
// main.js
const ctx = {
  state,          // 全部数据
  root,           // 挂载点
  save(),         // 写回 localStorage
  render(),       // 重画当前页
  go(tab),        // 切页
  startWrongOnly, // 跨页能力：由 main 注入，ui 不互相 import
};
```

数据流只有一条：

```
用户操作 → ui 调 store 函数/更新 session → ctx.save() → ctx.render()
```

## 为什么这么定

- **core 不碰 DOM**：所以能在 node 里跑单元测试，也方便以后 1:1 搬到 C++。
- **ui 不互相 import**：否则 stats 依赖 practice、practice 又依赖 stats，很快变成循环依赖。
- **store 是唯一的数据出入口**：以后换 IndexedDB 或后端 API，只改 store 的 `loadState/saveState`。
- **main 只做装配**：页面之间怎么协作是 main 的事，页面自己不需要知道别的页面。

## 新增功能时放哪

| 你要加的东西 | 放哪 |
| --- | --- |
| 新的数学写法、函数、单位 | `core/`（tokenizer/evaluate/latex/units） |
| 新的判分规则 | `core/judge.js` 或 `core/target.js` |
| 新的字段 | `store.js` 的 `sanitizeQuestion` + 相关 ui 展示 |
| 新的页面 | `src/ui/你的页面.js` + `main.js` 注册标签页 |
| 跨页面按钮 | 在 `main.js` 里做成 `ctx.xxx`，页面只调 `ctx.xxx()` |
