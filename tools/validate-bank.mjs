#!/usr/bin/env node
// 题库文件体检：检查 data/questions.json（公开）和 data/local/questions.json（私有）。
//
// 用法：npm run validate
// 检查项：JSON 能否解析、题目能否过 sanitize、id 是否缺失/重复、题型统计。
// 有不合格题或重复 id 时退出码为 1。
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { sanitizeQuestion } from '../src/store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = [
  ['data/questions.json', true],
  ['data/local/questions.json', false],
];

let failed = 0;
const ids = new Map();

for (const [file, required] of FILES) {
  const full = path.join(ROOT, file);
  if (!existsSync(full)) {
    console.log(`${required ? '✗' : '·'} ${file}：${required ? '不存在（公开题库必须有）' : '不存在（跳过）'}`);
    if (required) failed += 1;
    continue;
  }

  let data;
  try {
    data = JSON.parse(readFileSync(full, 'utf8'));
  } catch (error) {
    console.log(`✗ ${file}：JSON 解析失败：${error.message}`);
    failed += 1;
    continue;
  }

  const list = Array.isArray(data) ? data : data?.questions;
  if (!Array.isArray(list)) {
    console.log(`✗ ${file}：找不到 questions 数组`);
    failed += 1;
    continue;
  }

  const counts = {};
  let valid = 0;
  let missingId = 0;

  list.forEach((raw, index) => {
    const label = raw?.id || `第 ${index + 1} 题`;
    if (!raw || typeof raw !== 'object') {
      console.log(`✗ ${file} ${label}：不是对象`);
      failed += 1;
      return;
    }
    if (!raw.id) missingId += 1;
    const clean = sanitizeQuestion(raw);
    if (!clean) {
      console.log(`✗ ${file} ${label}：过不了 sanitize（缺题干/答案或字段不合法）`);
      failed += 1;
      return;
    }
    if (ids.has(clean.id)) {
      console.log(`✗ ${file} ${label}：id 和 ${ids.get(clean.id)} 重复`);
      failed += 1;
    } else {
      ids.set(clean.id, file);
    }
    counts[clean.type] = (counts[clean.type] ?? 0) + 1;
    valid += 1;
  });

  const typeText = Object.entries(counts)
    .map(([type, count]) => `${type} ${count}`)
    .join('，');
  console.log(
    `${missingId ? '⚠' : '✓'} ${file}：${valid}/${list.length} 题可用${typeText ? `（${typeText}）` : ''}${
      missingId ? `；${missingId} 题没有 id（每次加载会生成新 id，务必补上）` : ''
    }`,
  );
  if (missingId) failed += 1;
}

if (failed) {
  console.log(`\n体检不通过：${failed} 个问题`);
  process.exitCode = 1;
} else {
  console.log(`\n体检通过：共 ${ids.size} 题`);
}
