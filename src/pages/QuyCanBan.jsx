import { useState, useEffect, useMemo, useCallback, useRef, lazy, Suspense } from 'react';
import { useUser } from '@clerk/clerk-react';
import { C } from '../utils/theme';
import KhungNgang, { NutXemNgang } from '../components/KhungNgang';
import {
  fetchQuyCanBan, postQuyCanBan, fetchQuyCanBanCon, postQuyCanBanCon,
  fetchQuyDapThong, postQuyDapThong, fetchQuyDapThongCon, postQuyDapThongCon,
  parseBan, uploadToCloudinary, parseSearchQuery,
} from '../utils/api';
import {
  normalizeThietKe, khopThietKe, mapPhi, phiBaoPhi, isDateSerialGia, conKey, expectOf,
  STATUS_GRAY, STATUS_PAUSED, INVEST_COLOR, KHUNG_BAN, khungConTrong,
} from '../utils/quyCanShared';
import XuatCanModal from '../components/XuatCanModal';
import LoTrinhModal from '../components/LoTrinhModal';
import { giaBaoKhach, DON_VI_BAN } from '../utils/giaBaoKhach';
import { dongXuatCan, xuatDanhSach } from '../utils/xuatCan';
import ZaloShareModal from '../components/ZaloShareModal';
import { useLaDienThoai } from '../utils/useLaDienThoai';
import { useChamHaiLan } from '../utils/useChamHaiLan';
import { parseBangCon, joinBangCon, validateTagName, doiTenTrongBangCon } from '../utils/conTagState';
import { doiViTri } from '../utils/doiViTri';
import { maCanTrucMatch, maCanTangInRange, normalizeTruc, tangToNumber, numberToTang, parseMaCan } from '../utils/maCan';
import { matBangSach, khungTrucCan, veKhoanhDo } from '../utils/matBangTruc';
import { khopHuong } from '../utils/huong';
import { buAnhBangCon } from '../utils/bangConAnh';
import { resolveKhu } from '../utils/khuToa';
import { parseDienTich, dienTichInRange, formatDienTich } from '../utils/dienTich';
import { anhCloudinary } from '../utils/anhCloudinary';
import VideoNho from '../components/VideoNho';
import { resolveTopN, xepHangGiaTot } from '../utils/topGiaTot';
import { useConTags } from '../utils/useConTags';
// Hộp nhập Excel kéo theo thư viện xlsx (~0,4 MB) — tách gói riêng, chỉ tải ở lần bấm
// nhập đầu tiên. Bản trước luôn dựng sẵn nên xlsx nằm trong gói mở app của mọi người.
const ImportSheetModal = lazy(() => import('../components/ImportSheetModal'));
import { useLamMoiDinhKy } from '../utils/useLamMoiDinhKy';
import { giuNeuKhongDoi } from '../utils/lamMoi';

const F = "'Quicksand', 'Nunito', 'Segoe UI', sans-serif";

const RAINBOW_COLORS = [
  { label: 'Mặc định', value: '' },
  { label: 'Đỏ',       value: '#E53E3E' },
  { label: 'Cam',       value: '#DD6B20' },
  { label: 'Vàng',      value: '#D69E2E' },
  { label: 'Xanh lá',   value: '#38A169' },
  { label: 'Xanh dương',value: '#3182CE' },
  { label: 'Chàm',      value: '#5B21B6' },
  { label: 'Tím',       value: '#9F7AEA' },
];

// Nội thất chỉ còn 2 trạng thái theo thực tế dự án. Bỏ "Đồ cơ bản".
const NOI_THAT_OPTIONS = ['Full đồ', 'Không đồ'];

const EMPTY_FORM = {
  Ma_Can: '', Thiet_Ke: '', Dien_Tich: '', Slot_Xe: 'Không',
  Huong_BC: '', Huong_Cua: '', Gia: '', Gia_Net: '', Phi: 'Thu về',
  // Để TRỐNG chứ không đặt sẵn: chỉ còn 2 lựa chọn, chọn hộ là đoán bừa hộ người dùng
  // và giá trị đó sẽ được lưu y như thật.
  Noi_That: '', SDT: '', Ten_Chu: '', Hinh_Anh: '', Nguon: '', Ghi_Chu: '', Mau_Ma_Can: '', Layout: '', View: '',
};

// Bảng hàng con (tag) cho Quỹ Căn Bán. Chỉ chia theo số phòng ngủ.
//
// Đã bỏ "2 ngủ slot" và "3 ngủ slot": có slot xe hay không đã là một cột riêng và
// lọc được bằng ô tìm kiếm ("2 ngủ có slot"), nên tách thêm thẻ chỉ làm căn 2 ngủ
// nằm rải ở hai chỗ.
//
// Căn còn đang gắn hai thẻ cũ sẽ KHÔNG hiện nữa (thanh chip cố tình chỉ đọc danh
// sách này, không quét thẻ lạ trong dữ liệu). Dòng vẫn nằm nguyên trong Sheet con,
// gắn lại thẻ ở tab "Tất cả" là thấy lại.
const DEFAULT_TAGS_BAN = [
  '1 ngủ', '2 ngủ', '3 ngủ', '4 ngủ',
];
// Quỹ Đập Thông dùng chung giao diện nhưng chia theo khu, không theo số phòng ngủ.
const DEFAULT_TAGS_DAPTHONG = ['Khu T', 'Khu P'];

function normalizeNoiThat(val) {
  const raw = (val || '').trim();
  const s = raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!s) return '';
  if (s.includes('full') || s.includes('day du') || s.includes('du do') || s.includes('co đo') || s.includes('đu đo') || s.includes('đay đu')) return 'Full đồ';
  if (s.includes('khong') || s.includes('trong') || s.includes('tho')) return 'Không đồ';
  // Dự án chỉ còn 2 trạng thái: Full đồ / Không đồ. Dữ liệu cũ ghi kiểu khác ("Đồ cơ bản",
  // "một số đồ"...) thì GIỮ NGUYÊN chữ đã nhập — ép sang Full hay Không đều là bịa hiện trạng
  // của căn, mà hiện trạng sai thì dẫn khách đi xem nhà hụt.
  return raw;
}

// ── Trạng thái căn qua màu nền ô Mã Căn (import từ bảng công ty) ──
const STATUS_SOLD   = STATUS_GRAY; // xám -> Đã bán (bên Thuê cùng màu này = Đã cho thuê)
const STATUS_COLORS = new Set([STATUS_SOLD, STATUS_PAUSED]);

// Nền mờ hàng theo màu trạng thái (dark theme).
function statusRowBg(mau) {
  if (mau === STATUS_SOLD)   return 'rgba(148,163,184,0.16)';
  if (mau === STATUS_PAUSED) return 'rgba(250,204,21,0.16)';
  return undefined;
}

// Viết tắt hướng ban công -> tên đầy đủ. T=Tây, B=Bắc, N=Nam, Đ=Đông;
// 2 ký tự ghép lại: TB=Tây Bắc, ĐN=Đông Nam... Nếu đã là tên đầy đủ thì giữ nguyên.
const HUONG_MAP = { T: 'Tây', B: 'Bắc', N: 'Nam', D: 'Đông', Đ: 'Đông' };
function huongText(val) {
  const s = (val || '').toString().trim();
  if (!s) return '';
  const key = s.toUpperCase().replace(/[\s.]/g, '');
  if (/^[TBNDĐ]{1,2}$/.test(key)) {
    const words = key.split('').map(ch => HUONG_MAP[ch]).filter(Boolean);
    if (words.length) return words.join(' ');
  }
  return s;
}

// Tách "tòa" và "tầng" từ Mã Căn (VD: P11-1205 -> {toa:'P11', tang:'12'};
// T01305 -> {toa:'T01', tang:'3'}). 4 số -> 2 số đầu là tầng; 3 số -> 1 số đầu.
function parseToaTang(maCan) {
  const s = (maCan || '').toString().toUpperCase().trim();
  const mToa = s.match(/^([A-Z]+\d{1,2})/);
  const toa = mToa ? mToa[1] : '';
  let tang = '';
  const rest = toa ? s.slice(toa.length).replace(/^[-\s]/, '') : s;
  const mNum = rest.match(/(\d{3,4})/);
  if (mNum) {
    const num = mNum[1];
    tang = num.length === 4 ? num.slice(0, 2) : num.slice(0, 1);
    tang = String(parseInt(tang, 10)); // bỏ số 0 đứng đầu
  }
  return { toa, tang };
}

// "2PN"/"2N"/"2 phòng ngủ" -> "2 phòng ngủ"; "Studio" giữ nguyên.
function thietKeText(val) {
  const s = normalizeThietKe(val);
  const m = s.match(/^(\d+)\s*PN$/i);
  return m ? `${m[1]} phòng ngủ` : s;
}

// Viết đầy đủ giá bán cho tin nhắn: "13" -> "13 tỷ"; "13 tỷ" giữ nguyên;
// đơn giá /m² (VD "115tr/m2") -> "115 triệu/m²". Không nhận ra thì giữ nguyên.
function giaTextBan(val) {
  const s = (val || '').toString().trim();
  if (!s) return '';
  const lower = s.toLowerCase();
  // Đơn giá /m² (VD "115tr/m2") -> giữ dạng triệu/m²; xét TRƯỚC guard serial ngày
  // (bỏ chữ, "115tr/m2" -> "1152" >= 1000 sẽ bị nhầm là serial).
  if (/\/\s*m/.test(lower)) {
    const pm = lower.match(/([\d.,]+)/);
    if (pm) return `${pm[1]} triệu/m²`;
    return s;
  }
  if (isDateSerialGia(s)) return ''; // ô Giá là serial ngày Excel -> bỏ
  const ty = lower.match(/([\d.,]+)\s*t[ỷy]/);
  if (ty) return `${ty[1]} tỷ`;
  const tr = lower.match(/([\d.,]+)\s*(?:tr|triệu|trieu)/);
  if (tr) return `${tr[1]} triệu`;
  // Số trần không đơn vị -> hiểu là tỷ (giá bán).
  if (/^[\d.,]+$/.test(s)) return `${s} tỷ`;
  return s;
}

// Tạo tin nhắn gửi khách từ 1 căn bán (để copy vào clipboard).
function buildCustomerMessage(item) {
  // Chỉ nêu tòa, bỏ tầng. Vẫn giữ parseToaTang vì Mã Căn mới là nơi chứa số tòa.
  const { toa } = parseToaTang(item.Ma_Can);
  const header = toa
    ? `Căn hộ tòa ${toa}:`
    : `Căn hộ ${item.Ma_Can || ''}:`;
  const lines = [header];
  const tk = thietKeText(item.Thiet_Ke);
  if (tk) lines.push(`- Thiết kế: ${tk}`);
  const dt = (item.Dien_Tich || '').replace(/\s*m²|m2|m$/i, '').trim();
  // Slot xe bám vào dòng Diện tích thay vì có dòng riêng — tin bán chỉ còn 4 dòng, thêm
  // một dòng cho mỗi thứ lẻ là dài ra vô ích.
  // Không slot thì IM LẶNG: đây là tin chào hàng, kể ra thứ căn không có là tự dìm hàng.
  // Điều kiện lấy đúng luật của cột Slot Xe trong bảng — "2" (căn đập thông) cũng là có,
  // chỉ "Không"/rỗng mới là không.
  const coSlot = item.Slot_Xe && item.Slot_Xe !== 'Không';
  if (dt) lines.push(`- Diện tích: ${dt} m²${coSlot ? ' (có slot xe)' : ''}`);
  // Bán thì GIỮ hướng ban công, khác tin cho thuê đã bỏ: người mua ở lâu dài nên hướng
  // là thứ họ cân nhắc ngay, nói trước đỡ mất một vòng hỏi lại.
  const hbc = huongText(item.Huong_BC);
  if (hbc) lines.push(`- Hướng ban công: ${hbc}`);
  const gia = giaTextBan(item.Gia_Net || item.Gia); // ưu tiên giá nét nếu có
  if (gia) {
    const phi = mapPhi(item.Phi);
    lines.push(`- Giá: ${gia}${phi ? ` ${phi.toLowerCase()}` : ''}`);
  }
  return lines.join('\n');
}

// Ngày hôm nay dd/mm/yyyy theo máy user (server Vercel chạy UTC nên tính ở client).
function todayVN() {
  return new Date().toLocaleDateString('vi-VN');
}

// Ngày Update "mới": trong vòng 2 tháng trở lại tính từ hôm nay (dd/mm/yyyy).
function isRecentUpdate(val) {
  const m = (val || '').toString().trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return false;
  const d = new Date(+m[3], +m[2] - 1, +m[1]);
  if (isNaN(d)) return false;
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - 2, now.getDate());
  return d >= from && d <= now;
}

const TABLE_HEADERS = [
  'Ngày Update', 'Mã Căn', 'Thiết Kế', 'DT', 'Slot Xe',
  'Hướng BC', 'Giá', 'Giá Nét', 'Tr/m²', 'Phí', 'SDT', 'Tên Chủ', 'Ảnh', 'Layout', 'Nguồn', 'Ghi Chú', '',
];
// Cột cuối là các nút thao tác (Zalo / tag / sửa / xoá), mỗi nút ~28px. Rộng ~148 từ hồi
// còn nút Telegram và nút copy gửi khách; để dư cho chữ "Zalo" khỏi bị cắt mất một
// nửa. Phần thêm vào lấy đúng từ cột Ghi Chú để bảng không rộng thêm.
const COL_WIDTHS = [92, 100, 72, 66, 76, 80, 72, 80, 80, 110, 100, 110, 100, 70, 80, 276, 148];

export function QuyCanBanContent({ overrideUserId, overrideRole, isViewAs } = {}) {
  return <QuyCanBanInner overrideUserId={overrideUserId} overrideRole={overrideRole} isViewAs={isViewAs} />;
}

export default function QuyCanBan() {
  return <QuyCanBanInner />;
}

// Tái sử dụng toàn bộ giao diện Quỹ Căn Bán cho Quỹ Đập Thông (cùng cấu trúc bảng),
// chỉ khác nguồn dữ liệu (API quydapthong).
export function QuyDapThongContent({ overrideUserId, overrideRole, isViewAs } = {}) {
  return (
    <QuyCanBanInner
      overrideUserId={overrideUserId}
      overrideRole={overrideRole}
      isViewAs={isViewAs}
      fetchFn={fetchQuyDapThong}
      postFn={postQuyDapThong}
      fetchConFn={fetchQuyDapThongCon}
      postConFn={postQuyDapThongCon}
      tagStorageKey="bangConTags_dapthong"
      defaultTags={DEFAULT_TAGS_DAPTHONG}
      moduleKey="dapthong"
      importLogKey="importLog_dapthong"
    />
  );
}

function formatTs(iso) {
  const d = new Date(iso);
  const dd = String(d.getDate()).padStart(2,'0');
  const mm = String(d.getMonth()+1).padStart(2,'0');
  const hh = String(d.getHours()).padStart(2,'0');
  const mn = String(d.getMinutes()).padStart(2,'0');
  return `${dd}/${mm} ${hh}:${mn}`;
}

