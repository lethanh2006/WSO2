// "Công cụ build" giả lập: sinh ra trang HTML tĩnh vào thư mục dist/.
// Ở dự án thật, chỗ này là `tsc`, `vite build`, `nest build`...
const fs = require('node:fs');
fs.mkdirSync('dist', { recursive: true });
const builtAt = new Date().toISOString();
fs.writeFileSync('dist/index.html', `<h1>Trang build lúc ${builtAt}</h1>\n`);
console.log('Đã build xong dist/index.html');
