// ---------------------------------------------------------------------------
// 一个只有几十行的静态文件服务器。
//
// 为什么需要它？
//   浏览器用 file:// 直接打开 html 时，会拒绝加载 ES 模块（import / export），
//   因为那是跨源请求。所以要有个本地 http 服务，把项目目录当网站根目录发出去。
//
// 它只做三件事：
//   1. 把 / 映射到 index.html
//   2. 按扩展名给出正确的 Content-Type
//   3. 把请求路径限制在项目目录内（防止 ../../ 跑到外面去）
// ---------------------------------------------------------------------------
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { exec } from 'node:child_process';

const ROOT = fileURLToPath(new URL('.', import.meta.url)); // 项目根目录，结尾带 \
const START_PORT = Number(process.env.PORT) || 8123;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function sendText(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

async function handle(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith('/')) pathname += 'index.html';

    const filePath = normalize(join(ROOT, pathname));
    // 安全检查：请求的绝对路径必须以项目根目录开头
    if (!filePath.startsWith(ROOT)) return sendText(res, 403, '403 只允许访问项目目录内的文件');

    const info = await stat(filePath).catch(() => null);
    if (!info || !info.isFile()) return sendText(res, 404, `404 找不到：${pathname}`);

    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME[extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache', // 改完代码刷新就生效，不会被缓存坑
    });
    res.end(data);
  } catch (error) {
    sendText(res, 500, `500 服务器出错：${error.message}`);
  }
}

// 端口被占用就往后试，最多试 10 个
function listen(port, attempt = 0) {
  const server = createServer(handle);

  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attempt < 10) {
      listen(port + 1, attempt + 1);
      return;
    }
    console.error('启动失败：', error.message);
    process.exit(1);
  });

  server.listen(port, '127.0.0.1', () => {
    const address = `http://127.0.0.1:${port}/`;
    console.log('');
    console.log('  StudyReview 已启动');
    console.log(`  ===> ${address} <===`);
    console.log('  改完代码按 Ctrl+F5 刷新；这个黑窗口关掉就是停止。');
    console.log('');
    // 设了 NO_OPEN=1 就不自动开浏览器（自己调试/自动化时用）
    openBrowser(address);
  });
}

// 打开默认浏览器。失败时至少把地址打印清楚，让人能手动点。
function openBrowser(url) {
  if (process.env.NO_OPEN === '1') return;

  const command =
    process.platform === 'win32'
      ? `start "" "${url}"`
      : process.platform === 'darwin'
        ? `open "${url}"`
        : `xdg-open "${url}"`;

  exec(command, (error) => {
    if (!error) return;
    console.log(`（没能自动打开浏览器，请手动打开：${url}）`);
  });
}

listen(START_PORT);
