import { useRef, useEffect, useCallback } from 'react';

// ── Giữ để kéo (điện thoại) ──
// Ấn giữ một dòng GIU_MS thì "nhấc" dòng đó lên, rê ngón tay tới chỗ mới rồi nhả là thả.
// Ngón tay đi quá NGUONG_DI trước khi đủ giờ = đang cuộn trang -> bỏ, không nhấc.
// Dòng nào cũng phải mang thuộc tính `thuocTinh` (vd data-kt-row="12") để biết ngón tay
// đang nằm trên dòng nào; id trả về callback là chuỗi lấy từ thuộc tính đó.
export const GIU_MS = 600;
const NGUONG_DI = 10;

// Gần mép thì tự cuộn để kéo tới dòng nằm ngoài màn hình. Trong khung xem ngang (bảng xoay
// 90°) phía "dưới" của bảng nằm ở mép TRÁI màn hình và khung tự cuộn chứ không phải trang.
function tuCuon(t) {
  const khung = document.querySelector('.kt-xem-ngang');
  if (khung) {
    if (t.clientX < 70) khung.scrollTop += 14;
    else if (t.clientX > window.innerWidth - 70) khung.scrollTop -= 14;
    return;
  }
  if (t.clientY < 90) window.scrollBy(0, -14);
  else if (t.clientY > window.innerHeight - 90) window.scrollBy(0, 14);
}

// giuMs: thời gian phải giữ (mặc định GIU_MS). Task dùng 2 giây cho khỏi lẫn với chạm để sửa.
export function useGiuDeKeo({ thuocTinh, onBatDau, onQua, onTha, onHuy, giuMs = GIU_MS }) {
  const st = useRef({ hen: null, keo: false, x: 0, y: 0, dich: null });
  const cb = useRef(null);
  cb.current = { onBatDau, onQua, onTha, onHuy };

  // React gắn touchmove dạng passive nên không chặn được cuộn trang từ onTouchMove. Gắn
  // một listener thường lên document: chỉ chặn cuộn khi đang kéo thật.
  useEffect(() => {
    const s = st.current;
    const chan = (e) => { if (s.keo) e.preventDefault(); };
    document.addEventListener('touchmove', chan, { passive: false });
    return () => { document.removeEventListener('touchmove', chan); clearTimeout(s.hen); };
  }, []);

  // ngay=true: ô ☰ — chạm là nhấc luôn, không cần giữ.
  const giu = useCallback((id, ngay = false) => {
    const batDau = () => {
      const s = st.current;
      s.keo = true; s.dich = String(id);
      try { navigator.vibrate?.(25); } catch { /* iPhone không có rung */ }
      cb.current.onBatDau(String(id));
    };
    const chanNoi = (e) => { if (ngay) e.stopPropagation(); };
    return {
      onTouchStart: (e) => {
        chanNoi(e);
        const s = st.current;
        clearTimeout(s.hen);
        if (e.touches.length !== 1) return;   // 2 ngón: không phải kéo dòng
        const t = e.touches[0];
        s.x = t.clientX; s.y = t.clientY; s.keo = false;
        if (ngay) batDau(); else s.hen = setTimeout(batDau, giuMs);
      },
      onTouchMove: (e) => {
        chanNoi(e);
        const s = st.current;
        const t = e.touches[0];
        if (!t) return;
        if (!s.keo) {
          if (e.touches.length > 1 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > NGUONG_DI) clearTimeout(s.hen);
          return;
        }
        tuCuon(t);
        const el = document.elementFromPoint(t.clientX, t.clientY)?.closest?.(`[${thuocTinh}]`);
        if (!el) return;
        const d = el.getAttribute(thuocTinh);
        if (d !== s.dich) { s.dich = d; cb.current.onQua(d); }
      },
      onTouchEnd: (e) => {
        chanNoi(e);
        const s = st.current;
        clearTimeout(s.hen);
        if (!s.keo) return;
        s.keo = false;
        e.preventDefault();   // không để cú nhả tay thành cú bấm vào nút dưới ngón tay
        cb.current.onTha(s.dich);
      },
      onTouchCancel: (e) => {
        chanNoi(e);
        const s = st.current;
        clearTimeout(s.hen);
        if (!s.keo) return;
        s.keo = false;
        cb.current.onHuy();
      },
    };
  }, [thuocTinh, giuMs]);

  return giu;
}
