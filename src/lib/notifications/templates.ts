// Message texts for every template written to notification_outbox. Each template becomes an
// e-mail (subject and text) and a short SMS text.

export type Rendered = { subject: string; text: string; sms: string };
type Payload = Record<string, unknown>;

const money = (value: unknown) => `${new Intl.NumberFormat("vi-VN").format(Number(value) || 0)} ₫`;
const str = (value: unknown, fallback = "") => (typeof value === "string" || typeof value === "number" ? String(value) : fallback);
const when = (value: unknown) => {
  const date = new Date(str(value));
  if (Number.isNaN(date.getTime())) return str(value, "—");
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(date);
};
const day = (value: unknown) => {
  const text = str(value).slice(0, 10);
  const [year, month, date] = text.split("-");
  return year && month && date ? `${date}/${month}/${year}` : text || "—";
};

const INCIDENT_OUTCOME: Record<string, string> = {
  REPLACED: "đã bố trí xe thay thế",
  REFUNDED: "đã hoàn tiền",
  CLOSED: "đã đóng",
};

type Builder = (payload: Payload) => { subject: string; text: string; sms?: string };

const TEMPLATES: Record<string, Builder> = {
  booking_confirmed: (p) => ({
    subject: `SmartBook: xác nhận đặt chỗ ${str(p.code)}`,
    text: `Đặt chỗ ${str(p.code)} đã được xác nhận.\nNhận phòng ${day(p.checkIn)}, trả phòng ${day(p.checkOut)} (${str(p.nights, "0")} đêm).` +
      `${Number(p.rides) > 0 ? `\nCó ${str(p.rides)} chuyến xe đưa đón; thông tin tài xế sẽ gửi khi có.` : ""}\nTổng cộng ${money(p.total)}.`,
    sms: `SmartBook: dat cho ${str(p.code)} da xac nhan. Nhan phong ${day(p.checkIn)}.`,
  }),
  booking_cancelled: (p) => ({
    subject: `SmartBook: đã hủy đặt chỗ ${str(p.code)}`,
    text: `Đặt chỗ ${str(p.code)} đã được hủy.${Number(p.refundTotal) > 0 ? `\nSố tiền hoàn lại: ${money(p.refundTotal)}.` : "\nĐặt chỗ này không được hoàn tiền."}`,
  }),
  refund_issued: (p) => ({
    subject: `SmartBook: hoàn tiền cho ${str(p.code)}`,
    text: `Chúng tôi đã hoàn ${money(p.amount)} cho đặt chỗ ${str(p.code)}.\nLý do: ${str(p.reason, "—")}.`,
  }),
  driver_details: (p) => ({
    subject: `SmartBook: thông tin tài xế đón bạn (${str(p.code)})`,
    text: `Tài xế ${str(p.driverName)}, số điện thoại ${str(p.driverPhone)}, biển số ${str(p.plateNumber)}.\nGiờ đón: ${when(p.pickupTime)}.`,
    sms: `SmartBook: tai xe ${str(p.driverName)} ${str(p.driverPhone)}, bien so ${str(p.plateNumber)}, don luc ${when(p.pickupTime)}.`,
  }),
  pickup_reminder: (p) => ({
    subject: `SmartBook: nhắc lịch đón xe (${str(p.code)})`,
    text: `Xe đón bạn lúc ${when(p.pickupTime)}.${p.driverName ? `\nTài xế ${str(p.driverName)}, ${str(p.driverPhone)}, biển số ${str(p.plateNumber)}.` : ""}`,
    sms: `SmartBook: nhac lich don xe luc ${when(p.pickupTime)}${p.driverName ? `, tai xe ${str(p.driverName)} ${str(p.driverPhone)}` : ""}.`,
  }),
  driver_pickup_reminder: (p) => ({
    subject: `SmartBook: nhắc chuyến đón ${when(p.pickupTime)}`,
    text: `Bạn có chuyến đón khách lúc ${when(p.pickupTime)} (mã ${str(p.code)}).`,
    sms: `SmartBook: chuyen don khach luc ${when(p.pickupTime)}, ma ${str(p.code)}.`,
  }),
  checkin_reminder: (p) => ({
    subject: `SmartBook: sắp đến ngày nhận phòng (${str(p.code)})`,
    text: `Bạn nhận phòng vào ${day(p.checkIn)}. Mã đặt chỗ ${str(p.code)}; hãy mang theo giấy tờ tùy thân.`,
    sms: `SmartBook: nhan phong ${day(p.checkIn)}, ma ${str(p.code)}.`,
  }),
  payout_paid: (p) => ({
    subject: `SmartBook: đã chi trả kỳ ${str(p.cycle)}`,
    text: `Kỳ ${str(p.cycle)}: giá trị ${money(p.gross)}, hoa hồng ${money(p.commission)}, phạt ${money(p.penalty)}.\nThực nhận ${money(p.net)}, mã chuyển khoản ${str(p.transferRef)}.`,
  }),
  trip_requested: (p) => ({
    subject: "SmartBook: có chuyến xe mới cần nhận",
    text: `${p.replacement ? "Chuyến thay thế" : "Chuyến mới"} lúc ${when(p.pickupTime)} đang chờ bạn phân công xe và tài xế.`,
  }),
  trip_cancelled: () => ({ subject: "SmartBook: chuyến xe đã bị hủy", text: "Một chuyến xe của bạn đã bị hủy." }),
  partner_penalty: (p) => ({
    subject: "SmartBook: bị phạt do sự cố chuyến xe",
    text: `Sự cố ${str(p.type)} bị tính phạt ${money(p.penalty)}.${p.partnerAtLimit ? "\nĐối tác đã đạt giới hạn vi phạm và đang được xem xét." : ""}`,
  }),
  double_booking_warning: () => ({
    subject: "SmartBook: cảnh báo đặt trùng phòng",
    text: "Một khách đặt phòng đã không có phòng. Đây là lần đầu: SmartBook cảnh báo. Từ lần sau, chỗ nghỉ chịu chi phí xử lý.",
  }),
  double_booking_charge: (p) => ({
    subject: "SmartBook: đặt trùng phòng lần thứ " + str(p.occurrence),
    text: `Đây là lần đặt trùng thứ ${str(p.occurrence)}. Chi phí xử lý tính vào chỗ nghỉ và trừ vào kỳ chi trả.`,
  }),
  room_replacement_offer: (p) => ({
    subject: "SmartBook: đề xuất phòng thay thế",
    text: `Chúng tôi đề xuất ${str(p.roomName)} tại ${str(p.hotelName)}. Vui lòng đồng ý hoặc yêu cầu hoàn tiền trên trang đặt chỗ.`,
  }),
  room_moved: (p) => ({ subject: "SmartBook: đã chuyển phòng", text: `Bạn đã được chuyển sang ${str(p.roomName)}.` }),
  incident_resolved: (p) => ({
    subject: "SmartBook: sự cố đã được xử lý",
    text: `Sự cố của bạn ${INCIDENT_OUTCOME[str(p.outcome)] ?? "đã được xử lý"}.${Number(p.refund) > 0 ? `\nHoàn tiền ${money(p.refund)}.` : ""}${Number(p.compensation) > 0 ? `\nBồi thường ${money(p.compensation)}.` : ""}`,
  }),
  incident_closed: (p) => ({ subject: "SmartBook: sự cố đã đóng", text: `Sự cố đã đóng. ${str(p.reason)}`.trim() }),
  hold_released: (p) => ({
    subject: "SmartBook: giữ chỗ đã được giải phóng",
    text: `Giữ chỗ của bạn đã được giải phóng. ${str(p.reason)}`.trim(),
  }),
  waitlist_offer: (p) => ({
    subject: "SmartBook: có phòng cho khách chờ",
    text: `Có ${str(p.roomName)} trống ${day(p.checkIn)} – ${day(p.checkOut)} cho khách ${str(p.guestName)} (${str(p.guestPhone)}). Phòng được giữ ${str(p.holdMinutes, "15")} phút.`,
  }),
};

export function render(template: string, payload: Payload): Rendered {
  const build = TEMPLATES[template];
  if (!build) {
    const text = `Thông báo từ SmartBook (${template}).`;
    return { subject: "SmartBook: thông báo", text, sms: text };
  }
  const built = build(payload);
  return { subject: built.subject, text: built.text, sms: built.sms ?? built.subject };
}

export const KNOWN_TEMPLATES = Object.keys(TEMPLATES);
