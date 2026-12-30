import { useRef, useEffect, useCallback } from 'react';

// ── Giữ để kéo (điện thoại) ──
// Luật: ấn giữ một dòng đủ `giuMs` -> dòng được "nhấc" (mờ đi). CÒN GIỮ ngón tay thì còn rê
// đổi chỗ được; NHẢ tay là thả dòng vào chỗ đang trỏ và hết quyền đổi chỗ.
// Ngón tay đi quá NGUONG_DI trước khi đủ giờ = đang cuộn trang -> bỏ, không nhấc.
// Dòng nào cũng phải mang thuộc tính `thuocTinh` (vd data-kt-row="12") để biết ngón tay
// đang nằm trên dòng nào; id trả về callback là chuỗi lấy từ thuộc tính đó.
export const GIU_MS = 600;
// Giữ 2 giây ngón tay khó đứng yên tuyệt đối, cho xê dịch rộng hơn chút trước khi coi là cuộn.
const NGUONG_DI = 16;

// Máy cảm ứng (điện thoại / iPad). Trên máy này KHÔNG được để `draggable` trên dòng: iOS
// Safari tự bắt đầu kéo-thả kiểu của nó sau ~0,5 giây giữ, cướp mất cú giữ 2 giây của app
// (sinh touchcancel) -> dòng không bao giờ nhấc được. Kéo-thả HTML5 chỉ để cho chuột.
export const CAM_UNG = typeof window !== 'undefined'
  && !!window.matchMedia?.('(hover: none) and (pointer: coarse)').matches;

// Gần mép thì tự cuộn để kéo tới dòng nằm ngoài màn hình. Trong khung xem ngang (bảng xoay
// 90°) phía "dưới" của bảng nằm ở mép TRÁI màn hình và khung tự cuộn chứ không phải trang.
function tuCuon(x, y) {
  const khung = document.querySelector('.kt-xem-ngang');
  if (khung) {
    if (x < 70) khung.scrollTop += 12;
    else if (x > window.innerWidth - 70) khung.scrollTop -= 12;
    return;
  }
  if (y < 90) window.scrollBy(0, -12);
  else if (y > window.innerHeight - 90) window.scrollBy(0, 12);
}

// giuMs: thời gian phải giữ (mặc định GIU_MS). Task / Khách dùng 2 giây cho khỏi lẫn với chạm.
export function useGiuDeKeo({ thuocTinh, onBatDau, onQua, onTha, onHuy, giuMs = GIU_MS }) {
  const st = useRef({ hen: null, vong: null, keo: false, x: 0, y: 0, cx: 0, cy: 0, dich: null });
  const cb = useRef(null);
  cb.current = { onBatDau, onQua, onTha, onHuy };

  // Tìm dòng dưới ngón tay, báo onQua khi đổi dòng.
  const doDich = useCallback((x, y) => {
    const s = st.current;
    const el = document.elementFromPoint(x, y)?.closest?.(`[${thuocTinh}]`);
    if (!el) return;
    const d = el.getAttribute(thuocTinh);
    if (d !== s.dich) { s.dich = d; cb.current.onQua(d); }
  }, [thuocTinh]);

  const ketThuc = () => {
    const s = st.current;
    clearTimeout(s.hen); s.hen = null;
    clearInterval(s.vong); s.vong = null;
    const dangKeo = s.keo;
    s.keo = false;
    return dangKeo;
  };

  // React gắn touchmove dạng passive nên không chặn được cuộn trang từ onTouchMove. Gắn
  // một listener thường lên document: chỉ chặn cuộn khi đang kéo thật. Chặn luôn menu giữ
  // lâu (contextmenu) trong lúc đang giữ dòng.
  useEffect(() => {
    const s = st.current;
    const chan = (e) => { if (s.keo) e.preventDefault(); };
    const chanMenu = (e) => { if (s.keo || s.hen) e.preventDefault(); };
    document.addEventListener('touchmove', chan, { passive: false });
    document.addEventListener('contextmenu', chanMenu);
    return () => {
      document.removeEventListener('touchmove', chan);
      document.removeEventListener('contextmenu', chanMenu);
      clearTimeout(s.hen); clearInterval(s.vong);
    };
  }, []);

  const giu = useCallback((id) => {
    const batDau = () => {
      const s = st.current;
      s.hen = null;
      s.keo = true; s.dich = String(id);
      try { navigator.vibrate?.(30); } catch { /* iPhone không có rung */ }
      cb.current.onBatDau(String(id));
      // Ngón tay đứng yên ở mép vẫn phải cuộn tiếp, và nội dung trượt dưới ngón tay thì
      // dòng đích cũng đổi -> chạy vòng lặp riêng chứ không chỉ dựa vào touchmove.
      clearInterval(s.vong);
      s.vong = setInterval(() => {
        if (!s.keo) return;
        tuCuon(s.cx, s.cy);
        doDich(s.cx, s.cy);
      }, 30);
    };
    return {
      onTouchStart: (e) => {
        const s = st.current;
        ketThuc();
        if (e.touches.length !== 1) return;   // 2 ngón: không phải kéo dòng
        const t = e.touches[0];
        s.x = s.cx = t.clientX; s.y = s.cy = t.clientY;
        s.hen = setTimeout(batDau, giuMs);
      },
      onTouchMove: (e) => {
        const s = st.current;
        const t = e.touches[0];
        if (!t) return;
        s.cx = t.clientX; s.cy = t.clientY;
        if (!s.keo) {
          if (s.hen && (e.touches.length > 1 || Math.hypot(t.clientX - s.x, t.clientY - s.y) > NGUONG_DI)) {
            clearTimeout(s.hen); s.hen = null;
          }
          return;
        }
        doDich(t.clientX, t.clientY);
      },
      onTouchEnd: (e) => {
        if (!ketThuc()) return;
        e.preventDefault();   // không để cú nhả tay thành cú bấm vào nút dưới ngón tay
        cb.current.onTha(st.current.dich);
      },
      onTouchCancel: () => {
        if (!ketThuc()) return;
        cb.current.onHuy();
      },
    };
  }, [giuMs, doDich]);

  return giu;
}
