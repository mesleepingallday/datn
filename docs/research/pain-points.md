# Phân tích điểm đau người dùng → tính năng (Tra cứu thông tin Đường sắt Việt Nam)

> Tài liệu phục vụ bảo vệ đồ án: mỗi tính năng của ứng dụng phải trả lời được câu hỏi "giải quyết vấn đề thật nào của người dùng?". Cách làm theo học phần ET3262 *Tư duy công nghệ và thiết kế kỹ thuật* (Design Thinking: Thấu cảm → Xác định → Ý tưởng → Mẫu thử → Kiểm tra).
>
> Ngày lập: 18/12/2026, cập nhật 25/12/2026. Trạng thái mã nguồn được đối chiếu: nhánh `main` (đến PR #22). Xem khi mất mạng, gửi chuyến và nhắc ra ga còn chờ thử trên điện thoại thật.
>
> Phạm vi: ứng dụng **chỉ để tra cứu**. Ứng dụng không bán vé, không giữ chỗ, không thu tiền; phần mua vé dừng ở nút mở dsvn.vn.
>
> Thuật ngữ miền theo `GLOSSARY.md`: Chuyến tàu (Run), Thời gian chậm (Delay), Lý trình (Km marker), Vị trí ước tính (Estimated position), Giờ dự kiến (Expected time), Sự cố (Incident), Giai đoạn xử lý (Incident stage), Chuyến đang theo dõi (Followed run), Thông báo (Notice), Liên kết đặt vé (Booking link), Trợ lý / Bol (Assistant).

## Mục lục

0. [Tóm tắt](#0-tóm-tắt)
1. [Phương pháp](#1-phương-pháp)
2. [Nhóm người dùng & proto-persona](#2-nhóm-người-dùng--proto-persona)
3. [Kịch bản bối cảnh & bản đồ hành trình](#3-kịch-bản-bối-cảnh--bản-đồ-hành-trình)
4. [Danh mục điểm đau](#4-danh-mục-điểm-đau)
5. [Insight → POV + HMW](#5-insight--pov--hmw)
6. [Ma trận truy vết điểm đau → tính năng](#6-ma-trận-truy-vết-điểm-đau--tính-năng)
7. [Khoảng trống → backlog MoSCoW](#7-khoảng-trống--backlog-moscow)
8. [Kịch bản demo theo điểm đau](#8-kịch-bản-demo-theo-điểm-đau)
9. [Kế hoạch kiểm định (Test)](#9-kế-hoạch-kiểm-định-test)
10. [Nguồn tham khảo](#10-nguồn-tham-khảo)

---

## 0. Tóm tắt

**Câu hỏi gốc.** Bài giảng ET3262 (tình huống RailWatch) đặt câu hỏi "Bao giờ thì tàu đến?" thay cho *hành khách ở ga*, rồi để ứng dụng dành cho hành khách ra ngoài phạm vi ("App riêng · ngoài phạm vi"). Đồ án này làm đúng phần còn thiếu đó: một ứng dụng tra cứu cho hành khách và người đón/tiễn.

**Kết quả.** 97 điểm đau, chia 10 nhóm (A–K), từ 12 nhóm người dùng và 9 giai đoạn hành trình.

| Độ phủ | Số điểm đau | Tỷ lệ |
|---|---|---|
| Đã giải quyết (toàn phần hoặc một phần) bởi `main` | <!--COV_MAIN-->48 | <!--PCT_MAIN-->49% |
| Thêm bởi các PR đang chờ gộp (hiện không có) | <!--COV_PR-->+0 | <!--PCT_PR-->+0% |
| Còn lại, nằm trong backlog "làm sớm" (mục 7) | <!--COV_BL-->42 | <!--PCT_BL-->43% |
| Ngoài phạm vi có lý do (W1–W6, mục 7.4) | <!--COV_OUT-->7 | <!--PCT_OUT-->7% |

**10 điểm đau hàng đầu** (Mức nghiêm trọng S = Tần suất × Tác động, nhân với số nhóm bị ảnh hưởng; xem mục 1.4):

<!--TOP10-->
| # | ID | Điểm đau | S | Số nhóm | Bằng chứng | Giải bởi |
|---|---|---|---|---|---|---|
| 1 | H01 | Chậm tàu không được báo trước | 9 | 9 | B | T17, L02, L03, L05 |
| 2 | B01 | Không có vị trí tàu theo thời gian thực công khai | 6 | 9 | A | T17, L01, L02, L06, L09 |
| 3 | F01 | Biển báo, thông báo chủ yếu tiếng Việt | 9 | 5 | A | N06 (backlog) |
| 4 | A03 | Ga dọc đường chỉ công bố giờ đi, không có giờ đến | 6 | 7 | A | T04, T06 |
| 5 | C01 | Quá nhiều kênh bán: dsvn.vn, VNeID | 6 | 7 | A | T10; N04, N05 |
| 6 | C02 | Trang web, fanpage giả mạo | 6 | 7 | A | T10; N04 |
| 7 | H02 | Thiên tai: năm 2025 phải dừng 121 đoàn tàu khách, chuyển tải 8.454 lượt hành khách, hoàn trả 39.000 vé | 6 | 7 | A | L04 |
| 8 | A04 | Thông tin rải rác, mâu thuẫn giữa dsvn.vn, giotaugiave, VNeID, đại lý, Facebook | 6 | 7 | B | T09; N04 |
| 9 | B02 | Tàu đêm: khi nào đến ga mình, có lỡ ga không? | 6 | 7 | B | L05; N01 |
| 10 | A01 | Bảng giờ tàu dài: hàng chục ga × nhiều mác tàu, khó dò trên điện thoại | 6 | 6 | A | T01, T04, T09 |
<!--/TOP10-->

**Insight chính.** Điểm đau lớn nhất không phải "thiếu dữ liệu" mà là **thiếu một nguồn đáng tin, nói rõ dữ liệu cũ hay mới, ước tính hay chính thức**. VNR chỉ công bố giờ đi ở ga dọc đường, không công bố vị trí hay thời gian chậm, và khi có sự cố thì tin đến qua báo chí. Vì vậy ứng dụng chọn ba nguyên tắc: (1) trả lời chỉ từ dữ liệu có nguồn (Bol chỉ dùng 7 công cụ, không đoán); (2) gắn nhãn mọi ước tính ("~", "Vị trí ước tính · cập nhật HH:MM"); (3) không bán vé mà dẫn về kênh chính thức. Ba khoảng trống lớn của bản 18/12 nay đã làm xong và chờ gộp: xem lại khi mất mạng, gửi chuyến cho người đón, nhắc ra ga trước 45 phút. Khoảng trống lớn nhất còn lại là **báo thức xuống ga** (N01) và **cẩm nang đi tàu, mua vé an toàn** (N04).

**Giới hạn cần nói rõ khi bảo vệ.** Chưa có dữ liệu sơ cấp (khảo sát, phỏng vấn). Các điểm đau mức C là giả thuyết; mục 9 là bộ công cụ để kiểm định chúng.

---

## 1. Phương pháp

### 1.1 Design Thinking và phạm vi tài liệu này

Theo Woolery, *Design Thinking Handbook* (tài liệu tham khảo duy nhất của trang học phần ET3262):

| Giai đoạn | Tài liệu này làm gì | Mục |
|---|---|---|
| Thấu cảm (Empathize) | Thấu cảm gián tiếp từ báo chí, văn bản, dữ liệu chính thức; proto-persona; kịch bản bối cảnh | 2, 3 |
| Xác định (Define) | Danh mục điểm đau có mức bằng chứng và mức nghiêm trọng; POV | 4, 5 |
| Ý tưởng (Ideate) | Câu hỏi HMW ("Làm thế nào để…"); backlog MoSCoW | 5, 7 |
| Mẫu thử (Prototype) | Ứng dụng đã có (`main`), ảnh ở `docs/slides/anh-man-hinh/`, video thao tác ở `docs/slides/video/`; truy vết tính năng → điểm đau | 6, 8 |
| Kiểm tra (Test) | **Chưa làm.** Chỉ có kế hoạch và bộ công cụ | 9 |

Lưu ý trung thực: ứng dụng được xây trước, phân tích này làm sau. Thứ tự đó tạo **rủi ro thiên kiến xác nhận** (confirmation bias), tức là có xu hướng tìm điểm đau khớp với tính năng đã có. Để giảm rủi ro: (a) danh mục được lập theo 9 khía cạnh của hành trình chứ không theo danh sách tính năng; (b) có hẳn nhóm K "điểm đau do chính ứng dụng gây ra"; (c) mọi điểm đau chưa được giải đều được liệt kê công khai trong backlog hoặc danh sách ngoài phạm vi (mục 7).

### 1.2 Bối cảnh sử dụng (ISO 9241-210:2019)

ISO 9241-210 yêu cầu hiểu bối cảnh sử dụng (context of use) trước khi vẽ màn hình. Với ứng dụng này, bối cảnh gồm:

- **Người dùng:** 12 nhóm (mục 2), từ sinh viên quen điện thoại đến người cao tuổi do con cái đặt vé.
- **Mục tiêu:** biết tàu nào, giờ nào, ga nào; biết tàu đang ở đâu, có chậm không; mua vé ở đâu cho an toàn.
- **Nhiệm vụ:** tra cứu, so sánh, chuyển sang kênh đặt vé, theo dõi chuyến, xử lý khi có sự cố.
- **Môi trường kỹ thuật:** Android tầm trung/cũ, mạng di động chập chờn (đèo Hải Vân, Đèo Cả, hầm), pin hạn chế trên chuyến >30 giờ; khách nước ngoài có thể không có SIM Việt Nam (Wasserman 2010: giới hạn màn hình, mạng, pin, ngữ cảnh di động).
- **Môi trường vật lý và xã hội:** sân ga ồn, ánh nắng; khoang nằm tối ban đêm; tay bận hành lý hoặc trẻ nhỏ; cao điểm Tết đông người.

### 1.3 Ánh xạ với chuẩn đầu ra ET3262

| CLO | Yêu cầu | Phần tương ứng |
|---|---|---|
| CLO1 | Xác định yêu cầu từ góc nhìn lấy người dùng làm trung tâm | Mục 2–5: nhóm người dùng, persona, hành trình, điểm đau, POV/HMW, user story ở mục 6–7 |
| CLO2 | Đánh giá các phương án | Mục 6 (giới hạn trung thực của từng tính năng), mục 7 (MoSCoW, công sức, phụ thuộc native, cờ ADR), các phương án bị loại trong ADR-0001…0005, 0007, 0009, 0010 |
| CLO3 | Kiểm chứng từ phản hồi của người dùng | Mục 9: khảo sát, phỏng vấn, kiểm thử khả dụng, SUS |
| CLO4 | Trình bày, làm việc có hệ thống | Tài liệu này, slide `docs/slides/diem-dau-nguoi-dung.pptx`, ma trận truy vết |

### 1.4 Mức bằng chứng và mức nghiêm trọng

**Mức bằng chứng:**

- **A**: dữ liệu chính thức, văn bản pháp quy, báo chí chính thống; hoặc quan sát trực tiếp dữ liệu chính thức khi xây ứng dụng (ví dụ: API giotaugiave chỉ có giờ đi).
- **B**: nguồn thứ cấp hoặc có thể thiên lệch: blog/đơn vị bán vé (Vexere), diễn đàn, cẩm nang du lịch (seat61), tình huống giả định trong bài giảng.
- **C**: giả thuyết của người làm đồ án, **cần kiểm định** (mục 9).

Bài báo cũ (trước 2024) vẫn được dùng nhưng ghi rõ năm, vì chỉ chứng minh vấn đề *đã từng* xảy ra.

**Mức nghiêm trọng:** S = T × I, trong đó Tần suất T (1 = hiếm, 2 = theo mùa hoặc thỉnh thoảng, 3 = hầu như mỗi chuyến) và Tác động I (1 = phiền, 2 = mất thời gian hoặc tiền ít, 3 = lỡ tàu, mất tiền, không đi được). S từ 1 đến 9. **Độ lan** là số nhóm người dùng bị ảnh hưởng (1–12). Xếp hạng ưu tiên dùng S × độ lan.

**Đặc tính chất lượng** theo ISO/IEC 25010:2023: Phù hợp chức năng (Functional suitability), Hiệu năng (Performance efficiency), Tương thích (Compatibility), Khả năng tương tác (Interaction capability, trước đây là Usability), Tin cậy (Reliability), Bảo mật (Security), Bảo trì (Maintainability), Linh hoạt (Flexibility), An toàn (Safety).

### 1.5 Giới hạn của phân tích

1. **Không có dữ liệu sơ cấp.** Không có khảo sát hay phỏng vấn; persona là proto-persona (Gothelf & Seiden, *Lean UX*): giả định có cấu trúc, cần kiểm định.
2. **Nguồn có tuổi hoặc có lợi ích.** Một số bài báo từ 2013–2019; số liệu về khách nước ngoài chủ yếu từ Vexere (một đơn vị bán vé, phân tích 485 bài đăng công khai, không phải khảo sát đại diện).
3. **Thiên kiến xác nhận** (mục 1.1).
4. **Một số trang không truy cập được khi kiểm tra (18/12/2026)**: trang VNR `vr.com.vn` về thanh toán quốc tế (404), một bài Lao Động về cước xe "chặt chém" (trang rỗng). Các khẳng định dựa vào chúng đã bị hạ mức hoặc bỏ.

---

## 2. Nhóm người dùng & proto-persona

### 2.1 Mười hai nhóm người dùng

| Mã | Nhóm | Loại | Đặc điểm chính |
|---|---|---|---|
| SV | Sinh viên (gồm thí sinh đi thi, tân sinh viên) | Chính | Nhạy cảm về giá, đi về quê dịp lễ/Tết, dùng điện thoại thành thạo, có ưu đãi theo đợt |
| NN | Khách nước ngoài (khách ba lô, khách lớn tuổi) | Chính | Không đọc được tiếng Việt, có thể không có SIM/thẻ Việt Nam, thích đi tàu để ngắm cảnh |
| DP | Người dân địa phương: (a) đi công tác, (b) gia đình có con nhỏ, (c) dân sống gần ga nhỏ | Chính | (a) cần đúng giờ, hóa đơn; (b) cần chỗ nằm, an toàn; (c) chỉ quan tâm vài tàu dừng ga mình |
| ĐĐ | Người đón/tiễn | Bổ sung | Không đi tàu nhưng cần giờ đến thật; chính là "hành khách ở ga" trong tình huống bài giảng |
| CT | Người cao tuổi | Bổ sung | Kỹ năng số thấp, chữ nhỏ khó đọc, thường nhờ con cháu đặt vé |
| KT | Người khuyết tật (vận động, thị giác, thính giác) | Bổ sung | Cần lối đi, hỗ trợ lên tàu, trình đọc màn hình, thông báo bằng chữ |
| LĐ | Lao động di cư về quê dịp Tết | Bổ sung | Đi cao điểm, dễ gặp vé giả/cò vé, mang nhiều hành lý |
| VK | Việt kiều | Bổ sung | Nói tiếng Việt nhưng dùng thẻ, số điện thoại, hộ chiếu nước ngoài |
| DL | Khách du lịch trải nghiệm (tàu du lịch, cung đường đẹp) | Bổ sung | Đi tàu vì trải nghiệm: Hải Vân, tàu di sản Huế–Đà Nẵng, tàu Hà Nội–Hải Phòng |
| BN | Bệnh nhân và người nhà lên tuyến trên | Bổ sung (mức C) | Đi khám ở Hà Nội/TP.HCM, sức khỏe yếu, người nhà theo dõi từ xa |
| HD | Hướng dẫn viên / đại lý tour | Thứ cấp | Đặt vé và điều phối cho đoàn, cần thông tin sự cố sớm |
| LT | Người lần đầu đi tàu | Lăng kính xuyên suốt | Không biết thuật ngữ, quy trình, lên toa nào; áp dụng cho mọi nhóm trên |

### 2.2 Proto-persona

> Proto-persona là giả định có cấu trúc, chưa được kiểm định. Trích dẫn là lời nói giả định để truyền đạt nhu cầu, không phải phỏng vấn thật.

**Minh — SV, 21 tuổi, sinh viên HUST, quê Huế**
- **Mục tiêu:** về Huế dịp Tết với giá rẻ nhất, không phải nghỉ học thêm buổi nào.
- **Bối cảnh sử dụng:** Android tầm trung, 4G; tra cứu buổi tối trong ký túc xá; tiếng Việt.
- **Hành vi:** hỏi bạn bè, xem Facebook, so giá xe khách; mua vé phút chót.
- **Trích dẫn:** "Tối thứ Sáu có tàu nào đi Huế không? Em lười dò cái bảng giờ dài dằng dặc."
- **Điểm đau hàng đầu:** A01, A07, C06, C02, A02.

**Emma — NN, 27 tuổi, khách ba lô người Anh**
- **Mục tiêu:** đi Hà Nội → Đà Nẵng → Hội An → Sài Gòn bằng tàu, ngắm đèo Hải Vân.
- **Bối cảnh sử dụng:** iPhone/Android, eSIM du lịch hoặc chỉ Wi-Fi; tiếng Anh; nhiều lúc tra trên tàu đêm.
- **Hành vi:** đọc seat61, hỏi trên Reddit; thẻ Visa nước ngoài.
- **Trích dẫn:** "Is 'Danang' the same as 'Đà Nẵng'? And which station do I get off for Hoi An?"
- **Điểm đau hàng đầu:** F01, C03, B05, F03, B02.

**Chị Lan — DP(a), 38 tuổi, nhân viên kinh doanh, công tác Hà Nội–Vinh**
- **Mục tiêu:** đến Vinh đúng giờ họp, về trong ngày hoặc đi tàu đêm.
- **Bối cảnh sử dụng:** điện thoại công ty, thời gian gấp, thường tra khi đang ở văn phòng.
- **Hành vi:** so sánh tàu, xe, máy bay; cần hóa đơn VAT.
- **Trích dẫn:** "Tôi chỉ cần biết tàu có chậm không để còn báo khách."
- **Điểm đau hàng đầu:** H01, E01, E03, C13, H05.

**Anh Hùng — ĐĐ, 45 tuổi, đón mẹ ở ga Sài Gòn**
- **Mục tiêu:** ra ga đúng lúc tàu đến, không phải chờ hàng giờ.
- **Bối cảnh sử dụng:** chạy xe máy, xem nhanh trên điện thoại khi dừng đèn đỏ; mẹ không dùng điện thoại thông minh.
- **Hành vi:** gọi điện cho mẹ hỏi "tới đâu rồi", gọi tổng đài.
- **Trích dẫn:** "Mẹ tôi chỉ nói 'tàu đang chạy', đâu biết tới ga nào."
- **Điểm đau hàng đầu:** H04, B01, H01, I08, H10.

**Bà Hoa — CT, 68 tuổi, ra Hà Nội khám bệnh; con gái đặt vé hộ**
- **Mục tiêu:** đi an toàn, có người đón ở ga, không bị lừa.
- **Bối cảnh sử dụng:** điện thoại phổ thông hoặc smartphone cỡ chữ lớn; con gái theo dõi từ xa.
- **Hành vi:** ra ga sớm vài tiếng; hỏi nhân viên; mang giấy tờ khám bệnh.
- **Trích dẫn:** "Chữ bé quá bà không đọc được. Con bà bảo cứ đi đi, nó theo dõi cho."
- **Điểm đau hàng đầu:** G02, G03, I08, C04, I05.

**Anh Tuấn — LĐ, 32 tuổi, công nhân ở Bình Dương, về Nghệ An ăn Tết**
- **Mục tiêu:** mua được vé Tết, không bị lừa, mang đủ hành lý.
- **Bối cảnh sử dụng:** Android cũ, dung lượng ít; xem Facebook/Zalo nhiều.
- **Hành vi:** tin "vé giá rẻ" trên nhóm Facebook; chuyển khoản đặt cọc.
- **Trích dẫn:** "Thấy trên nhóm có người bán vé Tết rẻ, chuyển cọc rồi mà không thấy vé đâu."
- **Điểm đau hàng đầu:** C02, C07, I09, H09, I06.

---

## 3. Kịch bản bối cảnh & bản đồ hành trình

### 3.1 Kịch bản bối cảnh

| # | Kịch bản | Persona | Điểm đau nổi bật |
|---|---|---|---|
| K1 | **Cao điểm Tết.** 22 tháng Chạp, Tuấn tìm vé về Vinh; vé trên dsvn.vn "không có kết quả" vì chưa mở bán, nhóm Facebook rao vé giá rẻ | Tuấn | C02, C07, C12, I09 |
| K2 | **Mùa bão.** Tháng 11, bão làm sập nền đường; tàu dừng, hành khách được chuyển tải bằng ô tô; người nhà không biết đón ở đâu | Hùng, Hoa | H02, H03, H07, F04 |
| K3 | **Lên tàu giữa đường lúc 2 giờ sáng.** Lan lên tàu ở Vinh lúc 02:00; tàu xuất phát Hà Nội từ hôm trước; vé ghi ngày nào? | Lan | A02, B09, H09 |
| K4 | **Khách ba lô không SIM.** Emma ra khỏi Wi-Fi khách sạn, trên tàu không có mạng; muốn biết sắp đến Đà Nẵng chưa | Emma | B06, G06, B02, F01 |
| K5 | **Bệnh nhân cao tuổi được gia đình theo dõi.** Bà Hoa đi một mình, con gái ở TP.HCM muốn biết tàu đến Hà Nội lúc nào để nhờ người đón | Hoa | I08, H04, I05, G02 |
| K6 | **Người đón ở ga.** Anh Hùng ra ga Sài Gòn theo giờ trên vé; tàu chậm 2 tiếng, không ai báo | Hùng | H04, H01, B01 |
| K7 | **Tàu đêm, sợ lỡ ga.** Emma đi tàu đêm Hà Nội–Huế, sợ ngủ quên qua ga Huế | Emma | B02, I03, G08 |
| K8 | **Đổi vé phút chót.** Lan phải đổi chuyến vì cuộc họp dời; vé mua tiền mặt ở ga | Lan | C09, C01 |
| K9 | **Tân sinh viên nhập học.** Minh muốn biết có được giảm giá không, cần giấy tờ gì, mua ở đâu | Minh | C06, C01 |
| K10 | **Khách du lịch muốn đi cung đường đẹp.** Khách muốn qua đèo Hải Vân ban ngày nhưng chỉ tìm thấy tàu đêm | Emma, DL | D02, D03, E01 |
| K11 | **Ra ga, bị "chặt chém".** Tàu đêm đến ga lúc 4 giờ sáng, taxi đòi giá gấp nhiều lần | Hoa, Emma | I01, B05, F08 |

### 3.2 Bản đồ hành trình

Chín giai đoạn: **S1** Khám phá → **S2** Tra cứu/lập kế hoạch → **S3** So sánh → **S4** Đặt & thanh toán → **S5** Trước chuyến đi → **S6** Tại ga → **S7** Trên tàu → **S8** Đến nơi & chặng cuối; và giai đoạn xuyên suốt **S9** Sự cố & sau chuyến.

| Nhóm | S1 | S2 | S3 | S4 | S5 | S6 | S7 | S8 | S9 |
|---|---|---|---|---|---|---|---|---|---|
| SV | D01 | A01, A07, A02 | E01, E02 | C06, C02, C07 | H09 | B04 | B02 | B05 | H02 |
| NN | D01, D03 | F03, F05, A08 | E03 | C03, C04, C11 | F06 | F01, B04, F08 | B02, B06 | B05, I01 | F04, H06 |
| DP | A11 | A01, A03 | E01, E03 | C13, C10 | H09 | A10 | B02, G08 | H05 | H01, H05 |
| ĐĐ | — | A03 | — | — | — | H04 | B01 | B05, I01 | H04, H10 |
| CT | — | G02 | — | C10, C06 | I08 | G03, A10 | I05 | I01 | I08 |
| LĐ | — | A06 | — | C02, C07, I09 | H09 | I09 | I06 | — | H02 |
| **Cảm xúc** | 🙂 tò mò | 😕 rối | 😐 cân nhắc | 😟 lo (lừa, hết vé) | 😐 chờ | 😟 lo (lối vào, toa) | 😟 lo (lỡ ga, mất sóng) | 😤 mệt (chặng cuối, taxi) | 😡 bức xúc (sự cố) |

**Đường cảm xúc:** đi xuống ở S4 (sợ lừa, sợ hết vé), lên nhẹ ở S5, xuống lại ở S6–S7 (không biết vị trí tàu, sợ lỡ ga) và chạm đáy ở S9 khi có sự cố mà không ai báo. Hai "đáy" S4 và S6–S9 là nơi ứng dụng tập trung: S4 bằng dẫn về kênh chính thức (T10, N04), S6–S9 bằng trạng thái trực tiếp, nhắc ra ga, xem khi mất mạng, gửi chuyến (L01–L08, T18, T19) và mục backlog N01. S4 (đặt và thanh toán) diễn ra **ngoài ứng dụng**.

---

## 4. Danh mục điểm đau

**Chú thích cột:** Nhóm theo mục 2.1; Giai đoạn S1–S9 theo mục 3.2; Bằng chứng = mức (A/B/C) + mã nguồn ở mục 10; T = tần suất, I = tác động, S = T × I; ISO = đặc tính ISO/IEC 25010:2023.

### A. Thông tin chính xác, cập nhật

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| A01 | Bảng giờ tàu dài: hàng chục ga × nhiều mác tàu, khó dò trên điện thoại | SV, NN, DP, CT, LĐ, LT | S2 | A — R24 (quan sát API giotaugiave) | 3 | 2 | 6 | Khả năng tương tác |
| A02 | Tàu chạy >30 giờ qua nửa đêm 1–2 lần; nhầm ngày tàu chạy từ ga đầu với ngày mình lên tàu | SV, NN, DP, VK, DL, LT | S2, S5 | A — R25 (ADR-0001), R24 | 2 | 3 | 6 | Phù hợp chức năng |
| A03 | Ga dọc đường chỉ công bố giờ đi, không có giờ đến | SV, NN, DP, ĐĐ, CT, BN, LT | S2, S8 | A — R24 (SOURCES.md: `gioDi` là giờ đi; cả 229/229 điểm dừng dọc đường của 10 tàu SE trong `trains.json` chỉ có giờ đi) | 3 | 2 | 6 | Phù hợp chức năng |
| A04 | Thông tin rải rác, mâu thuẫn giữa dsvn.vn, giotaugiave, VNeID, đại lý, Facebook (ví dụ quan sát được: giờ tàu du lịch Huế–Đà Nẵng ghi khác nhau giữa các trang) | SV, NN, DP, LĐ, VK, DL, HD | S2 | B — quan sát khi lập kế hoạch; R16, R13 | 3 | 2 | 6 | Phù hợp chức năng |
| A05 | Nguồn chính thức không ghi ngày hiệu lực của bảng giờ | DP, HD, DL | S2 | A — R24 (SOURCES.md: "The site states no effective date") | 2 | 2 | 4 | Tin cậy |
| A06 | Thay đổi lịch (tàu tăng cường Tết, bảo trì, tàu theo mùa) chỉ xuất hiện dưới dạng bài báo | SV, LĐ, DP, HD | S2, S5 | B — R8, R1 | 2 | 2 | 4 | Phù hợp chức năng |
| A07 | Không hỏi được bằng ngôn ngữ tự nhiên ("Tối thứ Sáu có tàu nào đi Huế?") | SV, CT, NN, LT | S2 | C | 3 | 1 | 3 | Khả năng tương tác |
| A08 | Tên ga không thống nhất: Sài Gòn / TP.HCM; ga Hà Nội có hai phía (Lê Duẩn và Trần Quý Cáp) | NN, VK, LT, ĐĐ | S2, S6 | B — R13 (seat61: ga "A" Lê Duẩn, ga "B" Trần Quý Cáp) | 2 | 2 | 4 | Khả năng tương tác |
| A09 | Dữ liệu cũ được hiển thị như thể là mới | ĐĐ, DP, SV, NN, HD | S7, S9 | B — R33 (bài giảng: yêu cầu phi chức năng "không bao giờ hiển thị dữ liệu cũ như dữ liệu mới") | 2 | 3 | 6 | Tin cậy |
| A10 | Không có thông tin tiện ích ở ga và trên tàu (gửi đồ, toa ăn, ổ cắm, nhà vệ sinh) | NN, CT, KT, DP, DL | S5, S6 | C | 2 | 2 | 4 | Phù hợp chức năng |
| A11 | Ga nhỏ: những tàu nào dừng ở đây? | DP | S1, S2 | C | 2 | 2 | 4 | Phù hợp chức năng |
| A12 | Lo AI "bịa" giờ tàu | SV, DP, CT | S2 | C | 2 | 3 | 6 | Tin cậy |

### B. Theo dõi & định hướng

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| B01 | Không có vị trí tàu theo thời gian thực công khai | ĐĐ, DP, SV, NN, CT, BN, HD, LĐ, DL | S7, S9 | A — R26 (ADR-0003: VNR không công bố vị trí, thời gian chậm, sự cố) | 3 | 2 | 6 | Phù hợp chức năng |
| B02 | Tàu đêm: khi nào đến ga mình, có lỡ ga không? | SV, NN, DP, CT, LĐ, VK, LT | S7 | B — R13 (cẩm nang tàu đêm) | 2 | 3 | 6 | Phù hợp chức năng |
| B03 | Khách lạ không hình dung được địa lý tuyến | NN, DL, LT | S1, S2 | C | 2 | 1 | 2 | Khả năng tương tác |
| B04 | Vào ga phía nào, cửa nào, sân ga nào, toa nào; biển chủ yếu tiếng Việt | NN, CT, KT, LT | S6 | B — R13 (ga Hà Nội A/B: quầy của từng hãng toa riêng ở mỗi phía), R12 | 2 | 2 | 4 | Khả năng tương tác |
| B05 | Ga xa điểm đến: Đà Nẵng → Hội An 30 km (30–45 phút), Lào Cai → Sa Pa, Diêu Trì → Quy Nhơn | NN, DL, SV | S8 | B — R13 | 3 | 2 | 6 | Phù hợp chức năng |
| B06 | Mất sóng trong hầm, trên đèo (Hải Vân, Đèo Cả) | NN, SV, DP, ĐĐ | S7 | A — R35 (Wasserman: mạng di động không ổn định); C cho trải nghiệm hành khách | 3 | 2 | 6 | Tin cậy |
| B07 | Hết pin trên chuyến >30 giờ | NN, SV, LĐ | S7 | C | 2 | 2 | 4 | Hiệu năng |
| B08 | Ga nào gần tôi nhất? | NN, DL, DP | S1, S2 | C | 1 | 2 | 2 | Phù hợp chức năng |
| B09 | Lên tàu giữa đường: "ngày" của tàu khác ngày mình lên tàu | DP, SV, LĐ | S2, S5 | A — R25 (ADR-0001) | 2 | 3 | 6 | Phù hợp chức năng |
| B10 | Nối chuyến, tuyến nhánh (Sa Pa, Hải Phòng, Phan Thiết) không lập kế hoạch được trọn hành trình | NN, DL | S2 | C | 1 | 2 | 2 | Phù hợp chức năng |

### C. Hiểu cách đặt/mua vé

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| C01 | Quá nhiều kênh bán: dsvn.vn, VNeID (từ 9/11/2026), ứng dụng "Vé tàu", ví điện tử, đại lý, quầy ga | SV, NN, DP, CT, LĐ, VK, LT | S4 | A — R16, R8 | 3 | 2 | 6 | Khả năng tương tác |
| C02 | Trang web, fanpage giả mạo; vé giả; lừa đặt cọc dịp Tết; trang nhái thu thêm 8–10% hoặc "gấp nhiều lần giá ga"; cò vé ở ga | SV, NN, LĐ, CT, VK, LT, DP | S4 | A — R7 (CA TP.HCM, 1/2026), R9 (12/2026), R8 (+8–10%), R22 (cò vé ga Sài Gòn, 2019); B — R10 (Vexere: "several times the official station price", 47 người gặp cò/tài xế giả) | 2 | 3 | 6 | Bảo mật |
| C03 | Thanh toán bằng thẻ nước ngoài thất bại | NN, VK | S4 | B — R10 (Vexere: "one of the most practical difficulties"); VNeID có nhận thẻ quốc tế (R16) | 2 | 3 | 6 | Tương thích |
| C04 | Thông tin trên vé phải trùng giấy tờ tùy thân; sai thì vé không hợp lệ, phải mua vé bổ sung hoặc bị từ chối chuyên chở | NN, VK, CT, LT | S4, S6 | A — R19 (TT 09/2018: Đ4.2.c, Đ32; còn hiệu lực theo VCCI); B — R11 | 1 | 3 | 3 | Phù hợp chức năng |
| C05 | Thuật ngữ loại chỗ: ngồi mềm, khoang 4/6, tầng 1/2/3 | NN, LT, SV | S3, S4 | B — R13, R10 (chọn giường nằm là vấn đề được nêu nhiều nhất, ~180 khách) | 3 | 1 | 3 | Khả năng tương tác |
| C06 | Ưu đãi không rõ: tân sinh viên 10% theo đợt (12/8–hết 10/2026, cả 1 người thân, phải mua tại ga và xuất trình giấy báo nhập học); người cao tuổi, khuyết tật theo luật riêng (nguồn thứ cấp ghi tỷ lệ khác nhau); chỉ hưởng một mức giảm cao nhất; phải xuất trình giấy tờ | SV, CT, KT, LT | S4 | A — R20, R21 (NĐ 16/2026: Đ40, Đ41.2) | 2 | 2 | 4 | Phù hợp chức năng |
| C07 | Thời điểm mở bán (vé Tết mở sớm, bán trước nhiều ngày) không rõ | LĐ, SV | S4 | C | 2 | 2 | 4 | Phù hợp chức năng |
| C08 | VNeID: cần tài khoản mức 2, phải thanh toán trong 10 phút, tối đa 10 vé/giao dịch | CT, LĐ, LT | S4 | A — R16 | 2 | 2 | 4 | Khả năng tương tác |
| C09 | Quy định đổi/trả: đổi trực tuyến từ 15/5/2026 (20.000đ/vé/lần, trước giờ tàu chạy ≥24 giờ, đổi 1 lần); vé mua tiền mặt ở quầy phải ra ga; trả vé sau khi đã đổi mất 30% | DP, SV, LĐ | S4, S9 | A — R17, R18 | 2 | 2 | 4 | Phù hợp chức năng |
| C10 | Đặt vé cho cha mẹ, người thân | CT, BN, SV | S4 | C | 2 | 2 | 4 | Khả năng tương tác |
| C11 | Toa tư nhân, toa du lịch bán qua kênh riêng (hãng toa, đại lý) | NN, DL | S4 | B — R13 | 2 | 1 | 2 | Tương thích |
| C12 | Tìm không ra vé thì tưởng là hết vé, trong khi vé chưa mở bán | NN, LĐ, SV | S4 | B — R10 (33 khách hiểu kết quả rỗng là hết vé) | 2 | 2 | 4 | Khả năng tương tác |
| C13 | Người đi công tác cần hóa đơn VAT | DP | S4 | C | 2 | 1 | 2 | Phù hợp chức năng |

### D. Khám phá điểm đến & dịch vụ

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| D01 | Điểm du lịch nào đi được bằng tàu, xuống ga nào? | NN, DL, SV | S1 | B — R13 | 2 | 2 | 4 | Phù hợp chức năng |
| D02 | Cung đường đẹp (Hải Vân, ven biển) không được gợi ý, nên đi qua vào ban đêm | NN, DL | S1, S3 | C | 2 | 1 | 2 | Phù hợp chức năng |
| D03 | Tàu du lịch khó tìm, lịch không thống nhất: tàu di sản Huế–Đà Nẵng; "Hoa Phượng Đỏ" Hà Nội–Hải Phòng (20 toa mới, >2 giờ, 320–350 nghìn đồng, bài giới thiệu chỉ ghi "dự kiến") | DL, NN, DP | S1 | A — R15 (Nhân Dân 5/2025); B — quan sát lịch khác nhau | 2 | 1 | 2 | Phù hợp chức năng |
| D04 | Dịch vụ quanh ga: gửi hành lý, ăn uống, điểm đón xe công nghệ | NN, CT, DL | S6, S8 | C | 2 | 2 | 4 | Phù hợp chức năng |
| D05 | Dịch vụ trên tàu (ăn uống, nước nóng, ổ cắm) | NN, CT, DP | S7 | C | 2 | 1 | 2 | Phù hợp chức năng |
| D06 | Hành trình nhiều chặng: phải tự ghép giờ tàu bằng tay | NN, DL | S2 | C | 1 | 2 | 2 | Phù hợp chức năng |

### E. So sánh

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| E01 | Khó so sánh các tàu theo thời gian chạy, giờ đi/đến, có qua đêm không | SV, DP, NN | S3 | C | 3 | 1 | 3 | Khả năng tương tác |
| E02 | Giá thay đổi theo tàu, hạng, tầng, ngày, khuyến mãi; chỉ thấy khi vào luồng đặt vé | SV, DP, LĐ | S3 | C | 3 | 2 | 6 | Phù hợp chức năng |
| E03 | So sánh tàu, xe khách, máy bay từ cửa đến cửa | DP, SV | S3 | C | 2 | 1 | 2 | Phù hợp chức năng |
| E04 | Chất lượng tàu khác nhau: toa mới, tàu chất lượng cao, toa tư nhân | NN, DL, DP | S3 | C | 2 | 1 | 2 | Phù hợp chức năng |
| E05 | Chi phí ẩn: chặng cuối, ăn uống, phí đổi vé | SV, NN | S3 | C | 2 | 1 | 2 | Phù hợp chức năng |
| E06 | Không có sơ đồ toa/chỗ trước khi đặt | NN, KT, DP | S3, S4 | C | 2 | 1 | 2 | Phù hợp chức năng |

### F. Ngôn ngữ & biển báo

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| F01 | Biển báo, thông báo chủ yếu tiếng Việt; nhân viên ít nói tiếng Anh | NN, VK, DL, KT, HD | S6, S7 | A — R12 (Tuổi Trẻ News 2018: hướng dẫn mua/trả vé ở ga Sài Gòn không có tiếng Anh, thông báo trên tàu thiếu tiếng Anh) | 3 | 3 | 9 | Khả năng tương tác |
| F02 | Thuật ngữ trên vé (Toa / Chỗ / Khoang) | NN, LT | S4, S6 | C | 3 | 1 | 3 | Khả năng tương tác |
| F03 | Gõ không dấu hoặc khác chính tả (Danang, Hue, Saigon) | NN, VK, SV | S2 | C | 3 | 1 | 3 | Khả năng tương tác |
| F04 | Thông báo sự cố, chuyển tải chỉ có tiếng Việt | NN, DL | S9 | C | 1 | 3 | 3 | Khả năng tương tác |
| F05 | Ứng dụng mặc định tiếng Việt với khách nước ngoài (đã sửa) | NN | S2 | A — R27 (đặc tả redesign) | 3 | 2 | 6 | Khả năng tương tác |
| F06 | Chỉ có vi/en; khách Hàn, Trung, Nhật đông | NN | S2 | C | 2 | 2 | 4 | Khả năng tương tác |
| F07 | Giờ 24h, ngày dd/mm, ký hiệu Km xa lạ | NN | S2, S7 | C | 2 | 1 | 2 | Khả năng tương tác |
| F08 | Không nói được tên ga, toa, chỗ với nhân viên hoặc tài xế taxi | NN, KT | S6, S8 | C | 2 | 2 | 4 | Khả năng tương tác |

### G. Truy cập & sử dụng ứng dụng

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| G01 | Nhiều bước, nhiều ô nhập trên màn hình nhỏ | CT, LT, NN | S2 | C | 3 | 1 | 3 | Khả năng tương tác |
| G02 | Kỹ năng số thấp | CT, LĐ, BN | S2, S4 | C | 3 | 2 | 6 | Khả năng tương tác |
| G03 | Trợ năng: trình đọc màn hình, vùng chạm, tương phản, phóng chữ | KT, CT | Tất cả | A — R36 (WCAG 2.2) | 3 | 3 | 9 | Khả năng tương tác |
| G04 | Tài khoản, OTP: VNeID mức 2; số điện thoại nước ngoài | NN, VK, CT | S4 | A — R16 (mức 2); C (số nước ngoài) | 2 | 2 | 4 | Tương thích |
| G05 | Điện thoại cũ, mạng chậm | LĐ, CT, SV | Tất cả | C | 2 | 2 | 4 | Hiệu năng |
| G06 | Không dùng được khi ngoại tuyến | NN, SV, DP, ĐĐ | S7 | A — quan sát mã nguồn (không có bộ nhớ đệm bền) | 3 | 2 | 6 | Tin cậy |
| G07 | Bàn phím che ô nhập chat (đã sửa, PR #4) | Tất cả | S2 | A — lỗi đã ghi nhận trên S21 | 3 | 1 | 3 | Khả năng tương tác |
| G08 | Màn hình chói trong khoang nằm ban đêm | NN, SV, DP | S7 | C | 2 | 1 | 2 | Khả năng tương tác |
| G09 | Dùng một tay khi xách hành lý hoặc bế con | DP, LĐ, CT | S6 | C | 2 | 1 | 2 | Khả năng tương tác |
| G10 | Quyền riêng tư: quyền vị trí, thu thập dữ liệu | NN, VK, SV, DP | S1 | A — R37 (OWASP MASVS v2) | 2 | 2 | 4 | Bảo mật |
| G11 | Quá nhiều thông báo | DP, ĐĐ | S7, S9 | C | 2 | 1 | 2 | Khả năng tương tác |
| G12 | Không biết ứng dụng làm được gì | LT, CT | S1 | C | 2 | 1 | 2 | Khả năng tương tác |

### H. Thay đổi, trễ, gián đoạn

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| H01 | Chậm tàu không được báo trước; "chậm bao lâu" phải đoán theo kinh nghiệm | ĐĐ, DP, SV, NN, CT, BN, HD, LĐ, DL | S7, S9 | B — R33 (bài giảng, tình huống RailWatch); A — R26 (không có dữ liệu chậm tàu công khai) | 3 | 3 | 9 | Phù hợp chức năng |
| H02 | Thiên tai: năm 2025 phải dừng 121 đoàn tàu khách, chuyển tải 8.454 lượt hành khách, hoàn trả 39.000 vé | SV, DP, NN, LĐ, ĐĐ, HD, CT | S9 | A — R1 (Bộ Xây dựng, 16/12/2025) | 2 | 3 | 6 | Tin cậy |
| H03 | Chuyển tải bằng ô tô: tôi phải làm gì, đi đâu? Ví dụ: Hà Tĩnh 30/10/2023, 336 khách tàu SE1/SE20 chuyển tải giữa ga Hòa Duyệt–Yên Trung (18 km); bão số 13 (Kalmaegi) 11/2025 sập nền đường khu gian Vân Canh–Phước Lãnh, chuyển tải Diêu Trì–Tuy Hòa, gián đoạn 4 ngày | SV, DP, NN, CT, LĐ | S9 | A — R2, R3, R4 | 1 | 3 | 3 | Phù hợp chức năng |
| H04 | Người đón chờ hàng giờ ở ga | ĐĐ, CT, BN | S8, S9 | B — R33 (bài giảng); C | 3 | 2 | 6 | Phù hợp chức năng |
| H05 | Lỡ chặng nối tiếp: xe khách, máy bay, khách sạn | DP, NN, DL | S9 | C | 1 | 3 | 3 | Phù hợp chức năng |
| H06 | Không biết quyền lợi khi tàu chậm hoặc hủy (TT 09/2018 Đ24.3: hoàn tiền không quá 30 ngày khi tắc đường) | SV, DP, NN, LĐ | S9 | C (nhu cầu); A cho quy định — R19 | 1 | 2 | 2 | Phù hợp chức năng |
| H07 | Không biết sự cố đang ở giai đoạn nào, khi nào thông tuyến | DP, ĐĐ, HD, SV | S9 | C | 1 | 3 | 3 | Phù hợp chức năng |
| H08 | Sự cố khác: tàu hàng trật bánh trên đèo Hải Vân 14/3/2026 làm tê liệt tuyến Bắc–Nam (chuyển tải Đà Nẵng–Lăng Cô); sạt lở hầm Bãi Gió, Đèo Cả 12/4/2024 | SV, DP, NN, DL | S9 | A — R5, R6 | 1 | 3 | 3 | Tin cậy |
| H09 | Chính mình đến ga muộn | SV, LĐ, DP | S5 | C | 2 | 3 | 6 | Phù hợp chức năng |
| H10 | Thay đổi sau khi mua chỉ gửi cho người mua, người đi/người đón không biết | CT, BN, ĐĐ | S9 | C | 1 | 2 | 2 | Phù hợp chức năng |

### I. Khác: niềm tin, an toàn, chi phí, cảm xúc, xã hội

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| I01 | Taxi, xe ôm "chặt chém" ở ga: cuốc 250.000đ bị đòi 2,5 triệu đồng trước ga Trần Quý Cáp (2013) | NN, CT, ĐĐ, LT | S8 | A — R14 (Tiền Phong 2013, cũ); B — R10 (47 người gặp cò/tài xế giả ở ga) | 2 | 3 | 6 | An toàn |
| I02 | An toàn trên tàu đêm: chung khoang người lạ, phụ nữ đi một mình | NN, SV, CT | S7 | C | 1 | 3 | 3 | An toàn |
| I03 | Lo lắng: đúng ga, đúng tàu, đúng toa chưa? | LT, CT, NN | S6, S7 | C | 3 | 1 | 3 | Khả năng tương tác |
| I04 | Chia sẻ thông tin chuyến cho nhóm, gia đình | DP, SV, HD, BN | S5, S7 | C | 2 | 1 | 2 | Phù hợp chức năng |
| I05 | Cấp cứu sức khỏe trên tàu | CT, BN, KT | S7 | C | 1 | 3 | 3 | An toàn |
| I06 | Quy định hành lý, xe máy, thú cưng (khối lượng do doanh nghiệp quy định, TT 09/2018 Đ11) | LĐ, DP, SV | S5 | A — R19 (quy định có nhưng không ghi kg); C (nhu cầu) | 2 | 2 | 4 | Phù hợp chức năng |
| I07 | Không có kênh phản hồi/khiếu nại rõ ràng | Tất cả | S9 | C | 1 | 1 | 1 | Phù hợp chức năng |
| I08 | Khoảng cách số trong gia đình: con đặt vé, cha mẹ không tự theo dõi được (hoặc ngược lại) | CT, BN, ĐĐ | S5, S7 | C | 2 | 2 | 4 | Khả năng tương tác |
| I09 | Quá tải cao điểm | LĐ, SV | S4, S6 | A — R1 (cao điểm và thiên tai trùng mùa); R8 | 2 | 2 | 4 | Hiệu năng |
| I10 | Giá vé trẻ em theo độ tuổi; an toàn tầng trên cho trẻ (trẻ ≤10 tuổi phải có người lớn đi kèm, TT 09/2018 Đ35.3) | DP | S4, S7 | C (nhu cầu); A — R19 (quy định đi kèm) | 1 | 2 | 2 | An toàn |

### K. Điểm đau do chính ứng dụng gây ra

| ID | Điểm đau | Nhóm | Giai đoạn | Bằng chứng | T | I | S | ISO |
|---|---|---|---|---|---|---|---|---|
| K01 | Nút đặt vé chỉ mở trang chủ dsvn.vn, không truyền tuyến, ngày, tàu | Tất cả | S4 | A — mã nguồn `apps/mobile/src/lib/booking.ts` (`BOOKING_URL`) | 3 | 1 | 3 | Tương thích |
| K02 | Ô tìm ga hứa "tìm theo tên hoặc tỉnh" nhưng máy chủ không tìm theo tỉnh | Tất cả | S2 | A — mã nguồn `picker.ts` | 2 | 1 | 2 | Phù hợp chức năng |
| K03 | Tiện ích của ga đang để trống | NN, CT, KT | S6 | A — mã nguồn | 2 | 1 | 2 | Phù hợp chức năng |
| K04 | "Ga gần nhất" có trong API (`/stations/nearest`) nhưng chưa có màn hình | NN, DL | S1 | A — mã nguồn `apps/api/src/app.ts` | 1 | 1 | 1 | Phù hợp chức năng |
| K05 | Cuộc trò chuyện mất khi khởi động lại ứng dụng | Tất cả | S2 | A — mã nguồn (lịch sử giữ ở client, không lưu bền) | 2 | 1 | 2 | Tin cậy |
| K06 | Thông báo tàu chậm, sự cố chỉ đến khi ứng dụng đang chạy (riêng lời nhắc ra ga L08 đến cả khi đóng ứng dụng) | ĐĐ, DP | S7, S9 | A — R26 (ADR-0003 hệ quả) | 2 | 2 | 4 | Tin cậy |
| K07 | Mục hoãn của phần trực tiếp (PR #8): màn hình trực tiếp chưa có trạng thái lỗi | ĐĐ, DP | S7 | A — `docs/superpowers/plans/2026-12-11-m4-followups.md` | 1 | 2 | 2 | Tin cậy |
| K08 | Bảng giờ có thể cũ: SE1–SE10 lấy ngày 26/11/2026, các tàu khác lấy ngày 23/12/2026; với SE1–SE10, giả định "chạy hằng ngày" chưa kiểm | Tất cả | S2 | A — R24 (SOURCES.md) | 1 | 3 | 3 | Tin cậy |
| K09 | Ô bản đồ OSM không tải được trên một số nhà mạng | Tất cả | S2 | A — quan sát trên VNPT | 2 | 1 | 2 | Tin cậy |
| K10 | Hạn mức miễn phí Gemini có thể hết giữa buổi demo | Hội đồng (demo) | — | A — R28 (ADR-0002) | 1 | 3 | 3 | Tin cậy |

**Tổng:** A 12, B 10, C 13, D 6, E 6, F 8, G 12, H 10, I 10, K 10 = **97 điểm đau**. Mức bằng chứng: xem kết quả kiểm tra độ phủ ở cuối mục 7.

---

## 5. Insight → POV + HMW

| # | POV (Người dùng … cần … vì …) | HMW ("Làm thế nào để…") | Điểm đau |
|---|---|---|---|
| 1 | **Người đón tàu** cần biết giờ tàu đến thực tế, vì giờ trên vé không tính chậm tàu và không ai báo cho họ. | Làm thế nào để người không đi tàu vẫn biết tàu đang ở đâu và khi nào đến? | H04, B01, H01, I08, H10 |
| 2 | **Hành khách lên tàu giữa đường ban đêm** cần biết đúng ngày, đúng giờ tàu đến ga mình, vì bảng giờ tính theo ngày tàu xuất phát ở ga đầu. | Làm thế nào để ngày và giờ luôn được hiểu theo góc nhìn của người lên tàu? | A02, B09, A03 |
| 3 | **Người mua vé lần đầu hoặc dịp Tết** cần biết kênh nào là chính thức, vì trang giả và cò vé nhắm vào đúng lúc họ vội. | Làm thế nào để con đường đến kênh mua vé chính thức ngắn hơn con đường đến trang giả? | C01, C02, C12, K01 |
| 4 | **Khách nước ngoài** cần đọc và nói được tên ga, toa, chỗ, vì biển báo và nhân viên chủ yếu dùng tiếng Việt. | Làm thế nào để một chiếc điện thoại thay được người phiên dịch ở ga? | F01, F02, F03, F08, B04 |
| 5 | **Hành khách trên tàu đêm** cần được báo trước khi đến ga mình, vì họ ngủ và mạng có thể mất. | Làm thế nào để không ai phải thức canh ga? | B02, B06, G06, I03 |
| 6 | **Hành khách khi có sự cố** cần biết chuyện gì đang xảy ra, mình phải làm gì và khi nào thông tuyến, vì tin chỉ có trên báo sau khi đã xảy ra. | Làm thế nào để sự cố được kể theo từng giai đoạn, kèm việc cần làm? | H02, H03, H07, H08, F04, H06 |
| 7 | **Người dùng nói chung** cần tin rằng thông tin là thật và còn mới, vì nguồn chính thức "mang tính tham khảo" và AI có thể bịa. | Làm thế nào để mọi con số đều cho biết nó đến từ đâu và cũ hay mới? | A04, A05, A09, A12 |
| 8 | **Người cao tuổi và người khuyết tật** cần dùng được ứng dụng mà không phải nhờ người khác, vì chữ nhỏ, nhiều bước và trợ năng kém. | Làm thế nào để thao tác quan trọng nhất làm được bằng một câu hỏi hoặc một chạm? | G02, G03, G01, A07, G09 |

---

## 6. Ma trận truy vết điểm đau → tính năng

Trạng thái: **main** = đã hợp nhất vào `main`; **PR #n** = đã làm xong trong pull request số n, **chờ gộp**, không tính vào phần đã có trên `main`; **API** = chỉ có ở máy chủ, chưa có màn hình.

### 6.1 Tính năng → điểm đau

| ID | Tính năng | Trạng thái | Điểm đau giải quyết | Giải quyết thế nào | User story | Giới hạn trung thực |
|---|---|---|---|---|---|---|
| T01 | Tìm A→B, dải ngày 14 ngày, báo lỗi rõ ràng | main | A01, G01 | Chỉ hiện tàu đi qua cả hai ga theo thứ tự, theo ngày lên tàu | Là sinh viên, tôi muốn chọn ga đi, ga đến và ngày, để chỉ thấy những tàu hợp với mình | Chỉ tàu SE trên tuyến Bắc–Nam; không có giá |
| T02 | Chọn ga: không cần dấu, tên gọi khác, ga gần đây và ga lớn, cả tuyến kèm km | main | F03, A08 | "Danang", "Saigon", "TP.HCM" đều ra đúng ga | Là khách nước ngoài, tôi muốn gõ "Danang" không dấu, để tìm được ga Đà Nẵng | Không tìm theo tỉnh (K02) |
| T03 | Tuyến gần đây và tuyến phổ biến | main | G01 | Bớt thao tác nhập lại | Là người hay đi Hà Nội–Vinh, tôi muốn chọn lại tuyến cũ một chạm, để khỏi nhập lại | Lưu trên máy, không đồng bộ |
| T04 | Kết quả: giờ, thời gian chạy, km, nhãn "Nhanh nhất"/"Tàu đêm", dấu "~" cho giờ ước tính | main | A01, A03, E01 | So sánh nhanh; giờ đến ước tính được đánh dấu | Là người đi công tác, tôi muốn thấy ngay tàu nào nhanh nhất và tàu nào qua đêm, để chọn trong vài giây | Giờ đến ở ga dọc đường là ước tính |
| T05 | Ngày lên tàu tách khỏi ngày chạy (ADR-0001) | main | A02, B09 | Tìm theo ngày tàu đi qua ga của mình | Là hành khách lên tàu ở Vinh lúc 2 giờ sáng, tôi muốn tìm theo ngày tôi lên tàu, để không chọn nhầm tàu hôm trước | Giả định chạy hằng ngày (K08) |
| T06 | Chi tiết tàu: dòng thời gian, vạch phân ngày, chú thích "~"/"—" | main | A02, A03, A05, F07 | Thấy rõ ngày thứ mấy của hành trình; giải thích ký hiệu | Là khách đi tàu >30 giờ, tôi muốn thấy vạch sang ngày mới, để biết mình đến ngày nào | Không có ngày hiệu lực chính thức để hiển thị |
| T07 | Chi tiết ga: tàu theo hướng, vị trí km, "Đi từ đây/Đến đây" | main | A11 | Ga nhỏ thấy ngay những tàu dừng | Là người sống gần ga nhỏ, tôi muốn xem mọi tàu dừng ở ga mình, để khỏi dò cả bảng giờ | Tiện ích ga để trống (K03) |
| T08 | Bản đồ + Sơ đồ tuyến (chạy được khi không có ô bản đồ) | main | B03, K09 | Hình dung tuyến; không phụ thuộc máy chủ ô bản đồ | Là khách lần đầu, tôi muốn thấy ga mình nằm đâu trên tuyến, để hình dung hành trình | Ảnh nền bản đồ cần mạng |
| T09 | Bol: ngôn ngữ tự nhiên vi/en, chỉ trả lời từ 7 công cụ, hỏi lại khi chưa rõ, mã tàu bấm được, bong bóng nổi | main | A07, A12, A01, A04, G01, G02, G07 | Hỏi như hỏi người; không đoán giờ | Là sinh viên, tôi muốn hỏi "Tối thứ Sáu có tàu nào đi Huế?", để khỏi dò bảng giờ | Cần mạng; phụ thuộc hạn mức Gemini (K10); không nhớ hội thoại (K05) |
| T10 | Chuyển sang dsvn.vn kèm hướng dẫn chọn gì ở đó | main | C01, C02, C08 | Dẫn đến kênh chính thức, không qua trung gian | Là người mua vé lần đầu, tôi muốn được dẫn đến trang chính thức kèm hướng dẫn, để không mua nhầm trang giả | Chỉ mở trang chủ (K01) |
| T11 | Hướng dẫn mở đầu: ngôn ngữ, Bol, ý nghĩa "~", mua vé ở dsvn.vn | main | F05, G12 | Người mới biết ứng dụng làm được gì | Là người dùng mới, tôi muốn biết ứng dụng làm được gì trong 30 giây, để dùng ngay | — |
| T12 | vi/en theo ngôn ngữ máy, tên ga/tàu song ngữ | main | F05 | Khách nước ngoài thấy tiếng Anh ngay | Là khách nước ngoài, tôi muốn ứng dụng mở bằng tiếng Anh, để khỏi tìm cài đặt | Chỉ hai ngôn ngữ (F06) |
| T13 | Giao diện tối | main | G08 | Đỡ chói trong khoang nằm | Là hành khách tàu đêm, tôi muốn màn hình tối, để không làm phiền người cùng khoang | — |
| T14 | Trợ năng: câu cho trình đọc màn hình, vùng chạm ≥48 dp, phóng chữ, tương phản ≥4,5:1, giảm chuyển động | main | G03, G09 | Theo WCAG 2.2 AA | Là người khiếm thị, tôi muốn trình đọc màn hình đọc thành câu, để tự tra giờ tàu | Chưa kiểm thử với người dùng khuyết tật thật |
| T15 | Giữ ít dữ liệu: tên, email hoặc số điện thoại, mã băm mật khẩu, đường dẫn ảnh Google, phiên đăng nhập (địa chỉ IP, loại thiết bị); không xin vị trí, tự xóa được tài khoản, có trang Quyền riêng tư | main | G10 | Nói rõ lưu gì, để làm gì, bao lâu | Là hành khách, tôi muốn biết ứng dụng lưu gì về mình và tự xóa được, để yên tâm dùng | **Bắt buộc đăng nhập** mới dùng được (ADR-0005), nên G04 chưa được giải (N18). Câu hỏi cho Bol được gửi đến Gemini; ở gói miễn phí, Google có thể dùng để huấn luyện (README), mà trang Quyền riêng tư chưa nói |
| T16 | Web đáp ứng (responsive) | main | G05 | Dùng được trên trình duyệt, không cần cài | Là người dùng điện thoại cũ, tôi muốn mở trên trình duyệt, để khỏi cài ứng dụng | Web không có thông báo hệ thống |
| T17 | Trạng thái trực tiếp qua Bol (`train_status`, `incidents`) | main | B01, H01, H07 | Hỏi "SE3 đang ở đâu?" | Là người đón tàu, tôi muốn hỏi Bol tàu đang ở đâu, để biết khi nào ra ga | Nguồn tin vận hành là **mô phỏng** (ADR-0003) |
| T20 | Tự đồng bộ giờ SE1–SE10 từ trang chính thức, 6 giờ một lần; chỉ áp dụng khi thấy hai lần giống nhau (ADR-0007) | main | K08 | Giờ tàu theo kịp thay đổi của đường sắt | Là hành khách, tôi muốn giờ tàu trong ứng dụng khớp với trang chính thức, để không ra ga sai giờ | Mặc định tắt, phải bật `INGEST_TIMETABLE`; 62 tàu còn lại phải lấy lại bằng tay |
| L01 | Tab "Theo dõi" | main | B01, H04 | Danh sách chuyến đang theo dõi | Là người đón, tôi muốn theo dõi một chuyến tàu, để xem nhanh mỗi khi mở ứng dụng | Nguồn tin vận hành là mô phỏng (ADR-0003) |
| L02 | Thẻ trực tiếp: lý trình, thời gian chậm, giờ dự kiến, "Vị trí ước tính · cập nhật HH:MM", ga đã qua / "đang ở đây", chọn chuyến | main | B01, H01, H04, A09, I03 | Biết tàu ở đâu, chậm bao nhiêu, dữ liệu mới đến đâu | Là người đón ở ga Sài Gòn, tôi muốn thấy giờ dự kiến tàu đến ga mình, để ra ga đúng lúc | Vị trí là ước tính; nguồn mô phỏng |
| L03 | Nhãn trực tiếp trên kết quả tìm | main | H01 | Thấy tàu đang chậm ngay khi tìm | Là hành khách, tôi muốn thấy tàu nào đang chậm ngay trong kết quả, để tính toán | Nguồn tin vận hành là mô phỏng (ADR-0003) |
| L04 | Trang sự cố: các bước giai đoạn xử lý, dự kiến thông tuyến, chuyến bị ảnh hưởng | main | H02, H03, H07, H08 | Kể sự cố theo giai đoạn | Là hành khách tàu bị dừng, tôi muốn biết sự cố đang ở giai đoạn nào, để quyết định chờ hay đổi | Chưa có hướng dẫn chuyển tải (N09) |
| L05 | Banner + thông báo cục bộ cho chuyến đang theo dõi: một thông báo mỗi chuyến, chỉ khi thay đổi đáng kể (≥10 phút) | main | H01, G11, B02 | Được báo, không bị làm phiền | Là người đón, tôi muốn được báo khi tàu chậm thêm, nhưng không bị báo từng phút | Chỉ khi ứng dụng đang chạy (K06); không phải báo thức xuống ga |
| L06 | Lớp phủ trực tiếp trên bản đồ | main | B01, B03 | Thấy vị trí ước tính trên tuyến | Là khách du lịch, tôi muốn thấy tàu trên bản đồ, để biết sắp tới đâu | Cần kiểm bản đồ native trên điện thoại |
| L07 | Nhãn "Giờ demo" cho nguồn mô phỏng | main | A09 | Không giả vờ là dữ liệu thật | Là hội đồng chấm, tôi muốn biết dữ liệu nào là mô phỏng, để đánh giá đúng | — |
| L08 | Nhắc ra ga trước 45 phút cho chuyến đang theo dõi, theo giờ dự kiến | main | H09 | Nhắc một lần; tàu chậm thì lời nhắc lùi theo | Là hành khách, tôi muốn được nhắc trước khi tàu rời ga 45 phút, để không đến ga muộn | Khi ứng dụng đóng, lời nhắc giữ giờ đã biết, không theo được phần chậm mới (ADR-0003); Android có thể báo muộn cho đến bản dựng EAS mới; chưa có báo thức xuống ga (N01) |
| L09 | Tra cứu 72 tàu trên 7 tuyến (tìm chuyến, trang ga, trang tàu, Bol) và bản đồ 7 tuyến: tàu đang chạy, bám theo tàu, xem giờ khác trong ngày | main | B01, B03, B10, D03 | Thấy cả các tuyến Hải Phòng, Lào Cai… trên một bản đồ | Là khách du lịch, tôi muốn thấy tàu của mọi tuyến trên bản đồ, để biết nơi mình đến có tàu không | Vị trí tính theo giờ tàu, không phải GPS; chưa lập kế hoạch nối chuyến |
| L10 | Đọc tin sự cố từ báo bằng AI, mã nguồn kiểm tra lại trước khi hiện (ADR-0007) | main | H08 | Sự cố thật vào ứng dụng, ghi rõ tên báo | Là hành khách, tôi muốn thấy sự cố thật mà báo đã đưa, để biết chuyến của mình có bị ảnh hưởng | **Mặc định tắt**: đo ngày 25/12/2026 chỉ tìm được 4 trên 11 sự cố ở bài chưa từng thấy, chưa đạt mục tiêu |
| T18 | Xem lại nội dung đã tra khi mất mạng, ghi rõ "đang hiện dữ liệu lúc HH:MM" | main | B06, G06, A09, G05 | Giữ trên máy tối đa 3 ngày | Là khách đi qua hầm Hải Vân, tôi muốn vẫn xem được lịch tàu đã tra khi mất sóng, để biết sắp đến ga nào | Chỉ có những gì đã mở trước đó |
| T19 | Gửi chuyến tàu cho người khác kèm liên kết; người nhận xem trên web, không cần cài ứng dụng | main | H04, H10, I04, I08 | Người đón tự xem tàu chậm bao nhiêu | Là người con lo chuyến đi cho mẹ, tôi muốn gửi chuyến tàu của mẹ cho anh trai đi đón, để anh ấy tự theo dõi | Cần máy chủ có địa chỉ công khai; người nhận phải tải lại trang để cập nhật |

### 6.2 Đặc tính chất lượng và ràng buộc di động → điểm đau → tính năng

| Đặc tính ISO/IEC 25010:2023 hoặc ràng buộc Wasserman | Điểm đau | Tính năng (đã có) | Backlog |
|---|---|---|---|
| Phù hợp chức năng: đúng và đủ | A02, A03, B09, B01 | T05, T06, T04, L02 | N13 |
| Tin cậy: dữ liệu mới, ghi rõ ước tính | A09, A12, A05, K08 | T09 (chỉ dùng công cụ), L02 ("cập nhật HH:MM"), L07; T18 | Q3 |
| Khả năng tương tác: học nhanh, ít lỗi, trợ năng | A07, F03, G03, G12, G01 | T02, T09, T11, T14 | N06, N12 |
| Bảo mật / quyền riêng tư | C02, G10, G04 | T10, T15 | N04, N10 (vị trí thô, chỉ khi chạm), N18 |
| Hiệu năng | G05, B07 | T16; T18 (G05) | N04 (B07) |
| Tương thích | C03, K01 | T10 | N05 |
| An toàn | I01, I05 | — | N06, N07, N04 |
| Wasserman: mạng không ổn định | B06, G06 | T08 (sơ đồ tuyến không cần ô bản đồ); T18 | — |
| Wasserman: màn hình nhỏ | A01, G01 | T01, T04, T09 | — |
| Wasserman: pin | B07 | — | N04 (mẹo sạc pin trên tàu) |
| Wasserman: ngữ cảnh di động (ồn, một tay, ban đêm) | G08, G09, B02 | T13, T14 | N01, N12 |
| Yêu cầu phi chức năng của bài giảng: "không hiển thị dữ liệu cũ như dữ liệu mới" | A09 | L02, L07; T18 | — |

---

## 7. Khoảng trống → backlog MoSCoW

**Phụ thuộc native.** `main` đã có async-storage, react-query, expo-linking. expo-notifications đã có từ PR #8. Mọi phụ thuộc native khác cần **bản dựng EAS mới** (theo kinh nghiệm M2–M4, mỗi bản dựng tốn một lượt build và một lần cài lên điện thoại).

### 7.1 Must (làm sớm nhất)

N02 (xem khi mất mạng) và N03 (gửi chuyến) đã làm xong, nay là T18 và T19 ở mục 6.1.

| ID | Hạng mục | User story | Điểm đau | Dữ liệu & phụ thuộc | EAS mới? | Công sức |
|---|---|---|---|---|---|---|
| N01 | Báo thức xuống ga (nửa "nhắc giờ đi" đã làm: L08) | Là hành khách tàu đêm, tôi muốn được báo trước khi đến ga mình 30 phút, để không ngủ quên | B02, H05, I03, K06 | Dùng lại cách đặt thông báo của L08, tính theo giờ dự kiến đến ga | Không | S–M |
| N04 | "Cẩm nang đi tàu": hỏi đáp có ghi ngày và nguồn (kênh chính thức và dấu hiệu lừa đảo, thông tin vé trùng giấy tờ, loại chỗ, ưu đãi, đổi/trả, hành lý, trẻ em, cấp cứu, sạc pin trên tàu), kèm công cụ `travel_guide` cho Bol | Là người mua vé Tết lần đầu, tôi muốn biết kênh nào là thật và dấu hiệu trang giả, để không mất tiền cọc | C01, C02, C03, C04, C05, C06, C07, C08, C09, C11, C12, F02, F07, I05, I06, I10, A04, D05, B07 | Nội dung tĩnh có ngày cập nhật và nguồn (mục 10); thêm công cụ thứ 8 cho Bol — **cờ ADR**: sửa ADR-0002/0003 về số công cụ | Không | M |

### 7.2 Should

| ID | Hạng mục | User story | Điểm đau | Dữ liệu & phụ thuộc | EAS mới? | Công sức |
|---|---|---|---|---|---|---|
| N05 | Chuyển sang đặt vé tốt hơn: chia sẻ/sao chép thông tin chuyến; liên kết sâu vào dsvn.vn nếu trang nhận tham số (cần kiểm) | Là người đặt vé, tôi muốn mang sẵn ga, ngày, mác tàu sang dsvn.vn, để khỏi nhập lại | K01, C01, C10 | expo-linking, Clipboard | Không | S |
| N06 | Thẻ "đưa cho nhân viên / tài xế": chữ lớn, song ngữ (ga, toa, chỗ, địa chỉ ga) | Là khách nước ngoài, tôi muốn đưa điện thoại cho tài xế xem tên ga bằng tiếng Việt, để không bị chở sai | F01, F02, F08, B04, I01 | Chỉ giao diện | Không | S |
| N07 | Thông tin 6 ga lớn: cổng vào (Hà Nội A/B), phòng chờ, gửi đồ, điểm đón taxi chính thức, lối xe lăn, cảnh báo "chặt chém" | Là người dùng xe lăn, tôi muốn biết ga có lối đi cho xe lăn không, để chuẩn bị trước | A10, B04, B05, D04, I01, K03 | Thu thập dữ liệu thủ công, ghi nguồn và ngày | Không | M (dữ liệu) |
| N08 | "Đi đâu bằng tàu": điểm đến → ga → chặng cuối; đoạn đường đẹp; tàu ban ngày | Là khách du lịch, tôi muốn biết xuống ga nào để đi Hội An và tàu nào qua Hải Vân ban ngày, để lên kế hoạch | D01, D02, D06, B05 | Dữ liệu tĩnh + truy vấn bảng giờ hiện có | Không | M |
| N09 | Hướng dẫn khi có sự cố: điểm và giờ chuyển tải, quyền lợi, đường dây nóng, song ngữ | Là hành khách tàu bị dừng vì sạt lở, tôi muốn biết xe chuyển tải đón ở đâu, để không bị bỏ lại | H03, H06, F04 | Mở rộng dữ liệu sự cố của L04 | Không | S–M |
| N10 | "Ga gần tôi" dùng API sẵn có; vị trí thô, chỉ hỏi khi chạm, không lưu | Là khách du lịch, tôi muốn biết ga nào gần khách sạn nhất, để chọn chuyến | B08, K04, G10 | expo-location | **Có** | S |
| N18 | Tra cứu không cần đăng nhập; chỉ hỏi đăng nhập khi cần (ví dụ hỏi Bol) | Là khách không có số Việt Nam, tôi muốn xem giờ tàu ngay không cần đăng ký, để khỏi kẹt ở bước tạo tài khoản | G04 | **Đề xuất, chưa quyết:** phải sửa ADR-0005. Lý do ban đầu của tài khoản là đặt vé, nay ứng dụng chỉ tra cứu | Không | M |

### 7.3 Could

| ID | Hạng mục | Điểm đau | Ghi chú | EAS mới? | Công sức |
|---|---|---|---|---|---|
| N11 | Thêm ngôn ngữ giao diện zh/ko/ja | F06 | Dịch chuỗi; tên ga đã có bản Latin | Không | M |
| N12 | Nhập bằng giọng nói, đọc to câu trả lời | G02, G03, G09 | Cần module native (nhận dạng/tổng hợp giọng nói) | **Có** | M |
| N13 | Nối chuyến giữa các tuyến; thêm tàu thuê bao và tàu du lịch chạy theo ngày | B10, D03, D06, A11 | Tìm chuyến trên từng tuyến trong 7 tuyến đã có (L09); còn thiếu nối tuyến và SE45–SE48, SE61 | Không | L |
| N14 | Giá vé tham khảo và loại chỗ | E02, C05, E04 | **Cờ:** ngoài phạm vi MVP (đặc tả 2026-11-25); cần ADR mới | Không | M |
| N15 | 👍/👎 cho câu trả lời của Bol + biểu mẫu góp ý ứng dụng. **Không** phải báo cáo sự cố của hành khách (ADR-0003 đã loại) | I07 | Phục vụ trực tiếp CLO3 | Không | S |
| N16 | Thêm vào lịch | H09, I04, H05 | Tệp .ics hoặc expo-calendar (expo-calendar cần EAS) | Có thể | S |
| N17 | Lưu cuộc trò chuyện trên máy | K05 | async-storage | Không | S |

**Sửa nhanh (không cần ưu tiên MoSCoW):**

| ID | Hạng mục | Điểm đau | Công sức |
|---|---|---|---|
| Q1 | Sửa chữ gợi ý ô tìm ga (bỏ "hoặc tỉnh") hoặc thêm tìm theo tỉnh ở máy chủ | K02 | S |
| Q2 | Thêm trạng thái lỗi cho màn hình trực tiếp (mục hoãn của PR #8) | K07 | S |
| Q3 | Kiểm tay SE1/SE4/SE7 với giotaugiave và xác nhận tàu chạy hằng ngày (việc của người làm đồ án) | K08, A05 | S |
| Q4 | Chuẩn bị demo không phụ thuộc mạng: LLM giả theo kịch bản (ADR-0002) làm phương án dự phòng | K10 | S |

### 7.4 Won't (tạm thời không làm) — ngoài phạm vi có lý do

| ID | Hạng mục | Điểm đau để ngoài | Lý do |
|---|---|---|---|
| W1 | Bán vé, thanh toán trong ứng dụng | C13 | Ứng dụng chỉ để tra cứu (chốt ngày 23/12/2026); dsvn.vn và VNeID đã bán vé, hóa đơn VAT thuộc kênh bán |
| W2 | Sơ đồ chỗ trống thời gian thực | E06 | Không có dữ liệu công khai |
| W3 | Đồng bộ dữ liệu giữa các máy | — | Tài khoản đã có (ADR-0005) nhưng chỉ dùng để đăng nhập; chuyến theo dõi và lịch sử vẫn nằm trên máy. T19 thay cho nhu cầu chia sẻ |
| W4 | Hành khách tự báo sự cố | I02 | ADR-0003: thông tin chưa kiểm chứng trái mục tiêu thông tin chính xác. An toàn trên tàu thuộc trách nhiệm nhà vận tải; N04 chỉ ghi đường dây nóng |
| W5 | So sánh tàu, xe khách, máy bay | E03, E05 | Ngoài phạm vi đường sắt; không có dữ liệu chung |
| W6 | Nguồn tin VNR thật | A06, I09 | Không có dữ liệu công khai; bộ chuyển đổi đã sẵn theo ADR-0003. Quá tải cao điểm là vấn đề vận hành, ứng dụng không giải được |

### 7.5 Kiểm tra độ phủ

<!--COVERAGE-->
| Kiểm tra | Kết quả |
|---|---|
| Số điểm đau (ID duy nhất) | 97 |
| Điểm đau không có tính năng, mục backlog hay lý do ngoài phạm vi | 0 |
| Tính năng T/L và mục N không gắn điểm đau nào | 0 |
| Tham chiếu đến ID không tồn tại | 0 |
| Giải bởi `main` | 48 (49%) |
| Thêm bởi các PR đang chờ gộp | 0 (0%) |
| Chỉ có trong backlog | 42 (43%) |
| Ngoài phạm vi (W) | 7 (7%) |
| Mức bằng chứng A / B / C | 37 / 14 / 46 |
<!--/COVERAGE-->

---

## 8. Kịch bản demo theo điểm đau

### Luồng 1 — Minh (SV): "Tối thứ Sáu có tàu nào đi Huế?"

| Bước | Thao tác | Tính năng | Điểm đau |
|---|---|---|---|
| 1 | Mở ứng dụng, chạm "Hỏi Bol", gõ "Tối thứ Sáu có tàu nào đi Huế?" | T09 | A07, A01 |
| 2 | Bol liệt kê tàu từ dữ liệu, không đoán giờ; nếu chưa nói ga đi, Bol hỏi lại hoặc lấy Hà Nội và nói rõ | T09 | A12, A04 |
| 3 | Chạm mã tàu → chi tiết tàu | T09, T06 | G01 |
| 4 | Dòng thời gian có vạch phân ngày và dấu "~" ở giờ đến ước tính | T06, T04 | A02, A03 |
| 5 | Hết phần tra cứu: chạm "Đặt vé trên dsvn.vn" → bảng hướng dẫn chọn gì ở đó. Việc mua vé diễn ra ngoài ứng dụng | T10 | C01, C02 |

### Luồng 2 — Emma (NN): khách nước ngoài, tàu đêm

| Bước | Thao tác | Tính năng | Điểm đau |
|---|---|---|---|
| 1 | Máy để tiếng Anh → ứng dụng mở bằng tiếng Anh, hướng dẫn mở đầu | T12, T11 | F05, G12 |
| 2 | Gõ "Danang" không dấu → ra ga Đà Nẵng | T02 | F03, A08 |
| 3 | Kết quả có nhãn "Tàu đêm" (bản tiếng Anh: "Overnight") | T04 | E01, A02 |
| 4 | Chuyển sang Sơ đồ tuyến (không cần ô bản đồ) | T08 | B03, K09 |
| 5 | Bật giao diện tối | T13 | G08 |
| — | Nói rõ: tiếp theo là N01 (báo thức xuống ga) và N06 (thẻ đưa tài xế) | — | B02, F08 |

### Luồng 3 — Anh Hùng (ĐĐ) + sự cố Hải Vân

**Điều kiện:** đã đăng nhập sẵn; bản dựng EAS đã kiểm trên điện thoại. Chạy `pnpm demo`, kịch bản trong `docs/demo/live-incident.md`.

| Bước | Thao tác | Tính năng | Điểm đau |
|---|---|---|---|
| 1 | Theo dõi chuyến tàu mẹ đi | L01 | H04 |
| 2 | Thẻ trực tiếp: lý trình, "Vị trí ước tính · cập nhật HH:MM", nhãn "Giờ demo" | L02, L07 | B01, A09 |
| 3 | Bước đồng hồ demo: tàu chậm → thông báo (một lần, chỉ khi đổi ≥10 phút) | L05 | H01, G11 |
| 4 | Mở trang sự cố: đã ghi nhận → đang khắc phục | L04 | H07, H08 |
| 5 | Đã thông tuyến → giờ dự kiến mới ở ga Sài Gòn | L04, L02 | H04 |

---

## 9. Kế hoạch kiểm định (Test)

Mục tiêu: chuyển giả thuyết mức C thành A hoặc loại bỏ, và chỉnh lại thứ tự MoSCoW. Phục vụ CLO3.

### 9.1 Khảo sát (Google Forms, khoảng 15 câu, 10 phút)

1. Bạn thuộc nhóm nào? (SV / khách nước ngoài / đi công tác / gia đình / người đón-tiễn / người cao tuổi / khác)
2. Bạn đi tàu bao nhiêu lần một năm?
3. Lần gần nhất bạn đi tàu là khi nào, tuyến nào?
4. Bạn mua vé qua kênh nào? (nhiều lựa chọn: dsvn.vn, VNeID, ứng dụng "Vé tàu", ví điện tử, đại lý, quầy ga, người quen, nhóm mạng xã hội)
5. Bạn tra giờ tàu ở đâu?
6–10. Đánh giá 1–5 (Likert) mức khó chịu của 20 điểm đau hàng đầu, chia 5 nhóm câu theo giai đoạn S2, S4, S6–S7, S8, S9
11. Bạn đã từng gặp trang bán vé giả hoặc cò vé chưa?
12. Bạn đã từng phải đón/chờ người đi tàu bị chậm chưa? Chờ bao lâu?
13. Chọn 3 tính năng bạn muốn nhất (danh sách T, L, N viết bằng lời thường)
14. Lần đi tàu gần nhất, điều gì khó khăn nhất? (câu mở)
15. Bạn có đồng ý tham gia phỏng vấn/kiểm thử 30 phút không? (để lại liên hệ — tùy chọn, có xin đồng ý xử lý dữ liệu)

**Mục tiêu mẫu:** ≥30 SV, ≥10 NN, ≥10 DP/ĐĐ. Bản tiếng Anh cho NN.

### 9.2 Phỏng vấn

- 5–6 người cho mỗi nhóm chính (SV, NN, DP) và 3 người ĐĐ.
- Kỹ thuật sự cố then chốt (Critical Incident Technique, Flanagan 1954): "Hãy kể lần gần nhất bạn gặp khó khăn khi đi tàu", rồi đi lần lượt theo 9 giai đoạn S1–S9.
- Ghi âm khi được đồng ý; mã hóa câu trả lời theo ID điểm đau; điểm đau mới được thêm với ID tiếp theo trong nhóm.

### 9.3 Kiểm thử khả dụng

- 5 người mỗi nhóm (Nielsen & Landauer 1993), nói to suy nghĩ (think-aloud).
- 5 nhiệm vụ theo kịch bản demo:
  1. Tìm tàu tối thứ Sáu từ Hà Nội đi Huế (bằng tìm kiếm hoặc Bol).
  2. Cho biết tàu SE1 đến Huế ngày nào, giờ nào, và giờ đó có phải giờ chính thức không.
  3. Tìm ga Đà Nẵng khi gõ "Danang" và mở sơ đồ tuyến.
  4. Theo dõi một chuyến và cho biết tàu đang chậm bao nhiêu phút (bật kịch bản Hải Vân).
  5. Đi đến trang mua vé chính thức.
- Đo: tỷ lệ hoàn thành, thời gian, số lỗi; SUS (Brooke 1996), mục tiêu ≥68.

### 9.4 Giả thuyết mức C cần kiểm định trước (ưu tiên theo S × độ lan)

<!--HYPOTHESES-->
1. **A10** — Không có thông tin tiện ích ở ga và trên tàu (S 4, 5 nhóm)
2. **A12** — Lo AI "bịa" giờ tàu (S 6, 3 nhóm)
3. **E02** — Giá thay đổi theo tàu, hạng, tầng, ngày, khuyến mãi (S 6, 3 nhóm)
4. **G02** — Kỹ năng số thấp (S 6, 3 nhóm)
5. **H09** — Chính mình đến ga muộn (S 6, 3 nhóm)
6. **B07** — Hết pin trên chuyến >30 giờ (S 4, 3 nhóm)
7. **C10** — Đặt vé cho cha mẹ, người thân (S 4, 3 nhóm)
8. **D04** — Dịch vụ quanh ga: gửi hành lý, ăn uống, điểm đón xe công nghệ (S 4, 3 nhóm)
9. **G05** — Điện thoại cũ, mạng chậm (S 4, 3 nhóm)
10. **I08** — Khoảng cách số trong gia đình: con đặt vé, cha mẹ không tự theo dõi được (S 4, 3 nhóm)
11. **A07** — Không hỏi được bằng ngôn ngữ tự nhiên (S 3, 4 nhóm)
12. **H07** — Không biết sự cố đang ở giai đoạn nào, khi nào thông tuyến (S 3, 4 nhóm)
13. **I07** — Không có kênh phản hồi/khiếu nại rõ ràng (S 1, 12 nhóm)
14. **E01** — Khó so sánh các tàu theo thời gian chạy, giờ đi/đến, có qua đêm không (S 3, 3 nhóm)
15. **F03** — Gõ không dấu hoặc khác chính tả (S 3, 3 nhóm)

Tổng cộng 46 điểm đau mức C; 15 mục trên được đưa vào phần Likert của khảo sát (câu 6–10) cùng 5 mục mức A/B có S × độ lan cao nhất.
<!--/HYPOTHESES-->

### 9.5 Sau kiểm định

Chuyển các mục C đã được xác nhận lên A (ghi nguồn là khảo sát/phỏng vấn), loại các mục bị bác bỏ, cập nhật lại mức nghiêm trọng bằng dữ liệu thật và sắp xếp lại MoSCoW.

---

## 10. Nguồn tham khảo

Kiểm tra lần cuối: 18/12/2026. "Cũ" = bài trước 2024, chỉ chứng minh vấn đề đã từng xảy ra.

**Thiên tai, sự cố, chuyển tải**
- R1 — Bộ Xây dựng, "Ngành Đường sắt nỗ lực phòng chống, khắc phục hậu quả thiên tai", 16/12/2025. https://moc.gov.vn/vn/tin-tuc/1184/90387/nganh-duong-sat-no-luc-phong-chong--khac-phuc-hau-qua-thien-tai.aspx (năm 2025: dừng 121 đoàn tàu khách, 117 đoàn tàu hàng, chuyển tải 8.454 lượt khách, hoàn trả 39.000 vé)
- R2 — Báo Hà Tĩnh, "Điều xe trung chuyển hành khách khi đường sắt Bắc - Nam qua Hà Tĩnh bị sạt lở", 30/10/2023. https://baohatinh.vn/dieu-xe-trung-chuyen-hanh-khach-khi-duong-sat-bac-nam-qua-ha-tinh-bi-sat-lo-post256489.html
- R3 — VOH, "Đường sắt Bắc - Nam 'đứt mạch' sau bão 13", 07/11/2025. https://voh.com.vn/xa-hoi/duong-sat-bac-nam-dut-mach-sau-bao-13-634416.html
- R4 — VOH, "Tuyến đường sắt Bắc-Nam khôi phục sau 4 ngày gián đoạn do bão số 13", 11/11/2025. https://voh.com.vn/xa-hoi/tuyen-duong-sat-bac-nam-khoi-phuc-sau-4-ngay-gian-doan-do-bao-so-13-636358.html
- R5 — Tuổi Trẻ, "Tàu hàng trật bánh trên đèo Hải Vân, đường sắt Bắc - Nam tê liệt", 14/03/2026. https://tuoitre.vn/tau-hang-trat-banh-tren-deo-hai-van-duong-sat-bac-nam-te-liet-20260314105036958.htm
- R6 — Nhân Dân, "Khẩn trương khắc phục sự cố sạt lở hầm đường sắt khu vực qua đèo Cả", 13/04/2024. https://nhandan.vn/ocop/khan-truong-khac-phuc-su-co-sat-lo-ham-duong-sat-khu-vuc-qua-deo-ca-post804572.html

**Lừa đảo, vé giả, cò vé, taxi**
- R7 — Báo Văn hóa, "Vé tàu Tết giá rẻ tràn lan trên mạng, công an cảnh báo bẫy mất tiền cọc", 18/01/2026. https://baovanhoa.vn/phap-luat/ve-tau-tet-gia-re-tran-lan-tren-mang-cong-an-canh-bao-bay-mat-tien-coc-198345.html
- R8 — VOH, "Mua vé tàu Tết Ất Tỵ 2025, đừng để sập bẫy vé giả", 29/11/2024. https://voh.com.vn/giao-thong/mua-ve-tau-tet-at-ty-2025-dung-de-sap-bay-ve-gia-567183.html
- R9 — Báo Lào Cai, "Cảnh báo lừa đảo khi mua vé tàu, xe, máy bay dịp Tết 2027", 14/12/2026. https://baolaocai.vn/canh-bao-lua-dao-khi-mua-ve-tau-xe-may-bay-dip-tet-2027-post917063.html
- R14 — Tiền Phong, "Bất lực trước taxi 'máy chém'! (P1)", 28/05/2013 (cũ). https://tienphong.vn/xa-hoi/629129/Bat-luc-truoc-taxi-may-chem-tpp.html
- R22 — SGGP, "'Cò' vé công khai tại ga Sài Gòn", 17/01/2019 (cũ). https://www.sggp.org.vn/co-ve-cong-khai-tai-ga-sai-gon-post506272.html

**Khách nước ngoài** (mức B: Vexere là đơn vị bán vé; phân tích 485 bài đăng công khai, không phải khảo sát đại diện)
- R10 — VietNamNet, "Foreign tourists face booking hurdles on Vietnam's trains, Vexere finds", 05/11/2026. https://vietnamnet.vn/en/foreign-tourists-face-booking-hurdles-on-vietnam-s-trains-vexere-finds-2571439.html
- R11 — VietNamNet, "Vexere shares 5 checks for booking Vietnam train tickets safely", 08/10/2026. https://vietnamnet.vn/en/vexere-shares-5-checks-for-booking-vietnam-train-tickets-safely-2562978.html
- R12 — Tuổi Trẻ News, "Lack of English-language signage, announcement may drive tourists away from Ho Chi Minh City", 02/01/2018 (cũ). https://tuoitrenews.vn/news/society/20180102/lack-of-englishlanguage-signage-announcement-may-drive-tourists-away-from-ho-chi-minh-city/43422.html
- R13 — The Man in Seat 61, "Train travel in Vietnam", cập nhật 30/11/2026. https://www.seat61.com/vietnam.htm

**Kênh bán vé và quy định**
- R15 — Nhân Dân, "Đoàn tàu 'Hoa Phượng Đỏ', điểm nhấn của du lịch Hải Phòng", 03/05/2025. https://nhandan.vn/doan-tau-hoa-phuong-do-diem-nhan-cua-du-lich-hai-phong-post876985.html
- R16 — VietNamNet, "VNeID railway ticketing goes official from November 9", 10/11/2026. https://vietnamnet.vn/en/vneid-railway-ticketing-goes-official-from-november-9-2573441.html
- R17 — Tuổi Trẻ, "Từ ngày 15-5, hành khách có thể đổi vé tàu trực tuyến", 14/05/2026. https://tuoitre.vn/tu-ngay-15-5-hanh-khach-co-the-doi-ve-tau-truc-tuyen-2026051417343465.htm
- R18 — Nhân Dân, "Ngành đường sắt triển khai đổi vé trực tuyến, không cần ra ga", 14/05/2026. https://nhandan.vn/ocop/nganh-duong-sat-trien-khai-doi-ve-truc-tuyen-khong-can-ra-ga-post962125.html
- R19 — Thông tư 09/2018/TT-BGTVT về vận tải hành khách, hành lý trên đường sắt quốc gia (hiệu lực 01/07/2018; "còn hiệu lực" theo VCCI khi kiểm tra). https://vcci.com.vn/van-ban-phap-luat/thong-tu-092018tt-bgtvt-quy-dinh-ve-van-tai-hanh-khach-hanh-ly-tren-duong-sat-quoc-gia-va-duong-sat-chuyen-dung-co-noi-ray-voi-duong-sat-quoc-gia
- R20 — Bộ Xây dựng, "Giảm giá vé tàu cho tân sinh viên đi nhập học năm 2026", 12/08/2026. https://moc.gov.vn/vn/tin-tuc/1184/96257/giam-gia-ve-tau-cho-tan-sinh-vien-di-nhap-hoc-nam-2026.aspx
- R21 — Nghị định 16/2026/NĐ-CP hướng dẫn Luật Đường sắt, Chương 3 Mục 2 (Đ40–41), ban hành 14/01/2026; bản trên trang thứ cấp, **cần đối chiếu Công báo**. https://hethongphapluat.com/nghi-dinh-16-2026-nd-cp-huong-dan-luat-duong-sat/chuong-3/muc-2

**Dữ liệu và quyết định của đồ án**
- R24 — giotaugiave.dsvn.vn (API `/api/banggiotau`, lấy ngày 26/11/2026) và `data/curated/SOURCES.md`.
- R25 — `docs/adr/0001-schedule-time-model.md`.
- R26 — `docs/adr/0003-live-status-simulated-feed.md`.
- R27 — `docs/superpowers/specs/2026-12-11-redesign-design.md`.
- R28 — `docs/adr/0002-assistant-llm-provider.md`.

**Chuẩn, giáo trình, phương pháp**
- R30 — Woolery, E. *Design Thinking Handbook*. InVision.
- R31 — ISO 9241-210:2019. Ergonomics of human-system interaction — Human-centred design for interactive systems.
- R32 — ISO/IEC 25010:2023. Systems and software Quality Requirements and Evaluation (SQuaRE) — Product quality model.
- R33 — Bài giảng ET3262, tình huống RailWatch (kịch bản "Bao giờ thì tàu đến?", yêu cầu phi chức năng về dữ liệu cũ, user story, MoSCoW).
- R34 — Sommerville, I. (2016). *Software Engineering*, 10th ed. Pearson; Pressman, R. & Maxim, B. (2020). *Software Engineering: A Practitioner's Approach*, 9th ed. McGraw-Hill; ISO/IEC/IEEE 12207.
- R35 — Wasserman, A. I. (2010). Software engineering issues for mobile application development. *FoSER '10*.
- R36 — W3C. Web Content Accessibility Guidelines (WCAG) 2.2.
- R37 — OWASP. Mobile Application Security Verification Standard (MASVS) v2.
- R38 — Gothelf, J. & Seiden, J. *Lean UX* (proto-persona).
- R39 — Flanagan, J. C. (1954). The critical incident technique. *Psychological Bulletin*, 51(4).
- R40 — Nielsen, J. & Landauer, T. K. (1993). A mathematical model of the finding of usability problems. *INTERCHI '93*.
- R41 — Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In *Usability Evaluation in Industry*.
