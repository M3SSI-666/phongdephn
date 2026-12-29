import { Component, useState, useEffect, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useUser, useClerk } from '@clerk/clerk-react';
import { C } from '../utils/theme';
import { setClientRole } from '../utils/api';
import { useLaDienThoai } from '../utils/useLaDienThoai';
import { useBanMoi } from '../utils/useBanMoi';

// Mỗi tab tách thành một gói JS riêng, MỞ TAB NÀO MỚI TẢI TAB ĐÓ. Bản trước gói hết
// vào một file 2,7 MB — trong đó 1,8 MB là dataCan.json (9.300 căn) chỉ tab "Data" của
// admin dùng — nên ai mở app, kể cả trên điện thoại, cũng phải tải và đọc hết mỗi lần.
// Đã tải một lần thì trình duyệt giữ lại, chuyển tab về sau không phải tải nữa.
const theoTen = (nap, ten) => lazy(() => nap().then(m => ({ default: m[ten] })));
const KhachTimesContent   = theoTen(() => import('./KhachTimes'),   'KhachTimesContent');
const QuyCanThueContent   = theoTen(() => import('./QuyCanThue'),   'QuyCanThueContent');
const QuyCanBanContent    = theoTen(() => import('./QuyCanBan'),    'QuyCanBanContent');
const QuyDapThongContent  = theoTen(() => import('./QuyCanBan'),    'QuyDapThongContent');
const QuyShophouseContent = theoTen(() => import('./QuyShophouse'), 'QuyShophouseContent');
const DataCanContent      = theoTen(() => import('./DataCan'),      'DataCanContent');

const F = "'Quicksand', 'Nunito', 'Segoe UI', sans-serif";

// ngan: tên tab trên điện thoại — tên đầy đủ làm hàng tab tràn khỏi màn hình.
const TABS = [
  { key: 'task',      label: '📌 Task',        ngan: '📌 Task' },
  { key: 'khach',     label: 'Khách hàng',    ngan: 'Khách' },
  { key: 'thue',      label: 'Quỹ Căn Thuê',  ngan: 'Thuê' },
  { key: 'ban',       label: 'Quỹ Căn Bán',   ngan: 'Bán' },
  { key: 'dapthong',  label: 'Quỹ Đập Thông', ngan: 'Đập thông' },
  { key: 'shophouse', label: 'Quỹ Shophouse', ngan: 'Shophouse' },
  { key: 'data',      label: 'Data',          ngan: 'Data', adminOnly: true },
];

const ROLE_LABEL = { admin:'Admin', staff:'User', viewer:'Chỉ xem', pending:'Chờ duyệt' };
const ROLE_COLOR = { admin:'#9F7AEA', staff:'#38b274', viewer:'#63b3ed', pending:'#F6AD55' };

export default function TimesCity() {
  return <TimesCityApp />;
}

// Lưới an toàn: một tab lỗi lúc chạy thì React gỡ CẢ trang -> màn hình trắng xoá, không
// còn nút nào để bấm. Bọc từng tab: lỗi chỉ hiện trong khung tab, header và hàng tab vẫn
// dùng được, chuyển tab khác là hết (key={tab} làm mới lưới mỗi lần đổi tab).
class LuoiLoi extends Component {
  constructor(props) { super(props); this.state = { loi: null }; }
  static getDerivedStateFromError(loi) { return { loi }; }
  componentDidCatch(loi, info) { console.error('Tab lỗi:', loi, info?.componentStack); }
  render() {
    if (!this.state.loi) return this.props.children;
    return (
      <div style={s.loiTab}>
        <div style={{ fontSize:15, fontWeight:800, color:'#f87171', marginBottom:6 }}>Tab này gặp lỗi</div>
        <div style={{ fontSize:12, color:'#8a9bb8', marginBottom:14, wordBreak:'break-word' }}>{String(this.state.loi?.message || this.state.loi)}</div>
        <button onClick={() => this.setState({ loi: null })} style={s.nutThuLai}>↻ Thử lại</button>
        <button onClick={() => window.location.reload()} style={{ ...s.nutThuLai, marginLeft:8, background:'transparent' }}>Tải lại trang</button>
      </div>
    );
  }
}

