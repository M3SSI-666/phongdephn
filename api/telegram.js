import crypto from 'crypto';

// Đẩy một căn sang nhóm Telegram, và quản lý danh sách nhóm.
//
// Gộp hai việc vào MỘT function qua ?sheet=nhom, cùng lý do với api/khachtimes.js:
// Vercel Hobby chỉ cho 12 Serverless Function, tách ra là tiêu một suất cho việc đọc
// ghi mấy dòng cấu hình.
//
// TELEGRAM_BOT_TOKEN chỉ nằm ở đây, KHÔNG bao giờ gửi xuống client: ai cầm token là
// nhắn được vào mọi nhóm bot đang ở trong. Chat ID thì không phải bí mật — không có
// token thì biết chat ID cũng không làm được gì.

// MỘT danh sách nhóm dùng chung cho mọi bảng quỹ căn, không chia theo bảng.
// Bản đầu có cột Bang để mỗi bảng một danh sách riêng, nhưng mô hình đó vỡ ngay:
// Quỹ Đập Thông vẽ bằng chính file QuyCanBan.jsx nên thừa hưởng luôn danh sách của
// Bán — 3 bảng mà chỉ có 2 danh sách. Mà tên nhóm ("B - 1PN") đã tự nói nó thuộc dòng
// nào rồi, nên bắt khai thêm "nhóm này của bảng nào" chỉ là một câu hỏi thừa.
// Sheet cũ có cột C thì cứ để đó, không ai đọc tới nữa.
const NHOM_SHEET   = 'Telegram_Nhom';
const NHOM_COLUMNS = 'A:B';
const NHOM_HEADERS = ['Ten_Nhom', 'Chat_Id'];

// Nhật ký tin đã đăng: nhớ message_id để sau này SỬA ĐÈ đúng tin cũ khi giá thay đổi.
// Chỉ bot mới sửa được tin của chính nó (người thật, kể cả admin, không sửa được), nhưng
// bù lại tin của chính bot thì không bị giới hạn thời gian — tin tháng trước vẫn sửa được.
// Khoá là cặp (Chat_Id, Ma_Can): đẩy lại cùng một căn vào cùng một nhóm thì đè message_id
// mới lên, không đẻ thêm dòng.
const LOG_SHEET   = 'Telegram_Log';
// Cột E (Tat_Ca_Id) thêm sau: mã MỌI tin của bài đăng (mặt bằng, ảnh, mã căn, thông tin),
// cách nhau dấu phẩy — để xoá căn ở bảng con xoá được trọn bài. Dòng cũ không có cột E
// thì chỉ còn mã tin thông tin ở cột C.
const LOG_COLUMNS = 'A:E';
const LOG_HEADERS = ['Chat_Id', 'Ma_Can', 'Message_Id', 'Ngay', 'Tat_Ca_Id'];

// Token bot để SHEET RIÊNG, không nhét chung một dòng vào Telegram_Nhom: GET danh sách
// nhóm trả cả sheet đó về cho trình duyệt, token nằm lẫn trong đó là lộ ngay.
const CH_SHEET   = 'Telegram_Cau_Hinh';
const CH_COLUMNS = 'A:B';
const CH_HEADERS = ['Khoa', 'Gia_Tri'];
const CH_TOKEN   = 'BOT_TOKEN';

// RAW chứ không USER_ENTERED: chat ID nhóm là số âm rất dài (-1001234567890), để
// Sheets tự đoán kiểu là nó biến thành số rồi làm tròn mất mấy chữ số cuối.
const WRITE_MODE = 'RAW';

// Telegram chỉ nhận tối đa 10 món trong một album.
const MEDIA_MOI_ALBUM = 10;

