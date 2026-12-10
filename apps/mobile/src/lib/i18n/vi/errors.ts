/** ErrorView: `<CODE>` says what happened (the danger line), `hint.<CODE>` what to do next. */
export const errors = {
  NETWORK: 'Không kết nối được máy chủ',
  BAD_RESPONSE: 'Máy chủ trả về dữ liệu không hợp lệ',
  STATION_NOT_FOUND: 'Không tìm thấy ga này',
  TRAIN_NOT_FOUND: 'Không tìm thấy tàu này',
  AMBIGUOUS_STATION: 'Tên ga chưa rõ ràng',
  fallback: 'Đã xảy ra lỗi',
  hint: {
    NETWORK: 'Hãy kiểm tra mạng hoặc địa chỉ máy chủ trong Cài đặt.',
    BAD_RESPONSE: 'Hãy thử lại sau ít phút.',
    STATION_NOT_FOUND: 'Hãy tìm lại ga theo tên.',
    TRAIN_NOT_FOUND: 'Hãy kiểm tra lại mã tàu, ví dụ SE1.',
    AMBIGUOUS_STATION: 'Hãy chọn một ga trong danh sách.',
    fallback: 'Hãy thử lại.',
  },
} as const;
