// Ứng dụng nhỏ nhất có thể: một web server không cần thư viện nào.
// Trả về tên máy (hostname) để thấy request rơi vào container/pod nào.
const http = require('node:http');
const os = require('node:os');

const PORT = Number(process.env.PORT) || 3000;
const GREETING = process.env.GREETING || 'Xin chào';
const VERSION = process.env.APP_VERSION || 'dev';

// Trạng thái "khỏe" giữ trong bộ nhớ. Mở /hong để giả vờ hỏng (dùng ở bài 18).
let healthy = true;

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') {
    res.statusCode = healthy ? 200 : 500;
    res.end(healthy ? 'ok\n' : 'hỏng\n');
    return;
  }
  if (req.url === '/hong') {
    healthy = false;
    res.end(`${os.hostname()} bắt đầu giả vờ hỏng\n`);
    return;
  }
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  res.end(`${GREETING} từ ${os.hostname()} (phiên bản ${VERSION})\n`);
});

server.listen(PORT, () => console.log(`Đang nghe cổng ${PORT}`));

// Docker và Kubernetes dừng container bằng tín hiệu SIGTERM.
// Node chạy làm tiến trình số 1 (PID 1) sẽ BỎ QUA SIGTERM nếu không tự xử lý,
// khi đó phải đợi hết thời gian chờ (10 giây với docker stop) rồi bị giết bằng SIGKILL.
process.on('SIGTERM', () => {
  console.log('Nhận SIGTERM, đóng server');
  server.close(() => process.exit(0));
});