export default async function handler(req, res) {
  try {
    const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
    const SERVICE_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
    const rawKey = process.env.GOOGLE_PRIVATE_KEY || '';
    const PRIVATE_KEY = rawKey
      .replace(/^["']|["']$/g, '')
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '')
      .trim();

    if (!SHEET_ID || !SERVICE_EMAIL || !PRIVATE_KEY) {
      return res.status(500).json({ error: 'Google Sheets not configured' });
    }

    const sheet = req.query?.sheet || req.body?.sheet;
    const laNhom = sheet === 'nhom';
    const laCauHinh = sheet === 'cauhinh';
    const laQuet = sheet === 'quet';
    const laLog = sheet === 'log';

    if (req.method === 'GET') {
      if (laNhom)    return nhomGet(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laCauHinh) return cauHinhGet(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laQuet)    return quetNhom(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laLog)     return logGet(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      return res.status(400).json({ error: 'GET chỉ dùng cho ?sheet=nhom, cauhinh, quet hoặc log' });
    }
    if (req.method === 'POST') {
      if (laNhom)    return nhomPost(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laCauHinh) return cauHinhPost(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laLog && req.body?.action === 'xoa') return xoaTinCan(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      if (laLog)     return suaTin(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
      return guiCan(req, res, SHEET_ID, SERVICE_EMAIL, PRIVATE_KEY);
    }
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
    console.error(`[telegram] Exception: ${err.message}`);
    return res.status(500).json({ error: err.message });
  }
}

// ============ Gửi một căn sang nhóm ============

async function guiCan(req, res, sheetId, email, key) {
  // Token lưu trong app được ưu tiên, biến môi trường Vercel là phương án dự phòng.
  // Thứ tự này để sửa token không phải deploy lại; ai đã đặt sẵn biến trên Vercel thì
  // vẫn chạy nguyên như cũ, không cần làm gì thêm.
  const TOKEN = (await docToken(sheetId, email, key)) || process.env.TELEGRAM_BOT_TOKEN;
  if (!TOKEN) {
    return res.status(500).json({
      error: 'Chưa có token bot. Vào nút "Telegram" trên thanh công cụ để điền.',
    });
  }

  // maCan = chuỗi gửi đi (có trái tim). maCanLog = mã trần, dùng làm khoá nhật ký —
  // khoá phải là mã thuần, không thì đổi biểu tượng một cái là mất dấu hết tin cũ.
  const { chatId, maCan, maCanLog, message, images, layout, matBangVe } = req.body || {};
  if (!chatId)  return res.status(400).json({ error: 'Thiếu chatId' });
  if (!message) return res.status(400).json({ error: 'Thiếu nội dung tin' });

  const media = Array.isArray(images) ? images.filter(u => typeof u === 'string' && u) : [];

  // Nhóm thường bị Telegram NÂNG LÊN SIÊU NHÓM (admin bật lịch sử cho người mới, bật chủ
  // đề, quá 200 người…) thì đổi chat_id sang dạng -100…, và mọi lần gửi vào mã cũ bị từ
  // chối "Bad Request: group chat was upgraded to a supergroup chat". Telegram trả kèm
  // mã mới (migrate_to_chat_id): đổi sang mã đó, gửi lại, và ghi mã mới vào danh sách
  // nhóm — để nhóm tự khỏi, không bắt người dùng đi dò mã mới.
  let chat = String(chatId);
  const tatCaId = [];
  const guiVaoNhom = async (lam) => {
    let r = await lam(chat);
    if (!r.ok && r.maMoi && r.maMoi !== chat) {
      const cu = chat;
      chat = r.maMoi;
      console.warn(`[telegram] nhom ${cu} da nang len sieu nhom -> ${chat}`);
      try { await doiChatIdNhom(sheetId, email, key, cu, chat); }
      catch (e) { console.error(`[telegram] khong luu duoc ma nhom moi: ${e.message}`); }
      r = await lam(chat);
    }
    // Gom mã MỌI tin vừa lên nhóm (mặt bằng, từng ảnh của album, mã căn, thông tin) để
    // khi xoá căn ở bảng con xoá được trọn bài đăng, không sót mặt bằng hay ảnh.
    if (r.ok) {
      const kq = r.data?.result;
      for (const m of Array.isArray(kq) ? kq : [kq]) if (m?.message_id) tatCaId.push(String(m.message_id));
    }
    return r;
  };
  const api = (method, body) => guiVaoNhom(c => goiTelegram(TOKEN, method, { ...body, chat_id: c }));

  // Thứ tự: layout -> ảnh căn -> mã căn + SĐT -> thông tin.
  // Layout đi đầu vì nó cho thấy bố cục căn trước khi xem ảnh thật, và gửi RIÊNG một
  // tin chứ không nhét chung album: nằm trong lưới 10 ảnh thì nó bị thu bé bằng ảnh
  // phòng ngủ, mà đây là bản vẽ — nhỏ là không đọc được gì.
  const loi = [];
  if (layout) {
    const r = await api('sendPhoto', { chat_id: chatId, photo: layout });
    if (!r.ok) loi.push(`layout: ${r.detail}`);
  } else if (matBangVe) {
    // Mặt bằng khoanh đỏ do máy người gửi vẽ ra, không nằm ở URL nào để Telegram tự
    // đi tải, nên phải đẩy thẳng tệp lên.
    const r = await guiVaoNhom(c => guiAnhTuDuLieu(TOKEN, c, matBangVe));
    if (!r.ok) loi.push(`mặt bằng: ${r.detail}`);
  }

  const albums = chiaAlbum(media);
  for (let i = 0; i < albums.length; i++) {
    const lo = albums[i];
    // Album phải có 2–10 món, nên căn chỉ có đúng 1 ảnh thì gửi ảnh lẻ.
    // Máy chủ TỰ TẢI ảnh rồi đẩy tệp lên, không đưa URL cho Telegram tự đi tải: ảnh mới
    // tải lên Cloudinary chưa có bản thu nhỏ, lần mở đầu phải chờ dựng vài giây, Telegram
    // không đợi và trả "Bad Request" cho cả album — đúng cảnh quỹ thuê (ảnh mới hôm nay)
    // hỏng còn quỹ bán (ảnh cũ, bản thu nhỏ có sẵn) chạy. Tải hỏng thì rơi về gửi URL.
    let r = await guiVaoNhom(c => guiAlbumTep(TOKEN, c, lo));
    if (!r.ok && !r.maMoi) {
      r = lo.length === 1
        ? await api('sendPhoto', { chat_id: chatId, photo: lo[0] })
        : await api('sendMediaGroup', { chat_id: chatId, media: lo.map(url => ({
            type: laVideo(url) ? 'video' : 'photo', media: url })) });
    }
    // Ảnh hỏng thì VẪN gửi tiếp phần chữ: thiếu ảnh còn đỡ hơn là nhóm không nhận
    // được thông tin căn nào cả. Nhưng phải báo lại để người gửi biết mà đăng bù.
    if (!r.ok) loi.push(`ảnh ${i + 1}: ${r.detail}`);
  }

  if (maCan) {
    const r = await api('sendMessage', { chat_id: chatId, text: maCan });
    if (!r.ok) return res.status(502).json({ error: `Gửi mã căn thất bại: ${r.detail}` });
  }

  const r = await api('sendMessage', { chat_id: chatId, text: message });
  if (!r.ok) return res.status(502).json({ error: `Gửi thông tin thất bại: ${r.detail}` });

  // Nhớ message_id của TIN THÔNG TIN (tin chứa giá) — đây là tin sẽ phải sửa khi giá đổi.
  // Ghi nhật ký hỏng thì KHÔNG báo lỗi: tin đã lên nhóm rồi, bắt người dùng gửi lại chỉ
  // tạo ra tin trùng. Chỉ mất khả năng sửa đè sau này, và log server nói rõ vì sao.
  const messageId = r.data?.result?.message_id;
  if (messageId && maCanLog) {
    try {
      await ghiLog(sheetId, email, key, chat, maCanLog, String(messageId), tatCaId);
    } catch (e) {
      console.error(`[telegram] ghi nhat ky that bai: ${e.message}`);
    }
  }

  return res.status(200).json({ ok: true, anhLoi: loi, chatMoi: chat !== String(chatId) ? chat : undefined });
}

// Chia ảnh thành các album ĐỀU NHAU, mỗi album tối đa 10.
//
// sendMediaGroup đòi 2–10 món. Cắt tuần tự 10 một (cách cũ) thì 11 ảnh ra 10 + 1, 21
// ảnh ra 10 + 10 + 1: album 1 ảnh bị Telegram trả "Bad Request" — 16 căn bán, 6 căn thuê
// rơi đúng vào đó. Chia đều thì 11 → 6 + 5, 21 → 7 + 7 + 7. Chỉ khi cả căn có đúng 1 ảnh
// mới còn album 1 món, chỗ gọi gửi nó bằng sendPhoto.
export function chiaAlbum(ds) {
  const n = (ds || []).length;
  if (!n) return [];
  const so = Math.ceil(n / MEDIA_MOI_ALBUM);
  const ra = [];
  let dau = 0;
  for (let i = 0; i < so; i++) {
    const co = Math.floor(n / so) + (i < n % so ? 1 : 0);
    ra.push(ds.slice(dau, dau + co));
    dau += co;
  }
  return ra;
}

// Mã nhóm mới Telegram trả kèm khi nhóm đã nâng lên siêu nhóm; không có thì null.
export function maNhomMoi(data) {
  const m = data && data.parameters && data.parameters.migrate_to_chat_id;
  return m == null ? null : String(m);
}

// Thay mã cũ bằng mã mới ở mọi dòng của danh sách nhóm mang mã cũ.
async function doiChatIdNhom(sheetId, email, key, cu, moi) {
  const token = await getAccessToken(email, key, true);
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) throw new Error(await r.text());
  const rows = (await r.json()).values || [];
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][1] || '').trim() === cu) await ghiDong(sheetId, token, i + 1, [rows[i][0], moi]);
  }
}

