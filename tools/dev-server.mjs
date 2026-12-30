// 手元で画面を確かめるための静的ファイルサーバー．
// ES モジュールは file:// では読み込めないため，HTTP で配信する．公開用ではない．
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_PORT = 5173;
const PORT = Number(process.env.PORT) || DEFAULT_PORT;
// 手元の確認だけに使うため，外部からの接続は受け付けない．
const HOST = '127.0.0.1';

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function resolvePath(url) {
  const { pathname } = new URL(url, `http://${HOST}`);
  const relative = normalize(decodeURIComponent(pathname)).replace(/^[/\\]+/, '');
  // 「.git」のように名前がドットで始まるファイルとフォルダは，画面の確認に要らないため配信しない．
  if (relative.split(/[/\\]/).some((segment) => segment.startsWith('.'))) {
    return null;
  }
  const target = join(ROOT, relative === '' ? 'index.html' : relative);
  // ROOT の外を指す要求は扱わない．
  return target.startsWith(ROOT.endsWith(sep) ? ROOT : ROOT + sep) ? target : null;
}

const server = createServer(async (request, response) => {
  let target = null;
  try {
    target = resolvePath(request.url);
  } catch {
    target = null;
  }
  if (target === null) {
    response.writeHead(400).end('Bad Request');
    return;
  }
  try {
    const body = await readFile(target);
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[extname(target)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    response.end(body);
  } catch {
    response.writeHead(404).end('Not Found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`http://${HOST}:${PORT}/ で配信中`);
});
