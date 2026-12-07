# 题目存放：文件题库 + 本地记录

从 2026-12-07 起，题目不再只活在浏览器的 `localStorage` 里，而是「题库文件 + 本地新增」合并。

---

## 1. 两个题库文件

| 文件 | 是否提交 | 放什么 |
| --- | --- | --- |
| `data/questions.json` | ✅ 公开仓库 | 自己出的题、无版权/隐私问题的题 |
| `data/local/questions.json` | ❌ 被 `.gitignore` 忽略 | 学校题、含截图/版权的题，只在本机 |

格式和「题库页 → 导出 JSON」完全一样：

```json
{
  "version": 1,
  "questions": [
    {
      "id": "q_20261207_beam01",
      "type": "formula",
      "subject": "材料力学",
      "chapter": "弯曲应力",
      "kp": "最大正应力",
      "prompt": "……",
      "answer": "M*y/I_z"
    }
  ]
}
```

**`id` 必须写，而且不能重复。** 没有 id 的题每次加载都会生成新 id，作答记录会对不上；`npm run validate` 会报 ⚠。

## 2. 加载顺序和合并规则

`src/main.js` 启动时 `await loadBank()`：

1. 读 `data/questions.json`（公开）；
2. 读 `data/local/questions.json`（私有，存在才读）；
3. 读 `localStorage`（上次保存的题库 + 本地新增）；
4. 合并：

- 文件里的题按 **id** 覆盖同 id 的本地副本（文件是唯一来源）；
- 上次在 `bankIds` 里、这次文件里没有的题 → 视为从文件删除，本地副本也丢掉；
- 本地新增（不在 `bankIds` 里）保留；
- 合并结果写回 `localStorage`，`bankIds` 更新为当前文件里的 id。

文件不存在、离线、GitHub Pages 上没有 `data/local/`，都会自动退回 `localStorage`，不会白屏。

## 3. 把现在的题库搬到文件

1. 打开「题库」页 → **导出 JSON**（导出的题会带 id）；
2. 把下载的文件放到 `data/local/questions.json`（学校题）或 `data/questions.json`（自编公开题）；
3. 刷新页面；
4. 跑 `npm run validate` 确认没有重复 id / 坏题。

因为 id 保留，本地副本会被文件版覆盖，不会出现重复题。

## 4. 校验

```bash
npm run validate
```

检查：JSON 能否解析、每道题能否过 `sanitizeQuestion`、id 是否缺失/重复、各题型数量。有问题退出码为 1。

## 5. 记录还在本地

作业记录 `records` 仍然只存 `localStorage`，不写题库文件：

- 换设备不会带过去；
- 清缓存会丢；
- 题目文件更新不会影响已有记录（按 id 关联）。

需要的话，下一步可以加「导出含记录的备份 / 导入合并记录」，或者上后端。

## 6. 公开 / 私有的边界

- 公开仓库只放 `data/questions.json`，建议只放自己出的、不带学校截图和原题截图的题；
- 学校题、含版权的题放 `data/local/`，不会进 git；
- 题图仍然只是路径（`question.image`），不嵌入 JSON；公开仓库里没有的图会自动隐藏。

## 7. 还没做

- 没有自动同步 / 后端；多设备仍靠文件或导出 JSON；
- 没有图片上传/内嵌，题图仍是本地相对路径；
- 没有题库搜索/筛选（练习页有科目/章节/题型筛选，题库页还只有分组列表）；
- 题库表单还不能建计算题（只能 JSON）。