function laVideo(url) {
  return /\.(mp4|mov|webm|m4v|avi)(\?|$)/i.test(url) || /\/video\/upload\//.test(url);
}

// sendPhoto nhận ảnh theo hai đường: một URL để Telegram tự tải, hoặc chính tệp ảnh
// đẩy lên bằng multipart. Ảnh vẽ tại chỗ không có URL nên đi đường thứ hai.
async function guiAnhTuDuLieu(token, chatId, dataUrl) {
  const m = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { ok: false, detail: 'ảnh mặt bằng không đúng định dạng' };
  try {
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('photo', new Blob([Buffer.from(m[2], 'base64')], { type: m[1] }), 'mat-bang.jpg');
    const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: fd });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.ok === false) {
      const detail = data.description || `HTTP ${r.status}`;
      console.error(`[telegram] sendPhoto (tệp) lỗi: ${detail}`);
      return { ok: false, detail, maMoi: maNhomMoi(data) };
    }
    return { ok: true, data };
  } catch (e) {
    console.error(`[telegram] sendPhoto (tệp) không gọi được: ${e.message}`);
    return { ok: false, detail: e.message };
  }
}

// Tải các ảnh về máy chủ (song song) rồi gửi thành MỘT album bằng tệp đính kèm.
async function guiAlbumTep(token, chatId, urls) {
  try {
    const tep = await Promise.all(urls.map(async u => {
      const r = await fetch(u, { headers: { Accept: 'image/jpeg,image/*' } });
      if (!r.ok) throw new Error(`tải ảnh HTTP ${r.status}`);
      return { buf: Buffer.from(await r.arrayBuffer()), loai: r.headers.get('content-type') || 'image/jpeg' };
    }));
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    let method;
    if (tep.length === 1) {
      method = 'sendPhoto';
      fd.append('photo', new Blob([tep[0].buf], { type: tep[0].loai }), 'anh-1.jpg');
    } else {
      method = 'sendMediaGroup';
      fd.append('media', JSON.stringify(tep.map((_, i) => ({ type: 'photo', media: `attach://f${i}` }))));
      tep.forEach((t, i) => fd.append(`f${i}`, new Blob([t.buf], { type: t.loai }), `anh-${i + 1}.jpg`));
    }
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: fd });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.ok === false) {
      const detail = data.description || `HTTP ${r.status}`;
      console.error(`[telegram] ${method} (tệp) lỗi: ${detail}`);
      return { ok: false, detail, maMoi: maNhomMoi(data) };
    }
    return { ok: true, data };
  } catch (e) {
    console.error(`[telegram] album tệp không gửi được: ${e.message}`);
    return { ok: false, detail: e.message };
  }
}