function QuyCanBanInner({
  overrideUserId, overrideRole, isViewAs = false,
  fetchFn = fetchQuyCanBan, postFn = postQuyCanBan,
  fetchConFn = fetchQuyCanBanCon, postConFn = postQuyCanBanCon,
  tagStorageKey = 'bangConTags_ban', defaultTags = DEFAULT_TAGS_BAN,
  moduleKey = 'ban', importLogKey = 'importLog_ban',
} = {}) {
  const { user } = useUser();
  const userId = overrideUserId || user?.id;
  const role   = overrideRole   || user?.publicMetadata?.role || 'staff';
  const [items, setItems]           = useState([]);
  const [conItems, setConItems]     = useState([]);     // sheet con (kho riêng của user, độc lập)
  const [loading, setLoading]       = useState(true);
  const [xemNgang, setXemNgang]     = useState(false); // điện thoại: xoay bảng nằm ngang
  const [saving, setSaving]         = useState(false);
  const [importLog, setImportLog]   = useState(() => { try { return JSON.parse(localStorage.getItem(importLogKey) || '[]'); } catch { return []; } });
  const [error, setError]           = useState('');
  // Khoá sắp xếp trong từng tòa: 'dt' (diện tích, mặc định) hoặc 'tr' (Tr/m²). Chọn bằng ngôi
  // sao ở tiêu đề 2 cột đó, luôn đúng một sao sáng. Nhớ trên máy, riêng từng bảng.
  const khoaSapXep = `sapXep_${moduleKey}`;
  const [sapTheo, setSapTheo]       = useState(() => { try { return localStorage.getItem(khoaSapXep) === 'tr' ? 'tr' : 'dt'; } catch { return 'dt'; } });
  const doiSapXep = (k) => { setSapTheo(k); try { localStorage.setItem(khoaSapXep, k); } catch { /* chế độ ẩn danh */ } };
  const [aiQuery, setAiQuery]       = useState('');
  const [aiFilter, setAiFilter]     = useState(null);
  const [aiSearching, setAiSearching] = useState(false);

  const [modalMode, setModalMode]   = useState('closed');
  const [editItem, setEditItem]     = useState(null);
  const [form, setForm]             = useState({ ...EMPTY_FORM });
  const [showImport, setShowImport] = useState(false);
  const daMoImport = useRef(false);

  const [rawText, setRawText]       = useState('');
  const [parsing, setParsing]       = useState(false);
  const [parsed, setParsed]         = useState(false);

  const [uploading, setUploading]   = useState(false);
  const [upProgress, setUpProgress] = useState(0);
  const [dragOver, setDragOver]     = useState(false);
  const fileInputRef                = useRef();

  const [toast, setToast]           = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [dupTarget, setDupTarget]   = useState(null); // { existing, payload }
  const [lightbox, setLightbox]     = useState(null);
  // Ẩn căn theo trạng thái (mỗi checkbox độc lập).
  const [hideSold, setHideSold]     = useState(false); // ẩn "đã bán" (xám)
  const [hidePausedRow, setHidePausedRow] = useState(false); // ẩn "dừng bán" (vàng)
  // Bảng hàng con (tag) — kho riêng của từng user, bật ở cả Quỹ Căn Bán và Đập Thông.
  const [activeTag, setActiveTag]   = useState(null);
  // Danh sách thẻ ĐẦY ĐỦ, CÓ THỨ TỰ — lưu cả thẻ mặc định chứ không chỉ thẻ tự thêm,
  // vì giờ đổi tên và sắp lại được cả thẻ mặc định. Khóa riêng (_v2) để không lẫn với
  // khóa cũ chỉ chứa thẻ tự thêm; lần đầu chưa có thì dựng từ mặc định + khóa cũ.
  const KHOA_THE = `${tagStorageKey}_v2`;
  const [tags, setTags] = useState(() => {
    try {
      const moi = JSON.parse(localStorage.getItem(KHOA_THE) || 'null');
      if (Array.isArray(moi) && moi.length) return moi;
      const cu = JSON.parse(localStorage.getItem(tagStorageKey) || '[]');
      return [...new Set([...defaultTags, ...(Array.isArray(cu) ? cu : [])])];
    } catch { return [...defaultTags]; }
  });
  const luuTags = useCallback(next => {
    setTags(next);
    try { localStorage.setItem(KHOA_THE, JSON.stringify(next)); } catch { /* chế độ ẩn danh */ }
  }, [KHOA_THE]);
  const [keoThe, setKeoThe] = useState(null);   // chỉ số thẻ đang cầm
  const [thaoTacFor, setThaoTacFor] = useState(null); // điện thoại, không quyền sửa: hộp nút thao tác
  const [tagMenuFor, setTagMenuFor] = useState(null);
  const dt = useLaDienThoai();   // điện thoại -> thanh công cụ gọn, vuốt ngang
  // Chạm 2 lần vào một dòng căn = mở bảng sửa (như bảng Khách), khỏi phải nhắm nút ✎ nhỏ.
  const chamHaiLan = useChamHaiLan();
  const [zaloFor, setZaloFor] = useState(null);   // căn đang gửi sang Zalo qua bảng chia sẻ
  const [chonMode, setChonMode] = useState(false);       // bật cột tích chọn
  // MẢNG chứ không phải Set: thứ tự tick là thứ tự xuất ra, nên phải giữ được thứ tự.
  const [daChon, setDaChon] = useState([]); // _rowIndex các căn đang chọn, theo thứ tự tick
  const [xuatText, setXuatText] = useState(null);        // chuỗi đã dựng -> mở hộp Xuất căn
  const [loTrinh, setLoTrinh] = useState(null);          // các căn mở hộp Lộ trình xem nhà
  const [xoaNhieu, setXoaNhieu] = useState(false);       // mở hộp xác nhận xoá hàng loạt
  const toastTimer                  = useRef(null);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      @keyframes cbSlideUp { from{opacity:0;transform:translateY(32px)} to{opacity:1;transform:translateY(0)} }
      @keyframes cbToastIn  { from{opacity:0;transform:translateX(100%)} to{opacity:1;transform:translateX(0)} }
      .cb-row:hover { background: rgba(255,255,255,0.06) !important; }
      .cb-btn:active { transform: scale(0.97); }
      .cb-table-wrap { overflow-x:auto; -webkit-overflow-scrolling:touch; }
      .cb-table-wrap::-webkit-scrollbar { height:6px; }
      .cb-table-wrap::-webkit-scrollbar-thumb { background:${C.textDim}; border-radius:3px; }
      @keyframes cbRowPulse { 0%,100%{background:transparent} 30%{background:rgba(56,178,116,0.22)} }
      .cb-row-highlight { animation: cbRowPulse 2s ease !important; outline: 2px solid rgba(56,178,116,0.6) !important; outline-offset:-2px; border-radius:4px; }
      @media(max-width:640px){
        .cb-modal-content { width:100%!important; height:100%!important; max-height:100%!important; border-radius:0!important; }
      }
    `;
    document.head.appendChild(style);
    return () => document.head.removeChild(style);
  }, []);

  const showToast = useCallback((msg, type = 'success') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ msg, type });
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true); setError('');
      const data = await fetchFn(userId, role, isViewAs);
      setItems(Array.isArray(data) ? data : []);
    } catch(e) { setError(e.message); }
    finally { setLoading(false); }
  }, [userId, role, isViewAs, fetchFn]);

  // Gán lại ngay dưới useConTags. Dữ liệu bảng con từ mạng chỉ được đè lên state khi
  // không còn lần gắn thẻ nào đang bay, nếu không sẽ nuốt mất thẻ user vừa tick.
  const canApplyRemoteRef = useRef(() => true);

  const loadConData = useCallback(async () => {
    try {
      const data = await fetchConFn(userId, role, isViewAs);
      if (canApplyRemoteRef.current()) setConItems(Array.isArray(data) ? data : []);
    } catch { /* sheet con có thể chưa tạo — bỏ qua */ }
  }, [userId, role, isViewAs, fetchConFn]);

  useEffect(() => { loadData(); loadConData(); }, [loadData, loadConData]);

  // Làm mới 30s: dừng khi ẩn tab, và dữ liệu không đổi thì KHÔNG vẽ lại bảng.
  useLamMoiDinhKy(() => {
    fetchFn(userId, role, isViewAs).then(d => setItems(cu => giuNeuKhongDoi(cu, Array.isArray(d)?d:[]))).catch(()=>{});
    fetchConFn(userId, role, isViewAs).then(d => {
      if (canApplyRemoteRef.current()) setConItems(cu => giuNeuKhongDoi(cu, Array.isArray(d)?d:[]));
    }).catch(()=>{});
  });

  function parseGiaValue(gia) {
    if (isDateSerialGia(gia)) return null; // ô Giá là serial ngày Excel (VD "45800", "45800 tỷ") -> không phải giá
    // Chuẩn hoá: bỏ khoảng trắng, đổi dấu phẩy thập phân -> chấm ("5,8" == "5.8").
    const s = (gia||'').toLowerCase().replace(/\s+/g,'').replace(/,/g,'.');
    const ty = s.match(/([\d.]+)t[ỷy]/);
    if (ty) return parseFloat(ty[1]) * 1000;
    const tr = s.match(/([\d.]+)tr|triệu/); if (tr && tr[1]) return parseFloat(tr[1]);
    const n = s.match(/([\d.]+)/);
    if (!n) return null;
    const v = parseFloat(n[1]);
    // Số trần không đơn vị: giá bán tính bằng tỷ (VD "5.8" = 5.8 tỷ = 5800 triệu).
    // Ngưỡng < 1000 để phân biệt với giá đã ghi bằng triệu (hiếm khi số trần).
    return v < 1000 ? v * 1000 : v;
  }

  // Nếu Giá ghi sẵn ĐƠN GIÁ /m² (VD "200tr/m", "85-90tr", "100/m") -> trả về số đơn giá (đầu thấp);
  // ngược lại trả null. Nhận diện: có "tr"/"triệu" HOẶC hậu tố "/m" (VD "100/m" = 100tr/m²),
  // và giá trị nhỏ (< 500).
  function perM2Price(item) {
    const s = (item.Gia||'').toLowerCase().replace(/\s+/g,'').replace(/,/g,'.');
    if (!/tr|triệu/.test(s) && !/\/m/.test(s)) return null; // "/m" = per m² dù không ghi "tr"
    const nums = (s.match(/[\d.]+/g) || []).map(parseFloat).filter(v => !isNaN(v));
    const low = nums.length ? Math.min(...nums) : null;
    return (low != null && low < 500) ? Math.round(low) : null;
  }

  // Đơn giá tr/m². Nếu Giá đã ghi sẵn đơn giá thì lấy trực tiếp; ngược lại (Giá là tổng,
  // tính bằng tỷ) thì chia cho diện tích.
  //
  // Cột Phí = "Bao phí" nghĩa là số ở ô Giá ĐÃ GỒM phí môi giới, nên phải trừ phí ra
  // trước khi chia — nếu không thì căn bao phí luôn hiện đơn giá cao hơn thực tế và
  // không so được với căn "Thu về" nằm ngay cạnh nó trong cùng một bảng.
  // parseGiaValue trả về TRIỆU nên trừ thẳng mức phí (100/150/200/300 triệu) được.
  function trPerM2(item) {
    const dt = parseDienTich(item.Dien_Tich);
    // moduleKey phân biệt tab Quỹ Căn Bán với Quỹ Đập Thông — hai tab dùng chung file này.
    // Căn đập thông ghi Thiết Kế là "2PN"/"3PN" như thường nên nhìn vào đó không biết được.
    const phi = mapPhi(item.Phi) === 'Bao phí' ? phiBaoPhi(item.Thiet_Ke, moduleKey) : null;
    // Trừ xong mà ra <= 0 thì dữ liệu vô lý (phí lớn hơn cả giá) -> trả null, để ô trống.
    // Hiện một con số bịa còn tệ hơn để trống: người dùng nhìn cột này để định giá.
    const chia = g => {
      const v = phi != null ? g - phi : g;
      return v > 0 ? Math.round(v / dt) : null;
    };
    // Ưu tiên Giá Nét (giá đã làm với chủ): chia cho diện tích ra đơn giá.
    if ((item.Gia_Net||'').toString().trim()) {
      const gn = parseGiaValue(item.Gia_Net);
      if (gn && dt) return chia(gn);
    }
    // Giá đã ghi sẵn dạng /m² ("200tr/m") thì lấy nguyên: đó là đơn giá chủ đưa, không
    // phải tổng tiền, trừ phí vào đây là trừ nhầm đơn vị.
    const direct = perM2Price(item);
    if (direct != null) return direct;
    const g = parseGiaValue(item.Gia);
    return (g && dt) ? chia(g) : null;
  }

  function buildFilterSummary(f) {
    if (f._exactMaCan) return `Mã căn: ${f._exactMaCan}`;
    const parts = [];
    // Để đầu câu: đây là thứ đổi cách đọc cả bảng (bỏ nhóm theo tòa, xếp hạng 1→N),
    // không phải một tiêu chí lọc như mấy cái sau.
    if (f.Top_N) parts.push(`🏆 Top ${f.Top_N} giá tốt nhất`);
    if (f.Thiet_Ke) parts.push(f.Thiet_Ke);
    if (f.Slot_Xe) parts.push('Slot: ' + f.Slot_Xe);
    if (f.Gia_Min != null && f.Gia_Max != null) parts.push(`${f.Gia_Min >= 1000 ? f.Gia_Min/1000+'tỷ' : f.Gia_Min+'tr'}–${f.Gia_Max >= 1000 ? f.Gia_Max/1000+'tỷ' : f.Gia_Max+'tr'}`);
    else if (f.Gia_Max != null) parts.push(`≤ ${f.Gia_Max >= 1000 ? (f.Gia_Max/1000)+'tỷ' : f.Gia_Max+'tr'}`);
    else if (f.Gia_Min != null) parts.push(`≥ ${f.Gia_Min >= 1000 ? (f.Gia_Min/1000)+'tỷ' : f.Gia_Min+'tr'}`);
    if (f.Huong_BC) parts.push('Hướng ' + f.Huong_BC);
    if (f.Noi_That) parts.push(f.Noi_That);
    // Ghi rõ hai đầu khoảng, kể cả khi người dùng chỉ gõ "khoảng 100m" — để thấy ngay
    // hệ thống đã hiểu thành 95–105 chứ không phải đúng 100.
    if (f.DT_Min != null && f.DT_Max != null) parts.push(`DT ${formatDienTich(f.DT_Min)}–${formatDienTich(f.DT_Max)}m²`);
    else if (f.DT_Min != null) parts.push(`DT ≥ ${formatDienTich(f.DT_Min)}m²`);
    else if (f.DT_Max != null) parts.push(`DT ≤ ${formatDienTich(f.DT_Max)}m²`);
    if (f.Truc) parts.push('Trục ' + f.Truc);
    // Hiện lại theo cách gọi của toà nhà: "Tầng 12A", không phải "Tầng 13".
    if (f.Tang_Min != null && f.Tang_Max != null) {
      parts.push(f.Tang_Min === f.Tang_Max
        ? 'Tầng ' + numberToTang(f.Tang_Min)
        : `Tầng ${numberToTang(f.Tang_Min)}–${numberToTang(f.Tang_Max)}`);
    } else if (f.Tang_Min != null) parts.push('Tầng ≥ ' + numberToTang(f.Tang_Min));
    else if (f.Tang_Max != null) parts.push('Tầng ≤ ' + numberToTang(f.Tang_Max));
    if (f.Toa) parts.push('Tòa ' + f.Toa);
    // Nhãn dựng sẵn theo nhóm. Không đếm số tòa để đoán nhóm nữa: "bên T" và "Park"
    // cùng 12 tòa nên đếm là hiện nhầm tên nhau.
    if (f._khuLabel) parts.push(f._khuLabel);
    else if (f.Khu) parts.push('Khu ' + f.Khu);
    return parts.join(' · ');
  }

  // Đang xem 1 tab con (bảng con) hay tab "Tất cả" (bảng chính công ty)?
  const viewingCon = activeTag !== null;
  // Ở tab "Tất cả" (bảng hàng công ty) ẩn Giá Nét và Layout — hai thứ riêng của bảng con.
  // Lọc theo TÊN cột chứ không theo số thứ tự: bản trước ghi cứng `i !== 7`, thêm cột View
  // vào trước đó là lệch hết — tab "Tất cả" mất cột Giá, giá trị nằm dưới nhãn Giá Nét.
  const anCot = viewingCon ? [] : ['Giá Nét', 'Layout'];
  // Điện thoại: bỏ cột nút thao tác cuối bảng (cột tiêu đề rỗng ở cuối) — các nút đó nằm
  // trong hộp mở ra khi chạm 2 lần vào căn.
  const giuCot = i => !anCot.includes(TABLE_HEADERS[i]) && !(dt && i === TABLE_HEADERS.length - 1);
  const headersGoc   = TABLE_HEADERS.filter((_, i) => giuCot(i));
  const colWidthsGoc = COL_WIDTHS.filter((_, i) => giuCot(i));
  // Bật chọn căn -> chèn thêm một cột tích ở đầu bảng. Dựng từ headersGoc chứ không sửa
  // mảng hằng TABLE_HEADERS: mảng đó dùng chung cho nhiều bảng.
  const headers   = chonMode ? ['', ...headersGoc]   : headersGoc;
  const colWidths = chonMode ? [38, ...colWidthsGoc] : colWidthsGoc;
  // Bảng hàng công ty dùng chung: chỉ admin được sửa. Bảng con là kho riêng nên ai cũng sửa được.
  const canEditMain = role === 'admin';
  if (showImport && canEditMain) daMoImport.current = true;   // xem hộp nhập Excel lazy ở cuối
  const canEdit = viewingCon || canEditMain;

  // Danh sách gốc của tab đang mở, TRƯỚC mọi bộ lọc.
  // Tab con → dữ liệu từ sheet con, lọc theo tag. Tab Tất cả → bảng hàng chính công ty.
  // Tách ra để ô tìm mã căn soi đúng danh sách này: bảng con giữ được căn mà bảng chính
  // công ty đã bỏ đi, nên soi nhầm vào `items` là báo "không tìm thấy" đúng cái căn đang
  // nằm ngay trên màn hình.
  // Bảng con là bản sao chụp lúc gắn thẻ — import ảnh SAU đó thì bản con không có ảnh.
  // Bù ảnh từ bảng chính cho dòng con còn trống (xem utils/bangConAnh.js).
  const conCoAnh = useMemo(() => buAnhBangCon(conItems, items), [conItems, items]);
  const baseList = useMemo(() => (
    viewingCon
      ? conCoAnh.filter(it => parseBangCon(it.Bang_Con).includes(activeTag))
      : items
  ), [viewingCon, conCoAnh, activeTag, items]);

  const filtered = useMemo(() => {
    let list = [...baseList];
    if (aiFilter) {
      if (aiFilter._exactMaCan) {
        return list.filter(it => (it.Ma_Can||'').toUpperCase().replace(/\s+/g,'') === aiFilter._exactMaCan);
      }
      // 1PN và 1N là một — so qua khoá chuẩn, không so chữ thô.
      if (aiFilter.Thiet_Ke) list = list.filter(it => khopThietKe(it.Thiet_Ke, aiFilter.Thiet_Ke));
      if (aiFilter.Slot_Xe)  list = list.filter(it => (it.Slot_Xe||'Không') === aiFilter.Slot_Xe);
      if (aiFilter.Gia_Max != null) list = list.filter(it => { const g = parseGiaValue(it.Gia); return g == null || g <= aiFilter.Gia_Max; });
      if (aiFilter.Gia_Min != null) list = list.filter(it => { const g = parseGiaValue(it.Gia); return g == null || g >= aiFilter.Gia_Min; });
      // Sheet lưu hướng bằng ký hiệu (N, ĐN…), khách gõ chữ đầy đủ — so qua mã chuẩn.
      if (aiFilter.Huong_BC) list = list.filter(it => khopHuong(it.Huong_BC, aiFilter.Huong_BC));
      if (aiFilter.Noi_That) { const target = normalizeNoiThat(aiFilter.Noi_That); list = list.filter(it => normalizeNoiThat(it.Noi_That) === target); }
      if (aiFilter.Toa_List) list = list.filter(it => aiFilter.Toa_List.some(t => (it.Ma_Can||'').toUpperCase().startsWith(t)));
      else if (aiFilter.Toa) list = list.filter(it => (it.Ma_Can||'').toUpperCase().startsWith(aiFilter.Toa.toUpperCase()));
      if (aiFilter.DT_Min != null || aiFilter.DT_Max != null) {
        list = list.filter(it => dienTichInRange(it.Dien_Tich, aiFilter.DT_Min, aiFilter.DT_Max));
      }
      if (aiFilter.Truc) list = list.filter(it => maCanTrucMatch(it.Ma_Can, aiFilter.Truc));
      if (aiFilter.Tang_Min != null || aiFilter.Tang_Max != null) {
        list = list.filter(it => maCanTangInRange(it.Ma_Can, aiFilter.Tang_Min, aiFilter.Tang_Max));
      }
    }
    // Ẩn căn theo trạng thái (2 checkbox độc lập).
    if (hideSold)      list = list.filter(it => (it.Mau_Ma_Can||'') !== STATUS_SOLD);
    if (hidePausedRow) list = list.filter(it => (it.Mau_Ma_Can||'') !== STATUS_PAUSED);
    return list;
  }, [baseList, aiFilter, hideSold, hidePausedRow]);

  // Mã căn đang được đánh dấu Hàng Đầu Tư ở BẢNG CHÍNH.
  //
  // Cờ này đọc động từ bảng chính chứ không đóng dấu vào dòng con lúc gắn thẻ, vì nó
  // do lần import gần nhất quyết định và có thể bị gỡ ở lần import sau — đóng dấu thì
  // dòng con giữ màu hồng vĩnh viễn kể cả khi căn đã hết là hàng đầu tư.
  // Đọc động còn tô được cả những căn đã chuyển sang bảng con TRƯỚC thay đổi này.
  const investKeys = useMemo(() => {
    const s = new Set();
    for (const it of items) {
      if ((it.Mau_Ma_Can || '') === INVEST_COLOR) s.add(conKey(it.Ma_Can));
    }
    return s;
  }, [items]);

  // Danh sách tag (mặc định + tự thêm) và số lượng căn mỗi tag.
  // Cố tình KHÔNG lấy tag lạ có sẵn trong dữ liệu — thanh chip chỉ hiện đúng bộ tag đang dùng.
  const { allTags, tagCounts } = useMemo(() => {
    const counts = {};
    for (const it of conItems) for (const t of parseBangCon(it.Bang_Con)) counts[t] = (counts[t] || 0) + 1;
    const seen = new Set(), all = [];
    for (const t of tags) {
      if (!seen.has(t)) { seen.add(t); all.push(t); }
    }
    return { allTags: all, tagCounts: counts };
  }, [conItems, tags]);

  function addCustomTag() {
    const name = (window.prompt('Tên bảng hàng con mới:') || '').trim();
    if (!name) return;
    if (allTags.includes(name)) { setActiveTag(name); return; }
    const err = validateTagName(name, allTags);
    if (err) return showToast(err, 'error');
    luuTags([...tags, name]);
  }

  // Đổi tên thẻ: sửa danh sách trên máy VÀ ghi lại ô Bảng Con của mọi dòng mang thẻ đó —
  // không ghi dữ liệu thì đổi tên xong là mất sạch căn trong thẻ.
  // Tải lại ngay trước khi ghi, cùng lý do với xoá hàng loạt: đường bulk đi theo số dòng,
  // mà số dòng trên máy chỉ là ảnh chụp lúc tải trang.
  async function doiTenThe(cu) {
    const moi = (window.prompt(`Đổi tên thẻ “${cu}” thành:`, cu) || '').trim();
    if (!moi || moi === cu) return;
    if (tags.includes(moi) && moi !== cu) {
      if (!window.confirm(`Thẻ “${moi}” đã có. Gộp “${cu}” vào “${moi}”?`)) return;
    } else {
      const err = validateTagName(moi, tags);
      if (err) return showToast(err, 'error');
    }
    try {
      setSaving(true);
      const ds = await fetchConFn(userId, role, isViewAs);
      const updates = [];
      for (const r of (Array.isArray(ds) ? ds : [])) {
        const bc = doiTenTrongBangCon(r.Bang_Con, cu, moi);
        if (bc != null) updates.push({ ...r, Bang_Con: bc });
      }
      if (updates.length) await postConFn({ action: 'bulk', updates });
      luuTags([...new Set(tags.map(t => (t === cu ? moi : t)))]);
      if (activeTag === cu) setActiveTag(moi);
      await loadConData();
      showToast(updates.length ? `Đã đổi tên, cập nhật ${updates.length} căn` : 'Đã đổi tên thẻ');
    } catch (e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  // Xoá thẻ. Phải gỡ thẻ khỏi ô Bảng Con của mọi dòng mang nó, và XOÁ HẮN những dòng
  // chỉ có mỗi thẻ đó: dòng bảng con không thuộc thẻ nào thì không hiện ở đâu cả, để lại
  // chỉ tồn chỗ trong sheet mà không ai thấy để dọn.
  // Đếm trước rồi hỏi, vì hai con số này khác hẳn nhau về hậu quả: mất thẻ thì căn vẫn còn,
  // còn xoá dòng là mất bản lưu căn đó trong bảng con.
  async function xoaThe(the) {
    try {
      setSaving(true);
      const ds = await fetchConFn(userId, role, isViewAs);
      const updates = [], deletes = [];
      for (const r of (Array.isArray(ds) ? ds : [])) {
        const con = parseBangCon(r.Bang_Con).filter(x => x !== the);
        if (con.length === parseBangCon(r.Bang_Con).length) continue;   // dòng không mang thẻ này
        if (con.length) updates.push({ ...r, Bang_Con: joinBangCon(con) });
        else deletes.push(r._rowIndex);
      }
      const loi = [
        `Xoá thẻ “${the}”?`,
        updates.length ? `• ${updates.length} căn chỉ bị gỡ thẻ này, vẫn nằm ở thẻ khác.` : '',
        deletes.length ? `• ${deletes.length} căn CHỈ nằm trong thẻ này sẽ bị xoá khỏi bảng con.` : '',
        !updates.length && !deletes.length ? '• Thẻ đang trống, không căn nào bị ảnh hưởng.' : '',
        'Bảng hàng chính không bị ảnh hưởng. Hành động này không thể hoàn tác.',
      ].filter(Boolean).join('\n');
      if (!window.confirm(loi)) return;

      if (updates.length || deletes.length) await postConFn({ action: 'bulk', updates, deletes });
      luuTags(tags.filter(t => t !== the));
      if (activeTag === the) setActiveTag(null);
      await loadConData();
      showToast(`Đã xoá thẻ ${the}` + (deletes.length ? ` — xoá ${deletes.length} căn khỏi bảng con` : ''));
    } catch (e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  // Tất cả cột dữ liệu (trừ _rowIndex) để copy 1 căn sang sheet con.
  function conPayloadFrom(item, extra = {}) {
    return {
      Owner_Id: userId || '', // bảng con luôn thuộc về user hiện tại
      Ma_Can: item.Ma_Can, Thiet_Ke: item.Thiet_Ke, Dien_Tich: item.Dien_Tich, Slot_Xe: item.Slot_Xe,
      Huong_BC: item.Huong_BC, Huong_Cua: item.Huong_Cua, Gia: item.Gia, Phi: item.Phi,
      Noi_That: item.Noi_That, SDT: item.SDT, Ten_Chu: item.Ten_Chu, Hinh_Anh: item.Hinh_Anh,
      Nguon: item.Nguon, Ghi_Chu: item.Ghi_Chu, Mau_Ma_Can: item.Mau_Ma_Can || '',
      Gia_Net: item.Gia_Net || '', Ngay_Update: item.Ngay_Update,
      Layout: item.Layout || '',
      View: item.View || '',
      ...extra,
    };
  }

  // Dòng con mới dựng từ 1 căn. Bỏ màu user (bản con là bản sao độc lập, user tự tô lại)
  // và đóng dấu ngày hôm nay vì chuyển sang bảng con là 1 thay đổi.
  const buildAddRow = useCallback(
    (item) => conPayloadFrom(item, { Mau_Ma_Can: '', Ngay_Update: todayVN() }),
    [userId] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const { setConTag, pending: tagPending, canApplyRemote } = useConTags({
    conItems, setConItems, postConFn, loadConData, showToast, userId, buildAddRow,
  });
  canApplyRemoteRef.current = canApplyRemote;

  const TOA_ORDER = [
    'T01','T02','T03','T04','T05','T06','T07','T08','T09','T10','T11',
    'P01','P02','P03','T18','P05','P06','P07','P08',
    'P09','P10','P11','P12',
  ];

  const grouped = useMemo(() => {
    // Không đọc được thì xếp xuống đáy, chứ không để null lọt vào phép trừ.
    const parseDT = dt => parseDienTich(dt) ?? 0;

    // Hai khoá sắp xếp của bảng Bán. Ô không đọc ra số thì về Infinity để nằm cuối —
    // KHÔNG dùng 0 như parseDT ở trên: giờ sắp tăng dần nên 0 sẽ nhảy lên đầu bảng.
    const dtSort = it => parseDienTich(it.Dien_Tich) ?? Infinity;
    const trSort = it => trPerM2(it) ?? Infinity;
    // Infinity - Infinity ra NaN, mà sort gặp NaN thì thứ tự thành không xác định.
    // So bằng toán tử thay vì phép trừ để hai ô cùng "không đọc được" vẫn hoà nhau.
    const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);

    // Chế độ "top N giá tốt": bỏ nhóm theo tòa, trả về MỘT khối xếp hạng chung.
    // Nhóm theo tòa ở đây là sai ý — top 10 rẻ nhất là so toàn bộ kết quả với nhau,
    // chứ không phải rẻ nhất trong từng tòa.
    //
    // Cắt ở đây chứ không cắt trong `filtered`, để banner vẫn đếm được TỔNG số căn
    // khớp tiêu chí ("87 căn phù hợp") thay vì hiện đúng con số 10 vừa cắt.
    if (aiFilter?.Top_N) {
      const top = xepHangGiaTot(filtered, trPerM2, it => parseDT(it.Dien_Tich), aiFilter.Top_N);
      return [[`🏆 Top ${aiFilter.Top_N} giá tốt nhất (Tr/m² thấp nhất)`, top]];
    }

    const map = new Map();
    for (const item of filtered) {
      const m = (item.Ma_Can||'').toUpperCase().match(/^([A-Z]+\d{1,2})/);
      const key = m ? m[1] : '—';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    const entries = Array.from(map.entries());
    entries.forEach(([, arr]) => {
      // DIỆN TÍCH bé -> lớn trước; cùng diện tích thì căn rẻ hơn (Tr/m² thấp) lên trên.
      // Số phòng ngủ không còn là khoá sắp xếp: cùng diện tích thì thiết kế gần như
      // giống nhau, mà xét nó trước giá là đẩy căn đắt lên trên căn rẻ.
      // Bật sao ở cột Tr/m² thì đảo hai khoá: Tr/m² thấp -> cao trước, bằng nhau mới xét DT.
      const [k1, k2] = sapTheo === 'tr' ? [trSort, dtSort] : [dtSort, trSort];
      arr.sort((a, b) => cmp(k1(a), k1(b)) || cmp(k2(a), k2(b)));
    });
    return entries.sort(([a],[b]) => {
      const ia = TOA_ORDER.indexOf(a);
      const ib = TOA_ORDER.indexOf(b);
      if (ia === -1 && ib === -1) return a.localeCompare(b);
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }, [filtered, aiFilter, sapTheo]);

  // Đúng những căn đang hiện trên bảng, theo đúng thứ tự đó. Không dùng `filtered`:
  // bảng vẽ theo `grouped` (đã gom theo tòa và sắp lại), và chế độ Top N còn cắt bớt
  // danh sách — lấy `filtered` thì "chọn tất cả" vến cả căn không nằm trên màn hình.
  // TẬP mã căn đang nằm trong bảng con, dựng MỘT lần mỗi khi conItems đổi.
  // Trước đây nút gắn thẻ của TỬhNG HÀNG quét lại cả conItems và gọi conKey hai lần mỗi
  // vòng: 1465 hàng × 200 dòng con = ~586.000 phép chuẩn hoá chuỗi, đo được 37-83ms JS
  // chỉ để tô màu một cái nút — và chạy lại mỗi lần gõ tìm kiếm, lọc, hay tick một căn.
  const conKeySet = useMemo(() => new Set(conItems.map(c => conKey(c.Ma_Can))), [conItems]);

  const hienThi = useMemo(() => grouped.flatMap(([, arr]) => arr), [grouped]);

  function normalizeFilter(f, originalQuery = '') {
    const r = { ...f };
    if (r.Slot_Xe != null) {
      const s = r.Slot_Xe.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      r.Slot_Xe = s.includes('co') && !s.includes('khong') ? 'Có' : 'Không';
    }
    if (r.Thiet_Ke != null) r.Thiet_Ke = r.Thiet_Ke.toUpperCase().replace(/\s+/g, '');
    if (r.Toa != null) r.Toa = r.Toa.toUpperCase().replace(/^([A-Z]+)(\d)$/, '$10$2');
    // AI hay trả trục dưới dạng số (12) thay vì chuỗi đã đệm 0 ("05"); trả rác thì bỏ luôn
    // thay vì lọc ra 0 kết quả rồi để người dùng ngồi đoán.
    if (r.Truc != null) r.Truc = normalizeTruc(r.Truc);
    // Tầng phải là số để so khoảng. AI đôi khi trả "12A" hoặc "tầng 20" -> ép về số,
    // trong đó 12A/12B là 13/14 chứ không phải 12.
    ['Tang_Min', 'Tang_Max'].forEach(k => {
      if (r[k] == null) return;
      const n = typeof r[k] === 'number' ? r[k] : tangToNumber(r[k]);
      r[k] = Number.isFinite(n) ? n : null;
    });
    // Diện tích: AI hay trả "100m2" thay vì số. Rác thì bỏ hẳn.
    ['DT_Min', 'DT_Max'].forEach(k => {
      if (r[k] == null) return;
      const n = typeof r[k] === 'number' ? r[k] : parseDienTich(r[k]);
      r[k] = Number.isFinite(n) && n > 0 ? n : null;
    });
    // "từ tầng 20 đến tầng 10" -> đảo lại cho đúng thứ tự, thay vì ra danh sách rỗng.
    if (r.Tang_Min != null && r.Tang_Max != null && r.Tang_Min > r.Tang_Max) {
      [r.Tang_Min, r.Tang_Max] = [r.Tang_Max, r.Tang_Min];
    }
    if (r.DT_Min != null && r.DT_Max != null && r.DT_Min > r.DT_Max) {
      [r.DT_Min, r.DT_Max] = [r.DT_Max, r.DT_Min];
    }
    // Nhóm tòa ("bên T", "bên P", "Park Hill", "G4"...) → danh sách mã tòa.
    // Chạy trên câu gõ gốc chứ không chỉ khi AI trả Khu: mấy cụm này cố định nên regex
    // chắc hơn AI, và "bên T" vẫn ăn kể cả khi AI bỏ sót.
    const khu = resolveKhu(r.Khu, originalQuery);
    if (khu) { r.Khu = khu.key; r.Toa_List = khu.toaList; r._khuLabel = khu.label; }
    else r.Toa_List = null;
    // "top 10 giá tốt nhất" → cắt còn 10 căn đơn giá tr/m² thấp nhất. Cũng đọc từ câu
    // gõ gốc trước, vì "top 10" là cụm cố định, regex chắc hơn AI.
    r.Top_N = resolveTopN(r.Top_N, originalQuery);
    return r;
  }

  async function handleAiSearch() {
    if (!aiQuery.trim()) return;

    const q = aiQuery.trim().toUpperCase().replace(/\s+/g, '');
    const looksLikeFullCode = /^[A-Z]{1,2}\d{1,2}[\dA-Z\-]{2,}/.test(q);
    if (looksLikeFullCode) {
      // Soi baseList chứ không phải items: đang ở tab con thì bảng đang hiện là bảng con,
      // và bảng con giữ được căn mà bảng chính đã bỏ.
      const exactMatch = baseList.some(it => (it.Ma_Can||'').toUpperCase().replace(/\s+/g,'') === q);
      if (exactMatch) {
        setAiFilter({ _exactMaCan: q });
      } else {
        setAiFilter({ _exactMaCan: '__NO_MATCH__' });
        showToast(`Không tìm thấy căn ${q}`, 'error');
      }
      return;
    }

    setAiSearching(true);
    try {
      const raw = await parseSearchQuery(aiQuery);
      const f = normalizeFilter(raw, aiQuery);
      const hasAny = Object.values(f).some(v => v != null);
      if (!hasAny) return showToast('Không nhận ra tiêu chí, thử mô tả rõ hơn', 'error');
      setAiFilter(f);
    } catch(e) { showToast(e.message, 'error'); }
    finally { setAiSearching(false); }
  }

  async function handleParse() {
    if (khungConTrong(rawText)) return showToast('Hãy điền vào khung, hoặc dán tin Zalo vào trước', 'error');
    setParsing(true); setParsed(false);
    try {
      const result = await parseBan(rawText);
      const ghiChuNote = result.Ghi_Chu_NT?.trim() || '';
      setForm(prev => ({
        ...prev,
        Ma_Can:    (result.Ma_Can    || prev.Ma_Can).toUpperCase(),
        Thiet_Ke:  result.Thiet_Ke  || prev.Thiet_Ke,
        Dien_Tich: result.Dien_Tich || prev.Dien_Tich,
        Slot_Xe:   result.Slot_Xe   || prev.Slot_Xe,
        Huong_BC:  result.Huong_BC  || prev.Huong_BC,
        Gia:       result.Gia       || prev.Gia,
        Phi:       result.Phi       || prev.Phi || 'Thu về',
        Noi_That:  result.Noi_That  || prev.Noi_That,
        SDT:       result.SDT       || prev.SDT,
        Ten_Chu:   result.Ten_Chu   || prev.Ten_Chu,
        Ghi_Chu:   ghiChuNote ? (prev.Ghi_Chu ? prev.Ghi_Chu + ', ' + ghiChuNote : ghiChuNote) : prev.Ghi_Chu,
      }));
      setParsed(true);
      showToast('AI đã điền thông tin — kiểm tra lại trước khi lưu');
    } catch(e) { showToast(e.message, 'error'); }
    finally { setParsing(false); }
  }

  async function handleMediaFiles(files) {
    if (!files?.length) return;
    setUploading(true);
    const existing = form.Hinh_Anh ? form.Hinh_Anh.split(',').map(u=>u.trim()).filter(Boolean) : [];
    const newUrls = [...existing];
    for (const file of Array.from(files)) {
      const isVid = file.type.startsWith('video/');
      const isImg = file.type.startsWith('image/');
      if (!isVid && !isImg) { showToast(`${file.name} không phải ảnh hoặc video`, 'error'); continue; }
      try {
        const url = await uploadToCloudinary(file, isVid ? 'video' : 'image', setUpProgress);
        newUrls.push(url);
      } catch(e) { showToast('Upload thất bại: ' + e.message, 'error'); }
    }
    setUploading(false); setUpProgress(0);
    setForm(prev => ({ ...prev, Hinh_Anh: newUrls.join(', ') }));
  }

  function removeImage(url) {
    const urls = form.Hinh_Anh.split(',').map(u=>u.trim()).filter(u => u && u !== url);
    setForm(prev => ({ ...prev, Hinh_Anh: urls.join(', ') }));
  }

  function openAdd() {
    // Mở sẵn khung trường để gõ tay. Dán tin Zalo thì bôi đen xoá hết rồi dán đè.
    setRawText(KHUNG_BAN); setParsed(false);
    setEditItem(null);
    setForm({ ...EMPTY_FORM });
    setModalMode('add');
  }

  function openEdit(item) {
    setRawText(''); setParsed(false);
    setEditItem({ ...item, _fromCon: viewingCon }); // nhớ sửa bản con hay bản chính
    setForm({
      Ma_Can:    item.Ma_Can    || '',
      Thiet_Ke:  item.Thiet_Ke  || '',
      Dien_Tich: item.Dien_Tich || '',
      Slot_Xe:   item.Slot_Xe   || 'Không',
      Huong_BC:  item.Huong_BC  || '',
      Huong_Cua: item.Huong_Cua || '',
      Gia:       item.Gia       || '',
      Gia_Net:   item.Gia_Net   || '',
      Phi:       item.Phi       || 'Thu về',
      Noi_That:  item.Noi_That  || '',
      SDT:       item.SDT       || '',
      Ten_Chu:   item.Ten_Chu   || '',
      Hinh_Anh:  item.Hinh_Anh  || '',
      Layout:    item.Layout    || '',
      View:      item.View      || '',
      Nguon:     item.Nguon     || '',
      Ghi_Chu:   item.Ghi_Chu   || '',
      Mau_Ma_Can:item.Mau_Ma_Can|| '',
    });
    setModalMode('edit');
  }

  // Hàng nút thao tác của một căn (Sales / Zalo / bảng con / Xoá). Điện thoại không còn cột
  // nút cuối bảng nên hàng này nằm trong hộp sửa (và hộp thao tác khi không có quyền sửa).
  // Mở Zalo / bảng con / xoá thì đóng hộp đang mở trước, để hộp mới không bị che.
  function thanhThaoTac(item, dong) {
    const coCon = viewingCon ? parseBangCon(item.Bang_Con).length : conKeySet.has(conKey(item.Ma_Can));
    return (
      <div style={st.thaoTacRow}>
      <button onClick={() => { dong(); setZaloFor(item); }} style={{...st.thaoTacBtn, color:'#3b82f6'}} className="ct-btn">Zalo</button>
      <button onClick={() => { dong(); setTagMenuFor({ ...item, _fromCon: viewingCon }); }} style={{...st.thaoTacBtn, color: coCon ? '#38b274' : '#e2e8f0'}} className="ct-btn">&#127991; {viewingCon ? 'Bảng con' : 'Gán bảng con'}</button>
      {canEdit && <button onClick={() => { dong(); setDeleteTarget({ ...item, _fromCon: viewingCon }); }} style={{...st.thaoTacBtn, color:C.error}} className="ct-btn">&#128465; Xoá</button>}
      </div>
    );
  }

  function closeModal() { setModalMode('closed'); setEditItem(null); }
  const set = (key, val) => setForm(prev => ({ ...prev, [key]: val }));

  function pushImportLog(maCan) {
    const entry = { Ma_Can: maCan, ts: new Date().toISOString() };
    setImportLog(prev => {
      const next = [entry, ...prev].slice(0, 20);
      localStorage.setItem(importLogKey, JSON.stringify(next));
      return next;
    });
  }

  // Server trả 409 khi dòng ở _rowIndex không còn là dòng mình định sửa (ai đó xoá
  // dòng phía trên trong sheet con dùng chung). Tải lại rồi bắt user thao tác lại.
  function onWriteError(e) {
    if (!e?.stale) return showToast(e.message, 'error');
    showToast('Dòng đã đổi vị trí, đã tải lại — thao tác lại giúp', 'error');
    loadConData();
  }

  async function handleSave() {
    if (!form.Ma_Can.trim()) return showToast('Vui lòng nhập Mã căn', 'error');
    try {
      setSaving(true);
      const payload = Object.fromEntries(Object.entries(form).map(([k,v]) => [k, typeof v==='string' ? v.trim() : v]));
      payload.Owner_Id = userId || '';
      // Sửa/thêm đúng sheet: tab con -> sheet con (độc lập), Tất cả -> sheet chính.
      const fromCon = modalMode === 'edit' ? !!editItem._fromCon : viewingCon;
      const pf      = fromCon ? postConFn : postFn;
      const dataset = fromCon ? conItems  : items;
      const reload  = fromCon ? loadConData : loadData;
      // Ngày Update: bảng chính giữ nguyên ngày của bảng hàng công ty; bảng con
      // do server tự đóng dấu hôm nay (buildRow keepDate=false khi isCon).
      if (modalMode === 'edit') {
        await pf({ action: 'update', _rowIndex: editItem._rowIndex, Owner_Id: editItem.Owner_Id || userId || '', ...payload, Ngay_Update: editItem.Ngay_Update || '', Bang_Con: editItem?.Bang_Con || '', ...expectOf(editItem, fromCon) });
        pushImportLog(payload.Ma_Can);
        showToast('Cập nhật thành công!');
        closeModal();
        await reload();
      } else {
        const existing = dataset.find(i => (i.Ma_Can||'').toUpperCase() === payload.Ma_Can.toUpperCase());
        if (existing) {
          setSaving(false);
          setDupTarget({ existing: { ...existing, _fromCon: fromCon }, payload });
          return;
        }
        await pf({ action: 'add', ...payload, Ngay_Update: todayVN(), Bang_Con: fromCon && activeTag ? activeTag : '' });
        pushImportLog(payload.Ma_Can);
        showToast('Thêm căn thành công!');
        closeModal();
        await reload();
      }
    } catch(e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  async function confirmDup() {
    if (!dupTarget) return;
    try {
      setSaving(true);
      const { existing, payload } = dupTarget;
      const fromCon = !!existing._fromCon;
      const pf      = fromCon ? postConFn : postFn;
      const reload  = fromCon ? loadConData : loadData;
      const mergedHinh = payload.Hinh_Anh || existing.Hinh_Anh || '';
      await pf({ action: 'update', _rowIndex: existing._rowIndex, Owner_Id: existing.Owner_Id || userId || '', ...payload, Hinh_Anh: mergedHinh, Gia_Net: payload.Gia_Net || existing.Gia_Net || '', Ngay_Update: existing.Ngay_Update || '', Bang_Con: existing.Bang_Con || '', ...expectOf(existing, fromCon) });
      pushImportLog(payload.Ma_Can);
      showToast('Đã cập nhật căn ' + payload.Ma_Can + '!');
      setDupTarget(null);
      closeModal();
      await reload();
    } catch(e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      setSaving(true);
      const fromCon = !!deleteTarget._fromCon;
      await (fromCon ? postConFn : postFn)({ action: 'delete', _rowIndex: deleteTarget._rowIndex, ...expectOf(deleteTarget, fromCon) });
      showToast('Đã xoá!');
      setDeleteTarget(null);
      await (fromCon ? loadConData() : loadData());
    } catch(e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  // Đổi tab con -> bỏ hết lựa chọn. daChon giữ _rowIndex, mà số dòng chỉ có nghĩa trong
  // đúng một nguồn dữ liệu: tab "Tất cả" đọc sheet chính, tab con đọc sheet con. Giữ lại
  // là số cũ trỏ sang căn hoàn toàn khác — xuất nhầm còn đỡ, xoá nhầm thì mất dữ liệu.
  useEffect(() => { setDaChon([]); }, [activeTag]);

  // Tick thêm thì NỐI VÀO CUỐI, bỏ tick thì rút ra và các căn sau tự dịch số lên.
  function doiChon(rowIndex) {
    setDaChon(prev => prev.includes(rowIndex)
      ? prev.filter(r => r !== rowIndex)
      : [...prev, rowIndex]);
  }

  // Chọn/bỏ theo ĐÚNG danh sách đang hiển thị (filtered), không phải toàn bộ bảng:
  // đang lọc mà bấm "chọn tất cả" lại vến cả căn không nhìn thấy thì xuất ra thứ không ai ngờ.
  function chonTatCa() {
    setDaChon(prev => prev.length === hienThi.length ? [] : hienThi.map(it => it._rowIndex));
  }

  // Xoá hàng loạt. Đường `bulk` của server xoá THEO SỐ DÒNG, mà số dòng trên máy chỉ là
  // ảnh chụp lúc tải trang. Người khác chèn hay xoá một dòng phía trên là mọi số dòng bên
  // dưới lệch đi, xoá theo số cũ sẽ trúng căn khác — mà xoá thì không lấy lại được.
  // Nên: tải lại ngay trước khi xoá, dò lại số dòng theo MÃ CĂN; lệch dù một căn là huỷ cả mẻ
  // chứ không xoá phần còn lại.
  async function confirmXoaNhieu() {
    const chon = daChon.map(ri => hienThi.find(it => it._rowIndex === ri)).filter(Boolean);
    if (!chon.length) return;
    const fromCon = viewingCon;
    try {
      setSaving(true);
      const moi = await (fromCon ? fetchConFn : fetchFn)(userId, role, isViewAs);
      const ds = Array.isArray(moi) ? moi : [];
      const rows = [], lech = [];
      for (const it of chon) {
        // Bảng con có thể có hai dòng trùng mã (khác chủ), nên so thêm Owner_Id.
        // Không tìm thấy, hoặc tìm ra nhiều hơn một, đều là không chắc được xoá dòng nào.
        const khop = ds.filter(r =>
          conKey(r.Ma_Can) === conKey(it.Ma_Can) &&
          (!fromCon || (r.Owner_Id || '') === (it.Owner_Id || '')));
        if (khop.length === 1) rows.push(khop[0]._rowIndex);
        else lech.push(it.Ma_Can);
      }
      if (lech.length) {
        showToast(`Chưa xoá gì cả: ${lech.length} căn (${lech.slice(0, 3).join(', ')}${lech.length > 3 ? '...' : ''}) đã đổi trên sheet. Bấm ↻ rồi chọn lại.`, 'error');
        return;
      }
      await (fromCon ? postConFn : postFn)({ action: 'bulk', deletes: rows });
      showToast(`Đã xoá ${rows.length} căn`);
      setXoaNhieu(false);
      setDaChon([]);
      setChonMode(false);
      await (fromCon ? loadConData() : loadData());
    } catch (e) { onWriteError(e); }
    finally { setSaving(false); }
  }

  // Đổi 1 căn PhongdepHN -> cấu trúc `unit` của module PDF.
  // Ảnh phải nạp trước để biết kích thước thật; ảnh hỏng trả null và bị loại.
  // Bỏ video: file PDF không phát được, chèn vào chỉ ra ô đen.
  // Giá mặc định của một căn: ưu tiên Giá Nét (giá đã làm với chủ), kèm loại phí.
  const giaCuaCan = useCallback(item => {
    const g = giaTextBan(item.Gia_Net || item.Gia);
    const phi = mapPhi(item.Phi);
    return g ? `${g}${phi ? ` ${phi.toLowerCase()}` : ''}` : '';
  }, []);

  const toUnitPdf = useCallback(async (item, them, napAnh) => {
    const urls = (item.Hinh_Anh || '').split(',').map(u => u.trim())
      .filter(u => u && !isVideo(u)).map(u => anhCloudinary(u, 1600));
    const photos = (await Promise.all(urls.map(napAnh))).filter(Boolean);
    // Mặt bằng luôn có trước phần ảnh căn: ưu tiên Layout riêng đã import, không có thì
    // dùng mặt bằng chung của tòa trong public/mat-bang. File tòa có cả .jpg lẫn .png
    // nên thử lần lượt — napAnh trả null khi không tải được.
    let layout = null, layoutNhan = 'Mặt bằng căn';
    if ((item.Layout || '').trim()) {
      layout = await napAnh(anhCloudinary(item.Layout.trim(), 2000));
    }
    // Tòa đã đo theo trục thì vẽ mặt bằng tòa có khoanh đỏ vị trí căn. Vẽ ra ảnh thật
    // rồi mới nạp, vì file PDF không mang được thẻ div khung đỏ của giao diện.
    if (!layout) {
      const ve = await veKhoanhDo(item.Ma_Can);
      if (ve) {
        layout = await napAnh(ve);
        if (layout) layoutNhan = `Vị trí căn trên mặt bằng tòa ${extractBuilding(item.Ma_Can)}`;
      }
    }
    if (!layout) {
      const toa = extractBuilding(item.Ma_Can);
      if (toa) {
        layout = (await napAnh(`/mat-bang/${toa}.jpg`)) || (await napAnh(`/mat-bang/${toa}.png`));
        if (layout) layoutNhan = `Mặt bằng tòa ${toa}`;
      }
    }
    // Tr/m² phải tính theo ĐÚNG giá in trong báo cáo. Gõ tay 6.9 mà cột đơn giá vẫn lấy
    // giá sheet thì hai con số trên cùng một dòng đá nhau.
    // Dựng item bóng với giá vừa gõ rồi gọi lại trPerM2 — giữ nguyên luật trừ phí của căn
    // bao phí, chứ không chép lại công thức ở đây rồi để hai bản lệch nhau.
    // Chỉ nhận phần SỐ đứng đầu ("6.9", "6,9 tỷ bao phí"); gõ chữ thuần ("thương lượng")
    // thì không suy ra được số nào, giữ đơn giá theo bảng hàng.
    const soNhap = (them.gia || '').toString().trim().match(/^[\d.,]+/);
    const dgBaoCao = trPerM2(soNhap ? { ...item, Gia_Net: `${soNhap[0]} tỷ`, Gia: `${soNhap[0]} tỷ` } : item);

    return {
      ma: item.Ma_Can || '',
      // Giá báo khách gõ tay đè lên giá bảng hàng; để trống thì dùng giá bảng hàng.
      // Loại phí lấy từ cột Phí của chính căn đó, nên gõ "6.7" ở căn Thu về ra "6.7 tỷ thu về",
      // căn Bao phí ra "6.7 tỷ bao phí" — khớp với cách giá mặc định vẫn ghi.
      gia: giaBaoKhach(them.gia, DON_VI_BAN, mapPhi(item.Phi).toLowerCase()) || giaCuaCan(item),
      dtTim: (item.Dien_Tich || '').replace(/\s*m²|m2|m$/i, '').trim(),
      // Hướng gõ trong hộp đè lên bảng hàng; để trống thì dùng cột Hướng BC.
      huongBC: (them.huong || '').trim() || huongText(item.Huong_BC),
      noiBat: !!them.noiBat,
      // View chỉ gõ trong hộp xuất lộ trình — bảng hàng không còn cột View.
      view: (them.view || '').trim(),
      // Đơn giá/m² đã có sẵn hàm tính, dùng chung với cột Tr/m² của bảng.
      donGia: dgBaoCao != null ? String(dgBaoCao) : '',
      hienTrang: normalizeNoiThat(item.Noi_That),
      // CHỈ lấy ghi chú gõ trong hộp Lộ trình. Cột Ghi Chú của bảng hàng là ghi chú nội bộ —
      // chứa pass cửa, số điện thoại chủ nhà, giá chốt thật — không được lọt vào file gửi khách.
      ghiChu: (them.ghiChu || '').trim(),
      layout, layoutNhan, photos,
    };
  }, [giaCuaCan]);

  function moLoTrinh() {
    const chon = daChon.map(ri => hienThi.find(it => it._rowIndex === ri)).filter(Boolean);
    if (!chon.length) return;
    setLoTrinh(chon);
  }

  function xuatThongTin() {
    // Duyệt theo daChon chứ không theo hienThi: danh sách xuất ra phải xếp đúng THỨ TỰ
    // NGƯỜI DÙNG TICK, khớp với số 1, 2, 3... đang hiện trên từng dòng.
    const chon = daChon.map(ri => hienThi.find(it => it._rowIndex === ri)).filter(Boolean);
    if (!chon.length) return;
    const dong = chon.map(it => {
      const gia = giaTextBan(it.Gia_Net || it.Gia);
      const phi = mapPhi(it.Phi);
      return dongXuatCan({
        maCan: it.Ma_Can,
        dienTich: it.Dien_Tich,
        huong: huongText(it.Huong_BC),
        gia: gia ? `${gia}${phi ? ` ${phi.toLowerCase()}` : ''}` : '',
        lienHe: [it.Ten_Chu, it.SDT].map(v => (v || '').toString().trim()).filter(Boolean).join(' '),
        ghiChu: it.Ghi_Chu,
      });
    });
    const ten = viewingCon ? `Danh sách căn ${activeTag}` : 'Danh sách căn';
    setXuatText(xuatDanhSach(ten, dong));
  }

  // Modal ghi thẳng cả 3 bảng (Thuê / Bán / Đập Thông) từ 1 file; ở đây chỉ nạp lại
  // bảng đang mở. Hai bảng kia tự fetch khi user chuyển tab (TimesCity chỉ mount 1 trang).
  const handleImportDone = useCallback(async (res) => {
    const mine = res?.[moduleKey];
    await loadData();
    // Modal ghi nhật ký thẳng vào localStorage (2 trang kia không mount) -> đọc lại cho trang này.
    try { setImportLog(JSON.parse(localStorage.getItem(importLogKey) || '[]')); } catch { /* bỏ qua */ }
    if (!mine) return;
    if (mine.error) showToast(`Import lỗi: ${mine.error}`, 'error');
    else showToast(`Đã thêm ${mine.added}, cập nhật ${mine.updated}${mine.deleted ? `, xoá ${mine.deleted}` : ''} căn!`);
  }, [moduleKey, importLogKey, loadData]);

  function isVideo(url) {
    // url rỗng hay undefined thì .includes ném lỗi, mà lỗi ném ra giữa lúc dựng giao
    // diện là React gỡ sạch cây — trắng cả app chứ không phải mất mỗi một ô ảnh.
    return typeof url === 'string'
      && (/\.(mp4|mov|avi|webm|mkv|m4v)(\?|$)/i.test(url) || url.includes('/video/upload/'));
  }
  function sortMedia(urls) {
    return [...urls.filter(isVideo), ...urls.filter(u => !isVideo(u))];
  }

  // Ô Layout: ưu tiên ảnh import riêng cho căn, không có thì hiện mặt bằng tòa thu nhỏ
  // với khung đỏ ở đúng vị trí căn. Bé thì bé, nhưng vệt đỏ cho biết căn nằm đầu hồi hay
  // giữa nhà ngay từ lúc lướt bảng. Hết cả hai mới là thật sự thiếu mặt bằng.
  function LayoutCell({ value, maCan }) {
    const url = (value || '').trim();
    if (url) return <img src={anhCloudinary(url, 64)} alt="layout" title="Layout nhập riêng cho căn"
      style={{ width:32, height:32, objectFit:'cover', borderRadius:4, border:'1px solid #3a3f52' }} />;
    const khung = khungTrucCan(maCan);
    if (!khung) return <span style={{ color:'#3a3f52', fontSize:15 }} title="Chưa có layout">▦</span>;
    return (
      <span title="Mặt bằng tòa, khoanh đỏ vị trí căn"
        style={{ position:'relative', display:'inline-block', lineHeight:0, width:58,
                 borderRadius:3, overflow:'hidden', border:'1px solid #3a3f52', background:'#fff' }}>
        <img src={matBangSach(maCan)} alt="mặt bằng" style={{ display:'block', width:'100%' }} />
        <span style={{ position:'absolute', ...khung, border:'2px solid #e11d48', boxSizing:'border-box' }} />
      </span>
    );
  }

  function ThumbCell({ value }) {
    const urls = value ? value.split(',').map(u=>u.trim()).filter(Boolean) : [];
    if (!urls.length) return <span style={{color:'#8a9bb8', fontSize:16}} title="Xem mặt bằng">🗺</span>;
    const sorted = sortMedia(urls);
    return (
      <div style={{display:'flex',gap:3,justifyContent:'center'}}>
        {sorted.slice(0,2).map((u,i) => isVideo(u) ? (
          <div key={i} style={{position:'relative',width:32,height:32}}>
            <VideoNho src={u} rong={64} style={{width:32,height:32,objectFit:'cover',borderRadius:4}} />
            <span style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',fontSize:14,background:'rgba(0,0,0,0.35)',borderRadius:4}}>▶</span>
          </div>
        ) : (
          <img key={i} src={anhCloudinary(u, 64)} alt="" loading="lazy" decoding="async" style={{width:32,height:32,objectFit:'cover',borderRadius:4}} />
        ))}
        {urls.length > 2 && <span style={{fontSize:11,color:'#8a9bb8',alignSelf:'center'}}>+{urls.length-2}</span>}
      </div>
    );
  }

  function scrollToRow(maCan) {
    // Tra theo khoá mã căn, không theo id thô: bảng chính và bảng con có thể ghi cùng mã
    // khác hoa thường / khoảng trắng.
    const k = conKey(maCan);
    const el = document.getElementById(`cb-row-${maCan}`)
      || [...document.querySelectorAll('[id^="cb-row-"]')].find(tr => conKey(tr.id.slice(7)) === k);
    if (!el) return false;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add('cb-row-highlight');
    setTimeout(() => el.classList.remove('cb-row-highlight'), 2000);
    return true;
  }

  // Nhảy qua lại bảng con <-> "Tất cả" và cuộn thẳng tới căn đang thao tác. Đổi bảng
  // xong thì phải đợi bảng mới vẽ ra mới cuộn được, nên giữ mã căn chờ ở đây.
  // Xoá bộ lọc tìm kiếm: đang lọc "2N hướng Nam" mà căn là 3N thì nhảy sang sẽ không thấy.
  const [cuonCho, setCuonCho] = useState(null);
  function nhayToi(tag, maCan) {
    setTagMenuFor(null);
    setAiFilter(null);
    setActiveTag(tag);
    setCuonCho({ maCan, lan: Date.now() });
  }
  useEffect(() => {
    if (!cuonCho) return;
    const id = setTimeout(() => {
      if (!scrollToRow(cuonCho.maCan)) showToast(`Không thấy căn ${cuonCho.maCan} trong bảng này (có thể đang bị ẩn bởi ô "Ẩn đã bán/dừng").`, 'error');
      setCuonCho(null);
    }, 80);
    return () => clearTimeout(id);
  }, [cuonCho, activeTag]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ba khối dưới đây hiện ở đầu trang VÀ trong khung xem ngang (điện thoại) — cùng một
  // state nên tick / tìm / chọn bảng con ở đâu cũng là một.
  // Ô ẩn căn + số căn đang hiện
  const anCanJsx = (
    <>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color:'#8a9bb8', whiteSpace:'nowrap', cursor:'pointer', userSelect:'none' }} title="Ẩn các căn đã bán">
            <input type="checkbox" checked={hideSold} onChange={e => setHideSold(e.target.checked)}
              style={{ width:14, height:14, accentColor:'#38b274', cursor:'pointer' }} />
            <span>Ẩn đã bán</span>
          </label>
          <label style={{ display:'flex', alignItems:'center', gap:5, fontSize:12, color:'#8a9bb8', whiteSpace:'nowrap', cursor:'pointer', userSelect:'none' }} title="Ẩn các căn dừng bán">
            <input type="checkbox" checked={hidePausedRow} onChange={e => setHidePausedRow(e.target.checked)}
              style={{ width:14, height:14, accentColor:'#38b274', cursor:'pointer' }} />
            <span>Ẩn dừng bán</span>
          </label>
          <span style={{ fontSize:12, color:C.textMuted, whiteSpace:'nowrap' }}>{filtered.length} / {viewingCon ? conItems.length : items.length} căn</span>
    </>
  );
  // Hàng bảng con
  const bangConJsx = (
    <>
      <div className="cuon-ngang" style={{ display:'flex', alignItems:'center', gap:6, flexWrap: dt ? 'nowrap' : 'wrap', overflowX: dt ? 'auto' : undefined, marginBottom:12 }}>
        {!dt && <span style={{ fontSize:12, color:'#8a9bb8', fontWeight:700, whiteSpace:'nowrap' }}>Bảng con:</span>}
        <button onClick={() => setActiveTag(null)} style={activeTag === null ? st.tagChipActive : st.tagChip}>Tất cả</button>
        {allTags.map((t, i) => (
          <button key={t}
            draggable
            onDragStart={() => setKeoThe(i)}
            onDragOver={e => e.preventDefault()}
            onDrop={e => {
              e.preventDefault();
              // Thả vào NỬA TRÁI của chip đích = chèn trước, nửa phải = chèn sau.
              const o = e.currentTarget.getBoundingClientRect();
              const moi = doiViTri(allTags, keoThe, i, e.clientX > o.left + o.width / 2);
              setKeoThe(null);
              if (moi) luuTags(moi);
            }}
            onDragEnd={() => setKeoThe(null)}
            onDoubleClick={() => doiTenThe(t)}
            onContextMenu={e => { e.preventDefault(); xoaThe(t); }}
            onClick={() => setActiveTag(activeTag === t ? null : t)}
            title="Kéo để đổi thứ tự — nháy đúp để đổi tên — chuột phải để xoá"
            style={{
              ...(activeTag === t ? st.tagChipActive : st.tagChip),
              cursor: 'grab',
              opacity: keoThe === i ? 0.4 : 1,
            }}>
            {t}{tagCounts[t] ? ` (${tagCounts[t]})` : ''}
          </button>
        ))}
        <button onClick={addCustomTag} style={{ ...st.tagChip, borderStyle:'dashed', color:'#38b274' }}>+ Thẻ</button>
        {!dt && <span style={{ fontSize:11, color:'#6b7a94', marginLeft:4 }}>kéo để sắp lại · nháy đúp để đổi tên · chuột phải để xoá</span>}
      </div>
    </>
  );
  // Ô tìm kiếm
  const timKiemJsx = (
    <>
      <div style={{ marginBottom: aiFilter ? 8 : 16 }}>
        <div style={{ position:'relative' }}>
          <span style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)', fontSize:14 }}>✨</span>
          <input
            type="text"
            placeholder="VD: top 10 căn 2PN giá tốt nhất · 3PN bên P từ 80 đến 100m · trục 12 tầng cao..."
            value={aiQuery}
            onChange={e => setAiQuery(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleAiSearch()}
            style={{ ...st.searchInput, paddingRight: 90 }}
          />
          {aiFilter ? (
            <button onClick={() => { setAiFilter(null); setAiQuery(''); }} style={st.clearBtn}>&times;</button>
          ) : (
            <button
              onClick={handleAiSearch}
              disabled={aiSearching || !aiQuery.trim()}
              style={{
                position:'absolute', right:8, top:'50%', transform:'translateY(-50%)',
                background: aiSearching || !aiQuery.trim() ? '#3a3f52' : 'linear-gradient(135deg,#38b274,#2a8a5a)',
                border:'none', borderRadius:8, padding:'6px 14px', color:'#fff',
                fontSize:12, fontWeight:700, cursor: aiSearching || !aiQuery.trim() ? 'default':'pointer', fontFamily:F,
              }}
            >{aiSearching ? '⟳ Đang tìm...' : '🔍 Tìm'}</button>
          )}
        </div>
        {aiFilter && (
          <div style={{ background:'rgba(56,178,116,0.12)', border:'1px solid rgba(56,178,116,0.3)', borderRadius:8, padding:'8px 14px', marginTop:8, display:'flex', alignItems:'center', justifyContent:'space-between', fontSize:13 }}>
            <span style={{ color:'#38b274' }}>
              ✅ Đang lọc: <strong>{buildFilterSummary(aiFilter)}</strong>
              <span style={{ color:'#8a9bb8', fontWeight:400, marginLeft:8 }}>· {filtered.length} căn phù hợp</span>
            </span>
            <button onClick={() => { setAiFilter(null); setAiQuery(''); }} style={{ background:'none', border:'none', color:'#8a9bb8', cursor:'pointer', fontSize:18, lineHeight:1 }}>×</button>
          </div>
        )}
      </div>
    </>
  );
  const congCuNgang = (
    <>
      <div style={{ display:'flex', alignItems:'center', gap:12, flexWrap:'wrap' }}>{anCanJsx}</div>
      {bangConJsx}
      {timKiemJsx}
    </>
  );

  return (
    <div style={{ fontFamily: F, color: '#e2e8f0' }}>
      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom: dt ? 10 : 16, gap: dt ? 8 : 12, flexWrap:'wrap' }}>
        {/* Điện thoại: hàng nút một dòng, vuốt ngang — không vỡ thành 3–4 dòng chiếm nửa màn hình. */}
        <div className="cuon-ngang" style={{ display:'flex', gap:8, alignItems:'center', ...(dt ? { width:'100%', overflowX:'auto', flexWrap:'nowrap' } : {}) }}>
          {canEdit && <button onClick={openAdd} style={st.addBtn} className="cb-btn">+ Thêm Căn</button>}
          {canEditMain && <button onClick={() => setShowImport(true)} style={st.importBtn} className="cb-btn" title="Import bảng hàng công ty">⬇ Import</button>}
          <button onClick={loadData} disabled={loading} style={st.reloadBtn} className="cb-btn" title="Tải lại">
            {loading ? '...' : '↻'}
          </button>
          <NutXemNgang onClick={() => setXemNgang(true)} />
          <button onClick={() => { setChonMode(v => !v); setDaChon([]); }}
            style={chonMode ? st.chonBtnOn : st.chonBtn} className="cb-btn"
            title="Chọn căn để xuất danh sách">☑ Chọn căn</button>
          {chonMode && (
            <>
              <button onClick={chonTatCa} style={st.chonPhuBtn} className="cb-btn">
                {daChon.length === hienThi.length && hienThi.length > 0 ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
              </button>
              <button onClick={xuatThongTin} disabled={daChon.length === 0}
                style={{ ...st.xuatBtn, ...(daChon.length === 0 ? { opacity:0.45, cursor:'default' } : {}) }}
                className="cb-btn">📄 Xuất thông tin ({daChon.length})</button>
              {canEdit && (
                <button onClick={() => setXoaNhieu(true)} disabled={daChon.length === 0}
                  style={{ ...st.xoaNhieuBtn, ...(daChon.length === 0 ? { opacity:0.45, cursor:'default' } : {}) }}
                  className="cb-btn">🗑 Xoá đã chọn ({daChon.length})</button>
              )}
              <button onClick={moLoTrinh} disabled={daChon.length === 0}
                style={{ ...st.loTrinhBtn, ...(daChon.length === 0 ? { opacity:0.45, cursor:'default' } : {}) }}
                className="cb-btn" title="Tạo file PDF lộ trình dẫn khách">🗺 Lộ trình xem nhà ({daChon.length})</button>
            </>
          )}
        </div>
        {/* Import Log — bên phải header */}
        <div style={{ display:'flex', alignItems:'center', gap:6, flexWrap:'wrap', flex:1, justifyContent:'flex-end' }}>
          {!dt && importLog.length > 0 && (
            <>
              <span style={{ fontSize:10, color:'#8a9bb8', fontWeight:600, textTransform:'uppercase', letterSpacing:'0.4px', whiteSpace:'nowrap' }}>📋</span>
              {importLog.slice(0,3).map((e,i) => (
                <span key={i} onClick={() => scrollToRow(e.Ma_Can)}
                  style={{
                    background:'rgba(255,255,255,0.05)', border:'1px solid #2d3240',
                    borderRadius:8, padding:'4px 10px', fontSize:11, whiteSpace:'nowrap',
                    display:'flex', gap:5, alignItems:'center', cursor:'pointer',
                    transition:'all 0.15s',
                  }}
                  onMouseEnter={ev => ev.currentTarget.style.borderColor='#38b274'}
                  onMouseLeave={ev => ev.currentTarget.style.borderColor='#2d3240'}
                  title={`Nhảy đến căn ${e.Ma_Can}`}
                >
                  <span style={{ color:'#38b274', fontWeight:700 }}>{e.Ma_Can}</span>
                  <span style={{ color:'#555e7a' }}>·</span>
                  <span style={{ color:'#8a9bb8', fontSize:10 }}>{formatTs(e.ts)}</span>
                </span>
              ))}
            </>
          )}
          {anCanJsx}
        </div>
      </div>

      {/* Bảng hàng con (tag) — kho riêng của từng user */}
      {bangConJsx}

      {/* AI Search */}
      {timKiemJsx}

      {error && <div style={st.errorBox}>{error}</div>}
      {loading && <div style={st.loadingBox}>Đang tải dữ liệu...</div>}

      {!loading && !error && (
        <KhungNgang bat={xemNgang} onThoat={() => setXemNgang(false)} thanh={congCuNgang} className="cb-table-wrap" style={st.tableWrap}>
          <table style={st.table}>
            <thead>
              <tr>
                {headers.map((h,i) => {
                  const sap = h === 'DT' ? 'dt' : h === 'Tr/m²' ? 'tr' : null;   // 2 cột có sao ưu tiên
                  const sang = sap === sapTheo;
                  return (
                    <th key={h||`h${i}`}
                      onClick={sap ? () => doiSapXep(sap) : undefined}
                      title={sap ? (sang ? `Đang ưu tiên xếp theo ${h}` : `Bấm để ưu tiên xếp theo ${h}`) : undefined}
                      style={{...st.th, width:colWidths[i], minWidth:colWidths[i], maxWidth:colWidths[i], cursor: sap ? 'pointer' : undefined}}>
                      {h}
                      {sap && <span style={{ marginLeft:4, fontSize:15, lineHeight:1, color: sang ? '#facc15' : '#4a5168' }}>★</span>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={headers.length} style={st.emptyTd}>
                  {viewingCon
                    ? 'Bảng con này chưa có căn nào. Vào tab "Tất cả" rồi bấm 🏷 để chuyển căn vào đây.'
                    : (items.length === 0 ? 'Chưa có căn nào. Bấm "+ Thêm Căn" để bắt đầu.' : 'Không tìm thấy')}
                </td></tr>
              ) : grouped.map(([toa, toaItems]) => (
                <>
                  <tr key={`header-${toa}`}>
                    <td colSpan={headers.length} style={st.toaHeader}>
                      <span style={st.toaLabel}>{toa}</span>
                    </td>
                  </tr>
                  {toaItems.map((item, rank) => {
                    // Tab Tất cả phản chiếu bảng công ty: chỉ giữ màu trạng thái + màu đánh dấu Hàng Đầu Tư.
                    const rawMau = item.Mau_Ma_Can || '';
                    // Bảng con: màu user tự tô được ưu tiên; chưa tô mà bảng chính đánh dấu
                    // Hàng Đầu Tư thì vẫn hiện hồng, để chuyển sang bảng con không mất dấu.
                    const mau = viewingCon
                      ? (rawMau || (investKeys.has(conKey(item.Ma_Can)) ? INVEST_COLOR : ''))
                      : ((STATUS_COLORS.has(rawMau) || rawMau === INVEST_COLOR) ? rawMau : '');
                    const isStatus = STATUS_COLORS.has(mau);
                    // Dừng bán (vàng): chỉ tô ô Mã Căn (giống bảng công ty).
                    const cellOnlyBg = mau === STATUS_PAUSED ? '#EAB308' : undefined;
                    // Nền cả hàng CHỈ cho xám (Đã bán).
                    const rowBg = cellOnlyBg ? undefined : statusRowBg(mau);
                    // Nền ô Mã Căn: cell-only -> đậm; xám -> theo nền hàng; user tô -> hex.
                    const maCanBg = cellOnlyBg || (isStatus ? rowBg : (mau || 'transparent'));
                    const maCanWhiteText = !isStatus && mau; // chữ trắng khi có màu user
                    const isPaused = !!cellOnlyBg;
                    return (
                    <tr key={item._rowIndex} id={`cb-row-${item.Ma_Can}`} className="cb-row" style={st.tr}
                      onClick={(canEdit || dt) ? chamHaiLan(item._rowIndex, () => (canEdit ? openEdit(item) : setThaoTacFor(item))) : undefined}
                      title={canEdit ? 'Chạm 2 lần để sửa' : undefined}>
                      {chonMode && (
                        <td style={{...st.td, textAlign:'center', background: rowBg}}>
                          {/* Hiện SỐ THỨ TỰ tick chứ không phải dấu tick: danh sách xuất ra
                              xếp theo thứ tự này, nên phải nhìn thấy được trước khi xuất. */}
                          <button onClick={() => doiChon(item._rowIndex)}
                            style={daChon.indexOf(item._rowIndex) === -1 ? st.oChon : st.oChonSo}
                            title={daChon.indexOf(item._rowIndex) === -1
                              ? 'Chọn căn này'
                              : `Thứ ${daChon.indexOf(item._rowIndex) + 1} — bấm để bỏ chọn`}>
                            {daChon.indexOf(item._rowIndex) === -1 ? '' : daChon.indexOf(item._rowIndex) + 1}
                          </button>
                        </td>
                      )}
                      <td style={{...st.td, textAlign:'center', whiteSpace:'nowrap', fontSize:12, background: isRecentUpdate(item.Ngay_Update) ? 'rgba(250, 204, 21, 0.22)' : rowBg}}>{item.Ngay_Update}</td>
                      <td style={{...st.td, textAlign:'center', fontWeight:700, whiteSpace:'nowrap', background: maCanBg, color: (maCanWhiteText || isPaused) ? '#fff' : undefined, borderRadius: (isPaused || maCanWhiteText) ? 6 : 0}}>
                        {aiFilter?.Top_N && (
                          <span style={{ marginRight:4, fontSize:10, fontWeight:800, color:'#f6c453' }}>{rank + 1}.</span>
                        )}
                        {item.Ma_Can}
                      </td>
                      <td style={{...st.td, textAlign:'center', background: rowBg}}>{item.Thiet_Ke}</td>
                      <td style={{...st.td, textAlign:'center', background: rowBg}}>{(item.Dien_Tich||'').replace(/\s*m²|m2|m$/i,'').trim()}</td>
                      <td style={{...st.td, textAlign:'center', background: rowBg}}>
                        {(() => {
                          // Có slot (Có / 1 / 2 ...) -> xanh lá; Không/rỗng -> hồng.
                          const hasSlot = item.Slot_Xe && item.Slot_Xe !== 'Không';
                          return (
                            <span style={{
                              background: hasSlot ? '#C6F6D5' : '#FED7D7',
                              color: hasSlot ? '#276749' : '#9B2C2C',
                              padding:'2px 8px', borderRadius:10, fontSize:11, fontWeight:700,
                            }}>{item.Slot_Xe || 'Không'}</span>
                          );
                        })()}
                      </td>
                      <td style={{...st.td, textAlign:'center', whiteSpace:'normal', background: rowBg}}>{huongText(item.Huong_BC)}</td>
                      <td style={{...st.td, textAlign:'center', fontWeight:600, whiteSpace:'nowrap', background: rowBg}}>{(perM2Price(item) != null || isDateSerialGia(item.Gia)) ? '' : item.Gia}</td>
                      {viewingCon && <td style={{...st.td, textAlign:'center', fontWeight:700, whiteSpace:'nowrap', color:'#34D399', background: rowBg}}>{item.Gia_Net}</td>}
                      <td style={{...st.td, textAlign:'center', fontSize:12, color:'#38b274', fontWeight:700, background: rowBg}}>
                        {trPerM2(item) ?? ''}
                      </td>
                      <td style={{...st.td, textAlign:'center', fontSize:12, background: rowBg}}>
                        <span style={{
                          background: item.Phi === 'Bao phí' ? 'rgba(56,178,116,0.15)' : 'rgba(49,130,206,0.15)',
                          color: item.Phi === 'Bao phí' ? '#38b274' : '#63b3ed',
                          padding:'2px 8px', borderRadius:8, fontSize:11, fontWeight:600, whiteSpace:'nowrap',
                        }}>{item.Phi || 'Thu về'}</span>
                      </td>
                      <td style={{...st.td, textAlign:'center', whiteSpace:'nowrap', background: rowBg}}>
                        {(item.SDT||'').split(/[\n,/;]+|\s{2,}|\s-\s/).map(s=>s.trim()).filter(Boolean).map((sd,idx)=>(
                          <div key={idx}>{sd}</div>
                        ))}
                      </td>
                      <td style={{...st.td, textAlign:'center', background: rowBg}}>{item.Ten_Chu}</td>
                      <td style={{...st.td, textAlign:'center', cursor:'pointer', background: rowBg}} data-bo-cham
                        onClick={() => {
                          const urls = item.Hinh_Anh ? item.Hinh_Anh.split(',').map(u=>u.trim()).filter(Boolean) : [];
                          setLightbox({ urls: sortMedia(urls), index: 0, maCan: item.Ma_Can || 'media', layout: item.Layout || '', defaultTab: urls.length ? 'anh' : 'matbang' });
                        }}
                      ><ThumbCell value={item.Hinh_Anh} /></td>
                      {viewingCon && (<>
                      {/* Layout: mặt bằng riêng của căn. Bấm vào mở thẳng tab Mặt bằng. */}
                      <td style={{...st.td, textAlign:'center', cursor:'pointer', background: rowBg}} data-bo-cham
                        onClick={() => {
                          const urls = item.Hinh_Anh ? item.Hinh_Anh.split(',').map(u=>u.trim()).filter(Boolean) : [];
                          setLightbox({ urls: sortMedia(urls), index: 0, maCan: item.Ma_Can || 'media', layout: item.Layout || '', defaultTab: 'matbang' });
                        }}
                      ><LayoutCell value={item.Layout} maCan={item.Ma_Can} /></td>
                      </>)}
                      <td style={{...st.td, textAlign:'center', fontSize:12, background: rowBg}}>{item.Nguon}</td>
                      <td style={{...st.td, textAlign:'left', fontSize:12, color:'#94a3b8', background: rowBg}}>{item.Ghi_Chu}</td>
                      {!dt && (
                      <td style={{...st.td, textAlign:'center', whiteSpace:'nowrap', borderRight:'none', background: rowBg}}>
                        <button onClick={() => setZaloFor(item)} style={{...st.actionBtn, color:'#0068ff', fontWeight:900, fontSize:11}} title="Gửi ảnh sang Zalo (bảng chia sẻ điện thoại)">Zalo</button>
                        <button onClick={() => setTagMenuFor({ ...item, _fromCon: viewingCon })} style={{...st.actionBtn, color: (viewingCon ? parseBangCon(item.Bang_Con).length : conKeySet.has(conKey(item.Ma_Can))) ? '#38b274' : undefined}} title={viewingCon ? 'Sửa bảng con' : 'Chuyển vào bảng con'}>&#127991;</button>
                        {canEdit && <button onClick={() => openEdit(item)} style={st.actionBtn} title="Sửa">&#9998;</button>}
                        {canEdit && <button onClick={() => setDeleteTarget({ ...item, _fromCon: viewingCon })} style={{...st.actionBtn, color:C.error}} title="Xoá">&#128465;</button>}
                      </td>
                      )}
                    </tr>
                    );
                  })}
                </>
              ))}
            </tbody>
          </table>
        </KhungNgang>
      )}

      {thaoTacFor && (
        <div style={st.overlay} onClick={e => e.target === e.currentTarget && setThaoTacFor(null)}>
          <div style={{...st.modal, width:380}}>
            <div style={st.modalHeader}>
              <div style={st.modalTitle}>Căn {thaoTacFor.Ma_Can}</div>
              <button onClick={() => setThaoTacFor(null)} style={st.modalClose}>&times;</button>
            </div>
            <div style={st.modalBody}>{thanhThaoTac(thaoTacFor, () => setThaoTacFor(null))}</div>
          </div>
        </div>
      )}

      {/* ── MODAL ── */}
      {modalMode !== 'closed' && (
        <div style={st.overlay} onClick={e => e.target === e.currentTarget && closeModal()}>
          <div className="cb-modal-content" style={st.modal}>
            <div style={st.modalHeader}>
              <div style={st.modalTitle}>
                {modalMode === 'add' ? '➕ Thêm Căn Bán' : `✏️ Sửa căn ${editItem?.Ma_Can}`}
              </div>
              <button onClick={closeModal} style={st.modalClose}>&times;</button>
            </div>

            <div style={st.modalBody}>
              {modalMode === 'edit' && editItem && thanhThaoTac(editItem, closeModal)}
              {/* AI Parse box */}
              {modalMode === 'add' && (
                <div style={{
                  background: parsed ? '#F0FFF4' : '#EBF8FF',
                  border: `1.5px solid ${parsed ? '#9AE6B4' : '#90CDF4'}`,
                  borderRadius: 12, padding: 16, marginBottom: 20,
                }}>
                  <div style={{ fontSize:12, fontWeight:700, color: parsed ? '#276749' : '#2B6CB0', marginBottom:8 }}>
                    {parsed ? '✅ AI đã parse — kiểm tra và chỉnh sửa bên dưới' : '🤖 Điền vào khung, hoặc xoá hết rồi dán tin Zalo đè lên'}
                  </div>
                  <textarea
                    value={rawText}
                    onChange={e => { setRawText(e.target.value); setParsed(false); }}
                    placeholder={`Căn hộ: P0112A11\nThiết kế: 3PN\nDiện tích: 106m²\nHướng ban công: Nam\nSlot xe: có\nGiá: 5.5 tỷ\nPhí: bao phí\nNội thất: full đồ\nSĐT: 0363560203\nTên chủ: Anh Nam`}
                    style={{
                      width:'100%', minHeight:230, padding:'10px 12px',
                      border:`1.5px solid ${C.border}`, borderRadius:8, fontSize:13,
                      fontFamily:F, outline:'none', resize:'vertical', boxSizing:'border-box',
                      background:'#fff',
                    }}
                  />
                  <button
                    onClick={handleParse}
                    disabled={parsing || khungConTrong(rawText)}
                    style={{
                      marginTop:10, padding:'9px 22px', borderRadius:8, border:'none',
                      background: parsing || khungConTrong(rawText) ? '#a0aec0' : '#3182CE',
                      color:'#fff', fontFamily:F, fontWeight:700, fontSize:14,
                      cursor: parsing || khungConTrong(rawText) ? 'default':'pointer',
                      display:'flex', alignItems:'center', gap:8,
                    }}
                  >
                    {parsing ? (
                      <><span style={{animation:'spin 1s linear infinite',display:'inline-block'}}>⟳</span> Đang parse...</>
                    ) : '✨ Parse với AI'}
                  </button>
                </div>
              )}

              {/* Form fields */}
              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'12px 16px' }}>

                <div style={{ gridColumn:'1/-1' }}>
                  <FormField label="Mã Căn *" value={form.Ma_Can} onChange={v => set('Ma_Can', v.toUpperCase())} placeholder="VD: P0112A11, R6-1208" />
                </div>

                {/* Màu — chỉ đính được ở bảng con (tab Tất cả phản chiếu công ty) */}
                {viewingCon && (
                  <div style={{ gridColumn:'1/-1' }}>
                    <ColorPicker value={form.Mau_Ma_Can} onChange={v => set('Mau_Ma_Can', v)} />
                  </div>
                )}

                <FormField label="Thiết Kế" value={form.Thiet_Ke} onChange={v => set('Thiet_Ke', v)} placeholder="VD: 3PN, 2PN, Studio" />
                <FormField label="Diện Tích" value={form.Dien_Tich} onChange={v => set('Dien_Tich', v)} placeholder="VD: 106m²" />
                <FormField label="Hướng Ban Công" value={form.Huong_BC} onChange={v => set('Huong_BC', v)} placeholder="VD: Nam, Đông Nam" />

                {/* Slot xe */}
                <div>
                  <label style={st.fieldLabel}>Slot Xe</label>
                  <div style={{ display:'flex', gap:8 }}>
                    {['Có','Không'].map(opt => (
                      <button
                        key={opt} type="button"
                        onClick={() => set('Slot_Xe', opt)}
                        style={{
                          flex:1, padding:'9px 0', borderRadius:8, fontSize:14, fontWeight:700,
                          border:`1.5px solid ${form.Slot_Xe===opt ? (opt==='Có' ? '#38A169':'#E53E3E') : C.border}`,
                          background: form.Slot_Xe===opt ? (opt==='Có' ? '#C6F6D5':'#FED7D7') : '#fff',
                          color: form.Slot_Xe===opt ? (opt==='Có' ? '#276749':'#9B2C2C') : C.textMuted,
                          cursor:'pointer', fontFamily:F,
                        }}
                      >{opt}</button>
                    ))}
                  </div>
                </div>

                {/* Phí */}
                <div>
                  <label style={st.fieldLabel}>Phí</label>
                  <div style={{ display:'flex', gap:8 }}>
                    {['Thu về','Bao phí'].map(opt => (
                      <button
                        key={opt} type="button"
                        onClick={() => set('Phi', opt)}
                        style={{
                          flex:1, padding:'9px 0', borderRadius:8, fontSize:13, fontWeight:700,
                          border:`1.5px solid ${form.Phi===opt ? (opt==='Bao phí' ? '#38A169':'#3182CE') : C.border}`,
                          background: form.Phi===opt ? (opt==='Bao phí' ? '#C6F6D5':'#EBF8FF') : '#fff',
                          color: form.Phi===opt ? (opt==='Bao phí' ? '#276749':'#2B6CB0') : C.textMuted,
                          cursor:'pointer', fontFamily:F,
                        }}
                      >{opt}</button>
                    ))}
                  </div>
                </div>

                <div style={{ gridColumn:'1/-1' }}>
                  <FormField label="Giá" value={form.Gia} onChange={v => set('Gia', v)} placeholder="VD: 5.5 tỷ" />
                  {viewingCon && (
                    <FormField label="Giá Nét" value={form.Gia_Net} onChange={v => set('Gia_Net', v)} placeholder="VD: 5.3 tỷ (giá đã làm với chủ)" />
                  )}
                </div>

                {/* Nội Thất */}
                <div style={{ gridColumn:'1/-1' }}>
                  <label style={st.fieldLabel}>Nội Thất</label>
                  <div style={{ display:'flex', gap:8 }}>
                    {NOI_THAT_OPTIONS.map(opt => (
                      <button key={opt} type="button" onClick={() => set('Noi_That', opt)}
                        style={{
                          flex:1, padding:'9px 0', borderRadius:8, fontSize:13, fontWeight:700,
                          border:`1.5px solid ${form.Noi_That===opt ? C.primary : C.border}`,
                          background: form.Noi_That===opt ? 'rgba(49,130,206,0.15)' : '#fff',
                          color: form.Noi_That===opt ? C.primary : C.textMuted,
                          cursor:'pointer', fontFamily:F,
                        }}
                      >{opt}</button>
                    ))}
                  </div>
                </div>

                <FormField label="SDT Chủ" value={form.SDT} onChange={v => set('SDT', v)} placeholder="VD: 0363560203" />
                <FormField label="Tên Chủ" value={form.Ten_Chu} onChange={v => set('Ten_Chu', v)} placeholder="VD: Anh Nam, Chị Hoa" />

                <div style={{ gridColumn:'1/-1' }}>
                  <FormField label="Nguồn" value={form.Nguon} onChange={v => set('Nguon', v)} placeholder="VD: Anh Phong, Chị Lan, Zalo nhóm..." />
                </div>

                <div style={{ gridColumn:'1/-1' }}>
                  <label style={st.fieldLabel}>Ghi Chú</label>
                  <textarea
                    value={form.Ghi_Chu}
                    onChange={e => set('Ghi_Chu', e.target.value)}
                    placeholder="Ghi chú thêm, lưu ý..."
                    style={{ ...st.fieldInput, height:60, resize:'vertical' }}
                  />
                </div>
              </div>

              {/* Media upload */}
              <div style={{ marginTop:16 }}>
                <label style={st.fieldLabel}>Hình Ảnh / Video Căn</label>

                {form.Hinh_Anh && (
                  <div style={{ display:'flex', flexWrap:'wrap', gap:8, marginBottom:10 }}>
                    {form.Hinh_Anh.split(',').map(u=>u.trim()).filter(Boolean).map((url,i) => (
                      <div key={i} style={{ position:'relative' }}>
                        {isVideo(url) ? (
                          <div style={{ position:'relative', width:72, height:72 }}>
                            <VideoNho src={url} rong={144} style={{ width:72, height:72, objectFit:'cover', borderRadius:8, border:'1px solid #3a3f52' }} />
                            <span style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:22, background:'rgba(0,0,0,0.4)', borderRadius:8 }}>▶</span>
                          </div>
                        ) : (
                          <img src={anhCloudinary(url, 144)} alt="" loading="lazy" decoding="async" style={{ width:72, height:72, objectFit:'cover', borderRadius:8, border:'1px solid #3a3f52' }} />
                        )}
                        <button
                          type="button" onClick={() => removeImage(url)}
                          style={{ position:'absolute', top:-6, right:-6, width:20, height:20, borderRadius:'50%', background:C.error, color:'#fff', border:'none', cursor:'pointer', fontSize:13, fontWeight:700, lineHeight:'20px', textAlign:'center' }}
                        >×</button>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  onClick={() => !uploading && fileInputRef.current?.click()}
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={e => { e.preventDefault(); setDragOver(false); handleMediaFiles(e.dataTransfer.files); }}
                  style={{
                    border:`2px dashed ${dragOver ? C.primary : uploading ? C.primary : '#3a3f52'}`,
                    borderRadius:10, padding:'16px 20px',
                    cursor: uploading ? 'default':'pointer',
                    textAlign:'center', color:'#8a9bb8', fontSize:13,
                    background: dragOver ? 'rgba(56,178,116,0.08)' : uploading ? 'rgba(56,178,116,0.05)' : '#1e2130',
                    transition:'all 0.15s',
                  }}
                >
                  {uploading
                    ? <><strong style={{color:'#e2e8f0'}}>Đang upload... {upProgress}%</strong><div style={{background:'#2d3240',borderRadius:4,height:4,marginTop:8}}><div style={{background:C.primary,width:`${upProgress}%`,height:'100%',borderRadius:4,transition:'width 0.3s'}}/></div></>
                    : form.Hinh_Anh ? '📷 Thêm ảnh / video (click hoặc kéo thả)' : '📷🎥 Click hoặc kéo thả ảnh, video vào đây'
                  }
                </div>
                <input
                  ref={fileInputRef} type="file" accept="image/*,video/*" multiple style={{ display:'none' }}
                  onChange={e => { handleMediaFiles(e.target.files); e.target.value=''; }}
                />
              </div>
            </div>


            <div style={st.modalFooter}>
              <button onClick={closeModal} style={st.cancelBtn} className="cb-btn">Huỷ</button>
              <button onClick={handleSave} disabled={saving||uploading} style={st.saveBtn} className="cb-btn">
                {saving ? 'Đang lưu...' : modalMode === 'edit' ? 'Cập nhật' : 'Lưu căn'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete confirm */}
      {xoaNhieu && (
        <div style={st.overlay} onClick={e => e.target===e.currentTarget && setXoaNhieu(false)}>
          <div style={st.confirmBox}>
            <div style={{ fontSize:16, fontWeight:600, marginBottom:12, color:C.text }}>Xoá {daChon.length} căn đã chọn</div>
            {/* Liệt kê từng mã căn chứ không chỉ đưa con số: xoá nhầm một mẻ là
                không lấy lại được, phải cho người dùng đọc lại trước khi bấm. */}
            <div style={{ fontSize:12.5, color:C.textMuted, marginBottom:14, lineHeight:1.7, maxHeight:180, overflowY:'auto', background:'#141726', border:'1px solid #2a2f45', borderRadius:8, padding:10 }}>
              {daChon.map(ri => hienThi.find(it => it._rowIndex === ri)?.Ma_Can).filter(Boolean).join(', ')}
            </div>
            <div style={{ fontSize:13.5, color:C.error, marginBottom:18, lineHeight:1.5 }}>
              {viewingCon
                ? 'Xoá khỏi bảng con này. Bảng hàng chính không bị ảnh hưởng.'
                : 'Xoá khỏi BẢNG HÀNG CHÍNH — mọi người đều mất các căn này.'}
              {' '}Hành động này không thể hoàn tác.
            </div>
            <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
              <button onClick={() => setXoaNhieu(false)} style={st.cancelBtn} className="cb-btn">Huỷ</button>
              <button onClick={confirmXoaNhieu} disabled={saving} style={{ ...st.saveBtn, background:C.error }} className="cb-btn">
                {saving ? 'Đang xoá...' : `Xoá ${daChon.length} căn`}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div style={st.overlay} onClick={e => e.target===e.currentTarget && setDeleteTarget(null)}>
          <div style={st.confirmBox}>
            <div style={{ fontSize:16, fontWeight:600, marginBottom:12, color:C.text }}>Xác nhận xoá</div>
            <div style={{ fontSize:14, color:C.textMuted, marginBottom:20, lineHeight:1.5 }}>
              Xoá căn <strong>{deleteTarget.Ma_Can}</strong>? Hành động này không thể hoàn tác.
            </div>
            <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
              <button onClick={() => setDeleteTarget(null)} style={st.cancelBtn} className="cb-btn">Huỷ</button>
              <button onClick={confirmDelete} disabled={saving} style={{ ...st.saveBtn, background:C.error }} className="cb-btn">
                {saving ? 'Đang xoá...' : 'Xoá'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate confirm */}
      {dupTarget && (
        <div style={st.overlay} onClick={e => e.target===e.currentTarget && setDupTarget(null)}>
          <div style={st.confirmBox}>
            <div style={{ fontSize:16, fontWeight:600, marginBottom:12, color:C.text }}>Căn đã tồn tại</div>
            <div style={{ fontSize:14, color:C.textMuted, marginBottom:20, lineHeight:1.6 }}>
              Căn <strong style={{color:'#2d3748'}}>{dupTarget.existing.Ma_Can}</strong> đã có trên bảng hàng.<br/>
              Bạn có muốn cập nhật lại theo thông tin mới không?<br/>
              <span style={{fontSize:12}}>(Ảnh cũ sẽ được giữ lại nếu bạn chưa upload ảnh mới)</span>
            </div>
            <div style={{ display:'flex', gap:10, justifyContent:'flex-end' }}>
              <button onClick={() => setDupTarget(null)} style={st.cancelBtn} className="cb-btn">Huỷ</button>
              <button onClick={confirmDup} disabled={saving} style={st.saveBtn} className="cb-btn">
                {saving ? 'Đang cập nhật...' : 'Cập nhật'}
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ ...st.toast, background: toast.type==='error' ? C.error : C.primary, animation:'cbToastIn 0.3s ease' }}>
          {toast.msg}
        </div>
      )}

      {lightbox && (
        <LightboxModal
          urls={lightbox.urls}
          startIndex={lightbox.index}
          maCan={lightbox.maCan}
          layout={lightbox.layout}
          defaultTab={lightbox.defaultTab}
          onClose={() => setLightbox(null)}
        />
      )}

      {/* tenSales ghép theo thứ tự tiếng Việt (họ trước): Clerk trả fullName kiểu Tây
          nên ra "Tùng Mai" thay vì "Mai Tùng". Thiếu họ hoặc tên thì rơi về fullName. */}
      {loTrinh && (
        <LoTrinhModal
          cans={loTrinh}
          toUnit={toUnitPdf}
          giaCuaCan={giaCuaCan}
          donViGia={DON_VI_BAN}
          tenSales={[user?.lastName, user?.firstName].filter(Boolean).join(' ') || user?.fullName || ''}
          onClose={() => setLoTrinh(null)}
          showToast={showToast}
        />
      )}

      {xuatText != null && (
        <XuatCanModal
          text={xuatText}
          soCan={daChon.length}
          onClose={() => setXuatText(null)}
          showToast={showToast}
        />
      )}

      {zaloFor && (
        <ZaloShareModal
          item={zaloFor}
          message={buildCustomerMessage(zaloFor)}
          onClose={() => setZaloFor(null)}
          showToast={showToast}
        />
      )}

      {tagMenuFor && (() => {
        // Mở từ 1 dòng bảng con -> lấy đúng dòng đó (tra theo Mã Căn sẽ sửa nhầm dòng
        // nếu bảng con đang có 2 dòng trùng mã). Mở từ bảng chính -> tra theo Mã Căn.
        const key = conKey(tagMenuFor.Ma_Can);
        const conRow = tagMenuFor._fromCon
          ? conItems.find(c => c._rowIndex === tagMenuFor._rowIndex) || tagMenuFor
          : conItems.find(c => conKey(c.Ma_Can) === key);
        const set = new Set(parseBangCon(conRow?.Bang_Con));
        return (
          <div style={st.overlay} onClick={() => setTagMenuFor(null)}>
            <div style={st.tagPopover} onClick={e => e.stopPropagation()}>
              <div style={{ fontWeight:800, fontSize:15, marginBottom:4 }}>Bảng hàng con</div>
              <div style={{ fontSize:12, color:'#8a9bb8', marginBottom:2 }}>Căn {tagMenuFor.Ma_Can || '—'}</div>
              <div style={{ fontSize:11, color:'#6b7b96', marginBottom:12 }}>Mỗi căn chỉ thuộc 1 thẻ — chọn thẻ mới là chuyển khỏi thẻ cũ.</div>
              <div style={{ display:'flex', flexDirection:'column', gap:2, maxHeight:'50vh', overflowY:'auto' }}>
                {allTags.map(t => (
                  <label key={t} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 6px', borderRadius:8, cursor:'pointer', fontSize:14 }}
                    onMouseEnter={e => e.currentTarget.style.background='rgba(255,255,255,0.05)'}
                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                    <input type="checkbox" checked={set.has(t)}
                      onChange={() => setConTag(conRow || tagMenuFor, t)}
                      style={{ width:16, height:16, accentColor:'#38b274', cursor:'pointer' }} />
                    <span>{t}</span>
                    {set.has(t) && (tagMenuFor._fromCon
                      ? <button type="button" title="Về bảng Tất cả, tới đúng căn này"
                          onClick={e => { e.preventDefault(); e.stopPropagation(); nhayToi(null, tagMenuFor.Ma_Can); }}
                          style={{ marginLeft:'auto', background:'rgba(56,189,248,0.12)', color:'#38bdf8', border:'1px solid rgba(56,189,248,0.35)', borderRadius:8, padding:'3px 10px', fontSize:12, fontWeight:700, cursor:'pointer' }}>↩ Back</button>
                      : <button type="button" title="Mở bảng con này, tới đúng căn này"
                          onClick={e => { e.preventDefault(); e.stopPropagation(); nhayToi(t, tagMenuFor.Ma_Can); }}
                          style={{ marginLeft:'auto', background:'rgba(56,178,116,0.14)', color:'#38b274', border:'1px solid rgba(56,178,116,0.4)', borderRadius:8, padding:'3px 10px', fontSize:12, fontWeight:700, cursor:'pointer' }}>Xem →</button>)}
                  </label>
                ))}
              </div>
              {tagPending > 0 && (
                <div style={{ fontSize:12, color:'#8a9bb8', marginTop:8 }}>⏳ Đang lưu…</div>
              )}
              <div style={{ display:'flex', gap:8, marginTop:14 }}>
                <button onClick={addCustomTag} style={{ ...st.tagChip, borderStyle:'dashed', color:'#38b274', flex:1, padding:'9px 12px' }}>+ Thẻ mới</button>
                <button onClick={() => setTagMenuFor(null)} style={{ ...st.tagChipActive, flex:1, padding:'9px 12px' }}>Xong</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Lazy: chỉ dựng (và tải gói xlsx) từ lần mở đầu tiên, rồi GIỮ luôn — hộp vẫn nhớ
          trạng thái giữa các lần đóng/mở như trước. */}
      {daMoImport.current && (
        <Suspense fallback={null}>
          <ImportSheetModal
            open={showImport && canEditMain}
            onClose={() => setShowImport(false)}
            userId={userId}
            role={role}
            onDone={handleImportDone}
          />
        </Suspense>
      )}
    </div>
  );
}

function FormField({ label, value, onChange, type='text', placeholder='' }) {
  return (
    <div>
      <label style={st.fieldLabel}>{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} style={st.fieldInput} />
    </div>
  );
}

function ColorPicker({ value, onChange }) {
  return (
    <div>
      <label style={st.fieldLabel}>Màu mã căn</label>
      <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
        {RAINBOW_COLORS.map(c => (
          <button key={c.value||'def'} type="button" onClick={() => onChange(c.value)} title={c.label}
            style={{
              width:30, height:30, borderRadius:7, background:c.value||'#333',
              border: value===c.value ? '3px solid #222':'2px solid #ddd',
              cursor:'pointer', transition:'all 0.15s',
              boxShadow: value===c.value ? `0 0 0 2px #fff, 0 0 0 4px ${c.value||'#333'}`:'none',
            }}
          />
        ))}
      </div>
    </div>
  );
}

