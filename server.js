// Minimal static server. Only listens on this computer (127.0.0.1).
const http = require('http'), fs = require('fs'), path = require('path');
const port = Number(process.env.PORT) || 4321;
const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };
const publicFile = /^\/(index\.html|style\.css|js\/[\w-]+\.js)$/;

const server = http.createServer((req, res) => {
  let url = req.url.split('?')[0];
  if (url === '/') url = '/index.html';
  if (!publicFile.test(url)) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, url), (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(url)] + '; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
});
server.on('error', e => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is busy. Try: PORT=${port + 1} npm start` : e.message);
  process.exit(1);
});
server.listen(port, '127.0.0.1', () => console.log(`Steady Draw is running. Open http://localhost:${port}`));
