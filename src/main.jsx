import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import App from './App';

// iPhone bỏ qua user-scalable=no (vì trợ năng) nên vẫn chụm 2 ngón phóng to được cả trang.
// Chặn cử chỉ chụm của Safari và nháy đúp phóng to: trang luôn giữ đúng khổ màn hình.
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.documentElement.style.touchAction = 'manipulation';

// Sau mỗi lần cập nhật, file JS của bản cũ bị xoá. App đang mở bản cũ mà chuyển tab sẽ tải
// hụt file -> tự tải lại trang để lấy bản mới (chỉ 1 lần mỗi 30 giây, tránh lặp vô tận).
window.addEventListener('vite:preloadError', (e) => {
  try {
    const lan = Number(sessionStorage.getItem('taiLaiLuc') || 0);
    if (Date.now() - lan < 30000) return;
    sessionStorage.setItem('taiLaiLuc', String(Date.now()));
  } catch { /* chế độ riêng tư */ }
  e.preventDefault();
  window.location.reload();
});

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
if (!PUBLISHABLE_KEY) throw new Error('Missing Clerk Publishable Key');

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ClerkProvider publishableKey={PUBLISHABLE_KEY}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ClerkProvider>
  </React.StrictMode>
);