// ── Main App ──
function TimesCityApp() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useUser();
  const { signOut } = useClerk();
  // Mở app LUÔN vào Task — việc trong ngày là thứ cần nhìn đầu tiên.
  const [activeTab, setActiveTab] = useState('task');
  const dt = useLaDienThoai();
  const coBanMoi = useBanMoi();

  const role = user?.publicMetadata?.role || 'staff';
  const isAdmin = role === 'admin';

  // Admin xem bảng hàng của nhân viên
  const viewAsId   = isAdmin ? searchParams.get('viewAs')   : null;
  const viewAsName = isAdmin ? searchParams.get('viewName') : null;

  // userId thực sự dùng để fetch: nếu admin đang viewAs thì dùng id nhân viên, không thì dùng id của mình
  const effectiveUserId = viewAsId || user?.id;

  const visibleTabs = TABS.filter((t) => !t.adminOnly || isAdmin);
  // Tab đã nhớ mà người này không được xem (vd Data của admin) -> về Khách.
  const tabHienTai = visibleTabs.some(t => t.key === activeTab) ? activeTab : 'task';

  // Gắn role vào mọi POST quỹ căn (server chặn ghi bảng hàng công ty nếu không phải admin).
  useEffect(() => { setClientRole(role); }, [role]);

  useEffect(() => {
    const style = document.createElement('style');
    style.textContent = `
      .tc-main-tab { cursor: pointer; transition: all 0.2s; border: none; font-family: ${F}; }
      .tc-main-tab:hover { opacity: 0.85; }
      .tc-tabs-row, .cuon-ngang { scrollbar-width: none; }
      .cuon-ngang::-webkit-scrollbar { display: none; }
      @media (max-width: 767px) {
        /* Hàng nút / thẻ vuốt ngang: giữ nguyên cỡ từng nút, không bóp chữ xuống dòng. */
        .cuon-ngang > * { flex-shrink: 0; white-space: nowrap; }

        /* Hộp thêm/sửa căn & khách: toàn màn hình, một cột. */
        div:has(> .ct-modal-content), div:has(> .cb-modal-content), div:has(> .kt-modal-content) { padding: 0 !important; }
        .ct-modal-content, .cb-modal-content, .kt-modal-content {
          width: 100% !important; height: 100dvh; max-height: 100dvh !important; border-radius: 0 !important;
        }
        .ct-modal-content [style*="grid-template-columns: 1fr 1fr"],
        .cb-modal-content [style*="grid-template-columns: 1fr 1fr"],
        .kt-modal-content [style*="grid-template-columns: 1fr 1fr"] { grid-template-columns: 1fr !important; }
        /* iPhone tự phóng to trang khi chạm ô nhập chữ nhỏ hơn 16px. */
        .ct-modal-content input, .ct-modal-content select, .ct-modal-content textarea,
        .cb-modal-content input, .cb-modal-content select, .cb-modal-content textarea,
        .kt-modal-content input, .kt-modal-content select, .kt-modal-content textarea { font-size: 16px !important; }
      }
      .tc-tabs-row::-webkit-scrollbar { display: none; }
      @media (max-width: 767px) {
        .tc-tabs-row { gap: 4px !important; padding-top: 6px !important; }
        .tc-main-tab { padding: 9px 14px !important; font-size: 13px !important; white-space: nowrap; flex-shrink: 0; }
      }
    `;
    document.head.appendChild(style);
    return () => document.head.removeChild(style);
  }, []);

  return (
    <div style={s.root}>
      {/* Header */}
      <div style={s.header}>
        <div style={{ ...s.headerInner, ...(dt ? { padding:'8px 12px' } : {}) }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div>
              <div style={{ ...s.headerTitle, ...(dt ? { fontSize:16 } : {}) }}>Times City</div>
              {!dt && <div style={s.headerSub}>Quản lý bất động sản Times City</div>}
            </div>
          </div>
          <div style={{ display:'flex', gap:8, alignItems:'center' }}>
            {/* Role badge */}
            {user && (
              <span style={{
                fontSize:11, fontWeight:700, padding:'4px 10px', borderRadius:8,
                color: ROLE_COLOR[role], border:`1px solid ${ROLE_COLOR[role]}`,
                background:`${ROLE_COLOR[role]}22`,
              }}>{ROLE_LABEL[role]}</span>
            )}
            {/* Tên user */}
            {user && !dt && <span style={{ fontSize:12, color:'#8a9bb8' }}>{user.firstName || user.primaryEmailAddress?.emailAddress}</span>}
            {/* Admin Dashboard */}
            {isAdmin && (
              <button onClick={() => navigate('/admin-dashboard')} style={{ ...s.iconBtn, fontSize:16 }} title="Quản lý users">⚙️</button>
            )}
            <button onClick={() => signOut()} style={s.iconBtn} title="Đăng xuất">🚪</button>
          </div>
        </div>
      </div>

      {/* Có bản mới trên máy chủ: bấm để tải lại (không tự tải lại — đang nhập dở sẽ mất). */}
      {coBanMoi && (
        <div style={s.banMoi}>
          <span>🔄 Đã có bản cập nhật mới</span>
          <button onClick={() => window.location.reload()} style={s.nutBanMoi}>Cập nhật</button>
        </div>
      )}

      {/* Banner xem bảng hàng nhân viên */}
      {viewAsId && (
        <div style={{ background:'rgba(99,179,237,0.12)', borderBottom:'1px solid #63b3ed', padding:'10px 20px', display:'flex', alignItems:'center', justifyContent:'space-between' }}>
          <span style={{ fontSize:13, color:'#63b3ed', fontWeight:600 }}>
            👁 Đang xem bảng hàng của <strong>{decodeURIComponent(viewAsName || '')}</strong>
          </span>
          <button onClick={() => navigate('/')} style={{ background:'none', border:'1px solid #63b3ed', borderRadius:8, padding:'4px 14px', color:'#63b3ed', cursor:'pointer', fontSize:12, fontFamily:F, fontWeight:700 }}>
            ← Về bảng của tôi
          </button>
        </div>
      )}

      {/* Main Tabs */}
      <div style={s.tabsContainer}>
        <div className="tc-tabs-row" style={s.tabsRow}>
          {visibleTabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className="tc-main-tab"
              style={{ ...s.mainTab, ...(tabHienTai === tab.key ? s.mainTabActive : {}) }}
            >
              {dt ? tab.ngan : tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div style={{ ...s.content, ...(dt ? { padding:'10px 8px' } : {}) }}>
        <LuoiLoi key={tabHienTai}>
        <Suspense fallback={<div style={s.dangTaiTab}>Đang tải...</div>}>
        {tabHienTai === 'task'      && <KhachTimesContent cheDo="task"  overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'khach'     && <KhachTimesContent cheDo="khach" overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'thue'      && <QuyCanThueContent   overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'ban'       && <QuyCanBanContent    overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'dapthong'  && <QuyDapThongContent  overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'shophouse' && <QuyShophouseContent overrideUserId={effectiveUserId} overrideRole={role} isViewAs={!!viewAsId} />}
        {tabHienTai === 'data' && isAdmin && <DataCanContent />}
        </Suspense>
        </LuoiLoi>
      </div>
    </div>
  );
}

// ── Main Page Styles ──
const s = {
  root:          { fontFamily:F, background:'#0f1117', minHeight:'100vh', color:'#e2e8f0' },
  header:        { background:'#13151e', borderBottom:'1px solid #2d3240', position:'sticky', top:0, zIndex:100, boxShadow:'0 2px 12px rgba(0,0,0,0.4)' },
  headerInner:   { padding:'12px 16px', display:'flex', alignItems:'center', justifyContent:'space-between' },
  headerTitle:   { fontSize:18, fontWeight:800, color:C.primary, letterSpacing:-0.3 },
  headerSub:     { fontSize:11, color:'#8a9bb8', marginTop:1 },
  iconBtn:       { background:'rgba(255,255,255,0.07)', border:'1px solid #3a3f52', borderRadius:8, width:36, height:36, fontSize:16, cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center' },
  tabsContainer: { background:'#13151e', borderBottom:'1px solid #2d3240', padding:'0 12px' },
  tabsRow:       { display:'flex', gap:8, paddingTop:8, overflowX:'auto' },
  mainTab:       { padding:'12px 28px', borderRadius:'10px 10px 0 0', fontSize:15, fontWeight:700, background:'#1a1d27', color:'#8a9bb8', border:'1.5px solid #2d3240', borderBottom:'none', position:'relative', top:1 },
  mainTabActive: { background:C.gradient, color:'#fff', border:'1.5px solid transparent', borderBottom:'none', boxShadow:C.shadowGreen },
  content:       { padding:'16px 12px' },
  banMoi:        { background:'rgba(56,178,116,0.14)', borderBottom:`1px solid ${C.primary}`, padding:'8px 14px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, fontSize:13, fontWeight:700, color:C.primary },
  nutBanMoi:     { padding:'6px 14px', borderRadius:8, border:'none', background:C.gradient, color:'#fff', fontWeight:700, fontSize:13, fontFamily:F, cursor:'pointer' },
  loiTab:        { padding:'30px 16px', textAlign:'center', fontFamily:F, background:'#1a1d27', border:'1px solid #2d3240', borderRadius:12 },
  nutThuLai:     { padding:'8px 16px', borderRadius:10, border:`1.5px solid ${C.primary}`, background:C.primary, color:'#fff', fontWeight:700, fontSize:13, fontFamily:F, cursor:'pointer' },
  dangTaiTab:    { padding:'40px 0', textAlign:'center', color:'#8a9bb8', fontSize:13, fontFamily:F },
};
