// 解析阶段的错误。position 是从 0 开始的下标，报错时换算成人看的 “第 N 个字符”。
export class ParseError extends Error {
  constructor(message, position = 0) {
    super(`第 ${position + 1} 个字符附近：${message}`);
    this.name = 'ParseError';
    this.position = position;
  }
}
