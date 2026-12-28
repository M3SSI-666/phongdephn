import { anhCloudinary } from '../utils/anhCloudinary';

const F = "'Quicksand', 'Nunito', 'Segoe UI', sans-serif";
const laVideo = u => /\.(mp4|mov|avi|webm|mkv|m4v)(\?|$)/i.test(u) || u.includes('/video/upload/');

/**
 * Một căn dạng THẺ cho điện thoại — thay cho dòng bảng 17–18 cột phải vuốt ngang.
 * Dùng chung cho Quỹ thuê / bán / đập thông; mỗi trang tự quyết hiện gì qua props.
 *
 * gia       — chuỗi giá chính (in đậm, xanh)
 * giaPhu    — dòng nhỏ dưới giá (vd "Giá nét 6.5 tỷ", "89 tr/m²")
 * the       — các mẩu thông tin ngắn: "3PN", "75m²", "Nam"… (rỗng thì bỏ)
 * ghiChu    — 1–2 dòng ghi chú, mờ
 * mauMa     — { bg, trang } tô ô mã căn theo màu trạng thái / màu người dùng tự tô
 * mo        — bấm ảnh / thẻ -> mở xem ảnh
 * nut       — [{ nhan, title, onClick, chinh?, mau? }] hàng nút thao tác
 * chon      — null: không ở chế độ chọn; -1: chưa chọn; n: thứ tự đã chọn (0-based)
 */
export default function TheCan({ id, maCan, xepHang, gia, giaPhu, the = [], ghiChu, ngay, ngayMoi,
  mauMa, anh, nenThe, mo, nut = [], chon = null, onChon }) {
  const urls = String(anh || '').split(',').map(u => u.trim()).filter(Boolean);
  const anhDau = urls.find(u => !laVideo(u));
  const soAnh = urls.length;

  return (
    <div id={id} className="the-can" style={{ ...s.the, ...(nenThe ? { background: nenThe } : {}) }}>
      <div style={s.tren}>
        {chon !== null && (
          <button onClick={onChon} style={chon === -1 ? s.oChon : s.oChonSo} title="Chọn căn">
            {chon === -1 ? '' : chon + 1}
          </button>
        )}
        <button onClick={mo} style={s.anh} title={soAnh ? `Xem ${soAnh} ảnh` : 'Xem mặt bằng'}>
          {anhDau
            ? <img src={anhCloudinary(anhDau, 160)} alt="" loading="lazy" decoding="async" style={s.img} />
            : <span style={{ fontSize: 22, opacity: 0.6 }}>🗺</span>}
          {soAnh > 1 && <span style={s.soAnh}>{soAnh}</span>}
        </button>

        <div style={s.giua} onClick={mo}>
          <div style={s.hang1}>
            <span style={{ ...s.ma, ...(mauMa?.bg ? { background: mauMa.bg, color: mauMa.trang ? '#fff' : '#e2e8f0', padding: '1px 7px', borderRadius: 6 } : {}) }}>
              {xepHang != null && <span style={s.hang}>{xepHang}.</span>}{maCan}
            </span>
            <span style={s.gia}>{gia}</span>
          </div>
          {giaPhu && <div style={s.giaPhu}>{giaPhu}</div>}
          <div style={s.dongThe}>
            {the.filter(Boolean).map((t, i) => (
              <span key={i} style={typeof t === 'object' ? { ...s.chip, ...t.style } : s.chip}>
                {typeof t === 'object' ? t.text : t}
              </span>
            ))}
          </div>
          {ghiChu && <div style={s.ghiChu}>{ghiChu}</div>}
          {ngay && <div style={{ ...s.ngay, ...(ngayMoi ? { color: '#facc15' } : {}) }}>Cập nhật {ngay}</div>}
        </div>
      </div>

      {nut.length > 0 && (
        <div style={s.nutHang}>
          {nut.filter(Boolean).map((n, i) => (
            <button key={i} onClick={n.onClick} title={n.title}
              style={n.chinh ? s.nutChinh : { ...s.nut, ...(n.mau ? { color: n.mau } : {}) }}>
              {n.nhan}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const s = {
  the:     { background: '#181b27', border: '1px solid #2d3240', borderRadius: 12, padding: 10, marginBottom: 8, fontFamily: F, color: '#e2e8f0' },
  tren:    { display: 'flex', gap: 10, alignItems: 'flex-start' },
  anh:     { position: 'relative', width: 66, height: 66, flexShrink: 0, borderRadius: 9, overflow: 'hidden', border: '1px solid #2d3240', background: '#22263a', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' },
  img:     { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  soAnh:   { position: 'absolute', right: 3, bottom: 3, background: 'rgba(0,0,0,0.65)', color: '#fff', fontSize: 10, fontWeight: 800, borderRadius: 6, padding: '1px 5px' },
  giua:    { flex: 1, minWidth: 0, cursor: 'pointer' },
  hang1:   { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  ma:      { fontWeight: 800, fontSize: 15, letterSpacing: 0.2, whiteSpace: 'nowrap' },
  hang:    { marginRight: 4, fontSize: 11, color: '#f6c453' },
  gia:     { fontWeight: 800, fontSize: 15, color: '#34D399', whiteSpace: 'nowrap' },
  giaPhu:  { fontSize: 11.5, color: '#8a9bb8', textAlign: 'right', marginTop: 1 },
  dongThe: { display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 5 },
  chip:    { fontSize: 11.5, fontWeight: 700, color: '#cbd5e1', background: '#22263a', border: '1px solid #2d3240', borderRadius: 6, padding: '1px 7px' },
  ghiChu:  { marginTop: 5, fontSize: 12, color: '#94a3b8', lineHeight: 1.4, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
  ngay:    { marginTop: 4, fontSize: 10.5, color: '#6b7a94' },
  nutHang: { display: 'flex', gap: 6, marginTop: 9, paddingTop: 8, borderTop: '1px solid #262a3a' },
  nutChinh:{ flex: 1, padding: '8px 10px', borderRadius: 8, border: 'none', background: '#0068ff', color: '#fff', fontSize: 13, fontWeight: 800, cursor: 'pointer', fontFamily: F },
  nut:     { minWidth: 40, padding: '8px 10px', borderRadius: 8, border: '1px solid #2d3240', background: '#22263a', color: '#cbd5e1', fontSize: 14, cursor: 'pointer', fontFamily: F },
  oChon:   { width: 24, height: 24, flexShrink: 0, alignSelf: 'center', borderRadius: 6, border: '2px solid #3a3f52', background: 'transparent', cursor: 'pointer' },
  oChonSo: { width: 24, height: 24, flexShrink: 0, alignSelf: 'center', borderRadius: 6, border: 'none', background: '#22C55E', color: '#fff', fontWeight: 800, fontSize: 12, cursor: 'pointer' },
};
