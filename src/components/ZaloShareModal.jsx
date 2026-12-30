import { useState, useEffect, useRef } from 'react';
import { veKhoanhDo } from '../utils/matBangTruc';
import { anhCloudinary } from '../utils/anhCloudinary';
import { laVideoUrl, RONG_ANH_TELEGRAM } from '../utils/telegramCan';

const F = "'Quicksand', 'Nunito', 'Segoe UI', sans-serif";

/**
 * Gửi một căn sang Zalo qua BẢNG CHIA SẺ của điện thoại — không qua Telegram, không bot.
 *
 * Telegram -> Zalo chuyển tiếp nhiều ảnh hay hỏng; ở đây ảnh đi thẳng như ảnh trong máy.
 * Mặc định chỉ gửi ảnh căn; mặt bằng khoanh đỏ và chép thông tin là tuỳ chọn tích thêm.
 *
 * Zalo thường bỏ phần chữ đi kèm ảnh chia sẻ từ app khác, nên thông tin được CHÉP vào bộ
 * nhớ tạm để dán vào ô chat — chắc ăn hơn gửi kèm.
 *
 * iPhone chỉ cho mở bảng chia sẻ ngay trong lần chạm nút; tải ảnh xong mới mở là bị chặn.
 * Vì vậy ảnh được tải SẴN khi hộp vừa mở, nút gửi chỉ sáng khi đã tải xong.
 */
