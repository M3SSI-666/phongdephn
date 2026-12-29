import { useEffect, useState } from 'react';

// ── Báo có bản mới ──
// App mở từ màn hình chính điện thoại chạy liền nhiều ngày, không bao giờ tự tải lại trang,
// nên bản vừa đẩy lên Vercel không tới tay người dùng cho tới khi tắt hẳn app. Mỗi lần app
// quay lại màn hình (và 5 phút một lần), tải index.html mới nhất, so tên file JS chính
// (có mã băm, đổi mỗi lần build) với file đang chạy. Khác nhau -> có bản mới.
const MAU_JS = /assets\/index-[\w-]+\.js/;

export function useBanMoi() {
  const [coBanMoi, setCoBanMoi] = useState(false);
  useEffect(() => {
    const dangChay = [...document.scripts].map((sc) => sc.src.match(MAU_JS)?.[0]).find(Boolean);
    if (!dangChay) return;   // chạy dev (vite) không có file băm -> bỏ qua
    let huy = false;
    const kiemTra = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const html = await (await fetch('/', { cache: 'no-store' })).text();
        const moi = html.match(MAU_JS)?.[0];
        if (!huy && moi && moi !== dangChay) setCoBanMoi(true);
      } catch { /* mất mạng: lần sau thử lại */ }
    };
    document.addEventListener('visibilitychange', kiemTra);
    const hen = setInterval(kiemTra, 5 * 60 * 1000);
    return () => { huy = true; document.removeEventListener('visibilitychange', kiemTra); clearInterval(hen); };
  }, []);
  return coBanMoi;
}
