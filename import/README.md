# 截图导入区

把学校系统里的题目截图丢进这个文件夹，我来读图、转成可以导入 StudyReview 的题库 JSON。

> 仓库里**不包含**任何题目截图（学校内容，避免版权/隐私问题）。克隆下来后截图是缺的，需要的话自己放回同名文件；题库 JSON 本身是完整的。

## 怎么放

1. 文件名随便起，但建议带序号：`理论力学-01.png`、`理论力学-02.png`
2. 一次 3~5 张就够，先小批量试，格式对了再批量来
3. 每张图尽量包含：**题干 + 已知条件（含单位）+ 问题**；如果有**标准答案或解析**，单独截一张，文件名加 `-答案`

## 截图小技巧

- `Win + Shift + S` 区域截图，直接存到桌面再拖进来
- 客户端窗口最大化，字号调大一点，避免公式糊
- 一张图只放一道题，别把两三道挤在一起
- 有受力图/几何图时，把图旁边的尺寸、角度标注也截进来

## 我会产出什么

一个 `questions.json`，可以直接用题库页的「导入 JSON」加载。格式：

```json
{
  "version": 1,
  "questions": [
    {
      "type": "formula",
      "subject": "理论力学",
      "chapter": "静力学",
      "kp": "约束反力",
      "prompt": "题干文字（含已知条件）",
      "lhs": "F_A",
      "answer": "…",
      "symbols": "F=力; l=长度"
    }
  ]
}
```

分步大题（已经支持，示例见 `轴向拉伸与压缩-1.json`）：

```json
{
  "type": "multi",
  "prompt": "题干",
  "image": "import/题图.png",
  "solution": ["标准解法第一行", "第二行"],
  "steps": [
    { "ask": "求轴力 F_N1", "kind": "numeric", "answer": "300", "unit": "kN", "points": 10 },
    { "ask": "求面积 A1", "kind": "numeric", "answer": "1765", "unit": "mm^2", "points": 10, "tolerance": 0.01 },
    { "ask": "求轴力表达式", "kind": "formula", "answer": "N/A", "points": 10 },
    { "ask": "选角钢型号", "kind": "accept", "accept": ["80×6", "70×7"], "points": 20 }
  ]
}
```

`kind` 说明：

| kind | 判法 |
| --- | --- |
| `numeric` | 按 `unit` 换算后比数值，默认容差 0.5%，可用 `tolerance` 改 |
| `formula` | 和 `answer` 判表达式等价（判公式那套） |
| `accept` | 文本题，命中 `accept` 里任意一个就算对（自动忽略 ×/x、空格、括号） |
| `choice` | 选择题，配 `choices` + `answerIndex` |

## 目标驱动题（试验，示例见 `轴向拉伸与压缩-目标版.json`）

```json
{
  "type": "target",
  "prompt": "题干",
  "image": "import/题图.png",
  "given": [
    { "symbol": "q", "label": "均布载荷", "value": "300", "unit": "kN/m" },
    { "symbol": "sigma_allow", "label": "许用应力", "value": "170", "unit": "MPa" }
  ],
  "locations": [{ "id": "rod1", "name": "杆 1（AD）" }],
  "targets": [
    {
      "tool": "axialForce",
      "location": "rod1",
      "symbol": "F_N1",
      "formula": "q*l/2",
      "unit": "kN",
      "points": { "formula": 5, "value": 5 }
    }
  ]
}
```

- 学生选「工具 + 位置」，系统才知道这一步是哪个量
- 学生要写**完整等式**：`F_N1 = q*l/2`；只写右边会被判错
- `formula` 里只写等号右边（如 `q*l/2`），标准值由引擎按 `given` 自动算出来
- `targets` 的顺序就是求值顺序，依赖要排在前面
- `tool` 的取值见 `src/core/tools.js`
- `symbol` 可以省略，系统按「工具 + 构件」自动生成（轴力 + 1 → `F_N1`）

## 方程组（试验，示例见 `简支梁-方程组.json`）

```json
{
  "type": "system",
  "prompt": "题干",
  "given": [{ "symbol": "F", "label": "集中力", "value": "10", "unit": "kN" }],
  "equationTypes": [
    { "id": "vertical", "name": "竖向合力为零" },
    { "id": "moment", "name": "对点取矩为零", "location": "point" }
  ],
  "points": [{ "id": "A", "name": "A 点" }, { "id": "B", "name": "B 点" }],
  "unknowns": [
    { "symbol": "F_A", "label": "A 支座反力", "value": "7.5", "unit": "kN", "points": 10 }
  ],
  "equations": [
    { "type": "moment", "location": "A", "label": "对 A 点取矩", "formula": "F_B*l - F*a", "points": 10 }
  ]
}
```

- `formula` 写成「整式 = 0」的左边即可（也可以写 `A = B`，引擎会移项）
- 判等按「同一个解集」：移项、乘常数、两边除以已知量都算对
- `unknowns` 是最后要填的未知量，`equations` 是标准方程；学生按「类型 + 位置」声明自己列的是哪条

## 一个前提

判题需要**标准答案**。如果截图里只有题目、没有答案/解析，那要么我们自己做一遍（慢），要么这类题只能当"看题"用，不能判分。所以优先截有答案的页面。