export default function ZaloShareModal({ item, message, onClose, showToast }) {
  const maCan = (item?.Ma_Can || '').toString().toUpperCase().trim();
  const anhUrls = (item?.Hinh_Anh || '').toString().split(',').map(u => u.trim())
    .filter(u => u && !laVideoUrl(u)).map(u => anhCloudinary(u, RONG_ANH_TELEGRAM));
  const coVideo = (item?.Hinh_Anh || '').toString().split(',').some(u => u.trim() && laVideoUrl(u.trim()));

  const [guiAnh, setGuiAnh] = useState(true);
  const [guiMatBang, setGuiMatBang] = useState(false);
  // Mặc định gửi CẢ HAI: Bước 1 ảnh, Bước 2 thông tin chữ (2 lần chia sẻ riêng).
  const [chepTin, setChepTin] = useState(true);
  const [tin, setTin] = useState(message || '');

  const [anhFiles, setAnhFiles] = useState(null);     // null = đang tải
  const [mbFile, setMbFile] = useState(undefined);    // undefined = đang tải, null = không có
  const [loiTai, setLoiTai] = useState('');
  const [dangGui, setDangGui] = useState(false);
  const [buoc2, setBuoc2] = useState(false);   // đã gửi ảnh, chờ gửi riêng phần thông tin
  const huy = useRef(false);
  const henTin = useRef(null);   // hẹn 3 giây tự gửi thông tin sau khi gửi ảnh (Android)

  useEffect(() => { huy.current = false; return () => { huy.current = true; clearTimeout(henTin.current); }; }, []);

  // Tải sẵn ảnh căn thành tệp.
  useEffect(() => {
    let xong = false;
    (async () => {
      try {
        const files = await Promise.all(anhUrls.map(async (u, i) => {
          const r = await fetch(u);
          if (!r.ok) throw new Error(`ảnh ${i + 1} HTTP ${r.status}`);
          const b = await r.blob();
          const duoi = (b.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
          return new File([b], `${maCan}-${i + 1}.${duoi}`, { type: b.type || 'image/jpeg' });
        }));
        if (!xong) setAnhFiles(files);
      } catch (e) {
        if (!xong) { setAnhFiles([]); setLoiTai(`Không tải được ảnh: ${e.message}`); }
      }
    })();
    return () => { xong = true; };
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tải sẵn mặt bằng khoanh đỏ (ảnh Layout nhập tay nếu có, không thì tự vẽ).
  useEffect(() => {
    let xong = false;
    (async () => {
      try {
        let dataUrl = '';
        const layout = (item?.Layout || '').trim();
        if (layout) {
          const b = await (await fetch(anhCloudinary(layout, RONG_ANH_TELEGRAM))).blob();
          if (!xong) setMbFile(new File([b], `${maCan}-mat-bang.jpg`, { type: b.type || 'image/jpeg' }));
          return;
        }
        dataUrl = await veKhoanhDo(item?.Ma_Can);
        if (!dataUrl) { if (!xong) setMbFile(null); return; }
        const b = await (await fetch(dataUrl)).blob();
        if (!xong) setMbFile(new File([b], `${maCan}-mat-bang.jpg`, { type: 'image/jpeg' }));
      } catch { if (!xong) setMbFile(null); }
    })();
    return () => { xong = true; };
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps

  const dangTai = anhFiles === null || (guiMatBang && mbFile === undefined);
  const tepGui = [
    ...(guiMatBang && mbFile ? [mbFile] : []),
    ...(guiAnh && anhFiles ? anhFiles : []),
  ];
  // Chỉ dùng bảng chia sẻ trên ĐIỆN THOẠI / máy tính bảng. Chrome trên Windows cũng có bảng
  // chia sẻ nhưng không có Zalo PC trong đó -> máy tính thì tải ảnh về để kéo thả.
  const laDienThoai = typeof navigator !== 'undefined'
    && (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  // iPhone/iPad: mỗi lần mở bảng chia sẻ phải là một lần chạm tay của người dùng, máy chặn
  // mọi lần mở tự động -> không tự gửi sau 3 giây được, chỉ hiện nút Bước 2 thật to.
  const laIOS = laDienThoai && !/Android/i.test(navigator.userAgent);
  const coChiaSe = laDienThoai && !!navigator.canShare
    && (tepGui.length ? navigator.canShare({ files: tepGui }) : true);

  async function chep(txt) {
    try { await navigator.clipboard.writeText(txt); return true; }
    catch {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    }
  }

  function taiVeMay(files) {
    for (const f of files) {
      const url = URL.createObjectURL(f);
      const a = document.createElement('a');
      a.href = url; a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }
  }

  async function gui() {
    if (dangGui) return;
    if (!tepGui.length && !(chepTin && tin.trim())) return showToast('Chưa chọn gì để gửi', 'error');
    setDangGui(true);
    try {
      // Zalo trên iPhone BÁO LỖI khi nhận ảnh và chữ trong cùng một lần chia sẻ ("Có lỗi
      // xảy ra"), chỉ ảnh thì chạy. Nên tách: lần này chỉ gửi ẢNH; tick "Gửi kèm thông tin"
      // thì hộp giữ nguyên và hiện nút Bước 2 gửi riêng phần chữ. Không gộp vào một chạm
      // được: iPhone đòi mỗi lần mở bảng chia sẻ là một lần chạm của người dùng.
      // Vẫn chép ngầm thông tin làm dự phòng (chép trong cùng lần chạm, trước khi mở bảng).
      const kemTin = chepTin && tin.trim();
      if (kemTin) await chep(tin);

      if (coChiaSe && !tepGui.length) {
        await navigator.share({ text: tin });
        showToast('Đã gửi thông tin');
        onClose();
      } else if (coChiaSe) {
        await navigator.share({ files: tepGui });
        if (kemTin) {
          setBuoc2(true);
          if (laIOS) showToast('Đã gửi ảnh — bấm Bước 2 để gửi thông tin');
          else {
            showToast('Đã gửi ảnh — 3 giây nữa gửi thông tin');
            henTin.current = setTimeout(() => guiTin(true), 3000);
          }
        }
        else { showToast('Đã gửi ảnh'); onClose(); }
      } else if (!tepGui.length) {
        showToast('Đã chép thông tin — dán vào Zalo');
        onClose();
      } else {
        // Máy tính: bảng chia sẻ thường không có Zalo PC -> tải ảnh về để kéo thả vào Zalo.
        taiVeMay(tepGui);
        showToast(`Đã tải ${tepGui.length} ảnh về máy${chepTin ? ' và chép thông tin' : ''} — kéo thả vào Zalo`);
        onClose();
      }
    } catch (e) {
      // Người dùng tự đóng bảng chia sẻ thì không phải lỗi.
      if (e?.name !== 'AbortError') showToast(`Chia sẻ thất bại: ${e.message}`, 'error');
    } finally {
      if (!huy.current) setDangGui(false);
    }
  }

  // Bước 2: gửi riêng phần chữ — một lần chạm mới, mở lại bảng chia sẻ chỉ với text.
  // tuDong = gọi từ hẹn 3 giây: máy chặn thì không báo lỗi, chỉ nhắc bấm nút.
  async function guiTin(tuDong = false) {
    clearTimeout(henTin.current);
    if (huy.current) return;
    setDangGui(true);
    try {
      await navigator.share({ text: tin });
      showToast('Đã gửi thông tin');
      onClose();
    } catch (e) {
      if (tuDong && e?.name === 'NotAllowedError') showToast('Bấm "Bước 2" để gửi thông tin');
      else if (e?.name !== 'AbortError') showToast(`Gửi thông tin thất bại: ${e.message}`, 'error');
    } finally {
      if (!huy.current) setDangGui(false);
    }
  }

  const nhan = (on, set, text, them) => (
    <label style={s.opt}>
      <input type="checkbox" checked={on} onChange={e => set(e.target.checked)} style={s.chk} />
      <span style={{ fontWeight: 700 }}>{text}</span>
      {them && <span style={s.phu}>{them}</span>}
    </label>
  );

  return (
    <div style={s.overlay} onClick={dangGui ? undefined : onClose}>
      <div style={s.box} onClick={e => e.stopPropagation()}>
        <div style={s.header}>
          <span style={{ fontWeight: 800, fontSize: 15 }}>📤 Gửi {maCan} sang Zalo</span>
          <button onClick={onClose} style={s.x} disabled={dangGui}>✕</button>
        </div>

        {nhan(guiAnh, setGuiAnh, `Ảnh căn (${anhUrls.length})`,
          anhFiles === null ? 'đang tải…' : (coVideo ? 'không gửi video' : ''))}
        {nhan(guiMatBang, setGuiMatBang, 'Mặt bằng khoanh đỏ',
          mbFile === undefined ? 'đang tải…' : mbFile === null ? 'căn này chưa có mặt bằng' : '')}
        {nhan(chepTin, setChepTin, 'Gửi thông tin chữ', 'Bước 2, sau ảnh')}

        <textarea value={tin} onChange={e => setTin(e.target.value)} rows={7} style={s.tin} />
        <button onClick={async () => { if (await chep(tin)) showToast('Đã chép thông tin'); }} style={s.phuBtn}>
          📋 Chép thông tin
        </button>

        {loiTai && <div style={s.loi}>{loiTai}</div>}

        {buoc2 && (
          <button onClick={() => guiTin()} disabled={dangGui} style={{ ...s.guiBtn, background:'#22c55e', padding:'18px 14px', fontSize:16.5, opacity: dangGui ? 0.55 : 1 }}>
            📤 Bước 2: Gửi thông tin
          </button>
        )}
        {!buoc2 && <button onClick={gui} disabled={dangGui || dangTai} style={{ ...s.guiBtn, opacity: dangGui || dangTai ? 0.55 : 1 }}>
          {dangTai ? '⏳ Đang chuẩn bị ảnh…' : dangGui ? 'Đang mở…'
            : coChiaSe ? (tepGui.length ? `📤 ${chepTin ? 'Bước 1: ' : ''}Gửi ${tepGui.length} ảnh sang Zalo` : '📤 Gửi thông tin sang Zalo')
            : `⬇ Tải ${tepGui.length} ảnh về máy`}
        </button>}
        <div style={s.ghiChu}>
          Bấm gửi → chọn <b>Zalo</b> → chọn khách/nhóm.
          {chepTin && tepGui.length > 0 && ' Gửi ảnh xong quay lại đây, bấm "Bước 2: Gửi thông tin" rồi chọn lại đúng khách đó. Thông tin cũng đã chép sẵn, dán thẳng vào ô chat cũng được.'}
          {!coChiaSe && ' Máy này không có bảng chia sẻ (thường là máy tính): ảnh sẽ được tải về để kéo thả vào Zalo.'}
        </div>
      </div>
    </div>
  );
}

const s = {
  overlay: { position:'fixed', inset:0, background:'rgba(0,0,0,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:2100, padding:16, fontFamily:F },
  box:     { background:'#1a1d2e', border:'1px solid #3a3f52', borderRadius:14, padding:18, width:440, maxWidth:'100%', maxHeight:'90vh', overflowY:'auto', color:'#e2e8f0' },
  header:  { display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 },
  x:       { background:'none', border:'none', color:'#8a9bb8', fontSize:18, cursor:'pointer', fontFamily:F },
  opt:     { display:'flex', alignItems:'center', gap:10, padding:'10px 8px', borderRadius:8, cursor:'pointer', fontSize:14 },
  chk:     { width:18, height:18, accentColor:'#0068ff', cursor:'pointer' },
  phu:     { marginLeft:'auto', fontSize:11.5, color:'#8a9bb8' },
  tin:     { width:'100%', boxSizing:'border-box', marginTop:8, padding:10, background:'#141726', border:'1px solid #2a2f45', borderRadius:8, color:'#cbd5e1', fontSize:13, lineHeight:1.6, fontFamily:F, resize:'vertical' },
  phuBtn:  { marginTop:6, padding:'7px 12px', borderRadius:8, border:'1.5px solid #3a3f52', background:'#22263a', color:'#e2e8f0', fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:F },
  loi:     { marginTop:10, fontSize:12, color:'#f87171' },
  guiBtn:  { width:'100%', marginTop:14, padding:'12px 14px', borderRadius:10, border:'none', background:'#0068ff', color:'#fff', fontSize:14.5, fontWeight:800, cursor:'pointer', fontFamily:F },
  ghiChu:  { marginTop:10, fontSize:11.5, color:'#8a9bb8', lineHeight:1.6 },
};
