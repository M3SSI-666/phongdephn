import { useState, useEffect } from 'react';
import { C } from '../utils/theme';

// ── Khung xem ngang (điện thoại) — dùng chung cho mọi bảng: Khách, Task, các quỹ căn ──
// Tắt: div bình thường. Bật: xoay 90° phủ kín màn hình (.kt-xem-ngang) + thanh Thoát / − / + .
// Mỗi lần mở xem ngang bắt đầu ở 50%. Zoom CHỈ bằng nút − / +: chụm 2 ngón không đổi cỡ
// (touch-action: pan-x pan-y cũng chặn trình duyệt tự phóng to cả trang trong khung).
const F = "'Quicksand', 'Nunito', 'Segoe UI', sans-serif";
const ZOOM_MIN = 0.25, ZOOM_MAX = 2.5, ZOOM_BUOC = 0.05, ZOOM_MAC_DINH = 0.5;
const kepZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

// CSS gắn một lần cho cả app (component này dùng ở nhiều tab).
const CSS = `
  /* Xoay cả bảng 90° phủ toàn màn hình — xem như cầm ngang máy kể cả khi đang khoá xoay.
     z-index 900: trên đầu trang (100) nhưng DƯỚI hộp thoại / thông báo (1000–2100), để nút
     Zalo, sửa, xoá, copy... bấm trong lúc xem ngang vẫn hiện hộp thoại lên được. */
  .kt-xem-ngang {
    position: fixed; top: 0; left: 100vw; width: 100vh; height: 100vw; z-index: 900;
    transform: rotate(90deg); transform-origin: top left;
    background: #0f1117 !important; overflow: auto; -webkit-overflow-scrolling: touch; padding: 8px;
    border-radius: 0 !important; animation: none !important; max-height: none !important;
    touch-action: pan-x pan-y;
  }
  @supports (height: 100dvh) { .kt-xem-ngang { width: 100dvh; } }
  /* Đường kẻ bảng: zoom 40% làm nét 1,5px còn 0,6px và màu kẻ gần trùng màu nền -> mất hẳn.
     Chia độ dày cho tỉ lệ zoom để nét luôn đúng 1px trên màn hình, màu sáng hơn chút. */
  .kt-xem-ngang th, .kt-xem-ngang td {
    border-right: calc(1px / var(--kt-z, 1)) solid #4a5168 !important;
    border-bottom: calc(1px / var(--kt-z, 1)) solid #4a5168 !important;
  }
  .kt-thanh-ngang {
    /* Nền đặc, phủ hết bề ngang: cuộn bảng thì ô lọc / tìm kiếm chui xuống dưới, không lộ
       ra chồng chữ lên nút Thoát − +. top -8px để che cả khoảng đệm của khung. */
    position: sticky; left: 0; top: -8px; z-index: 5; margin-top: -8px; padding: 8px 0;
    display: flex; gap: 6px; align-items: center; width: calc(100vh - 16px); background: #0f1117;
  }
  @supports (height: 100dvh) { .kt-thanh-ngang { width: calc(100dvh - 16px); } }
  .kt-thanh-ngang button {
    padding: 8px 14px; border-radius: 10px; border: 1.5px solid #3a3f52; background: #22263a;
    color: #e2e8f0; font-weight: 700; font-size: 13px; font-family: ${F}; cursor: pointer; min-width: 40px;
  }
  .kt-thanh-ngang .kt-thoat-ngang { border-color: ${C.primary}; background: ${C.primary}; color: #fff; }
  .kt-thanh-ngang span { color: #8a9bb8; font-size: 12px; font-weight: 700; min-width: 42px; text-align: center; }
  .kt-cong-cu-ngang {
    position: sticky; left: 0; width: calc(100vh - 16px); margin-bottom: 8px;
    display: flex; flex-direction: column; gap: 4px;
  }
  @supports (height: 100dvh) { .kt-cong-cu-ngang { width: calc(100dvh - 16px); } }
  /* Nút mở xem ngang: chỉ điện thoại. */
  .kt-nut-ngang {
    height: 40px; padding: 0 12px; border-radius: 10px; border: 1.5px solid #3a3f52; background: #22263a;
    color: ${C.primary}; font-weight: 700; font-size: 13px; font-family: ${F}; cursor: pointer;
    white-space: nowrap; flex-shrink: 0;
  }
  @media (min-width: 768px) { .kt-nut-ngang { display: none !important; } }
`;
if (typeof document !== 'undefined' && !document.getElementById('css-khung-ngang')) {
  const el = document.createElement('style');
  el.id = 'css-khung-ngang';
  el.textContent = CSS;
  document.head.appendChild(el);
}

export function NutXemNgang({ onClick, style }) {
  return (
    <button onClick={onClick} className="kt-btn kt-nut-ngang" style={style} title="Xem bảng theo chiều ngang">
      ⟳ Xem ngang
    </button>
  );
}

// thanh: công cụ riêng của bảng (tìm kiếm, ẩn căn, bảng con...) hiện dưới thanh zoom, KHÔNG bị
// zoom theo bảng và luôn bám mép trái khi vuốt ngang bảng.
export default function KhungNgang({ bat, onThoat, className, style, thanh, children }) {
  const [tyLe, setTyLe] = useState(ZOOM_MAC_DINH);
  useEffect(() => { if (bat) setTyLe(ZOOM_MAC_DINH); }, [bat]);
  if (!bat) return <div className={className} style={style}>{children}</div>;
  return (
    <div className={`${className} kt-xem-ngang`} style={style}>
      <div className="kt-thanh-ngang">
        <button onClick={onThoat} className="kt-thoat-ngang">✕ Thoát</button>
        <button onClick={() => setTyLe((z) => kepZoom(z - ZOOM_BUOC))} title="Thu nhỏ">−</button>
        <span>{Math.round(tyLe * 100)}%</span>
        <button onClick={() => setTyLe((z) => kepZoom(z + ZOOM_BUOC))} title="Phóng to">+</button>
        {tyLe !== ZOOM_MAC_DINH && <button onClick={() => setTyLe(ZOOM_MAC_DINH)} title="Về 50%">50%</button>}
      </div>
      {thanh && <div className="kt-cong-cu-ngang">{thanh}</div>}
      {/* --kt-z: để CSS bù độ dày đường kẻ theo tỉ lệ zoom (xem .kt-xem-ngang td). */}
      <div style={{ zoom: tyLe, '--kt-z': tyLe }}>{children}</div>
    </div>
  );
}
