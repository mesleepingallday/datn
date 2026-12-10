export const errors = {
  NETWORK: 'Không kết nối được máy chủ. Hãy kiểm tra mạng hoặc địa chỉ máy chủ trong Cài đặt.',
  BAD_RESPONSE: 'Máy chủ trả về dữ liệu không hợp lệ. Vui lòng thử lại sau.',
  STATION_NOT_FOUND: 'Không tìm thấy ga này.',
  TRAIN_NOT_FOUND: 'Không tìm thấy tàu này.',
  AMBIGUOUS_STATION: 'Tên ga chưa rõ ràng. Hãy chọn một ga trong danh sách.',
  fallback: 'Đã xảy ra lỗi. Vui lòng thử lại.',
} as const;