async function goiTelegram(token, method, body) {
  try {
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || data.ok === false) {
      // description là câu Telegram giải thích vì sao từ chối ("chat not found",
      // "wrong file identifier"...). Giữ nguyên câu đó, đoán lại bằng lời mình chỉ
      // làm người đọc log mất manh mối.
      const detail = data.description || `HTTP ${r.status}`;
      console.error(`[telegram] ${method} lỗi: ${detail}`);
      return { ok: false, detail, maMoi: maNhomMoi(data) };
    }
    return { ok: true, data };
  } catch (e) {
    console.error(`[telegram] ${method} không gọi được: ${e.message}`);
    return { ok: false, detail: e.message };
  }
}

// ============ Danh sách nhóm (?sheet=nhom) ============

async function nhomGet(req, res, sheetId, email, key) {
  const token = await getAccessToken(email, key, true);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });

  if (!r.ok) {
    const errText = await r.text();
    // Lần chạy đầu chưa có sheet. Tự tạo rồi trả rỗng, để không ai phải vào Google
    // Sheet gõ tay tiêu đề cột trước khi dùng được tính năng.
    if (errText.includes('Unable to parse range')) {
      await taoNhomSheet(sheetId, token);
      return res.status(200).json([]);
    }
    return res.status(500).json({ error: 'sheets_read', detail: errText });
  }

  const rows = (await r.json()).values || [];
  const items = rows.slice(1)
    .filter(row => (row[0] || '').trim())
    .map(row => ({
      Ten_Nhom: (row[0] || '').trim(),
      Chat_Id:  (row[1] || '').trim(),
    }));
  return res.status(200).json(items);
}

async function nhomPost(req, res, sheetId, email, key) {
  const { action, Ten_Nhom, Chat_Id } = req.body || {};
  if (action === 'reorder') return nhomSapXep(req, res, sheetId, email, key);
  const ten = (Ten_Nhom || '').trim();
  if (!ten) return res.status(400).json({ error: 'Thiếu Ten_Nhom' });

  const token = await getAccessToken(email, key, true);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) {
    const errText = await r.text();
    if (errText.includes('Unable to parse range')) await taoNhomSheet(sheetId, token);
    else return res.status(500).json({ error: 'sheets_read', detail: errText });
  }
  const rows = r.ok ? ((await r.json()).values || []) : [];

  // Tìm theo TÊN nhóm, không theo số dòng client gửi lên: hai người cùng sửa thì số
  // dòng đã lệch, ghi theo số dòng là đè nhầm nhóm khác.
  const idx = rows.findIndex((row, i) => i > 0 && (row[0] || '').trim() === ten);

  if (action === 'delete') {
    if (idx === -1) return res.status(404).json({ error: 'Không tìm thấy nhóm' });
    await ghiDong(sheetId, token, idx + 1, ['', '']);
    return res.status(200).json({ ok: true });
  }

  const chatId = (Chat_Id || '').trim();
  if (!chatId) return res.status(400).json({ error: 'Thiếu Chat_Id' });

  if (idx !== -1) {
    await ghiDong(sheetId, token, idx + 1, [ten, chatId]);
    return res.status(200).json({ ok: true, updated: true });
  }

  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}:append?valueInputOption=${WRITE_MODE}&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [[ten, chatId]] }),
  });
  return res.status(200).json({ ok: true, added: true });
}

