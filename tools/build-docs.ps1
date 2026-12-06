# 把 Markdown 文档转成能直接双击的 HTML。
#
# 为什么需要：Windows 上很多机器没有 .md 的默认打开方式，双击没反应，
# 浏览器打开又显示成纯文本。生成一份自带样式的 HTML，双击就能看。
#
# 需要 Node（会通过 npx 临时下载 marked，不用装依赖）。
# 用法（在哪个目录执行都行）：
#   pwsh -File tools/build-docs.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root

$css = @'
:root {
  --bg: #f5f6fa; --panel: #fff; --ink: #1a1d29; --ink-soft: #454c60;
  --muted: #7b8298; --line: #e5e8f1; --accent: #4b5fd6; --accent-soft: #eef0ff;
}
* { box-sizing: border-box; }
body {
  margin: 0; padding: 0; background: #f5f6fa; color: var(--ink);
  font-family: "Segoe UI", system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  line-height: 1.75; font-size: 15.5px;
  -webkit-font-smoothing: antialiased;
}
.page { max-width: 920px; margin: 0 auto; padding: 34px 24px 90px; }
.banner {
  margin-bottom: 16px; padding: 10px 16px; border-radius: 10px;
  background: var(--accent-soft); color: #3546b8; font-size: 13px;
}
.banner code { background: #fff; color: #3546b8; }
article.markdown-body {
  padding: 40px 46px 48px; background: var(--panel); border: 1px solid var(--line);
  border-radius: 16px; box-shadow: 0 1px 2px rgba(23,28,50,.05), 0 12px 30px rgba(23,28,50,.06);
  overflow-wrap: break-word;
}
h1 { font-size: 30px; margin: 0 0 20px; letter-spacing: .3px; }
h2 { font-size: 21px; margin: 36px 0 14px; padding-bottom: 8px; border-bottom: 1px solid var(--line); }
h3 { font-size: 17px; margin: 26px 0 10px; }
p { margin: 10px 0; }
a { color: var(--accent); text-decoration: none; }
a:hover { text-decoration: underline; }
ul, ol { padding-left: 1.5em; margin: 10px 0; }
li { margin: 4px 0; }
li > p { margin: 4px 0; }
strong { font-weight: 650; }
code {
  font-family: "Cascadia Code", Consolas, "Courier New", monospace; font-size: .9em;
  padding: 2px 6px; border-radius: 5px; background: #eef0ff; color: #3546b8;
}
pre {
  margin: 14px 0; padding: 14px 18px; overflow: auto; border-radius: 10px;
  background: #f7f8fc; border: 1px solid var(--line); line-height: 1.6;
}
pre code { padding: 0; background: transparent; color: var(--ink-soft); font-size: 13px; }
table { width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px; }
th, td { padding: 8px 12px; border: 1px solid var(--line); text-align: left; vertical-align: top; }
th { background: #f8f9fe; font-weight: 600; }
blockquote {
  margin: 16px 0; padding: 6px 16px; border-left: 3px solid #c9d0f5;
  background: #fafbff; color: var(--ink-soft);
}
blockquote p { margin: 6px 0; }
hr { border: none; border-top: 1px solid var(--line); margin: 30px 0; }
img { max-width: 100%; border-radius: 12px; border: 1px solid var(--line); }
@media (max-width: 700px) {
  article.markdown-body { padding: 22px 18px 28px; }
  .page { padding: 18px 12px 60px; }
  h1 { font-size: 24px; }
  table { font-size: 13px; }
}
'@

function New-DocHtml([string]$source, [string]$target, [string]$title) {
  $tmp = Join-Path $env:TEMP ("md2html-" + [guid]::NewGuid().ToString('N') + ".html")
  Write-Host "转换 $source -> $target"
  & npx --yes marked@12.0.2 -i $source -o $tmp | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "marked 转换失败：$source" }
  $body = Get-Content $tmp -Raw -Encoding utf8
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue

  $html = @"
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>$title</title>
<style>
$css
</style>
</head>
<body>
<div class="page">
<div class="banner">这是 Markdown 文档的网页版，双击就能看。改内容请改对应的 <code>.md</code> 文件，然后运行 <code>pwsh -File tools/build-docs.ps1</code> 重新生成。</div>
<article class="markdown-body">
$body
</article>
</div>
</body>
</html>
"@

  [System.IO.File]::WriteAllText((Join-Path $root $target), $html, [System.Text.UTF8Encoding]::new($false))
}

New-DocHtml 'README.md' 'README.html' 'StudyReview · 项目说明'
New-DocHtml 'docs/learning-path.md' 'docs/learning-path.html' 'StudyReview · 学习路线'
New-DocHtml 'docs/change-guide.md' 'docs/change-guide.html' 'StudyReview · 改动指南'

Pop-Location
Write-Host '完成。'
