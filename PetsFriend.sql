SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- 1. Người dùng (Customer, Staff, Admin)
CREATE TABLE IF NOT EXISTS Users (
    UserId INT AUTO_INCREMENT PRIMARY KEY,
    Username VARCHAR(50) NULL,
    FullName VARCHAR(120) NOT NULL,
    Email VARCHAR(150) NOT NULL UNIQUE,
    Phone VARCHAR(20) NULL,
    Gender VARCHAR(15) NULL,
    PasswordHash VARCHAR(255) NOT NULL,
    Role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (Role IN ('customer', 'staff', 'admin')),
    Status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (Status IN ('active', 'inactive', 'banned')),
    AuthProvider VARCHAR(20) NOT NULL DEFAULT 'local',
    ProviderId VARCHAR(120) NULL,
    HasLocalPassword TINYINT(1) NOT NULL DEFAULT 1,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Sổ địa chỉ (Dành cho thành viên đã đăng nhập)
CREATE TABLE IF NOT EXISTS UserAddresses (
    AddressId INT AUTO_INCREMENT PRIMARY KEY,
    UserId INT NOT NULL,
    Label VARCHAR(60) NOT NULL,
    RecipientName VARCHAR(120) NOT NULL,
    Phone VARCHAR(20) NOT NULL,
    FullAddress VARCHAR(300) NOT NULL,
    IsDefault TINYINT(1) NOT NULL DEFAULT 0,
    CONSTRAINT FK_UserAddresses_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Danh mục sản phẩm
CREATE TABLE IF NOT EXISTS Categories (
    CategoryCode VARCHAR(30) PRIMARY KEY, -- food, hygiene, bed, backpack, spa
    Name VARCHAR(100) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Sản phẩm
CREATE TABLE IF NOT EXISTS Products (
    ProductId VARCHAR(60) PRIMARY KEY,
    Brand VARCHAR(100) NOT NULL,
    Name VARCHAR(200) NOT NULL,
    ShortDesc VARCHAR(400) NULL,
    CategoryCode VARCHAR(30) NOT NULL,
    SubType VARCHAR(100) NULL,
    PetType VARCHAR(10) NOT NULL DEFAULT 'both' CHECK (PetType IN ('dog', 'cat', 'both')),
    Sizes VARCHAR(200) NULL,
    Price DECIMAL(18,0) NOT NULL CHECK (Price >= 0),
    OriginalPrice DECIMAL(18,0) NULL,
    PrimaryImage VARCHAR(500) NOT NULL,
    StockCount INT NOT NULL DEFAULT 0 CHECK (StockCount >= 0),
    IsFeatured TINYINT(1) NOT NULL DEFAULT 0,
    IsActive TINYINT(1) NOT NULL DEFAULT 1,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Products_Categories FOREIGN KEY (CategoryCode) REFERENCES Categories(CategoryCode)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Đánh giá sản phẩm
CREATE TABLE IF NOT EXISTS ProductReviews (
    ReviewId INT AUTO_INCREMENT PRIMARY KEY,
    ProductId VARCHAR(60) NOT NULL,
    UserId INT NULL,
    AuthorName VARCHAR(120) NOT NULL,
    PetTag VARCHAR(100) NULL,
    Rating TINYINT UNSIGNED NOT NULL CHECK (Rating BETWEEN 1 AND 5),
    Comment VARCHAR(1000) NOT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_ProductReviews_Products FOREIGN KEY (ProductId) REFERENCES Products(ProductId) ON DELETE CASCADE,
    CONSTRAINT FK_ProductReviews_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Đơn hàng (UserId = NULL cho Khách vãng lai không cần đăng nhập)
CREATE TABLE IF NOT EXISTS Orders (
    OrderId INT AUTO_INCREMENT PRIMARY KEY,
    OrderCode VARCHAR(20) NOT NULL UNIQUE,
    UserId INT NULL,
    IsGuest TINYINT(1) NOT NULL DEFAULT 1,
    CustomerName VARCHAR(120) NOT NULL,
    CustomerPhone VARCHAR(20) NOT NULL,
    CustomerEmail VARCHAR(150) NULL,
    DeliveryMethod VARCHAR(20) NOT NULL CHECK (DeliveryMethod IN ('delivery', 'pickup')),
    ShippingAddress VARCHAR(350) NOT NULL,
    PaymentMethod VARCHAR(20) NOT NULL CHECK (PaymentMethod IN ('vnpay', 'momo', 'cod')),
    PaymentStatus VARCHAR(20) NOT NULL DEFAULT 'unpaid' CHECK (PaymentStatus IN ('unpaid', 'paid', 'failed', 'refunded')),
    PaidAt DATETIME NULL,
    OrderStatus VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (OrderStatus IN ('pending', 'confirmed', 'shipping', 'completed', 'cancelled')),
    OrderSource VARCHAR(20) NOT NULL DEFAULT 'online' CHECK (OrderSource IN ('online', 'pos')),
    TotalAmount DECIMAL(18,0) NOT NULL CHECK (TotalAmount >= 0),
    StaffName VARCHAR(120) NULL,
    ConfirmToken VARCHAR(120) NULL,
    CustomerConfirmedAt DATETIME NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX IX_Orders_Lookup (OrderCode, CustomerPhone),
    CONSTRAINT FK_Orders_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Chi tiết đơn hàng
CREATE TABLE IF NOT EXISTS OrderItems (
    OrderItemId INT AUTO_INCREMENT PRIMARY KEY,
    OrderId INT NOT NULL,
    ProductId VARCHAR(60) NULL,
    ProductName VARCHAR(200) NOT NULL,
    ProductImage VARCHAR(500) NOT NULL,
    VariantLabel VARCHAR(100) NULL,
    UnitPrice DECIMAL(18,0) NOT NULL CHECK (UnitPrice >= 0),
    Quantity INT NOT NULL CHECK (Quantity > 0),
    CONSTRAINT FK_OrderItems_Orders FOREIGN KEY (OrderId) REFERENCES Orders(OrderId) ON DELETE CASCADE,
    CONSTRAINT FK_OrderItems_Products FOREIGN KEY (ProductId) REFERENCES Products(ProductId) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Gói dịch vụ Spa
CREATE TABLE IF NOT EXISTS SpaPackages (
    PackageId VARCHAR(30) PRIMARY KEY,
    Name VARCHAR(150) NOT NULL,
    Description VARCHAR(400) NULL,
    Price DECIMAL(18,0) NOT NULL CHECK (Price >= 0),
    DurationLabel VARCHAR(50) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Đặt lịch Spa
CREATE TABLE IF NOT EXISTS ServiceBookings (
    BookingId INT AUTO_INCREMENT PRIMARY KEY,
    BookingCode VARCHAR(20) NOT NULL UNIQUE,
    UserId INT NULL,
    PackageId VARCHAR(30) NULL,
    ServiceName VARCHAR(150) NOT NULL,
    PetNameOrType VARCHAR(120) NOT NULL,
    BookingDate DATE NOT NULL,
    TimeSlot VARCHAR(40) NOT NULL,
    Price DECIMAL(18,0) NOT NULL CHECK (Price >= 0),
    Status VARCHAR(20) NOT NULL DEFAULT 'upcoming' CHECK (Status IN ('upcoming', 'completed', 'cancelled')),
    CustomerName VARCHAR(120) NOT NULL,
    CustomerPhone VARCHAR(20) NOT NULL,
    StaffName VARCHAR(120) NULL,
    Note VARCHAR(400) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_ServiceBookings_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE SET NULL,
    CONSTRAINT FK_ServiceBookings_Packages FOREIGN KEY (PackageId) REFERENCES SpaPackages(PackageId) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Tin nhắn liên hệ
CREATE TABLE IF NOT EXISTS ContactMessages (
    MessageId INT AUTO_INCREMENT PRIMARY KEY,
    SenderName VARCHAR(120) NOT NULL,
    SenderPhone VARCHAR(20) NOT NULL,
    Topic VARCHAR(150) NOT NULL,
    Message VARCHAR(1000) NOT NULL,
    Status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (Status IN ('new', 'replied', 'closed')),
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Sản phẩm yêu thích của hội viên (Wishlist)
CREATE TABLE IF NOT EXISTS UserWishlists (
    UserId INT NOT NULL,
    ProductId VARCHAR(60) NOT NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (UserId, ProductId),
    CONSTRAINT FK_UserWishlists_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE CASCADE,
    CONSTRAINT FK_UserWishlists_Products FOREIGN KEY (ProductId) REFERENCES Products(ProductId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Danh sách nhân viên trực ca
CREATE TABLE IF NOT EXISTS StaffRoster (
    StaffId INT AUTO_INCREMENT PRIMARY KEY,
    StaffName VARCHAR(120) NOT NULL UNIQUE,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 13. Ma trận phân quyền tài khoản staff dùng chung
CREATE TABLE IF NOT EXISTS StaffPermissions (
    PermKey VARCHAR(50) PRIMARY KEY,
    IsAllowed TINYINT(1) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 14. Cấu hình cổng thanh toán (COD / VNPay / MoMo)
CREATE TABLE IF NOT EXISTS PaymentGatewayConfigs (
    Gateway VARCHAR(20) PRIMARY KEY CHECK (Gateway IN ('cod', 'vnpay', 'momo')),
    DisplayName VARCHAR(100) NOT NULL,
    IsEnabled TINYINT(1) NOT NULL DEFAULT 1,
    Environment VARCHAR(20) NOT NULL DEFAULT 'sandbox' CHECK (Environment IN ('sandbox', 'production')),
    MerchantCode VARCHAR(100) NULL,
    AccessKey VARCHAR(200) NULL,
    SecretKey VARCHAR(300) NULL,
    Note VARCHAR(400) NULL,
    UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 15. Lịch sử giao dịch thanh toán của đơn hàng
CREATE TABLE IF NOT EXISTS PaymentTransactions (
    TransactionId INT AUTO_INCREMENT PRIMARY KEY,
    OrderId INT NOT NULL,
    TxnRef VARCHAR(60) NOT NULL UNIQUE,
    Gateway VARCHAR(20) NOT NULL CHECK (Gateway IN ('vnpay', 'momo', 'cod', 'cash', 'manual')),
    Amount DECIMAL(18,0) NOT NULL CHECK (Amount >= 0),
    Status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (Status IN ('pending', 'success', 'failed', 'refunded')),
    BankCode VARCHAR(30) NULL,
    GatewayTransNo VARCHAR(60) NULL,
    ResponseCode VARCHAR(20) NULL,
    PayUrl VARCHAR(2000) NULL,
    Note VARCHAR(400) NULL,
    RawData LONGTEXT NULL,
    CreatedBy VARCHAR(120) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX IX_PaymentTransactions_Order (OrderId, CreatedAt),
    CONSTRAINT FK_PaymentTransactions_Orders FOREIGN KEY (OrderId) REFERENCES Orders(OrderId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 16. Bảng dịch vụ mở rộng
CREATE TABLE IF NOT EXISTS Services (
    Id VARCHAR(30) NOT NULL PRIMARY KEY,
    Name VARCHAR(150) NOT NULL,
    Description VARCHAR(500) NULL,
    Price INT NOT NULL CHECK (Price >= 0),
    Duration VARCHAR(30) NULL,
    IsPopular TINYINT(1) NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 17. Bảng lịch hẹn mở rộng
CREATE TABLE IF NOT EXISTS Bookings (
    Id VARCHAR(30) NOT NULL PRIMARY KEY,
    ServiceId VARCHAR(30) NULL,
    ServiceName VARCHAR(150) NOT NULL,
    PetName VARCHAR(100) NOT NULL,
    BookingDate DATE NOT NULL,
    TimeSlot VARCHAR(30) NOT NULL,
    Price INT NOT NULL CHECK (Price >= 0),
    Status VARCHAR(20) NOT NULL DEFAULT 'upcoming' CHECK (Status IN ('upcoming', 'completed', 'cancelled')),
    Note VARCHAR(500) NULL,
    CustomerName VARCHAR(100) NULL,
    CustomerPhone VARCHAR(30) NULL,
    StaffName VARCHAR(100) NULL,
    CreatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT FK_Bookings_Services FOREIGN KEY (ServiceId) REFERENCES Services(Id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 18. Bảng cấu hình thông tin cửa hàng
CREATE TABLE IF NOT EXISTS StoreSettings (
    Id INT NOT NULL PRIMARY KEY CHECK (Id = 1),
    StoreName VARCHAR(200) NOT NULL,
    StreetAddress VARCHAR(200) NULL,
    District VARCHAR(100) NULL,
    City VARCHAR(100) NULL,
    Hotline VARCHAR(30) NULL,
    Phone VARCHAR(30) NULL,
    Email VARCHAR(150) NULL,
    ZaloUrl VARCHAR(300) NULL,
    FacebookUrl VARCHAR(300) NULL,
    Hours VARCHAR(100) NULL,
    Timezone VARCHAR(100) NULL,
    Currency VARCHAR(30) NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 19. Giỏ hàng lưu trữ theo tài khoản thành viên
CREATE TABLE IF NOT EXISTS UserCartItems (
    CartItemId INT AUTO_INCREMENT PRIMARY KEY,
    UserId INT NOT NULL,
    ProductId VARCHAR(60) NOT NULL,
    VariantLabel VARCHAR(100) NOT NULL DEFAULT 'Tiêu chuẩn',
    ProductName VARCHAR(200) NOT NULL,
    ProductImage VARCHAR(500) NOT NULL,
    UnitPrice DECIMAL(18,0) NOT NULL,
    Quantity INT NOT NULL DEFAULT 1,
    UpdatedAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY UQ_UserCart_ProductVariant (UserId, ProductId, VariantLabel),
    INDEX IX_UserCartItems_User (UserId),
    CONSTRAINT FK_UserCartItems_Users FOREIGN KEY (UserId) REFERENCES Users(UserId) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================================
-- Dữ liệu mẫu (Seed Data)
-- ============================================================================

-- 1. Tài khoản mẫu
INSERT IGNORE INTO Users (Username, FullName, Email, Phone, PasswordHash, Role, Gender, Status) VALUES
('admin', 'Trịnh Anh Khoa', 'admin@pethub.vn', '0909 123 456', 'Admin@123', 'admin', 'Nam', 'active'),
('staff', 'Linh Phạm', 'staff@pethub.vn', '0909 686 868', 'Staff@123', 'staff', 'Nữ', 'active'),
(NULL, 'Trịnh Anh Khoa', 'khoa.trinh@pethub.vn', '0909 123 456', '123456', 'customer', 'Nam', 'active');

-- 2. Địa chỉ mặc định cho tài khoản Customer
INSERT INTO UserAddresses (UserId, Label, RecipientName, Phone, FullAddress, IsDefault)
SELECT u.UserId, 'Nhà riêng', u.FullName, u.Phone, '128 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh', 1
FROM Users u
WHERE u.Email = 'khoa.trinh@pethub.vn'
  AND NOT EXISTS (SELECT 1 FROM UserAddresses a WHERE a.UserId = u.UserId);

-- 3. Danh mục sản phẩm
INSERT IGNORE INTO Categories (CategoryCode, Name) VALUES
('food',     'Dinh dưỡng & Pate'),
('hygiene',  'Thuốc & Làm đẹp'),
('bed',      'Nệm & Không gian nghỉ'),
('backpack', 'Balo & Phụ kiện'),
('spa',      'Dịch vụ chăm sóc');

-- 4. Sản phẩm mẫu (30 sản phẩm đồng bộ 100% với product-images/ và mockData.ts)
INSERT IGNORE INTO Products (ProductId, Brand, Name, ShortDesc, CategoryCode, SubType, PetType, Sizes, Price, OriginalPrice, PrimaryImage, StockCount, IsFeatured) VALUES
('prod-rc-mini', 'ROYAL CANIN', 'Hạt dinh dưỡng cho chó giống nhỏ Mini Adult', 'Công thức cân bằng năng lượng, hỗ trợ tiêu hóa và duy trì bộ lông óng mượt cho chó giống nhỏ.', 'food', 'Dinh dưỡng & Hạt khô', 'dog', '2 kg, 4 kg, 8 kg', 389000, 489000, '/uploads/products/01-hat-royal-canin-mini-adult/1.jpg', 45, 1),
('prod-rc-kitten', 'ROYAL CANIN', 'Hạt dinh dưỡng cho mèo con Kitten', 'Hạt dinh dưỡng chuyên biệt cho mèo con từ 4 đến 12 tháng tuổi phát triển khung xương và hệ miễn dịch.', 'food', 'Dinh dưỡng & Hạt khô', 'cat', '400g, 2 kg, 4 kg', 465000, NULL, '/uploads/products/02-hat-royal-canin-kitten/1.jpg', 50, 1),
('prod-gourmet-chicken-pate', 'FELINE FEAST', 'Pate tươi cho mèo thịt gà xé & cá ngừ hấp (Lon 160g)', '100% ức gà tươi xé sợi hòa quyện cá ngừ đại dương tươi ngon, bổ sung độ ẩm phòng ngừa sỏi tiết niệu.', 'food', 'Pate & Bánh thưởng', 'cat', 'Lon 160g, Lốc 6 lon, Thùng 24 lon', 38000, 45000, '/uploads/products/03-pate-feline-feast-ga-ca-ngu/1.jpg', 80, 1),
('prod-meo-tuna', 'ME-O', 'Hạt dinh dưỡng cho mèo trưởng thành vị cá biển', 'Thức ăn hạt cho mèo trưởng thành vị cá biển đậm đà, bổ sung Taurine cho đôi mắt sáng tinh anh.', 'food', 'Dinh dưỡng & Hạt khô', 'cat', '1.2 kg, 3 kg, 7 kg', 99000, 129000, '/uploads/products/04-hat-me-o-ca-bien/1.jpg', 65, 1),
('prod-pedigree-beef', 'PEDIGREE', 'Hạt dinh dưỡng cho chó lớn vị bò & rau củ', 'Thức ăn hạt khô cho chó trưởng thành chứa protein từ thịt bò thật kết hợp chất xơ từ rau củ tự nhiên.', 'food', 'Dinh dưỡng & Hạt khô', 'dog', '1.5 kg, 3 kg, 8 kg', 335000, 419000, '/uploads/products/05-hat-pedigree-thit-bo/1.jpg', 55, 1),
('prod-dentastix', 'DENTASTIX', 'Thanh gặm sạch răng cho chó giống nhỏ', 'Bánh thưởng chăm sóc răng miệng hình chữ X độc quyền giúp giảm đến 80% cao răng và mảng bám.', 'food', 'Pate & Bánh thưởng', 'dog', 'Gói 7 thanh (110g), Hộp 28 thanh', 85000, 115000, '/uploads/products/06-banh-gam-pedigree-dentastix/1.jpg', 70, 1),
('prod-whiskas-pate', 'WHISKAS', 'Pate mềm vị cá ngừ đại dương (Combo 24 gói)', 'Pate dạng thạch nước sốt ngon ngọt từ cá ngừ tươi cho mèo từ 1 tuổi kích thích ăn ngon miệng.', 'food', 'Pate & Bánh thưởng', 'cat', 'Hộp 12 gói, Thùng 24 gói', 320000, 375000, '/uploads/products/07-pate-whiskas-ca-ngu-tui/1.jpg', 120, 1),
('prod-nutri-dog', 'NUTRISOURCE', 'Hạt cao cấp vị thịt gà tươi & gạo lứt', 'Bổ sung lợi khuẩn Good 4 Life cho đường ruột khỏe và khả năng hấp thu tối đa.', 'food', 'Dinh dưỡng & Hạt khô', 'dog', '2,5 kg, 6 kg, 12 kg', 425000, 475000, '/uploads/products/22-hat-nutrisource-ga-gao-lut/1.jpg', 18, 0),
('prod-dog-shampoo', 'BOTANICAL PAW', 'Sữa tắm yến mạch & lô hội dịu nhẹ cho chó (500ml)', 'Chiết xuất yến mạch colloidal và nha đam giúp làm dịu da nhạy cảm, giảm rụng lông hiệu quả.', 'hygiene', 'Sữa tắm & Dưỡng lông', 'dog', 'Chai 500ml, Chai 1 Lít', 245000, NULL, '/uploads/products/08-sua-tam-cho-petsfriend-care/1.jpg', 38, 1),
('prod-yu-shampoo', 'YU CARE', 'Sữa tắm thảo mộc dịu nhẹ dưỡng lông cho mèo (400ml)', 'Dòng sữa tắm spa hương hoa anh đào và lô hội dành riêng cho làn da nhạy cảm của mèo cưng.', 'hygiene', 'Sữa tắm & Dưỡng lông', 'cat', '400 ml, 1000 ml', 265000, NULL, '/uploads/products/09-sua-tam-thao-moc-yu-care/1.jpg', 35, 0),
('prod-vet-antifungal-spray', 'VET CARE', 'Xịt đặc trị nấm da & viêm da cho chó (100ml)', 'Dung dịch kháng nấm Chlorhexidine & Ketoconazole làm dịu ngứa tức thì và phục hồi da.', 'hygiene', 'Thuốc & Điều trị', 'dog', '100 ml, 250 ml', 195000, 235000, '/uploads/products/10-xit-dac-tri-nam-vet-care/1.jpg', 30, 0),
('prod-vetderm-cream', 'VETDERM', 'Kem bôi trị nấm kẽ chân & vành tai cho mèo (20g)', 'Miconazole Nitrate 2% dịu nhẹ, đặc trị nấm kẽ chân, vành tai và vùng da nhạy cảm ở mèo.', 'hygiene', 'Thuốc & Điều trị', 'cat', 'Tuýp 20g, Combo 2 tuýp', 145000, 175000, '/uploads/products/11-kem-tri-nam-vetderm/1.jpg', 24, 0),
('prod-petguard-flea', 'PETGUARD', 'Thuốc nhỏ gáy phòng ve rận & bọ chét cho chó', 'Hộp 3 tuýp đơn liều bảo vệ liên tục 90 ngày, không thấm nước sau 24 giờ.', 'hygiene', 'Thuốc & Điều trị', 'dog', 'Dưới 10 kg (3 tuýp), 10–25 kg (3 tuýp)', 165000, NULL, '/uploads/products/12-thuoc-nho-gay-petguard/1.jpg', 27, 0),
('prod-epi-otic-ear', 'EPI-OTIC', 'Dung dịch vệ sinh tai thú y khử mùi Epi-Otic (125ml)', 'Làm sạch ráy tai, khử mùi hôi và cân bằng pH ống tai dịu nhẹ cho chó mèo.', 'hygiene', 'Thuốc & Điều trị', 'both', 'Chai 125 ml, Combo 2 chai', 215000, 255000, '/uploads/products/27-dung-dich-ve-sinh-tai-epi-otic/1.jpg', 33, 0),
('prod-grooming-brush', 'FURMINATOR', 'Lược chải gỡ rối & giảm rụng lông cho chó mèo', 'Răng thép không gỉ bo tròn đầu massage da, loại bỏ tới 90% lông rụng và lông chết.', 'hygiene', 'Sữa tắm & Dưỡng lông', 'both', 'Size S, Size M', 175000, 210000, '/uploads/products/28-luoc-chai-long-massage-furminator/1.jpg', 41, 1),
('prod-cloud-bed', 'PETSFRIEND HOME', 'Nệm tròn lông cừu Cloud Comfort cho chó', 'Vỏ cotton pha lông cừu mềm mại, ruột bông 3D giữ form êm ái quanh năm.', 'bed', 'Giường - Nệm - Thảm', 'dog', 'Size S (50cm), Size M (60cm), Size L (75cm)', 590000, NULL, '/uploads/products/13-nem-tron-long-cuu-cloud-comfort/1.jpg', 15, 1),
('prod-rattan-bed', 'PETSFRIEND HOME', 'Ổ nệm mây kháng khuẩn đế chống trượt cho mèo', 'Khung thoáng khí kết hợp đệm bông kháng khuẩn, phù hợp khí hậu nhiệt đới.', 'bed', 'Giường - Nệm - Thảm', 'cat', 'Size M, Size L', 550000, NULL, '/uploads/products/14-o-nem-may-khang-khuan-cho-meo/1.png', 14, 0),
('prod-dog-orthopedic-bed', 'PETSFRIEND HOME', 'Giường nệm chữ nhật memory foam nâng đỡ xương cho chó', 'Lõi foam đàn hồi cao hỗ trợ khớp hông cho chó trung và lớn, bọc vải nhung gân thoáng khí.', 'bed', 'Giường - Nệm - Thảm', 'dog', 'Size M (75 × 55cm), Size L (90 × 70cm)', 790000, 890000, '/uploads/products/15-giuong-nem-memory-foam-cho-cho/1.png', 15, 0),
('prod-dog-cage', 'PETSFRIEND HOME', 'Lồng chuồng chó sơn tĩnh điện gấp gọn khay nhựa', 'Khung thép nan dày phủ sơn tĩnh điện chống gỉ, hai cửa ra vào kèm khay đáy rút.', 'bed', 'Lồng - Chuồng', 'dog', 'Size M (76cm), Size L (92cm), Size XL (108cm)', 680000, NULL, '/uploads/products/16-long-chuong-cho-son-tinh-dien/1.jpg', 19, 1),
('prod-cat-cage', 'PETSFRIEND HOME', 'Chuồng mèo biệt thự nhiều tầng sơn tĩnh điện kèm võng', 'Không gian 3 tầng rộng rãi có sàn gỗ và võng ngủ treo êm ái cho từ 1–3 bé mèo.', 'bed', 'Lồng - Chuồng', 'cat', '2 Tầng (90cm), 3 Tầng Villa (115cm)', 1250000, 1490000, '/uploads/products/17-chuong-meo-biet-thu-nhieu-tang/1.jpg', 11, 0),
('prod-cat-plush-bed', 'PETSFRIEND HOME', 'Giường nệm tròn lông cừu ấm áp cho mèo', 'Lòng nệm sâu ôm trọn cơ thể mèo, mang lại cảm giác an toàn và giữ ấm tuyệt đối.', 'bed', 'Giường - Nệm - Thảm', 'cat', 'Size S (45cm), Size M (55cm)', 420000, NULL, '/uploads/products/25-giuong-nem-long-cuu-cho-meo/1.jpg', 27, 1),
('prod-cat-tree', 'PETSFRIEND HOME', 'Nhà cây trụ cào móng Cat Tree nhiều tầng kèm ổ ngủ', 'Trụ quấn thừng sisal tự nhiên bền chắc kết hợp ổ ngủ nhung êm ái cho mèo leo trèo.', 'bed', 'Giường - Nệm - Thảm', 'cat', '2 Tầng (85cm), 3 Tầng (125cm)', 890000, 1050000, '/uploads/products/29-nha-cay-tru-cao-mong-cat-tree/1.jpg', 14, 1),
('prod-travel-bag', 'PET TRAVEL', 'Balo phi hành gia vận chuyển mèo chống sốc', 'Khung cứng giữ dáng, lưới thoáng 3 mặt giúp mèo cưng thoải mái khi ra ngoài.', 'backpack', 'Địu - Balo - Túi xách', 'cat', 'Tiêu chuẩn (< 6kg), Mở rộng (< 8kg)', 520000, 580000, '/uploads/products/18-balo-phi-hanh-gia-van-chuyen-meo/1.jpg', 12, 0),
('prod-dog-carrier', 'PET TRAVEL', 'Balo & Đai vận chuyển chó dạo phố thoáng khí', 'Đệm ngực êm ái kết hợp lưới chịu lực chống sốc, thuận tiện khi đưa chó đi dạo hoặc khám thú y.', 'backpack', 'Địu - Balo - Túi xách', 'dog', 'Size M (< 6kg), Size L (6–10kg)', 540000, NULL, '/uploads/products/23-balo-dai-van-chuyen-cho/1.webp', 16, 0),
('prod-ceramic-bowl-dog', 'PETSFRIEND HOME', 'Bộ bát ăn đôi gốm sứ kệ gỗ sồi chống trượt cho chó', 'Hai chén sứ nung an toàn kết hợp giá gỗ nâng chiều cao vừa tầm, bảo vệ đốt sống cổ cho cún.', 'backpack', 'Dụng cụ ăn uống', 'dog', 'Bộ 2 bát (2×450ml)', 290000, NULL, '/uploads/products/19-bat-an-gom-su-chan-go-chong-truot/1.jpg', 31, 1),
('prod-ceramic-bowl-cat', 'PETSFRIEND HOME', 'Bộ bát ăn đôi sứ trắng nâng cổ chống nghẹn cho mèo', 'Độ cao 11cm giúp mèo ăn uống đúng tư thế sinh lý, hạn chế nôn trớ thức ăn sau bữa.', 'backpack', 'Dụng cụ ăn uống', 'cat', 'Bộ 2 bát (2×300ml)', 255000, 295000, '/uploads/products/26-bat-an-su-nang-co-cho-meo/1.jpg', 29, 0),
('prod-collar-leash-dog', 'PAW WALK', 'Dây xích & Vòng cổ dù bọc da êm cho chó đi dạo', 'Bộ dây dắt và vòng cổ khóa kim loại chắc chắn, có lớp đệm lót cổ chống hằn da cho cún.', 'backpack', 'Dây xích & Vòng cổ', 'dog', 'Size S, Size M, Size L', 195000, NULL, '/uploads/products/20-day-xich-vong-co-du-cho-cho/1.jpg', 45, 1),
('prod-collar-cat', 'PAW WALK', 'Vòng cổ lục lạc & Dây dắt mềm an toàn cho mèo', 'Trọng lượng siêu nhẹ với khóa thoát hiểm an toàn, phù hợp cho mèo làm quen đi dạo sân vườn.', 'backpack', 'Dây xích & Vòng cổ', 'cat', 'Free Size (Mèo < 8kg)', 135000, 165000, '/uploads/products/24-vong-co-day-dat-cho-meo/1.jpg', 34, 0),
('prod-cat-litter-box', 'PETSFRIEND HOME', 'Hộp cát vệ sinh khử mùi có nắp & xẻng xúc cho mèo', 'Nhà vệ sinh kín chống văng cát, cửa lật một chiều ngăn mùi hôi và kèm xẻng gài hông tiện lợi.', 'backpack', 'Hộp cát & Vệ sinh', 'cat', 'Size Tiêu chuẩn (< 7kg), Size XL', 440000, NULL, '/uploads/products/21-hop-cat-ve-sinh-khu-mui-cho-meo/1.jpg', 24, 1),
('prod-slow-feeder-bowl', 'PETSFRIEND HOME', 'Bát ăn chậm chống nghẹn hình mê cung cho chó mèo', 'Rãnh nổi 3D kéo dài thời gian ăn gấp 3–5 lần, hạn chế nôn trớ và đầy hơi sau bữa.', 'backpack', 'Dụng cụ ăn uống', 'both', 'Size M (20cm), Size L (24cm)', 145000, 185000, '/uploads/products/30-bat-an-chong-nuot-nhanh-slow-feeder/1.jpg', 38, 1);

-- 6. Đơn hàng mẫu của Khách vãng lai mua tại quầy POS
INSERT IGNORE INTO Orders (OrderCode, UserId, IsGuest, CustomerName, CustomerPhone, CustomerEmail, DeliveryMethod, ShippingAddress, PaymentMethod, PaymentStatus, PaidAt, OrderStatus, OrderSource, TotalAmount, StaffName)
VALUES ('PH261116', NULL, 1, 'Hồ Minh Tuấn', '0907345112', NULL, 'pickup', '128 Nguyễn Trãi, Quận 1, TP.HCM', 'cod', 'paid', CURRENT_TIMESTAMP, 'completed', 'pos', 489000, 'Hà Lê');

INSERT INTO OrderItems (OrderId, ProductId, ProductName, ProductImage, VariantLabel, UnitPrice, Quantity)
SELECT o.OrderId, p.ProductId, p.Name, p.PrimaryImage, '2 kg', p.Price, 1
FROM Orders o
CROSS JOIN Products p
WHERE o.OrderCode = 'PH261116' AND p.ProductId = 'prod-rc-mini'
  AND NOT EXISTS (SELECT 1 FROM OrderItems oi WHERE oi.OrderId = o.OrderId AND oi.ProductId = p.ProductId);

INSERT INTO OrderItems (OrderId, ProductId, ProductName, ProductImage, VariantLabel, UnitPrice, Quantity)
SELECT o.OrderId, p.ProductId, p.Name, p.PrimaryImage, 'Trắng kem', p.Price, 1
FROM Orders o
CROSS JOIN Products p
WHERE o.OrderCode = 'PH261116' AND p.ProductId = 'prod-ceramic-bowl-dog'
  AND NOT EXISTS (SELECT 1 FROM OrderItems oi WHERE oi.OrderId = o.OrderId AND oi.ProductId = p.ProductId);

INSERT IGNORE INTO PaymentTransactions (OrderId, TxnRef, Gateway, Amount, Status, ResponseCode, Note, CreatedBy)
SELECT o.OrderId, 'PH261116-POS', 'cash', o.TotalAmount, 'success', '00', 'Thu tiền mặt tại quầy POS', 'Hà Lê'
FROM Orders o
WHERE o.OrderCode = 'PH261116';

-- 7. Lịch hẹn Spa mẫu của Khách vãng lai
INSERT IGNORE INTO ServiceBookings (BookingCode, UserId, PackageId, ServiceName, PetNameOrType, BookingDate, TimeSlot, Price, Status, CustomerName, CustomerPhone, StaffName, Note)
VALUES ('BK261116', NULL, 'pkg-1', 'Tắm thảo mộc & Thư giãn', 'Coco (Pomeranian)', '2026-11-16', '09:00 Sáng', 180000, 'upcoming', 'Lê Thảo Vy', '0935678920', 'Linh Phạm', 'Bé hơi nhát máy sấy.');

-- 8. Danh sách nhân viên trực ca
INSERT IGNORE INTO StaffRoster (StaffName) VALUES
('Linh Phạm'),
('Hà Lê'),
('Mai Nguyễn'),
('An Trần');

-- 9. Ma trận phân quyền mặc định cho tài khoản Staff
INSERT IGNORE INTO StaffPermissions (PermKey, IsAllowed) VALUES
('ordersManage',   1),
('ordersInvoices', 1),
('pos',            1),
('appointments',   1),
('inventoryView',  1),
('inventoryEdit',  0),
('analytics',      0),
('settings',       0);

-- 10. Cấu hình cổng thanh toán (Sandbox)
INSERT IGNORE INTO PaymentGatewayConfigs (Gateway, DisplayName, IsEnabled, Environment, MerchantCode, AccessKey, SecretKey, Note) VALUES
('cod',   'Thanh toán khi nhận hàng (COD)', 1, 'production', NULL,        NULL,              NULL,
    'Khách kiểm tra hàng trước khi thanh toán trực tiếp cho shipper hoặc tại quầy PetsFriend.'),
('vnpay', 'VNPay QR / ATM nội địa',         1, 'sandbox',    'PETHUB01',  NULL,              'PETSFRIENDVNPAYSANDBOXSECRETKEY2026',
    'Cổng VNPay Sandbox - thẻ test NCB 9704198526191432198, tên NGUYEN VAN A, ngày phát hành 07/15, OTP 123456.'),
('momo',  'Ví điện tử MoMo',                1, 'sandbox',    'MOMO',      'F8BBA842ECF85',  'K951B6PE1waDMi640xX08PD3vg6EkVlz',
    'Cổng MoMo Test (captureWallet) - quét bằng ứng dụng MoMo Test.');

-- 11. Đồng bộ trạng thái thanh toán cho đơn hàng cũ
SET SQL_SAFE_UPDATES = 0;
UPDATE Orders
SET PaymentStatus = 'paid', PaidAt = COALESCE(PaidAt, CreatedAt)
WHERE PaymentStatus = 'unpaid'
  AND PaidAt IS NULL
  AND (OrderSource = 'pos' OR OrderStatus = 'completed');
SET SQL_SAFE_UPDATES = 1;

-- 12. Dữ liệu dịch vụ & lịch hẹn mở rộng
INSERT IGNORE INTO Services (Id, Name, Description, Price, Duration, IsPopular) VALUES
('pkg-1', 'Tắm thảo mộc & Thư giãn', 'Tắm sạch sâu 2 lần, sấy ấm ion âm, vệ sinh tuyến hôi, xịt dưỡng mượt lông.', 180000, '45 phút', 0),
('pkg-2', 'Cắt tỉa & Tạo phom lông thẩm mỹ', 'Tỉa gọn khuôn mặt, tạo phom lông bồng bềnh, vệ sinh bàn chân và bụng.', 280000, '60 phút', 0),
('pkg-3', 'Chăm sóc Toàn diện 7 Bước', 'Tắm thảo mộc, massage, sấy tạo phom, cắt tỉa, dũa móng, vệ sinh tai.', 390000, '90 phút', 1),
('pkg-4', 'Khách sạn thú cưng 5 sao', 'Phòng riêng điều hòa, camera 24/7, 3 bữa dinh dưỡng, dạo chơi hằng ngày.', 150000, '24 giờ', 0);

INSERT IGNORE INTO Bookings (Id, ServiceId, ServiceName, PetName, BookingDate, TimeSlot, Price, Status, Note, CustomerName, CustomerPhone, StaffName) VALUES
('BK261115','pkg-3','Chăm sóc Toàn diện 7 Bước','Milo (Corgi 2 tuổi)','2026-11-18','10:30 Sáng',390000,'upcoming','Tỉa gọn lông bàn chân và bụng, bé hiền.','Trịnh Anh Khoa','0909 123 456',NULL),
('BK261116','pkg-1','Tắm thảo mộc & Thư giãn','Coco (Pomeranian)','2026-11-16','09:00 Sáng',180000,'upcoming','Bé hơi nhát máy sấy, sấy nhẹ gió ấm.','Lê Thảo Vy','0935 678 920','Linh Phạm'),
('BK261117','pkg-2','Cắt tỉa & Tạo phom lông thẩm mỹ','Teddy (Poodle nâu)','2026-11-17','14:00 Chiều',280000,'upcoming','Tỉa kiểu gấu bông tròn mặt.','Võ Ngọc Linh','0908 765 421','Mai Nguyễn'),
('BK261119','pkg-2','Cắt tỉa & Tạo phom lông thẩm mỹ','Choco (Poodle đen)','2026-11-19','16:00 Chiều',280000,'upcoming',NULL,'Ngô Bảo Ngọc','0987 555 013','Mai Nguyễn'),
('BK261114','pkg-4','Khách sạn thú cưng 5 sao','Mochi (Samoyed)','2026-11-14','10:30 Sáng',150000,'completed','Lưu trú 2 ngày kèm khẩu phần hạt riêng.','Đặng Gia Bảo','0973 345 890','An Trần'),
('BK261113','pkg-3','Chăm sóc Toàn diện 7 Bước','Bông (Mèo Anh lông ngắn)','2026-11-13','16:00 Chiều',390000,'completed','Vệ sinh tai & cắt móng định kỳ.','Trịnh Anh Khoa','0909 123 456','Linh Phạm');

-- 13. Cấu hình thông tin cửa hàng
INSERT IGNORE INTO StoreSettings VALUES (
    1,
    'PetsFriend Flagship — Chi nhánh Quận 1',
    '128 Nguyễn Trãi, P. Bến Thành',
    'Quận 1',
    'TP. Hồ Chí Minh',
    '1900 6868',
    '0909 686 868',
    'chamsoc@pethub.vn',
    'https://zalo.me/0325856381',
    'https://www.facebook.com/pethub.vn',
    '08:00 – 21:00 mỗi ngày',
    'Asia/Ho_Chi_Minh (UTC+07:00)',
    'VND (₫)'
);