// Đổi THỨ TỰ nhóm (kéo thả trong hộp "Gửi sang Telegram"). Thứ tự hiển thị chính là
// thứ tự dòng trong sheet, nên ghi lại cả khối A2:B theo thứ tự mới — dùng chung cho
// cả công ty. Đổi dòng không hỏng gì khác: nhật ký tin đã đăng nối theo Chat_Id, không
// theo số dòng.
//
// `thuTu` là danh sách TÊN nhóm (khoá giống add/sửa/xoá — không tin số dòng client
// gửi lên). Nhóm có trong sheet mà không có trong `thuTu` (người khác vừa thêm trong
// lúc mình đang kéo) thì GIỮ, xếp xuống cuối — không bao giờ làm mất nhóm.
async function nhomSapXep(req, res, sheetId, email, key) {
  const thuTu = Array.isArray(req.body?.thuTu)
    ? req.body.thuTu.map(t => String(t || '').trim()).filter(Boolean) : [];
  if (!thuTu.length) return res.status(400).json({ error: 'Thiếu thứ tự nhóm' });

  const token = await getAccessToken(email, key, true);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) return res.status(500).json({ error: 'sheets_read', detail: await r.text() });
  const rows = ((await r.json()).values || []).slice(1);      // bỏ dòng tiêu đề

  const { moi, values } = xepNhomTheoThuTu(rows, thuTu);
  if (!values.length) return res.status(200).json({ ok: true });
  const w = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!A2:B${values.length + 1}?valueInputOption=${WRITE_MODE}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values }),
  });
  if (!w.ok) return res.status(500).json({ error: 'sheets_write', detail: await w.text() });
  return res.status(200).json({ ok: true, items: moi.map(([Ten_Nhom, Chat_Id]) => ({ Ten_Nhom, Chat_Id })) });
}

// Phần thuần của nhomSapXep (tách ra để kiểm thử không cần Google Sheets).
// `rows`: các dòng dữ liệu của sheet (KHÔNG có dòng tiêu đề), có thể lẫn dòng trống do
// xoá nhóm. Trả { moi: [[ten, chatId]…] theo thứ tự mới, values: khối ghi A2:B — bằng
// đúng số dòng cũ, phần dôi ra là dòng trống để không sót dòng thừa ở dưới }.
export function xepNhomTheoThuTu(rows, thuTu) {
  const conNhom = (rows || [])
    .map(row => [String(row?.[0] || '').trim(), String(row?.[1] || '').trim()])
    .filter(([ten]) => ten);
  const theoTen = new Map(conNhom.map(n => [n[0], n]));
  const moi = [];
  for (const ten of thuTu || []) {
    if (theoTen.has(ten)) { moi.push(theoTen.get(ten)); theoTen.delete(ten); }
  }
  for (const n of conNhom) if (theoTen.has(n[0])) moi.push(n);   // không có trong thuTu → giữ, xuống cuối
  const values = [...moi];
  while (values.length < (rows || []).length) values.push(['', '']);
  return { moi, values };
}

async function ghiDong(sheetId, token, rowNumber, values) {
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!A${rowNumber}:B${rowNumber}?valueInputOption=${WRITE_MODE}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [values] }),
  });
}

// Tự tạo sheet + dòng tiêu đề ở lần chạy đầu, để không ai phải vào Google Sheet gõ tay
// trước khi dùng được tính năng.
async function taoSheet(sheetId, token, ten, headers, oTieuDe) {
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}:batchUpdate`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requests: [{ addSheet: { properties: { title: ten } } }] }),
  });
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${ten}!${oTieuDe}?valueInputOption=${WRITE_MODE}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [headers] }),
  });
}

const taoNhomSheet = (sheetId, token) => taoSheet(sheetId, token, NHOM_SHEET, NHOM_HEADERS, 'A1:B1');

// ============ Nhật ký tin đã đăng (?sheet=log) ============

async function docLog(sheetId, token) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${LOG_SHEET}!${LOG_COLUMNS}`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) {
    const errText = await r.text();
    if (errText.includes('Unable to parse range')) {
      await taoSheet(sheetId, token, LOG_SHEET, LOG_HEADERS, 'A1:E1');
      return [];
    }
    throw new Error(errText);
  }
  return (await r.json()).values || [];
}