function isVideoUrl(url) {
  // Xem chú thích ở isVideo: ném lỗi lúc dựng giao diện là trắng cả app.
  return typeof url === 'string'
    && (/\.(mp4|mov|avi|webm|mkv|m4v)(\?|$)/i.test(url) || url.includes('/video/upload/'));
}

function extractBuilding(maCan) {
  const m = (maCan || '').toUpperCase().match(/^([A-Z]+\d{1,2})/);
  return m ? m[1] : null;
}

function FloorPlanTab({ maCan, layout = '' }) {
  // Căn đã import Layout riêng thì hiện cái đó; chưa có mới rơi về mặt bằng chung của tòa
  // (/mat-bang/<tòa>.jpg). Một chỗ xem duy nhất, không để hai loại mặt bằng nằm hai nơi.
  const rieng = (layout || '').trim();
  const code = extractBuilding(maCan);
  const [src, setSrc] = useState(code ? `/mat-bang/${code}.jpg` : null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (code) { setSrc(`/mat-bang/${code}.jpg`); setFailed(false); }
  }, [code]);

  if (rieng) return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:10 }}>
      <div style={{ fontSize:13, color:'#8a9bb8' }}>Layout căn <strong style={{color:'#e2e8f0'}}>{maCan}</strong></div>
      <img src={rieng} alt={`Layout ${maCan}`}
        style={{ maxWidth:'100%', maxHeight:'82vh', objectFit:'contain', borderRadius:10, background:'#fff', boxShadow:'0 8px 40px rgba(0,0,0,0.7)' }} />
    </div>
  );
  // Tòa đã đo theo trục: khoanh đỏ vị trí căn trên mặt bằng ĐẦY ĐỦ, giữ nguyên nhãn mã
  // căn và diện tích quanh hình tòa — đó là hai thứ khách đọc đầu tiên.
  // Khung đỏ là div định vị theo %, không phải ảnh lưu sẵn, nên đổi cỡ bao nhiêu cũng đúng.
  const khung = khungTrucCan(maCan);
  if (khung) {
    const p = parseMaCan(maCan);
    return (
      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:10 }}>
        <div style={{ fontSize:13, color:'#8a9bb8' }}>
          Mặt bằng tòa <strong style={{color:'#e2e8f0'}}>{p.toa}</strong> — căn {maCan} ở trục <strong style={{color:'#e2e8f0'}}>{p.truc}</strong>
        </div>
        {/* inline-block để khối co đúng bằng ảnh — khung đỏ tính theo % của khối này */}
        <div style={{ position:'relative', display:'inline-block', lineHeight:0, background:'#fff', borderRadius:10, overflow:'hidden', boxShadow:'0 8px 40px rgba(0,0,0,0.7)' }}>
          <img src={matBangSach(maCan)} alt={`Mặt bằng tòa ${p.toa}`}
            style={{ display:'block', maxWidth:'100%', maxHeight:'80vh', width:'auto' }} />
          <span style={{ position:'absolute', ...khung, border:'4px solid #e11d48', borderRadius:3, boxSizing:'border-box' }} />
        </div>
      </div>
    );
  }
  if (!code) return <div style={lb.mbMsg}>Không xác định được mã tòa từ "{maCan}"</div>;
  if (failed)  return <div style={lb.mbMsg}>Chưa có ảnh mặt bằng cho tòa <strong>{code}</strong></div>;
  return (
    <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:10 }}>
      <div style={{ fontSize:13, color:'#8a9bb8' }}>Mặt bằng tòa <strong style={{color:'#e2e8f0'}}>{code}</strong></div>
      <img
        src={src} alt={`Mặt bằng ${code}`}
        style={{ maxWidth:'100%', maxHeight:'82vh', objectFit:'contain', borderRadius:10, boxShadow:'0 8px 40px rgba(0,0,0,0.7)' }}
        onError={() => {
          if (src?.endsWith('.jpg')) setSrc(`/mat-bang/${code}.png`);
          else setFailed(true);
        }}
      />
    </div>
  );
}

