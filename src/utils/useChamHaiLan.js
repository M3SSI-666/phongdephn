import { useRef, useCallback } from 'react';

// Chạm 2 lần (≤ CACH_MS, cùng một dòng) = làm việc `lam` (vd mở bảng sửa). Tự đo bằng
// onClick vì iPhone không phát dblclick đáng tin; trên máy tính nháy đúp chuột cũng ra
// đúng 2 cú click này. Cú chạm vào ô chọn / nút / ô nhập / link trong dòng được bỏ qua —
// những thứ đó giữ việc riêng của chúng.
const CACH_MS = 400;

export function useChamHaiLan() {
  const truocRef = useRef({ khoa: null, luc: 0 });
  return useCallback((khoa, lam) => (e) => {
    // data-bo-cham: ô có việc riêng khi chạm (vd ô ảnh mở xem ảnh) -> không tính.
    if (e.target.closest?.('select, button, input, textarea, a, label, [data-bo-cham]')) return;
    const truoc = truocRef.current;
    const nay = Date.now();
    if (truoc.khoa === khoa && nay - truoc.luc < CACH_MS) {
      truocRef.current = { khoa: null, luc: 0 };
      lam();
    } else {
      truocRef.current = { khoa, luc: nay };
    }
  }, []);
}