async function ghiLog(sheetId, email, key, chatId, maCan, messageId, tatCaId = []) {
  const token = await getAccessToken(email, key, true);
  const rows = await docLog(sheetId, token);
  const ma = maCan.toUpperCase().trim();
  const idx = rows.findIndex((row, i) =>
    i > 0 && (row[0] || '').trim() === chatId && (row[1] || '').trim().toUpperCase() === ma);
  // Gửi lại cùng căn vào cùng nhóm thì GỘP mã tin cũ vào: bài đăng cũ vẫn nằm trên nhóm,
  // xoá căn phải xoá cả nó.
  const cu = idx !== -1 ? [rows[idx][2], ...String(rows[idx][4] || '').split(',')] : [];
  const gop = [...new Set([...cu, ...tatCaId, messageId].map(x => String(x || '').trim()).filter(Boolean))];
  const dong = [chatId, ma, messageId, new Date().toISOString().slice(0, 10), gop.join(',')];
  if ((rows[0] || []).length < 5) {
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${LOG_SHEET}!E1?valueInputOption=${WRITE_MODE}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [['Tat_Ca_Id']] }),
    }).catch(() => {});
  }

  if (idx !== -1) {
    // Đẩy lại cùng căn vào cùng nhóm -> đè message_id mới. Tin cũ vẫn nằm trên nhóm,
    // nhưng từ giờ "cập nhật" sẽ sửa tin mới nhất, đúng cái người ta đang nhìn.
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${LOG_SHEET}!A${idx + 1}:E${idx + 1}?valueInputOption=${WRITE_MODE}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [dong] }),
    });
    return;
  }
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${LOG_SHEET}!${LOG_COLUMNS}:append?valueInputOption=${WRITE_MODE}&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [dong] }),
  });
}

// Xoá MỌI bài đăng của một căn trên mọi nhóm — gọi khi xoá căn ở BẢNG CON (xoá ở tab
// "Tất cả" thì không gọi). Bot chỉ xoá được tin của mình trong 48 giờ, trừ khi là admin
// có quyền xoá tin. Nhóm nào xoá được thì dọn luôn dòng nhật ký; nhóm hỏng thì giữ dòng
// để còn thử lại, và báo về cho người dùng.
async function xoaTinCan(req, res, sheetId, email, key) {
  const ma = String(req.body?.maCan || '').toUpperCase().trim();
  if (!ma) return res.status(400).json({ error: 'Thiếu maCan' });
  const TOKEN = (await docToken(sheetId, email, key)) || process.env.TELEGRAM_BOT_TOKEN;
  if (!TOKEN) return res.status(500).json({ error: 'Chưa có token bot' });

  const token = await getAccessToken(email, key, true);
  const rows = await docLog(sheetId, token);
  const ketQua = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (String(row[1] || '').trim().toUpperCase() !== ma) continue;
    const chatId = String(row[0] || '').trim();
    const ids = [...new Set([row[2], ...String(row[4] || '').split(',')]
      .map(x => parseInt(String(x || '').trim(), 10)).filter(Number.isFinite))];
    if (!chatId || !ids.length) continue;
    const r = await goiTelegram(TOKEN, 'deleteMessages', { chat_id: chatId, message_ids: ids.slice(0, 100) });
    ketQua.push({ Chat_Id: chatId, ok: r.ok, so: ids.length, cuChiCoTinChu: !row[4], detail: r.detail });
    if (r.ok) {
      await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${LOG_SHEET}!A${i + 1}:E${i + 1}?valueInputOption=${WRITE_MODE}`, {
        method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ values: [['', '', '', '', '']] }),
      });
    }
  }
  return res.status(200).json({ ok: true, ketQua });
}

// Các nhóm mà MỘT căn đã được đăng, kèm tên nhóm để hiển thị cho người dùng.
async function logGet(req, res, sheetId, email, key) {
  const ma = (req.query?.maCan || '').toString().toUpperCase().trim();
  if (!ma) return res.status(400).json({ error: 'Thiếu maCan' });

  const token = await getAccessToken(email, key, true);
  const [rows, nhomRows] = await Promise.all([
    docLog(sheetId, token),
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${NHOM_SHEET}!${NHOM_COLUMNS}`,
      { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.ok ? r.json() : { values: [] }).then(d => d.values || []).catch(() => []),
  ]);

  const tenTheoId = new Map(nhomRows.slice(1)
    .filter(r => (r[0] || '').trim())
    .map(r => [(r[1] || '').trim(), (r[0] || '').trim()]));

  const items = rows.slice(1)
    .filter(row => (row[1] || '').trim().toUpperCase() === ma && (row[2] || '').trim())
    .map(row => {
      const chatId = (row[0] || '').trim();
      return {
        Chat_Id:    chatId,
        // Nhóm đã bị xoá khỏi danh sách thì vẫn hiện, lấy chat id làm tên — tin vẫn
        // nằm trên Telegram và vẫn sửa được, giấu đi mới là sai.
        Ten_Nhom:   tenTheoId.get(chatId) || chatId,
        Message_Id: (row[2] || '').trim(),
        Ngay:       (row[3] || '').trim(),
      };
    });
  return res.status(200).json(items);
}