function LightboxModal({ urls, startIndex, maCan = 'anh', layout = '', defaultTab = 'anh', onClose }) {
  const [tab, setTab]        = useState(defaultTab);
  const [idx, setIdx]        = useState(startIndex);
  const [downloading, setDl] = useState(false);

  useEffect(() => {
    const handler = (e) => {
      if (tab !== 'anh') { if (e.key === 'Escape') onClose(); return; }
      if (e.key === 'ArrowLeft')  setIdx(i => Math.max(0, i - 1));
      if (e.key === 'ArrowRight') setIdx(i => Math.min(urls.length - 1, i + 1));
      if (e.key === 'Escape')     onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [urls.length, onClose, tab]);

  async function dlOne(url, name) {
    try {
      const blob = await fetch(url).then(r => r.blob());
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl; a.download = name;
      document.body.appendChild(a); a.click();
      document.body.removeChild(a); URL.revokeObjectURL(blobUrl);
    } catch(e) {}
  }

  async function dlAll() {
    setDl(true);
    for (let i = 0; i < urls.length; i++) {
      await dlOne(urls[i], `${maCan}_${i + 1}.jpg`);
      if (i < urls.length - 1) await new Promise(r => setTimeout(r, 400));
    }
    setDl(false);
  }

  return (
    <div style={lb.overlay} onClick={e => e.target === e.currentTarget && onClose()}>
      <div style={lb.container}>
        <div style={lb.topBar}>
          <div style={{ display:'flex', gap:6 }}>
            <button onClick={() => setTab('anh')} style={{ ...lb.tabBtn, ...(tab==='anh' ? lb.tabBtnActive : {}) }}>
              📷 Ảnh
            </button>
            <button onClick={() => setTab('matbang')} style={{ ...lb.tabBtn, ...(tab==='matbang' ? lb.tabBtnActive : {}) }}>
              🗺 Mặt Bằng
            </button>
          </div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {tab === 'anh' && urls.length > 0 && <>
              <span style={lb.counter}>{idx + 1} / {urls.length}</span>
              <button onClick={() => dlOne(urls[idx], `${maCan}_${idx+1}.jpg`)} style={lb.dlBtn}>⬇ Ảnh này</button>
              <button onClick={dlAll} disabled={downloading} style={lb.dlAllBtn}>
                {downloading ? '⏳ Đang tải...' : `⬇ Tất cả (${urls.length})`}
              </button>
            </>}
            <button onClick={onClose} style={lb.closeBtn}>✕</button>
          </div>
        </div>

        {tab === 'anh' && !urls.length ? (
          // Bấm từ ô Layout thì mở thẳng tab Mặt Bằng, căn chưa nhập ảnh nào mà bấm
          // sang tab Ảnh là ra một khoảng trắng không nói gì.
          <div style={lb.mbMsg}>Chưa có ảnh</div>
        ) : tab === 'anh' ? (<>
          <div style={lb.imgWrap}>
            {idx > 0 && <button onClick={() => setIdx(i => i - 1)} style={lb.arrowLeft}>‹</button>}
            {isVideoUrl(urls[idx]) ? (
              <video key={urls[idx]} src={urls[idx]} controls autoPlay style={lb.img} />
            ) : (
              <img src={anhCloudinary(urls[idx], 1600)} alt="" style={lb.img} />
            )}
            {idx < urls.length - 1 && <button onClick={() => setIdx(i => i + 1)} style={lb.arrowRight}>›</button>}
          </div>
          {urls.length > 1 && (
            <div style={lb.thumbRow}>
              {urls.map((u, i) => (
                <div key={i} onClick={() => setIdx(i)}
                  style={{ position:'relative', cursor:'pointer', borderRadius:7, overflow:'hidden', flexShrink:0,
                    width:58, height:58, border: i===idx ? '2px solid #38b274' : '2px solid transparent',
                    opacity: i===idx ? 1 : 0.55, transform: i===idx ? 'scale(1.08)':'scale(1)', transition:'all 0.15s',
                  }}
                >
                  {isVideoUrl(u) ? (
                    <>
                      <VideoNho src={u} rong={116} style={{width:58,height:58,objectFit:'cover'}} />
                      <span style={{position:'absolute',inset:0,display:'flex',alignItems:'center',justifyContent:'center',fontSize:18,background:'rgba(0,0,0,0.4)'}}>▶</span>
                    </>
                  ) : (
                    <img src={anhCloudinary(u, 116)} alt="" loading="lazy" decoding="async" style={{width:58,height:58,objectFit:'cover'}} />
                  )}
                </div>
              ))}
            </div>
          )}
        </>) : (
          <FloorPlanTab maCan={maCan} layout={layout} />
        )}
      </div>
    </div>
  );
}

const lb = {
  overlay:     { position:'fixed', inset:0, background:'rgba(0,0,0,0.93)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:2000, padding:'12px' },
  container:   { display:'flex', flexDirection:'column', width:'100%', maxWidth:1200, gap:10, fontFamily:F },
  topBar:      { display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 4px' },
  tabBtn:      { background:'rgba(255,255,255,0.08)', border:'1px solid rgba(255,255,255,0.15)', borderRadius:8, padding:'7px 16px', color:'#8a9bb8', fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:F, transition:'all 0.15s' },
  tabBtnActive:{ background:'rgba(56,178,116,0.2)', border:'1px solid #38b274', color:'#38b274' },
  counter:     { color:'#e2e8f0', fontSize:14, fontWeight:600 },
  mbMsg:       { textAlign:'center', padding:'60px 20px', color:'#8a9bb8', fontSize:14 },
  dlBtn:       { background:'rgba(255,255,255,0.1)', border:'1px solid rgba(255,255,255,0.2)', borderRadius:8, padding:'7px 14px', color:'#e2e8f0', fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:F },
  dlAllBtn:    { background:'linear-gradient(135deg,#38b274,#2a8a5a)', border:'none', borderRadius:8, padding:'7px 16px', color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, boxShadow:'0 2px 8px rgba(56,178,116,0.4)' },
  closeBtn:    { background:'rgba(255,255,255,0.1)', border:'none', borderRadius:8, width:36, height:36, color:'#e2e8f0', fontSize:20, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', lineHeight:1 },
  imgWrap:     { position:'relative', display:'flex', alignItems:'center', justifyContent:'center' },
  img:         { maxWidth:'100%', maxHeight:'80vh', objectFit:'contain', borderRadius:10, boxShadow:'0 8px 40px rgba(0,0,0,0.7)' },
  arrowLeft:   { position:'absolute', left:0, background:'rgba(0,0,0,0.55)', border:'none', color:'#fff', fontSize:42, width:52, height:72, cursor:'pointer', borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', lineHeight:1, zIndex:1 },
  arrowRight:  { position:'absolute', right:0, background:'rgba(0,0,0,0.55)', border:'none', color:'#fff', fontSize:42, width:52, height:72, cursor:'pointer', borderRadius:10, display:'flex', alignItems:'center', justifyContent:'center', lineHeight:1, zIndex:1 },
  thumbRow:    { display:'flex', gap:8, justifyContent:'center', flexWrap:'wrap', paddingTop:4 },
};

const D = '1.5px solid rgba(255,255,255,0.22)';
const st = {
  addBtn:      { background:C.gradient, color:'#fff', border:'none', borderRadius:10, padding:'10px 20px', fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:F, boxShadow:C.shadowGreen, whiteSpace:'nowrap' },
  loTrinhBtn: { padding:'9px 16px', border:'1.5px solid #c084fc', borderRadius:10, background:'rgba(192,132,252,0.12)', color:'#c084fc', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
    xoaNhieuBtn:{ padding:'9px 16px', border:'1.5px solid #E53E3E', borderRadius:10, background:'rgba(229,62,62,0.12)', color:'#E53E3E', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
    oChon:      { width:22, height:22, padding:0, borderRadius:6, border:'1.5px solid #3a3f52', background:'transparent', cursor:'pointer', fontFamily:F },
  oChonSo:    { width:22, height:22, padding:0, borderRadius:6, border:'1.5px solid #38b274', background:'#38b274', color:'#fff', fontSize:11.5, fontWeight:800, cursor:'pointer', fontFamily:F },
    chonBtn:    { padding:'9px 16px', border:'1.5px solid #3a3f52', borderRadius:10, background:'transparent', color:'#8a9bb8', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  chonBtnOn:  { padding:'9px 16px', border:'1.5px solid #38b274', borderRadius:10, background:'rgba(56,178,116,0.15)', color:'#38b274', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  chonPhuBtn: { padding:'9px 14px', border:'1.5px solid #3a3f52', borderRadius:10, background:'transparent', color:'#cbd5e1', fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  xuatBtn:    { padding:'9px 16px', border:'none', borderRadius:10, background:C.gradient, color:'#fff', fontSize:13, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  importBtn:   { background:'#22263a', color:C.primaryLight, border:'1.5px solid #3a3f52', borderRadius:10, padding:'10px 16px', fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  reloadBtn:   { background:'#22263a', border:'1.5px solid #3a3f52', borderRadius:10, width:40, height:40, fontSize:20, color:C.primary, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', fontWeight:700, fontFamily:F },
  searchInput: { width:'100%', padding:'10px 36px', border:'1.5px solid #3a3f52', borderRadius:10, fontSize:13, fontFamily:F, outline:'none', background:'#1e2130', color:'#e2e8f0', boxSizing:'border-box' },
  clearBtn:    { position:'absolute', right:10, top:'50%', transform:'translateY(-50%)', background:'none', border:'none', fontSize:18, color:'#8a9bb8', cursor:'pointer' },
  errorBox:    { background:'#FEF2F2', color:C.error, padding:'12px 16px', borderRadius:10, fontSize:13, marginBottom:16 },
  loadingBox:  { textAlign:'center', padding:40, color:'#8a9bb8', fontSize:14 },
  tableWrap:   { background:'#1a1d27', borderRadius:12, border:'1px solid #2d3240', boxShadow:'0 4px 24px rgba(0,0,0,0.4)' },
  table:       { width:'100%', borderCollapse:'collapse', fontSize:13, tableLayout:'fixed' },
  th:          { textAlign:'center', padding:'10px 8px', fontWeight:700, fontSize:11, textTransform:'uppercase', color:'#8a9bb8', borderBottom:'2px solid #2d3240', borderRight:D, whiteSpace:'nowrap', background:'#13151e' },
  tr:          { borderBottom:'1.5px solid rgba(255,255,255,0.22)', transition:'background 0.12s' },
  td:          { padding:'8px 8px', verticalAlign:'middle', fontSize:13, borderRight:D, color:'#e2e8f0' },
  emptyTd:     { textAlign:'center', padding:40, color:'#8a9bb8', fontSize:14 },
  // Dải tên tòa: aqua ở 30% thay cho đỏ đặc. Nằm suốt cả bảng nên màu đặc là chói mắt;
  // để nền tối ánh qua nhiều thì dải vẫn phân tách được mà không đập vào mắt.
  toaHeader:   { background:'rgba(0,255,255,0.3)', padding:'7px 0', textAlign:'center', borderTop:'1px solid rgba(255,255,255,0.18)', borderBottom:'1px solid rgba(255,255,255,0.18)' },
  // Chữ trắng: ở 30% dải pha ra #12616d đủ tối, chữ trắng đạt 7,1:1. (Ở 50% dải sáng
  // hơn hẳn nên phải dùng chữ đậm — đổi độ mờ thì phải xem lại màu chữ.)
  toaLabel:    { fontWeight:700, fontSize:13, color:'#fff', letterSpacing:3, textTransform:'uppercase' },
  actionBtn:   { background:'none', border:'none', cursor:'pointer', fontSize:16, padding:'4px 6px', borderRadius:6, color:C.textMuted },
  thaoTacRow:  { display:'flex', flexWrap:'wrap', gap:8, marginBottom:14 },
  thaoTacBtn:  { flex:'1 1 0', minWidth:84, minHeight:42, padding:'8px 10px', borderRadius:10, border:'1.5px solid #3a3f52', background:'#22263a', color:'#e2e8f0', fontSize:13.5, fontWeight:800, cursor:'pointer', whiteSpace:'nowrap' },
  overlay:     { position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:16 },
  tagChip:       { background:'#22263a', color:'#cbd5e1', border:'1.5px solid #3a3f52', borderRadius:16, padding:'5px 12px', fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  tagChipActive: { background:'linear-gradient(135deg,#38b274,#2a8a5a)', color:'#fff', border:'1.5px solid #38b274', borderRadius:16, padding:'5px 12px', fontSize:12, fontWeight:700, cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' },
  tagPopover:    { background:'#1a1e2e', color:'#e2e8f0', border:'1px solid #2d3240', borderRadius:16, width:340, maxWidth:'100%', padding:'18px 18px', boxShadow:'0 20px 60px rgba(0,0,0,0.5)', fontFamily:F, animation:'cbSlideUp 0.2s ease' },
  modal:       { background:'#fff', borderRadius:16, width:620, maxWidth:'100%', maxHeight:'92vh', display:'flex', flexDirection:'column', boxShadow:C.shadowLg, animation:'cbSlideUp 0.25s ease', overflow:'hidden' },
  modalHeader: { display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:`1px solid ${C.border}`, background:`linear-gradient(135deg, ${C.primary}, #2a5a8c)` },
  modalTitle:  { fontSize:16, fontWeight:700, color:'#fff' },
  modalClose:  { background:'none', border:'none', fontSize:22, color:'rgba(255,255,255,0.7)', cursor:'pointer', lineHeight:1 },
  modalBody:   { padding:'20px', overflowY:'auto', flex:1 },
  modalFooter: { display:'flex', gap:10, justifyContent:'flex-end', padding:'12px 20px', borderTop:`1px solid ${C.border}` },
  fieldLabel:  { display:'block', fontSize:11, fontWeight:700, color:C.textMuted, marginBottom:5, textTransform:'uppercase', letterSpacing:'0.4px' },
  fieldInput:  { width:'100%', padding:'9px 12px', border:`1.5px solid ${C.border}`, borderRadius:8, fontSize:14, fontFamily:F, outline:'none', boxSizing:'border-box', background:C.bgInput },
  cancelBtn:   { background:'none', border:`1.5px solid ${C.border}`, borderRadius:10, padding:'9px 20px', fontSize:14, fontWeight:600, cursor:'pointer', fontFamily:F, color:C.textMuted },
  saveBtn:     { background:C.gradient, color:'#fff', border:'none', borderRadius:10, padding:'9px 28px', fontSize:14, fontWeight:700, cursor:'pointer', fontFamily:F, boxShadow:C.shadowGreen },
  confirmBox:  { background:'#fff', borderRadius:16, padding:24, width:380, maxWidth:'100%', boxShadow:C.shadowLg, animation:'cbSlideUp 0.2s ease' },
  toast:       { position:'fixed', bottom:24, right:24, padding:'12px 20px', borderRadius:10, color:'#fff', fontSize:14, fontWeight:600, fontFamily:F, boxShadow:C.shadowMd, zIndex:2000 },
};
