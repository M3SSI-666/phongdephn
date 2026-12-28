import { useEffect, useState } from 'react';

// Màn hình hẹp (điện thoại) -> các trang đổi sang bố cục gọn: thẻ thay cho bảng nhiều cột.
// Theo BỀ RỘNG chứ không theo loại máy: máy tính bảng dựng ngang vẫn đủ chỗ cho bảng.
export const BE_RONG_DIEN_THOAI = 768;

export function useLaDienThoai() {
  const q = `(max-width: ${BE_RONG_DIEN_THOAI - 1}px)`;
  const [la, setLa] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const doi = () => setLa(mq.matches);
    doi();
    mq.addEventListener('change', doi);
    return () => mq.removeEventListener('change', doi);
  }, [q]);
  return la;
}