// Sửa đè tin đã đăng. Chỉ bot sửa được tin của chính nó — nhưng tin của chính bot thì
// KHÔNG bị hạn 48 giờ, nên tin đăng từ lâu vẫn sửa được.
async function suaTin(req, res, sheetId, email, key) {
  const TOKEN = (await docToken(sheetId, email, key)) || process.env.TELEGRAM_BOT_TOKEN;
  if (!TOKEN) return res.status(500).json({ error: 'Chưa có token bot.' });

  const { chatId, messageId, message } = req.body || {};
  if (!chatId || !messageId) return res.status(400).json({ error: 'Thiếu chatId/messageId' });
  if (!message) return res.status(400).json({ error: 'Thiếu nội dung tin' });

  const r = await goiTelegram(TOKEN, 'editMessageText', {
    chat_id: chatId, message_id: Number(messageId), text: message,
  });
  if (!r.ok) {
    // Telegram trả đúng câu này khi nội dung mới y hệt nội dung cũ. Không phải lỗi —
    // nói thẳng là chưa có gì đổi, đừng bắt người dùng đoán.
    if (/message is not modified/i.test(r.detail)) {
      return res.status(200).json({ ok: true, khongDoi: true });
    }
    if (/message to edit not found/i.test(r.detail)) {
      return res.status(404).json({ error: 'Tin đó không còn trên nhóm (đã bị xoá tay). Hãy đẩy lại căn này.' });
    }
    return res.status(502).json({ error: `Telegram từ chối: ${r.detail}` });
  }
  return res.status(200).json({ ok: true });
}

// ============ Quét nhóm (?sheet=quet) ============

// Dò các nhóm bot đang ở trong, để khỏi phải đi lấy chat ID bằng tay.
//
// Bot API KHÔNG có hàm liệt kê nhóm ("The Bot API does not provide a method to list all
// chats or groups a bot is a member of") — cách duy nhất là đọc getUpdates rồi nhặt chat
// ra từ các sự kiện. Kéo theo hai giới hạn phải nói rõ cho người dùng:
//   - Telegram chỉ giữ update trong 24 GIỜ, nên nhóm im lặng quá một ngày sẽ không hiện.
//   - getUpdates không chạy được khi bot đã cài webhook.
async function quetNhom(req, res, sheetId, email, key) {
  const TOKEN = (await docToken(sheetId, email, key)) || process.env.TELEGRAM_BOT_TOKEN;
  if (!TOKEN) return res.status(400).json({ error: 'Chưa có token bot — điền token trước đã.' });

  // KHÔNG truyền offset: có offset là báo Telegram "đã nhận xong", nó xoá update khỏi
  // hàng đợi. Quét là việc chỉ đọc, không được phép làm mất dữ liệu của lần quét sau.
  // timeout 0 = trả về ngay, hợp với serverless (không ngồi chờ long-poll).
  const r = await goiTelegram(TOKEN, 'getUpdates', { limit: 100, timeout: 0 });
  if (!r.ok) {
    if (/webhook/i.test(r.detail)) {
      return res.status(400).json({
        error: 'Bot đang cài webhook nên không quét được. Gỡ webhook rồi quét lại, hoặc nhập chat ID tay.',
      });
    }
    return res.status(502).json({ error: `Telegram từ chối: ${r.detail}` });
  }

  const thay = new Map();
  for (const up of r.data?.result || []) {
    // my_chat_member là sự kiện bot được thêm/gỡ khỏi nhóm — đúng thứ cần nhất.
    // Mấy cái còn lại để bắt cả nhóm chỉ có tin nhắn thường trong 24h qua.
    const chat = up.my_chat_member?.chat || up.message?.chat || up.channel_post?.chat
      || up.edited_message?.chat || up.chat_member?.chat;
    if (!chat) continue;
    // Bỏ chat 1-1 với người: đây là tính năng đẩy hàng vào nhóm, không phải nhắn riêng.
    if (!['group', 'supergroup', 'channel'].includes(chat.type)) continue;
    thay.set(String(chat.id), {
      Chat_Id:  String(chat.id),
      Ten_Nhom: (chat.title || '').trim() || String(chat.id),
      Loai:     chat.type,
    });
  }
  return res.status(200).json([...thay.values()]);
}

// ============ Cấu hình (?sheet=cauhinh) ============

// Đọc token để dùng nội bộ. KHÔNG có đường nào trả giá trị này ra client.
async function docToken(sheetId, email, key) {
  try {
    const token = await getAccessToken(email, key, true);
    const r = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${CH_SHEET}!${CH_COLUMNS}`,
      { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return '';          // chưa có sheet -> coi như chưa đặt token
    const rows = (await r.json()).values || [];
    const dong = rows.find((row, i) => i > 0 && (row[0] || '').trim() === CH_TOKEN);
    return (dong?.[1] || '').trim();
  } catch {
    // Đọc cấu hình hỏng thì coi như chưa đặt, để còn rơi xuống biến môi trường —
    // chứ không làm sập luôn đường gửi tin.
    return '';
  }
}

// Chỉ trả về CÓ hay KHÔNG và 4 ký tự cuối. Token đầy đủ không bao giờ rời khỏi server:
// ai cầm nó là nhắn được vào mọi nhóm bot đang ở trong, kể cả nhóm không liên quan.
async function cauHinhGet(req, res, sheetId, email, key) {
  const tokenSheet = await docToken(sheetId, email, key);
  const tokenEnv = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const dung = tokenSheet || tokenEnv;
  return res.status(200).json({
    coToken: !!dung,
    nguon: tokenSheet ? 'app' : (tokenEnv ? 'vercel' : ''),
    duoi: dung ? dung.slice(-4) : '',
  });
}

async function cauHinhPost(req, res, sheetId, email, key) {
  const { action } = req.body || {};
  const token = await getAccessToken(email, key, true);

  if (action === 'delete-token') {
    await ghiCauHinh(sheetId, token, '');
    return res.status(200).json({ ok: true });
  }

  const giaTri = (req.body?.token || '').trim();
  if (!giaTri) return res.status(400).json({ error: 'Thiếu token' });
  // Dạng chuẩn của BotFather: "<số bot>:<chuỗi chữ>". Chặn ở đây để người dùng biết
  // ngay là dán nhầm, thay vì phải gửi thử một căn rồi nhận lỗi khó hiểu từ Telegram.
  if (!/^\d{6,}:[A-Za-z0-9_-]{20,}$/.test(giaTri)) {
    return res.status(400).json({ error: 'Token không đúng dạng (phải là 1234567890:AAH...).' });
  }

  // Hỏi Telegram xem token có thật không trước khi lưu. Lưu token sai rồi để người
  // dùng phát hiện lúc đang cần gửi gấp là tệ nhất.
  const kt = await goiTelegram(giaTri, 'getMe', {});
  if (!kt.ok) return res.status(400).json({ error: `Telegram từ chối token: ${kt.detail}` });

  await ghiCauHinh(sheetId, token, giaTri);
  return res.status(200).json({ ok: true, botName: kt.data?.result?.username || '' });
}

async function ghiCauHinh(sheetId, token, giaTri) {
  const r = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${CH_SHEET}!${CH_COLUMNS}`,
    { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) {
    const errText = await r.text();
    if (errText.includes('Unable to parse range')) await taoSheet(sheetId, token, CH_SHEET, CH_HEADERS, 'A1:B1');
    else throw new Error(errText);
  }
  const rows = r.ok ? ((await r.json()).values || []) : [];
  const idx = rows.findIndex((row, i) => i > 0 && (row[0] || '').trim() === CH_TOKEN);

  if (idx !== -1) {
    await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${CH_SHEET}!A${idx + 1}:B${idx + 1}?valueInputOption=${WRITE_MODE}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [[CH_TOKEN, giaTri]] }),
    });
    return;
  }
  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${sheetId}/values/${CH_SHEET}!${CH_COLUMNS}:append?valueInputOption=${WRITE_MODE}&insertDataOption=INSERT_ROWS`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ values: [[CH_TOKEN, giaTri]] }),
  });
}

// ============ Google auth ============

function getAccessToken(email, privateKey, writable = false) {
  const header = Buffer.from(
    JSON.stringify({ alg: 'RS256', typ: 'JWT' })
  ).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const scope = writable
    ? 'https://www.googleapis.com/auth/spreadsheets'
    : 'https://www.googleapis.com/auth/spreadsheets.readonly';

  const claimSet = Buffer.from(
    JSON.stringify({
      iss: email,
      scope,
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  ).toString('base64url');

  const signInput = `${header}.${claimSet}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(signInput);
  const signature = signer.sign(privateKey, 'base64url');
  const jwt = `${signInput}.${signature}`;

  return fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${jwt}`,
  })
    .then((r) => r.json())
    .then((d) => d.access_token);
}
