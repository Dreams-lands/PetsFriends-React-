import {
  useState,
  useMemo,
  useEffect,
  useRef,
  useCallback,
  lazy,
  Suspense,
} from "react";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  ArrowRight,
  ShieldCheck,
  Check,
  Lock,
  Mail,
  Eye,
  EyeOff,
  Phone,
  PawPrint,
  Star,
  Headphones,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  Trash2,
  Calendar,
  Clock,
  Truck,
  RotateCcw,
  ShoppingBag,
  Zap,
  MessageSquare,
  MapPin,
  Send,
  SlidersHorizontal,
  Tag,
  X,
  QrCode,
  Wallet,
  Banknote,
  Store,
  Loader2,
} from "lucide-react";
import type {
  PageId,
  ProductCategory,
  ProductItem,
  CartItem,
  AddressRecord,
  OrderRecord,
  OrderStatus,
  LookupOrderEntry,
  PaymentMethodId,
  DeliveryMethodId,
  ServiceBookingRecord,
  SpaPackage,
} from "./data/mockData";
import {
  CATALOG_PRODUCTS,
  SPA_PACKAGES,
  STOREFRONT_SUPPLIES,
  INITIAL_ADDRESSES,
  ORDER_STATUS_META,
} from "./data/mockData";
import {
  DEFAULT_SHARED_STAFF_PERMISSIONS,
  INITIAL_PAYMENT_GATEWAYS,
  INITIAL_STORE_SETTINGS,
  STAFF_MEMBERS,
  type PaymentGatewayConfig,
  type SharedStaffPermissions,
  type StoreSettings,
  type WorkspaceUserRole,
} from "./data/adminData";
import {
  petsFriendApi,
  getApiErrorMessage,
  getStoredAuthToken,
  setStoredAuthToken,
  type AuthUserDto,
  type OnlinePaymentSessionDto,
} from "./services/petsFriendApi";

const AdminWorkspace = lazy(() =>
  import("./components/admin/AdminWorkspace").then((m) => ({
    default: m.AdminWorkspace,
  })),
);
const AccountPage = lazy(() =>
  import("./components/AccountPage").then((m) => ({ default: m.AccountPage })),
);

import {
  PRODUCT_CATEGORIES,
  PET_AUDIENCES,
  PRODUCT_SUBTYPES,
  PRICE_RANGES,
  type ProductSubType,
  type PriceRangeId,
} from "./data/categories";
import {
  PetHubHeader,
  PetHubFooter,
  CompactHeader,
  CompactFooter,
} from "./components/HeadersAndFooters";
import type { AccountTab } from "./components/AccountPage";
import { TiltCard } from "./components/TiltCard";
import { FloatingContact } from "./components/FloatingContact";
import {
  ConfirmDialog,
  type ConfirmDialogState,
} from "./components/ConfirmDialog";
import { PaymentQrModal } from "./components/PaymentQrModal";
import { useThemeDroplet } from "./lib/useThemeDroplet";
import {
  DEFAULT_PRODUCT_IMAGE_FALLBACK,
  handleProductImageError,
} from "./lib/utils";

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
}

interface FacebookLoginResponse {
  authResponse?: {
    accessToken?: string;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (resp: GoogleTokenResponse) => void;
            error_callback?: () => void;
          }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
        };
      };
    };
    FB?: {
      init: (opts: {
        appId: string;
        cookie?: boolean;
        xfbml?: boolean;
        version: string;
      }) => void;
      login: (
        cb: (resp: FacebookLoginResponse) => void,
        opts?: { scope?: string },
      ) => void;
    };
    fbAsyncInit?: () => void;
  }
}

const GOOGLE_CLIENT_ID = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID || ""
).trim();
const FACEBOOK_APP_ID = (import.meta.env.VITE_FACEBOOK_APP_ID || "").trim();
const MISSING_OAUTH_CONFIG_MSG =
  "Chưa cấu hình VITE_GOOGLE_CLIENT_ID / VITE_FACEBOOK_APP_ID trong file .env để đăng nhập Google/Facebook thật.";

const loadedScriptPromises = new Map<string, Promise<void>>();
function loadExternalScript(src: string, id: string): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  const existingPromise = loadedScriptPromises.get(id);
  if (existingPromise) return existingPromise;

  const existingEl = document.getElementById(id) as HTMLScriptElement | null;
  if (existingEl && existingEl.dataset.loaded === "true") {
    return Promise.resolve();
  }

  const p = new Promise<void>((resolve, reject) => {
    const script = existingEl || document.createElement("script");
    script.id = id;
    script.src = src;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      script.dataset.loaded = "true";
      resolve();
    };
    script.onerror = () => {
      loadedScriptPromises.delete(id);
      reject(new Error(`Không thể tải SDK từ ${src}`));
    };
    if (!existingEl) {
      document.head.appendChild(script);
    }
  });
  loadedScriptPromises.set(id, p);
  return p;
}

function isLegacyOrStaleRemoteImage(
  src: string | undefined,
  catalogImage?: string,
): boolean {
  const trimmed = (src || "").trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/images/prod-")) return true;
  if (
    trimmed.includes("images.unsplash.com") &&
    Boolean(catalogImage && catalogImage.startsWith("/images/products/"))
  ) {
    return true;
  }
  return false;
}

function mergeCatalogWithBackendProducts(
  backendProducts: ProductItem[],
): ProductItem[] {
  if (!Array.isArray(backendProducts) || backendProducts.length === 0) {
    return CATALOG_PRODUCTS;
  }

  const apiById = new Map<string, ProductItem>();
  for (const item of backendProducts) {
    if (item && item.id) {
      apiById.set(item.id, item);
    }
  }

  const catalogIds = new Set(CATALOG_PRODUCTS.map((c) => c.id));

  const dbOnlyProducts: ProductItem[] = backendProducts
    .filter((item) => item && item.id && !catalogIds.has(item.id))
    .map((item) => {
      const safeImage = item.image?.trim() || DEFAULT_PRODUCT_IMAGE_FALLBACK;
      const cleanGallery = Array.isArray(item.gallery)
        ? item.gallery.filter((g) => Boolean(g && g.trim()))
        : [];
      return {
        ...item,
        image: safeImage,
        gallery: cleanGallery.length > 0 ? cleanGallery : [safeImage],
      };
    });

  const mergedCatalog: ProductItem[] = CATALOG_PRODUCTS.map((catItem) => {
    const apiItem = apiById.get(catItem.id);
    if (!apiItem) return catItem;

    const useCatalogPrimaryImage = isLegacyOrStaleRemoteImage(
      apiItem.image,
      catItem.image,
    );
    const resolvedImage = useCatalogPrimaryImage
      ? catItem.image
      : apiItem.image.trim();

    const apiGallery = Array.isArray(apiItem.gallery)
      ? apiItem.gallery.filter((g) => Boolean(g && g.trim()))
      : [];
    const hasRichApiGallery =
      apiGallery.length >= 2 &&
      apiGallery.every((g) => !isLegacyOrStaleRemoteImage(g, catItem.image));

    const resolvedGallery = hasRichApiGallery
      ? apiGallery
      : catItem.gallery?.length
        ? useCatalogPrimaryImage
          ? catItem.gallery
          : [
              resolvedImage,
              ...catItem.gallery.filter((g) => g !== resolvedImage),
            ].slice(0, 4)
        : [resolvedImage];

    const resolvedHighlights =
      Array.isArray(apiItem.highlights) &&
      apiItem.highlights.length >= (catItem.highlights?.length || 0) &&
      apiItem.highlights.length > 2
        ? apiItem.highlights
        : catItem.highlights;

    const resolvedDescription =
      apiItem.description &&
      apiItem.description !== apiItem.shortDesc &&
      apiItem.description.length >= (catItem.description?.length || 0)
        ? apiItem.description
        : catItem.description || apiItem.description;

    const hasApiReviews =
      Array.isArray(apiItem.reviews) && apiItem.reviews.length > 0;

    return {
      ...catItem,
      ...apiItem,
      image: resolvedImage,
      gallery: resolvedGallery,
      description: resolvedDescription,
      highlights: resolvedHighlights,
      bgTone: apiItem.bgTone || catItem.bgTone,
      soldCount: apiItem.soldCount ?? catItem.soldCount,
      totalStock: apiItem.totalStock ?? catItem.totalStock,
      reviews: hasApiReviews ? apiItem.reviews : catItem.reviews,
      reviewCount: hasApiReviews ? apiItem.reviewCount : catItem.reviewCount,
      rating: hasApiReviews ? apiItem.rating : catItem.rating,
    };
  });

  return [...dbOnlyProducts, ...mergedCatalog];
}

interface OrderSnapshot {
  code: string;
  persistedInDb?: boolean;
  date: string;
  items: CartItem[];
  total: number;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  shippingAddress?: string;
  deliveryMethod?: DeliveryMethodId;
  paymentMethod?: string;
  paymentMethodCode?: PaymentMethodId;
  failReason?: string;
  emailConfirmation?: {
    sent: boolean;
    recipientEmail?: string;
    error?: string;
    devConfirmUrl?: string;
  };
}

const AUTH_STORAGE_KEY = "petsfriend_auth_user";
const PENDING_INTENT_KEY = "petsfriend_pending_intent";

type PendingActionType =
  | "add-to-cart"
  | "buy-now"
  | "focus-review"
  | "booking-spa"
  | "newsletter"
  | "contact";

interface PendingIntent {
  returnUrl: string;
  returnPage: PageId;
  action?: PendingActionType;
  productId?: string;
  qty?: number;
  size?: string;
  packageId?: string;
  date?: string;
  timeSlot?: string;
  petType?: string;
  note?: string;
  email?: string;
  topic?: string;
  message?: string;
}

const loadPendingIntent = (): PendingIntent | null => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_INTENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingIntent;
    return parsed && typeof parsed.returnUrl === "string" ? parsed : null;
  } catch {
    return null;
  }
};

const savePendingIntent = (intent: PendingIntent | null): void => {
  if (typeof window === "undefined") return;
  try {
    if (intent) {
      window.sessionStorage.setItem(PENDING_INTENT_KEY, JSON.stringify(intent));
    } else {
      window.sessionStorage.removeItem(PENDING_INTENT_KEY);
    }
  } catch {
    // ignore storage errors
  }
};

const loadSavedAuthUser = (): AuthUserDto | null => {
  if (typeof window === "undefined") return null;
  try {
    if (!getStoredAuthToken()) {
      window.localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as AuthUserDto) : null;
  } catch {
    return null;
  }
};

interface ConfirmOrderQuery {
  orderCode: string;
  token: string;
  confirmed: string;
  status: string;
  error: string;
}

const readConfirmOrderParamsFromLocation = (): ConfirmOrderQuery => {
  if (typeof window === "undefined") {
    return { orderCode: "", token: "", confirmed: "", status: "", error: "" };
  }
  const p = new URLSearchParams(window.location.search);
  return {
    orderCode: (p.get("orderCode") || "").trim(),
    token: (p.get("token") || "").trim(),
    confirmed: (p.get("confirmed") || "").trim(),
    status: (p.get("status") || "").trim(),
    error: (p.get("error") || "").trim(),
  };
};

const STORE_PICKUP_INFO = {
  name: "PetsFriend Flagship — Chi nhánh Quận 1",
  address: "128 Nguyễn Trãi, P. Bến Thành, Quận 1, TP. Hồ Chí Minh",
  hours: "08:00 – 21:00 mỗi ngày",
};

const PAYMENT_OPTIONS: Array<{
  id: PaymentMethodId;
  label: string;
  desc: string;
  badge: string;
}> = [
  {
    id: "vnpay",
    label: "VNPay",
    desc: "Thanh toán qua cổng VNPay QR / thẻ ngân hàng nội địa",
    badge: "QR / ATM",
  },
  {
    id: "momo",
    label: "MoMo",
    desc: "Thanh toán nhanh qua ví điện tử MoMo",
    badge: "Ví điện tử",
  },
  {
    id: "cod",
    label: "Thanh toán khi nhận hàng",
    desc: "Kiểm tra hàng và thanh toán trực tiếp khi giao nhận",
    badge: "COD",
  },
];

const CATEGORY_LABELS: Record<"all" | ProductCategory, string> = {
  all: "Sản phẩm",
  food: "Dinh dưỡng & Pate",
  bed: "Nệm & Không gian nghỉ",
  backpack: "Balo & Phụ kiện",
  hygiene: "Thuốc & Làm đẹp",
  spa: "Dịch vụ chăm sóc",
};

const HERO_BANNERS: Array<{
  id: string;
  titleTop: string;
  titleAccent: string;
  desc: string;
  ctaLabel: string;
  ctaCategory?: "hygiene" | "food";
  ctaPage?: PageId;
  image: string;
  imageAlt: string;
}> = [
  {
    id: "vet-care",
    titleTop: "THUỐC & LÀM ĐẸP",
    titleAccent: "Dịu lành & An tâm.",
    desc: "Thuốc đặc trị nấm da, nhỏ gáy phòng ve rận và sữa tắm dưỡng lông dịu nhẹ cho chó mèo.",
    ctaLabel: "Xem thuốc & làm đẹp",
    ctaCategory: "hygiene",
    image: "/images/hero-vet-banner.jpg",
    imageAlt:
      "Bộ sản phẩm thuốc trị nấm và sữa tắm chăm sóc da lông cho thú cưng",
  },
  {
    id: "gourmet-food",
    titleTop: "DINH DƯỠNG TỐI ƯU",
    titleAccent: "Bé khỏe mỗi ngày.",
    desc: "Pate tươi nguyên miếng, hạt khô cân bằng dưỡng chất nhập khẩu chính ngạch.",
    ctaLabel: "Khám phá dinh dưỡng & pate",
    ctaCategory: "food",
    image: "/images/hero-pate-banner.jpg",
    imageAlt: "Pate tươi và hạt dinh dưỡng cao cấp cho chó mèo",
  },
  {
    id: "spa-hotel",
    titleTop: "DỊCH VỤ CHĂM SÓC 5 SAO",
    titleAccent: "Thư giãn & Tỏa sáng.",
    desc: "Quy trình tắm thảo mộc 7 bước chuẩn y khoa, cắt tỉa tạo kiểu và khách sạn giám sát 24/7.",
    ctaLabel: "Khám phá dịch vụ chăm sóc",
    ctaPage: "service",
    image: "/images/hero-spa-banner.jpg",
    imageAlt: "Dịch vụ chăm sóc tắm gội và tạo kiểu chuẩn y khoa cho thú cưng",
  },
];

const TODAY_ISO = new Date().toISOString().slice(0, 10);

const CATEGORY_SLUGS: Record<Exclude<ProductCategory, "spa">, string> = {
  food: "dinh-duong",
  hygiene: "ve-sinh",
  bed: "nem-ngu",
  backpack: "balo-phu-kien",
};

const SLUG_TO_CATEGORY: Record<string, Exclude<ProductCategory, "spa">> = {
  "dinh-duong": "food",
  "ve-sinh": "hygiene",
  "nem-ngu": "bed",
  "balo-phu-kien": "backpack",
};

const PET_SLUGS: Record<"dog" | "cat", string> = {
  dog: "cho",
  cat: "meo",
};

const SLUG_TO_PET: Record<string, "dog" | "cat"> = {
  cho: "dog",
  meo: "cat",
};

const SIMPLE_ROUTES: Record<string, PageId> = {
  "/": "home",
  "/khuyen-mai": "promotions",
  "/dich-vu": "service",
  "/lien-he": "contact",
  "/gio-hang": "cart",
  "/dang-nhap": "login",
  "/dang-ky": "register",
  "/dat-hang-thanh-cong": "checkout-success",
  "/dat-hang-that-bai": "checkout-fail",
  "/xac-nhan-don-hang": "confirm-order",
};

interface ParsedRouteState {
  page: PageId;
  category: "all" | ProductCategory;
  petScope: "all" | "dog" | "cat";
  productId: string;
  searchQuery: string;
  returnPage: PageId;
  redirected: boolean;
}

const safeDecodeSegment = (seg: string): string => {
  try {
    return decodeURIComponent(seg);
  } catch {
    return seg;
  }
};

const parseRouteFromPathSearchHash = (
  fullPath: string,
  auth: {
    isAuthenticated: boolean;
    canAccessAdmin: boolean;
  },
): ParsedRouteState => {
  const fallback: ParsedRouteState = {
    page: "home",
    category: "all",
    petScope: "all",
    productId: CATALOG_PRODUCTS[0].id,
    searchQuery: "",
    returnPage: "home",
    redirected: false,
  };

  let urlObj: URL;
  try {
    urlObj = new URL(fullPath, "http://localhost");
  } catch {
    return fallback;
  }

  const rawPath = urlObj.pathname.replace(/\/+$/, "") || "/";
  const path = rawPath.toLowerCase();
  const hash = urlObj.hash.replace(/^#\/?/, "").toLowerCase();
  const params = urlObj.searchParams;
  const pageParam = params.get("page")?.toLowerCase();

  if (
    path === "/quan-tri" ||
    path === "/admin" ||
    path === "/staff" ||
    hash === "admin" ||
    hash === "staff" ||
    pageParam === "admin" ||
    pageParam === "staff"
  ) {
    return auth.canAccessAdmin
      ? { ...fallback, page: "admin", returnPage: "admin" }
      : {
          ...fallback,
          page: "login",
          returnPage: "admin",
          redirected: true,
        };
  }

  if (path === "/tai-khoan") {
    return auth.isAuthenticated
      ? { ...fallback, page: "account" }
      : {
          ...fallback,
          page: "login",
          returnPage: "account",
          redirected: true,
        };
  }

  if (
    path === "/gio-hang" ||
    path === "/dat-hang-thanh-cong" ||
    path === "/dat-hang-that-bai"
  ) {
    return auth.isAuthenticated
      ? { ...fallback, page: SIMPLE_ROUTES[path] }
      : {
          ...fallback,
          page: "login",
          returnPage: path === "/gio-hang" ? "cart" : "account",
          redirected: true,
        };
  }

  if (SIMPLE_ROUTES[path]) {
    return { ...fallback, page: SIMPLE_ROUTES[path] };
  }

  if (path.startsWith("/chi-tiet/")) {
    const seg = rawPath.slice("/chi-tiet/".length);
    if (seg) {
      return {
        ...fallback,
        page: "product",
        productId: safeDecodeSegment(seg),
      };
    }
  }

  if (path === "/san-pham" || path.startsWith("/san-pham/")) {
    const seg = path === "/san-pham" ? "" : rawPath.slice("/san-pham/".length);
    const segLower = seg.toLowerCase();
    const q = params.get("q") ?? "";
    const catParam = params.get("cat")?.toLowerCase() ?? "";
    const petParam = params.get("pet")?.toLowerCase() ?? "";

    if (!seg) {
      return {
        ...fallback,
        page: "search",
        category:
          SLUG_TO_CATEGORY[catParam] || (catParam === "spa" ? "spa" : "all"),
        petScope: SLUG_TO_PET[petParam] || "all",
        searchQuery: q,
      };
    }
    if (SLUG_TO_CATEGORY[segLower]) {
      return {
        ...fallback,
        page: "search",
        category: SLUG_TO_CATEGORY[segLower],
        petScope: SLUG_TO_PET[petParam] || "all",
        searchQuery: q,
      };
    }
    if (SLUG_TO_PET[segLower]) {
      return {
        ...fallback,
        page: "search",
        category: SLUG_TO_CATEGORY[catParam] || "all",
        petScope: SLUG_TO_PET[segLower],
        searchQuery: q,
      };
    }
    return {
      ...fallback,
      page: "product",
      productId: safeDecodeSegment(seg),
    };
  }

  return fallback;
};

const parseRouteFromLocation = (auth: {
  isAuthenticated: boolean;
  canAccessAdmin: boolean;
}): ParsedRouteState => {
  if (typeof window === "undefined") {
    return parseRouteFromPathSearchHash("/", auth);
  }
  return parseRouteFromPathSearchHash(
    window.location.pathname + window.location.search + window.location.hash,
    auth,
  );
};

const buildRouteUrl = (
  page: PageId,
  opts: {
    category: "all" | ProductCategory;
    petScope: "all" | "dog" | "cat";
    productId: string;
    searchQuery: string;
  },
): string => {
  switch (page) {
    case "home":
      return "/";
    case "promotions":
      return "/khuyen-mai";
    case "service":
      return "/dich-vu";
    case "contact":
      return "/lien-he";
    case "cart":
      return "/gio-hang";
    case "login":
      return "/dang-nhap";
    case "register":
      return "/dang-ky";
    case "account":
      return "/tai-khoan";
    case "checkout-success":
      return "/dat-hang-thanh-cong";
    case "checkout-fail":
      return "/dat-hang-that-bai";
    case "confirm-order":
      return "/xac-nhan-don-hang";
    case "admin":
      return "/quan-tri";
    case "product":
      return `/san-pham/${encodeURIComponent(opts.productId || CATALOG_PRODUCTS[0].id)}`;
    case "search": {
      const params = new URLSearchParams();
      let pathname = "/san-pham";
      if (opts.category !== "all" && opts.category !== "spa") {
        pathname = `/san-pham/${CATEGORY_SLUGS[opts.category]}`;
        if (opts.petScope !== "all") {
          params.set("pet", PET_SLUGS[opts.petScope]);
        }
      } else if (opts.petScope !== "all") {
        pathname = `/san-pham/${PET_SLUGS[opts.petScope]}`;
      } else if (opts.category === "spa") {
        params.set("cat", "spa");
      }
      const trimmedQ = opts.searchQuery.trim();
      if (trimmedQ) {
        params.set("q", trimmedQ);
      }
      const qs = params.toString();
      return qs ? `${pathname}?${qs}` : pathname;
    }
  }
};

export function App() {
  const initialSavedUser = useMemo(() => loadSavedAuthUser(), []);
  const initialRoute = useMemo(
    () =>
      parseRouteFromLocation({
        isAuthenticated: Boolean(initialSavedUser),
        canAccessAdmin:
          Boolean(initialSavedUser) &&
          (initialSavedUser?.role === "admin" ||
            initialSavedUser?.role === "staff"),
      }),
    [initialSavedUser],
  );
  const historySyncModeRef = useRef<"push" | "replace" | "none">("replace");

  const [currentPage, setCurrentPage] = useState<PageId>(initialRoute.page);
  const [returnPage, setReturnPage] = useState<PageId>(() => {
    if (initialRoute.redirected) return initialRoute.returnPage;
    return loadPendingIntent()?.returnPage ?? initialRoute.returnPage;
  });
  const [pendingResumeAction, setPendingResumeAction] =
    useState<PendingActionType | null>(null);
  const resumingIntentRef = useRef(false);

  useEffect(() => {
    if (!initialRoute.redirected) return;
    const returnUrl =
      initialRoute.returnPage === "admin"
        ? "/quan-tri"
        : initialRoute.returnPage === "cart"
          ? "/gio-hang"
          : "/tai-khoan";
    savePendingIntent({
      returnUrl,
      returnPage: initialRoute.returnPage,
    });
  }, [initialRoute.redirected, initialRoute.returnPage]);
  const [heroSlide, setHeroSlide] = useState(0);
  const { theme, toggleWithDroplet } = useThemeDroplet();

  // Dữ liệu đồng bộ trực tiếp từ MySQL (QLThuCung)
  const [products, setProducts] = useState<ProductItem[]>(CATALOG_PRODUCTS);
  const [spaPackages, setSpaPackages] = useState<SpaPackage[]>(SPA_PACKAGES);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    INITIAL_STORE_SETTINGS,
  );
  const [paymentGateways, setPaymentGateways] = useState<PaymentGatewayConfig>(
    INITIAL_PAYMENT_GATEWAYS,
  );
  const [sharedStaffRoster, setSharedStaffRoster] =
    useState<string[]>(STAFF_MEMBERS);
  const [activeShiftStaff, setActiveShiftStaff] = useState<string>(
    STAFF_MEMBERS[0],
  );
  const [staffPermissions, setStaffPermissions] =
    useState<SharedStaffPermissions>(DEFAULT_SHARED_STAFF_PERMISSIONS);

  // Auth & User State
  const [currentUserId, setCurrentUserId] = useState<number | null>(
    initialSavedUser?.userId ?? null,
  );
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(
    Boolean(initialSavedUser),
  );
  const [authRole, setAuthRole] = useState<
    "guest" | "customer" | WorkspaceUserRole
  >(initialSavedUser?.role ?? "guest");
  const [userName, setUserName] = useState(
    initialSavedUser?.fullName ?? "Trịnh Anh Khoa",
  );
  const [userEmail, setUserEmail] = useState(
    initialSavedUser?.email ?? "khoa.trinh@pethub.vn",
  );
  const [userPhone, setUserPhone] = useState(
    initialSavedUser?.phone ?? "0909 123 456",
  );
  const [userGender, setUserGender] = useState("Nam");
  const [hasLocalPassword, setHasLocalPassword] = useState<boolean>(
    initialSavedUser?.hasLocalPassword ?? true,
  );
  const [accountTab, setAccountTab] = useState<AccountTab>("profile");
  const [addresses, setAddresses] =
    useState<AddressRecord[]>(INITIAL_ADDRESSES);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [lookupEntries, setLookupEntries] = useState<LookupOrderEntry[]>([]);
  const [bookings, setBookings] = useState<ServiceBookingRecord[]>([]);

  // Catalog, Promotions & Search State
  const [searchQuery, setSearchQuery] = useState(initialRoute.searchQuery);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<
    "all" | ProductCategory
  >(initialRoute.category);
  const [petScope, setPetScope] = useState<"all" | "dog" | "cat">(
    initialRoute.petScope,
  );
  const [selectedSubTypes, setSelectedSubTypes] = useState<ProductSubType[]>(
    [],
  );
  const [selectedPriceRanges, setSelectedPriceRanges] = useState<
    PriceRangeId[]
  >([]);
  const [sortBy, setSortBy] = useState<
    "popular" | "price-asc" | "price-desc" | "rating"
  >("popular");
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [homeCategoryTab, setHomeCategoryTab] = useState<
    "all" | "food" | "hygiene" | "bed" | "backpack"
  >("all");
  const [promoCatFilter, setPromoCatFilter] = useState<
    "all" | "food" | "hygiene" | "bed" | "backpack"
  >("all");
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(
    null,
  );

  // Product Detail & Reviews State
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialRoute.productId,
  );
  const [activeGalleryIdx, setActiveGalleryIdx] = useState(0);
  const [productQuantity, setProductQuantity] = useState(1);
  const [productSelectedSize, setProductSelectedSize] = useState(() => {
    const matched = CATALOG_PRODUCTS.find(
      (p) => p.id === initialRoute.productId,
    );
    return (matched || CATALOG_PRODUCTS[0]).sizes[0];
  });
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewPetTag, setReviewPetTag] = useState("");
  const [reviewComment, setReviewComment] = useState("");

  // Wishlist & Toast
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Cart & Order State
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const cartItemsRef = useRef<CartItem[]>([]);
  useEffect(() => {
    cartItemsRef.current = cartItems;
  }, [cartItems]);
  const cartHydratedForUserRef = useRef<number | null>(null);
  const cartSyncSeqRef = useRef(0);
  const [shippingAddress, setShippingAddress] = useState(
    INITIAL_ADDRESSES.find((a) => a.isDefault)?.address ||
      "128 Nguyễn Huệ, Quận 1, TP.HCM",
  );
  const [deliveryMethod, setDeliveryMethod] =
    useState<DeliveryMethodId>("delivery");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>("vnpay");
  const [checkoutName, setCheckoutName] = useState(
    initialSavedUser?.fullName ?? "",
  );
  const [checkoutPhone, setCheckoutPhone] = useState(
    initialSavedUser?.phone ?? "",
  );
  const [checkoutEmail, setCheckoutEmail] = useState(
    initialSavedUser?.email ?? "",
  );
  const [checkoutNote, setCheckoutNote] = useState("");
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [lastOrder, setLastOrder] = useState<OrderSnapshot | null>(null);
  const [confirmOrderQuery, setConfirmOrderQuery] = useState<ConfirmOrderQuery>(
    () => readConfirmOrderParamsFromLocation(),
  );
  const [confirmOrderState, setConfirmOrderState] = useState<{
    status: "idle" | "loading" | "success" | "error";
    orderCode: string;
    message: string;
    order: LookupOrderEntry | null;
  }>({
    status: "idle",
    orderCode: "",
    message: "",
    order: null,
  });
  const confirmAttemptedKeyRef = useRef<string | null>(null);
  const [socialLoading, setSocialLoading] = useState<
    "google" | "facebook" | null
  >(null);
  const [activeQrSession, setActiveQrSession] =
    useState<OnlinePaymentSessionDto | null>(null);
  const [qrSessionMeta, setQrSessionMeta] = useState<{
    phone: string;
    name: string;
  }>({
    phone: "",
    name: "",
  });
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState(false);

  // Service Booking State
  const [bookingPetType, setBookingPetType] = useState("Chó nhỏ (< 5kg)");
  const [selectedPackageId, setSelectedPackageId] = useState("pkg-3");
  const [bookingDate, setBookingDate] = useState(TODAY_ISO);
  const [bookingTime, setBookingTime] = useState("10:30 Sáng");
  const [ownerName, setOwnerName] = useState(initialSavedUser?.fullName ?? "");
  const [ownerPhone, setOwnerPhone] = useState(initialSavedUser?.phone ?? "");
  const [petNote, setPetNote] = useState("");
  const [bookingConfirmed, setBookingConfirmed] = useState(false);

  // Auth Form State
  const [showPass, setShowPass] = useState(false);
  const [showRegPass, setShowRegPass] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [regError, setRegError] = useState<string | null>(null);

  // Contact Page Form State
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactTopic, setContactTopic] = useState(
    "Tư vấn sản phẩm & dinh dưỡng",
  );
  const [contactMessage, setContactMessage] = useState("");
  const [contactSent, setContactSent] = useState(false);

  const formatBookingDate = (val: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(val);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : val;
  };

  const triggerToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  // Tải toàn bộ dữ liệu thật từ MySQL (chỉ gọi đơn hàng & lịch hẹn khi đã đăng nhập)
  const syncBackendData = useCallback(
    async (authenticatedOverride?: boolean) => {
      const hasAuth =
        (authenticatedOverride ?? isLoggedIn) &&
        Boolean(getStoredAuthToken());

      const [prodRes, pkgRes, ordRes, bkRes, gwRes] =
        await Promise.allSettled([
          petsFriendApi.getProducts(),
          petsFriendApi.getSpaPackages(),
          hasAuth ? petsFriendApi.getOrders() : Promise.resolve(null),
          hasAuth ? petsFriendApi.getBookings() : Promise.resolve(null),
          petsFriendApi.getPaymentGateways(),
        ]);

      if (prodRes.status === "fulfilled" && prodRes.value.length > 0) {
        setProducts(mergeCatalogWithBackendProducts(prodRes.value));
      }
      if (pkgRes.status === "fulfilled" && pkgRes.value.length > 0) {
        setSpaPackages(pkgRes.value);
      }
      if (hasAuth && ordRes.status === "fulfilled" && ordRes.value) {
        setLookupEntries(ordRes.value);
      }
      if (hasAuth && bkRes.status === "fulfilled" && bkRes.value) {
        setBookings(bkRes.value);
      }
      if (gwRes.status === "fulfilled" && gwRes.value) {
        setPaymentGateways((prev) => ({
          ...prev,
          codEnabled: gwRes.value.codEnabled ?? prev.codEnabled,
          codNote: gwRes.value.codNote ?? prev.codNote,
          vnpayEnabled: gwRes.value.vnpayEnabled ?? prev.vnpayEnabled,
          vnpayTmnCode: gwRes.value.vnpayTmnCode || prev.vnpayTmnCode,
          vnpayEnvironment:
            gwRes.value.vnpayEnvironment || prev.vnpayEnvironment,
          vnpayHashSecret: gwRes.value.vnpayHashSecret || prev.vnpayHashSecret,
          momoEnabled: gwRes.value.momoEnabled ?? prev.momoEnabled,
          momoPartnerCode: gwRes.value.momoPartnerCode || prev.momoPartnerCode,
          momoEnvironment: gwRes.value.momoEnvironment || prev.momoEnvironment,
          momoAccessKey: gwRes.value.momoAccessKey || prev.momoAccessKey,
          momoSecretKey: gwRes.value.momoSecretKey || prev.momoSecretKey,
        }));
      }
    },
    [isLoggedIn],
  );

  // Đón kết quả redirect từ cổng VNPay / MoMo Web (nếu có query ?payment=success|failed&orderCode=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paymentOutcome = params.get("payment");
    const returnedCode = params.get("orderCode");
    const returnedGateway = params.get("gateway");
    if (!paymentOutcome || !returnedCode) return;

    const gwLabel = returnedGateway === "momo" ? "MoMo" : "VNPay";
    setLastOrder({
      code: `#${returnedCode.replace(/^#/, "")}`,
      persistedInDb: true,
      date: new Date().toLocaleDateString("vi-VN"),
      items: [],
      total: 0,
      paymentMethod: gwLabel,
      paymentMethodCode: returnedGateway === "momo" ? "momo" : "vnpay",
      failReason:
        paymentOutcome === "success"
          ? undefined
          : "Giao dịch trên cổng thanh toán chưa hoàn tất hoặc bị hủy",
    });
    const outcomePage: PageId =
      paymentOutcome === "success" ? "checkout-success" : "checkout-fail";
    if (paymentOutcome === "success") {
      cartItemsRef.current = [];
      setCartItems([]);
      if (getStoredAuthToken()) {
        void petsFriendApi.clearCart().catch(() => {});
      }
    }
    historySyncModeRef.current = "replace";
    setCurrentPage(outcomePage);
    window.history.replaceState(
      null,
      "",
      buildRouteUrl(outcomePage, {
        category: "all",
        petScope: "all",
        productId: CATALOG_PRODUCTS[0].id,
        searchQuery: "",
      }),
    );
  }, []);

  useEffect(() => {
    void syncBackendData(isLoggedIn);
  }, [syncBackendData, isLoggedIn]);

  // Preload Google/Facebook SDKs khi có cấu hình .env để tránh bị chặn popup khi bấm
  useEffect(() => {
    if (GOOGLE_CLIENT_ID) {
      void loadExternalScript(
        "https://accounts.google.com/gsi/client",
        "google-gsi-sdk",
      ).catch(() => {});
    }
    if (FACEBOOK_APP_ID) {
      window.fbAsyncInit = () => {
        window.FB?.init({
          appId: FACEBOOK_APP_ID,
          cookie: true,
          xfbml: false,
          version: "v21.0",
        });
      };
      void loadExternalScript(
        "https://connect.facebook.net/vi_VN/sdk.js",
        "facebook-jssdk",
      )
        .then(() => {
          window.FB?.init({
            appId: FACEBOOK_APP_ID,
            cookie: true,
            xfbml: false,
            version: "v21.0",
          });
        })
        .catch(() => {});
    }
  }, []);

  // Tự động đồng bộ đơn hàng & lịch hẹn mỗi 15s khi đang ở trang Quản trị
  useEffect(() => {
    if (
      currentPage !== "admin" ||
      !isLoggedIn ||
      (authRole !== "admin" && authRole !== "staff") ||
      !getStoredAuthToken()
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      void Promise.allSettled([
        petsFriendApi.getOrders(),
        petsFriendApi.getBookings(),
      ]).then(([ordRes, bkRes]) => {
        if (ordRes.status === "fulfilled") {
          setLookupEntries(ordRes.value);
        }
        if (bkRes.status === "fulfilled") {
          setBookings(bkRes.value);
        }
      });
    }, 15000);
    return () => window.clearInterval(timer);
  }, [currentPage, isLoggedIn, authRole]);

  // Xử lý xác nhận đơn hàng qua Gmail (/xac-nhan-don-hang)
  useEffect(() => {
    if (currentPage !== "confirm-order") return;
    const { orderCode, token, confirmed, error } = confirmOrderQuery;
    const cleanCode = orderCode.replace(/^#/, "").trim();

    if (confirmed === "1") {
      setConfirmOrderState({
        status: "success",
        orderCode: cleanCode,
        message: "Xác nhận đặt hàng thành công",
        order: null,
      });
      if (isLoggedIn && currentUserId && getStoredAuthToken()) {
        void petsFriendApi
          .getOrders({ userId: currentUserId })
          .then(setOrders)
          .catch(() => {});
      }
      return;
    }

    if (error || confirmed === "0") {
      setConfirmOrderState({
        status: "error",
        orderCode: cleanCode,
        message:
          error || "Liên kết xác nhận đơn hàng không hợp lệ hoặc đã hết hạn.",
        order: null,
      });
      return;
    }

    if (!cleanCode || !token) {
      setConfirmOrderState({
        status: "error",
        orderCode: cleanCode,
        message: "Liên kết xác nhận đơn hàng thiếu mã đơn hoặc mã xác thực.",
        order: null,
      });
      return;
    }

    const attemptKey = `${cleanCode}:${token}`;
    if (confirmAttemptedKeyRef.current === attemptKey) return;
    confirmAttemptedKeyRef.current = attemptKey;

    setConfirmOrderState({
      status: "loading",
      orderCode: cleanCode,
      message: "Đang xác nhận đơn hàng của bạn...",
      order: null,
    });

    void petsFriendApi
      .confirmOrderEmail({ orderCode: cleanCode, token })
      .then((res) => {
        setConfirmOrderState({
          status: "success",
          orderCode: res.order?.id || cleanCode,
          message: res.message || "Xác nhận đặt hàng thành công",
          order: res.order || null,
        });
        if (res.order) {
          setOrders((prev) =>
            prev.map((o) => (o.id === res.order.id ? res.order : o)),
          );
          setLookupEntries((prev) =>
            prev.map((o) => (o.id === res.order.id ? res.order : o)),
          );
        }
      })
      .catch((err) => {
        setConfirmOrderState({
          status: "error",
          orderCode: cleanCode,
          message: getApiErrorMessage(
            err,
            "Liên kết xác nhận đơn hàng không hợp lệ hoặc đã hết hạn.",
          ),
          order: null,
        });
      });
  }, [currentPage, confirmOrderQuery]);

  // Đồng bộ sổ địa chỉ, lịch sử đơn mua và giỏ hàng khi người dùng đã đăng nhập
  useEffect(() => {
    if (!isLoggedIn || !currentUserId || !getStoredAuthToken()) return;
    let active = true;
    const shouldFetchCart = cartHydratedForUserRef.current !== currentUserId;

    const loadMemberData = async () => {
      const [addrRes, myOrdRes, cartRes] = await Promise.allSettled([
        petsFriendApi.getAddresses(currentUserId),
        petsFriendApi.getOrders({ userId: currentUserId }),
        shouldFetchCart ? petsFriendApi.getCart() : Promise.resolve(null),
      ]);

      if (!active) return;
      if (addrRes.status === "fulfilled") {
        setAddresses(addrRes.value);
        const def = addrRes.value.find((a) => a.isDefault) || addrRes.value[0];
        if (def) setShippingAddress(def.address);
      }
      if (myOrdRes.status === "fulfilled") {
        setOrders(myOrdRes.value);
      }
      if (
        shouldFetchCart &&
        cartRes.status === "fulfilled" &&
        Array.isArray(cartRes.value) &&
        cartHydratedForUserRef.current !== currentUserId
      ) {
        cartHydratedForUserRef.current = currentUserId;
        cartItemsRef.current = cartRes.value;
        setCartItems(cartRes.value);
      }
    };

    void loadMemberData();
    return () => {
      active = false;
    };
  }, [isLoggedIn, currentUserId]);

  const navigateTo = (
    page: PageId,
    overrideRole?: "admin" | "staff" | "customer" | "guest",
    options?: { skipScrollTop?: boolean },
  ) => {
    const activeRole = overrideRole ?? authRole;
    const activeLoggedIn = overrideRole ? overrideRole !== "guest" : isLoggedIn;
    const activeOriginUrl = buildRouteUrl(currentPage, {
      category: selectedCategoryFilter,
      petScope,
      productId: selectedProductId,
      searchQuery,
    });
    if (page === "admin" && activeRole !== "admin" && activeRole !== "staff") {
      savePendingIntent({ returnUrl: "/quan-tri", returnPage: "admin" });
      setReturnPage("admin");
      historySyncModeRef.current = "push";
      setCurrentPage("login");
      triggerToast(
        "Vui lòng đăng nhập tài khoản quản trị hoặc nhân viên để tiếp tục.",
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (page === "account" && !activeLoggedIn) {
      savePendingIntent({ returnUrl: "/tai-khoan", returnPage: "account" });
      setReturnPage("account");
      historySyncModeRef.current = "push";
      setCurrentPage("login");
      triggerToast("Vui lòng đăng nhập để xem thông tin tài khoản.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (
      (page === "cart" ||
        page === "checkout-success" ||
        page === "checkout-fail") &&
      !activeLoggedIn
    ) {
      const targetReturn = page === "cart" ? "cart" : "account";
      savePendingIntent({
        returnUrl: page === "cart" ? "/gio-hang" : "/tai-khoan",
        returnPage: targetReturn,
      });
      setReturnPage(targetReturn);
      historySyncModeRef.current = "push";
      setCurrentPage("login");
      triggerToast("Vui lòng đăng nhập để xem giỏ hàng và thanh toán.");
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (page === "login" || page === "register") {
      if (
        currentPage !== "login" &&
        currentPage !== "register" &&
        currentPage !== "checkout-success" &&
        currentPage !== "checkout-fail" &&
        currentPage !== "confirm-order"
      ) {
        savePendingIntent({
          returnUrl: activeOriginUrl,
          returnPage: currentPage,
        });
        setReturnPage(currentPage);
      }
    } else if (resumingIntentRef.current) {
      resumingIntentRef.current = false;
    } else {
      savePendingIntent(null);
    }
    if (page === "cart") {
      setCheckoutError(null);
    }
    historySyncModeRef.current = "push";
    setCurrentPage(page);
    if (!options?.skipScrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (currentPage === "confirm-order") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("payment") && params.get("orderCode")) return;

    const mode = historySyncModeRef.current;
    historySyncModeRef.current = "replace";
    if (mode === "none") return;

    const targetUrl = buildRouteUrl(currentPage, {
      category: selectedCategoryFilter,
      petScope,
      productId: selectedProductId,
      searchQuery,
    });
    const currentHash = window.location.hash.toLowerCase();
    const isLegacyRouteHash =
      currentHash === "#/admin" || currentHash === "#/staff";
    const currentUrl =
      window.location.pathname +
      window.location.search +
      (isLegacyRouteHash ? window.location.hash : "");
    if (targetUrl === currentUrl) return;

    if (mode === "push") {
      window.history.pushState(null, "", targetUrl);
    } else {
      window.history.replaceState(null, "", targetUrl);
    }
  }, [
    currentPage,
    selectedCategoryFilter,
    petScope,
    selectedProductId,
    searchQuery,
  ]);

  useEffect(() => {
    const syncFromLocation = () => {
      const parsed = parseRouteFromLocation({
        isAuthenticated: isLoggedIn,
        canAccessAdmin: authRole === "admin" || authRole === "staff",
      });
      historySyncModeRef.current = parsed.redirected ? "replace" : "none";
      if (parsed.redirected) {
        setReturnPage(parsed.returnPage);
      } else if (parsed.page !== "login" && parsed.page !== "register") {
        savePendingIntent(null);
      }
      if (parsed.page === "confirm-order") {
        setConfirmOrderQuery(readConfirmOrderParamsFromLocation());
      }
      setCurrentPage(parsed.page);
      setSelectedCategoryFilter(parsed.category);
      setPetScope(parsed.petScope);
      setSearchQuery(parsed.searchQuery);
      if (parsed.page === "product" && parsed.productId) {
        setSelectedProductId(parsed.productId);
        setActiveGalleryIdx(0);
        setProductQuantity(1);
      }
    };
    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("hashchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("hashchange", syncFromLocation);
    };
  }, [isLoggedIn, authRole]);

  // ==================== ADMIN OPERATIONS (MYSQL) ====================
  const handleSaveAdminProduct = async (item: ProductItem, isNew: boolean) => {
    try {
      const saved = isNew
        ? await petsFriendApi.createProduct(item)
        : await petsFriendApi.updateProduct(item.id, item);

      setProducts((prev) =>
        isNew
          ? [saved, ...prev]
          : prev.map((p) => (p.id === saved.id ? saved : p)),
      );
      triggerToast(
        isNew
          ? `Đã lưu sản phẩm "${saved.name}" vào MySQL.`
          : `Đã cập nhật sản phẩm "${saved.name}".`,
      );
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Lỗi khi lưu sản phẩm vào kho."));
    }
  };

  const handleDeleteAdminProduct = async (id: string) => {
    try {
      await petsFriendApi.deleteProduct(id);
      setProducts((prev) => prev.filter((p) => p.id !== id));
      triggerToast("Đã xóa sản phẩm khỏi danh mục cửa hàng.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể xóa sản phẩm."));
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    nextStatus: OrderStatus,
  ) => {
    const actorName = authRole === "staff" ? activeShiftStaff : userName;
    try {
      const updated = await petsFriendApi.updateOrderStatus(
        orderId,
        nextStatus,
        actorName,
      );
      setLookupEntries((prev) =>
        prev.map((o) => (o.id === orderId ? updated : o)),
      );
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));

      if (nextStatus === "cancelled") {
        const refreshedProducts = await petsFriendApi.getProducts();
        setProducts(mergeCatalogWithBackendProducts(refreshedProducts));
      }
      triggerToast(
        `Đơn #${orderId} đã chuyển sang "${ORDER_STATUS_META[nextStatus].label}".`,
      );
    } catch (err) {
      triggerToast(
        getApiErrorMessage(err, "Không thể cập nhật trạng thái đơn hàng."),
      );
    }
  };

  const handleAddAdminBooking = async (booking: ServiceBookingRecord) => {
    try {
      const matchedPkg = spaPackages.find(
        (p) => p.name === booking.serviceName,
      );
      const res = await petsFriendApi.createBooking({
        id: booking.id,
        packageId: matchedPkg?.id,
        serviceName: booking.serviceName,
        petName: booking.petName,
        date: booking.date,
        timeSlot: booking.timeSlot,
        price: booking.price,
        customerName: booking.customerName || "Khách PetsFriend",
        customerPhone: booking.customerPhone || "0900000000",
        staffName: booking.staffName,
        note: booking.note,
      });
      setBookings((prev) => [res.booking, ...prev]);
      triggerToast(`Đã tạo lịch hẹn chăm sóc #${res.booking.id}.`);
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể tạo lịch hẹn mới."));
    }
  };

  const handleUpdateBookingStatus = async (
    id: string,
    status: ServiceBookingRecord["status"],
  ) => {
    try {
      const updated = await petsFriendApi.updateBooking(id, { status });
      setBookings((prev) => prev.map((b) => (b.id === id ? updated : b)));
      triggerToast(`Đã cập nhật trạng thái lịch hẹn #${id}.`);
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể cập nhật lịch hẹn."));
    }
  };

  const handleAssignBookingStaff = async (id: string, staffName: string) => {
    try {
      const updated = await petsFriendApi.updateBooking(id, { staffName });
      setBookings((prev) => prev.map((b) => (b.id === id ? updated : b)));
      triggerToast(`Đã phân công ${staffName} cho lịch hẹn #${id}.`);
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể phân công nhân viên."));
    }
  };

  const handleCreatePosOrder = (
    entry: LookupOrderEntry,
    soldItems: Array<{ id: string; quantity: number }>,
  ) => {
    // Cập nhật tức thời giao diện thu ngân & trừ tồn kho, đồng thời ghi xuống MySQL
    setLookupEntries((prev) => [entry, ...prev]);
    setProducts((prev) =>
      prev.map((p) => {
        const sold = soldItems.find((s) => s.id === p.id);
        return sold
          ? { ...p, stockCount: Math.max(0, p.stockCount - sold.quantity) }
          : p;
      }),
    );

    void petsFriendApi
      .createOrder({
        id: entry.id,
        userId: null,
        isGuest: entry.isGuest ?? true,
        customerName: entry.customerName,
        customerPhone: entry.customerPhone,
        deliveryMethod: "pickup",
        shippingAddress: entry.shippingAddress,
        paymentMethod: entry.paymentMethod,
        orderSource: "pos",
        status: "completed",
        totalAmount: entry.totalAmount,
        staffName: entry.staffName,
        items: entry.items.map((it) => ({
          productId: it.id,
          name: it.name,
          image: it.image,
          variant: it.variant,
          price: it.price,
          quantity: it.quantity,
        })),
      })
      .then((res) => {
        setLookupEntries((prev) =>
          prev.map((o) => (o.id === entry.id ? res.order : o)),
        );
      })
      .catch((err) => {
        triggerToast(
          getApiErrorMessage(err, "Lỗi lưu hóa đơn POS xuống MySQL."),
        );
      });
  };

  // ==================== AUTH & ACCOUNT OPERATIONS (MYSQL) ====================
  const saveAuthSession = (user: AuthUserDto) => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(user));
    }
    setCurrentUserId(user.userId);
    setIsLoggedIn(true);
    setAuthRole(user.role);
    setHasLocalPassword(user.hasLocalPassword ?? true);
    setUserName(user.fullName);
    setUserEmail(user.email);
    setUserPhone(user.phone || "");
    setOwnerName(user.fullName);
    setOwnerPhone(user.phone || "");
    setCheckoutName(user.fullName);
    setCheckoutPhone(user.phone || "");
    setCheckoutEmail(user.email);
    setContactName(user.fullName);
    setContactPhone(user.phone || "");
  };

  const buildCartItemFromProduct = (
    item: ProductItem,
    qty = 1,
    sizeLabel?: string,
  ): CartItem => {
    const chosenSize = sizeLabel || item.sizes[0] || item.packSize;
    return {
      id: `cart-${item.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: item.id,
      name: `${item.name} (${chosenSize})`,
      desc: `${item.brand} · ${chosenSize}`,
      price: item.priceNum,
      priceStr: item.price,
      quantity: qty,
      image: item.image,
      category: CATEGORY_LABELS[item.category],
    };
  };

  const mergeCartItemsList = (
    base: CartItem[],
    additions: CartItem[],
  ): CartItem[] => {
    const next = [...base];
    for (const add of additions) {
      const idx = next.findIndex(
        (c) => c.productId === add.productId && c.name === add.name,
      );
      if (idx >= 0) {
        next[idx] = { ...next[idx], quantity: next[idx].quantity + add.quantity };
      } else {
        next.unshift(add);
      }
    }
    return next;
  };

  const commitCartChange = (
    updater: (prev: CartItem[]) => CartItem[],
    syncToServer = isLoggedIn && Boolean(currentUserId && getStoredAuthToken()),
  ): CartItem[] => {
    const nextItems = updater(cartItemsRef.current);
    cartItemsRef.current = nextItems;
    setCartItems(nextItems);
    if (syncToServer) {
      const seq = ++cartSyncSeqRef.current;
      void petsFriendApi
        .saveCart(nextItems)
        .then((synced) => {
          if (cartSyncSeqRef.current === seq) {
            cartItemsRef.current = synced;
            setCartItems(synced);
          }
        })
        .catch(() => {
          // keep optimistic local state if offline
        });
    }
    return nextItems;
  };

  const clearLocalAndServerCart = () => {
    cartSyncSeqRef.current += 1;
    cartItemsRef.current = [];
    setCartItems([]);
    if (getStoredAuthToken()) {
      void petsFriendApi.clearCart().catch(() => {});
    }
  };

  const completeAuthRedirect = async (
    user: AuthUserDto,
    baseToast: string,
  ) => {
    const intent = loadPendingIntent();
    savePendingIntent(null);
    cartHydratedForUserRef.current = user.userId;

    if (user.role === "admin" || user.role === "staff") {
      setPendingResumeAction(null);
      resumingIntentRef.current = true;
      triggerToast(
        user.role === "admin"
          ? `Đăng nhập thành công (${user.fullName} · Quản trị viên).`
          : `Đăng nhập thành công (${user.fullName} · Nhân viên cửa hàng).`,
      );
      navigateTo("admin", user.role);
      return;
    }

    const parsedIntentRoute =
      intent?.returnUrl && intent.returnUrl.startsWith("/")
        ? parseRouteFromPathSearchHash(intent.returnUrl, {
            isAuthenticated: true,
            canAccessAdmin: false,
          })
        : null;

    const rawTarget = parsedIntentRoute?.page ?? intent?.returnPage ?? returnPage;
    let safeTarget: PageId =
      rawTarget === "login" || rawTarget === "register" || rawTarget === "admin"
        ? "home"
        : rawTarget;

    if (parsedIntentRoute) {
      if (parsedIntentRoute.page === "search") {
        setSelectedCategoryFilter(parsedIntentRoute.category);
        setPetScope(parsedIntentRoute.petScope);
        setSearchQuery(parsedIntentRoute.searchQuery);
      } else if (parsedIntentRoute.page === "product" && parsedIntentRoute.productId) {
        setSelectedProductId(parsedIntentRoute.productId);
      }
    }

    let toastToShow = baseToast;
    if (
      (intent?.action === "add-to-cart" || intent?.action === "buy-now") &&
      intent.productId
    ) {
      const matchedProduct =
        products.find((p) => p.id === intent.productId) ||
        CATALOG_PRODUCTS.find((p) => p.id === intent.productId);
      if (matchedProduct) {
        const pendingCartItem = buildCartItemFromProduct(
          matchedProduct,
          Math.max(1, intent.qty || 1),
          intent.size,
        );
        try {
          const merged = await petsFriendApi.mergeCart([pendingCartItem]);
          cartItemsRef.current = merged;
          setCartItems(merged);
        } catch {
          const merged = mergeCartItemsList(cartItemsRef.current, [
            pendingCartItem,
          ]);
          cartItemsRef.current = merged;
          setCartItems(merged);
        }
        toastToShow = `${baseToast} Đã thêm "${matchedProduct.name}" vào giỏ hàng.`;
      }
      if (intent.action === "buy-now") {
        safeTarget = "cart";
      }
    } else if (getStoredAuthToken()) {
      try {
        const serverCart = await petsFriendApi.getCart();
        cartItemsRef.current = serverCart;
        setCartItems(serverCart);
      } catch {
        // ignore transient cart load error
      }
    }

    if (intent?.action === "booking-spa") {
      if (intent.packageId) setSelectedPackageId(intent.packageId);
      if (intent.date) setBookingDate(intent.date);
      if (intent.timeSlot) setBookingTime(intent.timeSlot);
      if (intent.petType) setBookingPetType(intent.petType);
      if (intent.note !== undefined) setPetNote(intent.note);
      safeTarget = "service";
      toastToShow = `${baseToast} Đã giữ nguyên gói dịch vụ Spa bạn chọn.`;
    } else if (intent?.action === "contact") {
      if (intent.topic) setContactTopic(intent.topic);
      if (intent.message !== undefined) setContactMessage(intent.message);
      safeTarget = "contact";
      toastToShow = `${baseToast} Bạn có thể gửi lời nhắn liên hệ ngay.`;
    } else if (intent?.action === "newsletter") {
      const targetMail = intent.email || user.email;
      toastToShow = `${baseToast} Đã đăng ký nhận bản tin cho ${targetMail}.`;
    }

    triggerToast(toastToShow);

    const shouldFocusReview =
      intent?.action === "focus-review" && safeTarget === "product";
    setPendingResumeAction(shouldFocusReview ? "focus-review" : null);
    resumingIntentRef.current = true;
    navigateTo(safeTarget, "customer", { skipScrollTop: shouldFocusReview });
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const identifier = loginEmail.trim();
    const pwd = loginPassword;
    if (!identifier || !pwd) {
      setLoginError("Vui lòng nhập đầy đủ tài khoản/email và mật khẩu.");
      return;
    }

    try {
      const res = await petsFriendApi.login(identifier, pwd);
      setLoginError(null);
      setLoginPassword("");
      saveAuthSession(res.user);

      if (res.addresses && res.addresses.length > 0) {
        setAddresses(res.addresses);
        const def = res.addresses.find((a) => a.isDefault) || res.addresses[0];
        setShippingAddress(def.address);
      }

      await syncBackendData(true);
      await completeAuthRedirect(
        res.user,
        `Đăng nhập thành công. Xin chào ${res.user.fullName}.`,
      );
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      const rawMsg = getApiErrorMessage(err, "Email hoặc mật khẩu sai");
      const lower = rawMsg.toLowerCase();
      if (
        status === 401 ||
        lower.includes("không chính xác") ||
        lower.includes("không đúng") ||
        lower.includes("mật khẩu sai")
      ) {
        setLoginError("Email hoặc mật khẩu sai");
      } else {
        setLoginError(rawMsg);
      }
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regPhone.trim() || !regEmail.trim()) {
      setRegError("Vui lòng nhập đầy đủ họ tên, số điện thoại và email.");
      return;
    }
    if (regPassword.length < 6) {
      setRegError("Mật khẩu phải có ít nhất 6 ký tự.");
      return;
    }

    try {
      const res = await petsFriendApi.register({
        fullName: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        password: regPassword,
      });
      setRegError(null);
      setRegPassword("");
      saveAuthSession(res.user);
      setAddresses([]);
      setOrders([]);
      await syncBackendData(true);
      await completeAuthRedirect(
        res.user,
        `Tạo tài khoản thành công. Chào mừng ${res.user.fullName}!`,
      );
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response
        ?.status;
      const rawMsg = getApiErrorMessage(err, "Không thể đăng ký tài khoản.");
      const lower = rawMsg.toLowerCase();
      const isPhoneOrUsername =
        lower.includes("điện thoại") ||
        lower.includes("phone") ||
        lower.includes("tên đăng nhập") ||
        lower.includes("username");
      const isDupEmailMsg =
        lower.includes("email") &&
        (lower.includes("tồn tại") ||
          lower.includes("đăng ký") ||
          lower.includes("sử dụng") ||
          lower.includes("exists") ||
          lower.includes("already") ||
          lower.includes("duplicate"));
      if (isDupEmailMsg || (status === 409 && !isPhoneOrUsername)) {
        setRegError("Email đã tồn tại");
      } else {
        setRegError(rawMsg);
      }
    }
  };

  const setAuthPageError = (msg: string | null) => {
    if (currentPage === "register") {
      setRegError(msg);
    } else {
      setLoginError(msg);
    }
  };

  const finishSocialAuth = async (
    provider: "google" | "facebook",
    tokens: { idToken?: string; accessToken?: string },
  ) => {
    setSocialLoading(provider);
    setAuthPageError(null);
    try {
      const res = await petsFriendApi.socialLogin({ provider, ...tokens });
      saveAuthSession(res.user);
      setAddresses(res.addresses || []);
      const def = (res.addresses || []).find((a) => a.isDefault) || res.addresses?.[0];
      if (def) setShippingAddress(def.address);
      if (Array.isArray(res.wishlist)) {
        const nextLiked: Record<string, boolean> = {};
        for (const pid of res.wishlist) nextLiked[pid] = true;
        setLikedIds((prev) => ({ ...prev, ...nextLiked }));
      }
      await syncBackendData(true);
      await completeAuthRedirect(
        res.user,
        `Đăng nhập ${provider === "google" ? "Google" : "Facebook"} thành công. Xin chào ${res.user.fullName}!`,
      );
    } catch (err) {
      setAuthPageError(
        getApiErrorMessage(
          err,
          `Không thể đăng nhập bằng ${provider === "google" ? "Google" : "Facebook"}.`,
        ),
      );
    } finally {
      setSocialLoading(null);
    }
  };

  const handleOAuthClick = async (provider: "google" | "facebook") => {
    setAuthPageError(null);
    if (provider === "google") {
      if (!GOOGLE_CLIENT_ID) {
        setAuthPageError(MISSING_OAUTH_CONFIG_MSG);
        return;
      }
      try {
        if (!window.google?.accounts?.oauth2) {
          await loadExternalScript(
            "https://accounts.google.com/gsi/client",
            "google-gsi-sdk",
          );
        }
        const oauth2 = window.google?.accounts?.oauth2;
        if (!oauth2) {
          setAuthPageError(
            "Không thể khởi tạo Google Identity Services. Vui lòng thử lại.",
          );
          return;
        }
        setSocialLoading("google");
        const tokenClient = oauth2.initTokenClient({
          client_id: GOOGLE_CLIENT_ID,
          scope: "openid email profile",
          callback: (resp) => {
            if (resp.access_token) {
              void finishSocialAuth("google", {
                accessToken: resp.access_token,
              });
            } else {
              setSocialLoading(null);
              setAuthPageError("Đăng nhập Google chưa được xác nhận.");
            }
          },
          error_callback: () => {
            setSocialLoading(null);
            setAuthPageError("Bạn đã đóng cửa sổ đăng nhập Google.");
          },
        });
        tokenClient.requestAccessToken({ prompt: "select_account" });
      } catch (err) {
        setSocialLoading(null);
        setAuthPageError(
          getApiErrorMessage(err, "Không thể kết nối tới Google OAuth."),
        );
      }
      return;
    }

    if (!FACEBOOK_APP_ID) {
      setAuthPageError(MISSING_OAUTH_CONFIG_MSG);
      return;
    }
    try {
      if (!window.FB) {
        await loadExternalScript(
          "https://connect.facebook.net/vi_VN/sdk.js",
          "facebook-jssdk",
        );
        window.FB?.init({
          appId: FACEBOOK_APP_ID,
          cookie: true,
          xfbml: false,
          version: "v21.0",
        });
      }
      const fb = window.FB;
      if (!fb) {
        setAuthPageError("Không thể khởi tạo Facebook SDK. Vui lòng thử lại.");
        return;
      }
      setSocialLoading("facebook");
      fb.login(
        (resp) => {
          if (resp?.authResponse?.accessToken) {
            void finishSocialAuth("facebook", {
              accessToken: resp.authResponse.accessToken,
            });
          } else {
            setSocialLoading(null);
            setAuthPageError(
              "Bạn đã hủy đăng nhập Facebook hoặc chưa cấp quyền Email.",
            );
          }
        },
        { scope: "email,public_profile" },
      );
    } catch (err) {
      setSocialLoading(null);
      setAuthPageError(
        getApiErrorMessage(err, "Không thể kết nối tới Facebook Login."),
      );
    }
  };

  const handleChangePassword = async (payload: {
    currentPassword?: string;
    newPassword: string;
  }) => {
    try {
      await petsFriendApi.changePassword(payload);
      setHasLocalPassword(true);
      if (typeof window !== "undefined") {
        const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as AuthUserDto;
          window.localStorage.setItem(
            AUTH_STORAGE_KEY,
            JSON.stringify({ ...parsed, hasLocalPassword: true }),
          );
        }
      }
      triggerToast("Cập nhật mật khẩu tài khoản thành công.");
    } catch (err) {
      throw new Error(getApiErrorMessage(err, "Không thể cập nhật mật khẩu."));
    }
  };

  const handleLogout = () => {
    setConfirmDialog({
      title: "Xác nhận đăng xuất",
      message:
        "Bạn có chắc chắn muốn đăng xuất khỏi tài khoản PetsFriend không?",
      confirmLabel: "Đăng xuất",
      tone: "danger",
      onConfirm: () => {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem(AUTH_STORAGE_KEY);
          setStoredAuthToken(null);
        }
        savePendingIntent(null);
        setPendingResumeAction(null);
        setReturnPage("home");
        cartHydratedForUserRef.current = null;
        cartItemsRef.current = [];
        setCartItems([]);
        setCurrentUserId(null);
        setIsLoggedIn(false);
        setAuthRole("guest");
        setHasLocalPassword(true);
        setLoginPassword("");
        setLoginError(null);
        setOrders([]);
        setLookupEntries([]);
        setBookings([]);
        setLikedIds({});
        setLastOrder(null);
        setCheckoutName("");
        setCheckoutPhone("");
        setCheckoutEmail("");
        setDeliveryMethod("delivery");
        setCheckoutError(null);
        setBookingConfirmed(false);
        historySyncModeRef.current = "push";
        setCurrentPage("home");
        triggerToast("Đã đăng xuất khỏi tài khoản.");
        window.scrollTo({ top: 0, behavior: "smooth" });
      },
    });
  };

  const handleUpdateUserProfile = async ({
    name,
    email,
    phone,
    gender,
  }: {
    name: string;
    email: string;
    phone: string;
    gender: string;
  }) => {
    setUserGender(gender);
    if (!currentUserId) return;
    try {
      const res = await petsFriendApi.updateProfile(currentUserId, {
        name,
        email,
        phone,
      });
      saveAuthSession(res.user);
      triggerToast("Đã lưu thông tin hồ sơ vào MySQL.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể cập nhật hồ sơ."));
    }
  };

  const handleAddUserAddress = async (addr: Omit<AddressRecord, "id">) => {
    if (!currentUserId) return;
    try {
      await petsFriendApi.addAddress(currentUserId, addr);
      const updatedList = await petsFriendApi.getAddresses(currentUserId);
      setAddresses(updatedList);
      const def = updatedList.find((a) => a.isDefault) || updatedList[0];
      if (def) setShippingAddress(def.address);
      triggerToast("Đã thêm địa chỉ nhận hàng mới.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể thêm địa chỉ."));
    }
  };

  const handleUpdateUserAddress = async (updated: AddressRecord) => {
    if (!currentUserId) return;
    try {
      await petsFriendApi.updateAddress(currentUserId, updated);
      const updatedList = await petsFriendApi.getAddresses(currentUserId);
      setAddresses(updatedList);
      const def = updatedList.find((a) => a.isDefault) || updatedList[0];
      if (def) setShippingAddress(def.address);
      triggerToast("Đã cập nhật địa chỉ giao hàng.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể cập nhật địa chỉ."));
    }
  };

  const handleSetDefaultUserAddress = async (id: string) => {
    if (!currentUserId) return;
    try {
      await petsFriendApi.setDefaultAddress(currentUserId, id);
      const updatedList = await petsFriendApi.getAddresses(currentUserId);
      setAddresses(updatedList);
      const def = updatedList.find((a) => a.isDefault);
      if (def) setShippingAddress(def.address);
      triggerToast("Đã cập nhật địa chỉ nhận hàng mặc định.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể đặt địa chỉ mặc định."));
    }
  };

  const handleDeleteUserAddress = async (id: string) => {
    if (!currentUserId) return;
    try {
      await petsFriendApi.deleteAddress(currentUserId, id);
      setAddresses((prev) => prev.filter((a) => a.id !== id));
      triggerToast("Đã xóa địa chỉ nhận hàng.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể xóa địa chỉ."));
    }
  };

  // ==================== STOREFRONT OPERATIONS (MYSQL) ====================
  const activePaymentOptions = useMemo(() => {
    const enabled = PAYMENT_OPTIONS.filter((opt) => {
      if (opt.id === "vnpay") return paymentGateways.vnpayEnabled;
      if (opt.id === "momo") return paymentGateways.momoEnabled;
      return paymentGateways.codEnabled;
    });
    return enabled.length > 0 ? enabled : PAYMENT_OPTIONS;
  }, [paymentGateways]);

  const effectivePaymentMethod: PaymentMethodId = activePaymentOptions.some(
    (opt) => opt.id === paymentMethod,
  )
    ? paymentMethod
    : activePaymentOptions[0].id;

  const requireLoginFor = (
    targetPage: PageId,
    message: string,
    extras?: Omit<PendingIntent, "returnUrl" | "returnPage">,
  ) => {
    const returnUrl = buildRouteUrl(targetPage, {
      category: selectedCategoryFilter,
      petScope,
      productId: selectedProductId,
      searchQuery,
    });
    savePendingIntent({
      returnUrl,
      returnPage: targetPage,
      ...extras,
    });
    setReturnPage(targetPage);
    historySyncModeRef.current = "push";
    setCurrentPage("login");
    triggerToast(message);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  useEffect(() => {
    if (
      pendingResumeAction !== "focus-review" ||
      currentPage !== "product" ||
      !isLoggedIn
    ) {
      return;
    }
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      const reviewInput = document.getElementById(
        "product-review-comment",
      ) as HTMLTextAreaElement | null;
      if (reviewInput) {
        const reviewSection = document.getElementById("product-reviews");
        reviewSection?.scrollIntoView({ behavior: "smooth", block: "center" });
        reviewInput.focus({ preventScroll: true });
        window.clearInterval(timer);
        setPendingResumeAction(null);
      } else if (attempts >= 20) {
        window.clearInterval(timer);
        setPendingResumeAction(null);
      }
    }, 80);
    return () => window.clearInterval(timer);
  }, [pendingResumeAction, currentPage, isLoggedIn]);

  const handleSelectCategory = (cat: "all" | ProductCategory) => {
    setSelectedCategoryFilter(cat);
    setPetScope("all");
    setSelectedSubTypes([]);
    navigateTo("search");
  };

  const handleSelectPetAudience = (pet: "dog" | "cat") => {
    setSelectedCategoryFilter("all");
    setPetScope(pet);
    setSelectedSubTypes([]);
    navigateTo("search");
  };

  const toggleSubTypeFilter = (subType: ProductSubType) => {
    setSelectedSubTypes((prev) =>
      prev.includes(subType)
        ? prev.filter((item) => item !== subType)
        : [...prev, subType],
    );
  };

  const togglePriceRangeFilter = (rangeId: PriceRangeId) => {
    setSelectedPriceRanges((prev) =>
      prev.includes(rangeId)
        ? prev.filter((item) => item !== rangeId)
        : [...prev, rangeId],
    );
  };

  const resetCatalogFilters = () => {
    historySyncModeRef.current = "push";
    setSearchQuery("");
    setSelectedCategoryFilter("all");
    setPetScope("all");
    setSelectedSubTypes([]);
    setSelectedPriceRanges([]);
    setSortBy("popular");
  };

  const openProductDetail = (item: ProductItem) => {
    setSelectedProductId(item.id);
    setActiveGalleryIdx(0);
    setProductQuantity(1);
    setProductSelectedSize(item.sizes[0] || item.packSize);
    navigateTo("product");
  };

  const toggleLike = (id: string) => {
    if (!isLoggedIn) {
      requireLoginFor(
        currentPage,
        "Vui lòng đăng nhập để lưu sản phẩm yêu thích.",
      );
      return;
    }
    setLikedIds((prev) => {
      const next = !prev[id];
      triggerToast(
        next
          ? "Đã lưu vào danh sách quan tâm."
          : "Đã bỏ khỏi danh sách quan tâm.",
      );
      return { ...prev, [id]: next };
    });
  };

  const selectedProduct = useMemo(() => {
    return (
      products.find((p) => p.id === selectedProductId) ||
      products[0] ||
      CATALOG_PRODUCTS[0]
    );
  }, [products, selectedProductId]);

  const activeProductSize = selectedProduct.sizes.includes(productSelectedSize)
    ? productSelectedSize
    : selectedProduct.sizes[0] || selectedProduct.packSize;

  useEffect(() => {
    if (typeof document === "undefined") return;
    let title = "PetsFriend — Đồ dùng & Dịch vụ Chăm sóc Thú cưng Cao cấp";
    switch (currentPage) {
      case "search":
        if (searchQuery.trim()) {
          title = `Tìm kiếm "${searchQuery.trim()}" — PetsFriend`;
        } else if (selectedCategoryFilter !== "all") {
          title = `${CATEGORY_LABELS[selectedCategoryFilter]} — PetsFriend`;
        } else if (petScope === "dog") {
          title = "Đồ dùng cho Chó — PetsFriend";
        } else if (petScope === "cat") {
          title = "Đồ dùng cho Mèo — PetsFriend";
        } else {
          title = "Tất cả sản phẩm — PetsFriend";
        }
        break;
      case "product":
        title = `${selectedProduct.name} — PetsFriend`;
        break;
      case "promotions":
        title = "Khuyến mãi — PetsFriend";
        break;
      case "service":
        title = "Dịch vụ Spa & Chăm sóc — PetsFriend";
        break;
      case "contact":
        title = "Liên hệ — PetsFriend";
        break;
      case "cart":
        title = "Giỏ hàng — PetsFriend";
        break;
      case "login":
        title = "Đăng nhập — PetsFriend";
        break;
      case "register":
        title = "Đăng ký — PetsFriend";
        break;
      case "account":
        title = "Tài khoản của tôi — PetsFriend";
        break;
      case "checkout-success":
        title = "Đặt hàng thành công — PetsFriend";
        break;
      case "checkout-fail":
        title = "Thanh toán chưa hoàn tất — PetsFriend";
        break;
      case "confirm-order":
        title = "Xác nhận đặt hàng — PetsFriend";
        break;
      case "admin":
        title = "Quản trị cửa hàng — PetsFriend";
        break;
      default:
        break;
    }
    document.title = title;
  }, [
    currentPage,
    selectedCategoryFilter,
    petScope,
    searchQuery,
    selectedProduct.name,
  ]);

  const productGallery = useMemo(() => {
    const raw = Array.isArray(selectedProduct.gallery)
      ? selectedProduct.gallery.filter((src) => Boolean(src && src.trim()))
      : [];
    if (raw.length > 0) return raw;
    return selectedProduct.image
      ? [selectedProduct.image]
      : [DEFAULT_PRODUCT_IMAGE_FALLBACK];
  }, [selectedProduct]);

  const productReviews = useMemo(() => {
    return selectedProduct.reviews || [];
  }, [selectedProduct]);

  const cartSubtotal = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }, [cartItems]);

  const cartFinalTotal = cartSubtotal;
  const totalCartCount = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.quantity, 0);
  }, [cartItems]);

  const addProductToCart = (item: ProductItem, qty = 1, sizeLabel?: string) => {
    const chosenSize = sizeLabel || item.sizes[0] || item.packSize;
    if (!isLoggedIn) {
      requireLoginFor(
        currentPage,
        "Vui lòng đăng nhập để thêm sản phẩm vào giỏ hàng.",
        {
          action: "add-to-cart",
          productId: item.id,
          qty,
          size: chosenSize,
        },
      );
      return false;
    }

    const itemName = `${item.name} (${chosenSize})`;
    commitCartChange((prev) => {
      const existing = prev.find(
        (c) => c.productId === item.id && c.name === itemName,
      );
      if (existing) {
        return prev.map((c) =>
          c.id === existing.id ? { ...c, quantity: c.quantity + qty } : c,
        );
      }
      return [buildCartItemFromProduct(item, qty, chosenSize), ...prev];
    });

    triggerToast(`Đã thêm "${item.name}" vào giỏ hàng.`);
    return true;
  };

  const updateCartQty = (id: string, delta: number) => {
    commitCartChange(
      (prev) =>
        prev
          .map((item) => {
            if (item.id === id) {
              const nextQty = item.quantity + delta;
              return nextQty > 0 ? { ...item, quantity: nextQty } : null;
            }
            return item;
          })
          .filter(Boolean) as CartItem[],
    );
  };

  const removeCartItem = (id: string) => {
    const targetItem = cartItems.find((item) => item.id === id);
    setConfirmDialog({
      title: "Xóa sản phẩm khỏi giỏ hàng",
      message: `Bạn có chắc chắn muốn xóa "${targetItem?.name || "sản phẩm này"}" khỏi giỏ hàng không?`,
      confirmLabel: "Xóa sản phẩm",
      tone: "danger",
      onConfirm: () => {
        commitCartChange((prev) => prev.filter((item) => item.id !== id));
        triggerToast("Đã xóa sản phẩm khỏi giỏ hàng.");
      },
    });
  };

  const handleOpenOrderQr = async (
    orderCode: string,
    gateway: "vnpay" | "momo",
    phone: string,
    customerName: string,
  ) => {
    try {
      const cleanCode = orderCode.replace(/^#/, "").trim();
      const session =
        gateway === "momo"
          ? await petsFriendApi.createMomoPayment({
              orderCode: cleanCode,
              phone,
              sandboxFallback: true,
            })
          : await petsFriendApi.createVnpayPayment({
              orderCode: cleanCode,
              phone,
            });
      setQrSessionMeta({ phone, name: customerName });
      setActiveQrSession(session);
    } catch (err) {
      triggerToast(
        getApiErrorMessage(
          err,
          "Không thể khởi tạo mã QR thanh toán cho đơn này.",
        ),
      );
    }
  };

  const handleCheckout = async () => {
    if (!isLoggedIn || !currentUserId) {
      requireLoginFor(
        "cart",
        "Vui lòng đăng nhập để tiến hành đặt hàng và thanh toán.",
      );
      return;
    }

    const activeName = checkoutName.trim() || userName;
    const activePhone = checkoutPhone.trim();
    const activeEmail = checkoutEmail.trim() || userEmail;
    const activeAddress = shippingAddress.trim();

    if (!activeName) {
      const msg =
        "Vui lòng nhập đầy đủ họ tên, số điện thoại, Gmail và địa chỉ nhận hàng để thanh toán.";
      setCheckoutError(msg);
      triggerToast("Vui lòng điền họ và tên để tiếp tục thanh toán.");
      return;
    }
    if (!activePhone) {
      const msg =
        deliveryMethod === "delivery"
          ? "Vui lòng nhập đầy đủ số điện thoại liên hệ và địa chỉ giao hàng trước khi thanh toán."
          : "Vui lòng nhập số điện thoại liên hệ trước khi xác nhận đơn hàng.";
      setCheckoutError(msg);
      triggerToast(
        "Thiếu số điện thoại liên hệ! Vui lòng điền đầy đủ thông tin.",
      );
      return;
    }
    if (!activeEmail) {
      const msg =
        "Vui lòng nhập địa chỉ Gmail để nhận thông tin xác nhận đơn hàng.";
      setCheckoutError(msg);
      triggerToast("Vui lòng nhập Gmail để hoàn tất thanh toán.");
      return;
    }
    if (deliveryMethod === "delivery" && !activeAddress) {
      const msg =
        "Vui lòng nhập đầy đủ địa chỉ giao hàng và số điện thoại liên hệ trước khi thanh toán.";
      setCheckoutError(msg);
      triggerToast("Thiếu địa chỉ giao hàng! Vui lòng điền đầy đủ thông tin.");
      return;
    }

    setCheckoutError(null);
    const orderNum = `PH${Math.floor(100000 + Math.random() * 899999)}`;
    const nowLabel = new Date().toLocaleDateString("vi-VN");
    const selectedPaymentLabel =
      PAYMENT_OPTIONS.find((opt) => opt.id === effectivePaymentMethod)?.label ||
      "VNPay";
    const resolvedAddress =
      deliveryMethod === "pickup"
        ? `Nhận tại cửa hàng: ${STORE_PICKUP_INFO.address}`
        : activeAddress;
    const customerLabel = activeName;

    setIsSubmittingCheckout(true);
    try {
      const res = await petsFriendApi.createOrder({
        id: orderNum,
        userId: currentUserId,
        isGuest: false,
        customerName: customerLabel,
        customerPhone: activePhone,
        customerEmail: activeEmail,
        deliveryMethod,
        shippingAddress: resolvedAddress,
        paymentMethod: effectivePaymentMethod,
        orderSource: "online",
        totalAmount: cartFinalTotal,
        items: cartItems.map((c) => ({
          productId: c.productId,
          name: c.name,
          image: c.image,
          variant: c.desc,
          price: c.price,
          quantity: c.quantity,
        })),
      });

      const createdOrder = res.order;

      setLastOrder({
        code: `#${createdOrder.id}`,
        persistedInDb: true,
        date: nowLabel,
        items: [...cartItems],
        total: createdOrder.totalAmount || cartFinalTotal,
        customerName: customerLabel,
        customerPhone: activePhone,
        customerEmail: activeEmail,
        shippingAddress: resolvedAddress,
        deliveryMethod,
        paymentMethod: selectedPaymentLabel,
        paymentMethodCode: effectivePaymentMethod,
        emailConfirmation: res.emailConfirmation,
      });

      setOrders((prev) => [createdOrder, ...prev]);
      setLookupEntries((prev) => [createdOrder, ...prev]);

      // Cập nhật lại tồn kho mới nhất từ MySQL
      const refreshedProducts = await petsFriendApi.getProducts();
      setProducts(mergeCatalogWithBackendProducts(refreshedProducts));

      // Nếu khách chọn VNPay hoặc MoMo -> tạo phiên thanh toán & mở cửa sổ mã QR ngay
      if (
        effectivePaymentMethod === "vnpay" ||
        effectivePaymentMethod === "momo"
      ) {
        const paymentSession =
          effectivePaymentMethod === "momo"
            ? await petsFriendApi.createMomoPayment({
                orderCode: createdOrder.id,
                phone: activePhone,
                sandboxFallback: true,
              })
            : await petsFriendApi.createVnpayPayment({
                orderCode: createdOrder.id,
                phone: activePhone,
              });

        setQrSessionMeta({ phone: activePhone, name: customerLabel });
        setActiveQrSession(paymentSession);
        return;
      }

      clearLocalAndServerCart();
      navigateTo("checkout-success");
    } catch (err) {
      const msg = getApiErrorMessage(err, "Không thể tạo đơn hàng lúc này.");
      setCheckoutError(msg);
      triggerToast(msg);
    } finally {
      setIsSubmittingCheckout(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      requireLoginFor(
        "product",
        "Vui lòng đăng nhập để gửi đánh giá sản phẩm.",
        { action: "focus-review" },
      );
      return;
    }
    if (!reviewComment.trim()) {
      triggerToast("Vui lòng nhập nội dung nhận xét trước khi gửi.");
      return;
    }

    try {
      const createdRev = await petsFriendApi.addProductReview(
        selectedProduct.id,
        {
          userId: currentUserId,
          author: userName,
          petTag: reviewPetTag.trim() || "Thành viên PetsFriend",
          rating: reviewRating,
          comment: reviewComment.trim(),
        },
      );

      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== selectedProduct.id) return p;
          const nextReviews = [createdRev, ...(p.reviews || [])];
          const avg = Number(
            (
              nextReviews.reduce((s, r) => s + r.rating, 0) / nextReviews.length
            ).toFixed(1),
          );
          return {
            ...p,
            reviews: nextReviews,
            reviewCount: nextReviews.length,
            rating: avg,
          };
        }),
      );

      setReviewComment("");
      setReviewPetTag("");
      setReviewRating(5);
      triggerToast("Cảm ơn bạn đã chia sẻ đánh giá sản phẩm!");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể gửi đánh giá lúc này."));
    }
  };

  const selectedSpaPackage = useMemo(() => {
    return (
      spaPackages.find((p) => p.id === selectedPackageId) ||
      spaPackages[0] ||
      SPA_PACKAGES[0]
    );
  }, [spaPackages, selectedPackageId]);

  const redirectGuestBookingAttempt = () => {
    requireLoginFor(
      "service",
      "Vui lòng đăng nhập để đặt lịch chăm sóc thú cưng.",
      {
        action: "booking-spa",
        packageId: selectedPackageId,
        date: bookingDate,
        timeSlot: bookingTime,
        petType: bookingPetType,
        note: petNote,
      },
    );
  };

  const handleServiceBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn || !currentUserId) {
      redirectGuestBookingAttempt();
      return;
    }
    if (!ownerPhone.trim()) {
      triggerToast(
        "Vui lòng nhập số điện thoại để PetsFriend liên hệ xác nhận lịch hẹn.",
      );
      return;
    }

    try {
      const res = await petsFriendApi.createBooking({
        userId: currentUserId,
        packageId: selectedSpaPackage.id,
        serviceName: selectedSpaPackage.name,
        petName: bookingPetType,
        date: bookingDate,
        timeSlot: bookingTime,
        price: selectedSpaPackage.price,
        customerName: ownerName.trim() || userName,
        customerPhone: ownerPhone.trim(),
        note: petNote.trim() || undefined,
      });

      setBookings((prev) => [res.booking, ...prev]);
      setBookingConfirmed(true);
      triggerToast(
        `Đã lưu lịch hẹn #${res.booking.id} (${selectedSpaPackage.name}) lúc ${bookingTime} (${formatBookingDate(bookingDate)}).`,
      );
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể đặt lịch hẹn lúc này."));
    }
  };

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLoggedIn) {
      requireLoginFor(
        "contact",
        "Vui lòng đăng nhập để gửi yêu cầu liên hệ tới PetsFriend.",
        {
          action: "contact",
          topic: contactTopic,
          message: contactMessage,
        },
      );
      return;
    }
    if (!contactName.trim() || !contactPhone.trim() || !contactMessage.trim()) {
      triggerToast("Vui lòng điền đầy đủ họ tên, số điện thoại và nội dung.");
      return;
    }

    try {
      await petsFriendApi.sendContactMessage({
        senderName: contactName.trim(),
        senderPhone: contactPhone.trim(),
        topic: contactTopic,
        message: contactMessage.trim(),
      });
      setContactSent(true);
      triggerToast("Đã gửi tin nhắn liên hệ tới hệ thống PetsFriend.");
    } catch (err) {
      triggerToast(getApiErrorMessage(err, "Không thể gửi liên hệ lúc này."));
    }
  };

  // Catalog Filters & Sorting
  const filteredSearchList = useMemo(() => {
    const filtered = products.filter((item) => {
      const matchesCat =
        selectedCategoryFilter === "all" ||
        item.category === selectedCategoryFilter;
      const matchesPet =
        petScope === "all" ||
        item.petType === petScope ||
        item.petType === "both";
      const matchesSubType =
        selectedSubTypes.length === 0 ||
        selectedSubTypes.includes(item.subType);
      const matchesPrice =
        selectedPriceRanges.length === 0 ||
        selectedPriceRanges.some((rangeId) => {
          const range = PRICE_RANGES.find((r) => r.id === rangeId);
          return range
            ? item.priceNum >= range.min && item.priceNum <= range.max
            : true;
        });
      const q = searchQuery.trim().toLowerCase();
      const matchesQ =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.brand.toLowerCase().includes(q) ||
        item.shortDesc.toLowerCase().includes(q) ||
        item.subType.toLowerCase().includes(q) ||
        item.packSize.toLowerCase().includes(q);
      return (
        matchesCat && matchesPet && matchesSubType && matchesPrice && matchesQ
      );
    });

    if (sortBy === "price-asc") {
      return [...filtered].sort((a, b) => a.priceNum - b.priceNum);
    }
    if (sortBy === "price-desc") {
      return [...filtered].sort((a, b) => b.priceNum - a.priceNum);
    }
    if (sortBy === "rating") {
      return [...filtered].sort(
        (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
      );
    }
    return filtered;
  }, [
    products,
    searchQuery,
    selectedCategoryFilter,
    petScope,
    selectedSubTypes,
    selectedPriceRanges,
    sortBy,
  ]);

  const featuredProducts = useMemo(() => {
    const nonDiscounted = products.filter(
      (p) => !p.discountBadge && !p.originalPrice,
    );
    const pool = nonDiscounted.length > 0 ? nonDiscounted : products;
    if (homeCategoryTab === "all") {
      const highlighted = pool.filter((p) => p.isFeatured);
      return (highlighted.length > 0 ? highlighted : pool).slice(0, 4);
    }
    return pool.filter((p) => p.category === homeCategoryTab).slice(0, 4);
  }, [products, homeCategoryTab]);

  const allDiscountedProducts = useMemo(() => {
    return products.filter((p) => Boolean(p.discountBadge || p.originalPrice));
  }, [products]);

  const flashSaleProducts = useMemo(() => {
    return allDiscountedProducts.slice(0, 8);
  }, [allDiscountedProducts]);

  const filteredPromotionsList = useMemo(() => {
    return allDiscountedProducts.filter((item) => {
      return promoCatFilter === "all" || item.category === promoCatFilter;
    });
  }, [allDiscountedProducts, promoCatFilter]);

  const customerBookings = useMemo(() => {
    const cleanMyPhone = userPhone.replace(/\D/g, "");
    return bookings.filter((b) => {
      const bkWithUser = b as ServiceBookingRecord & { userId?: number | null };
      if (currentUserId && bkWithUser.userId === currentUserId) return true;
      if (
        cleanMyPhone &&
        (b.customerPhone || "").replace(/\D/g, "") === cleanMyPhone
      ) {
        return true;
      }
      return false;
    });
  }, [bookings, currentUserId, userPhone]);

  const isCompactLayout =
    currentPage === "login" ||
    currentPage === "register" ||
    currentPage === "checkout-success" ||
    currentPage === "checkout-fail" ||
    currentPage === "confirm-order";

  const workspaceFallback = (
    <div className="min-h-screen flex items-center justify-center bg-[#f8faff] text-[#17324d] text-sm font-semibold">
      Đang tải không gian làm việc...
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-white text-[#17324d] overflow-x-clip selection:bg-[#0667d0] selection:text-white ph-theme-scope">
        {currentPage !== "admin" && (
          <a href="#main-content" className="skip-link">
            Bỏ qua tới nội dung chính
          </a>
        )}
        {currentPage === "admin" &&
        (authRole === "admin" || authRole === "staff") ? (
          <Suspense fallback={workspaceFallback}>
            <AdminWorkspace
              key={authRole}
              userRole={authRole}
              currentUserName={userName}
              staffRoster={sharedStaffRoster}
              activeShiftStaff={activeShiftStaff}
              onChangeShiftStaff={(nextName) => {
                setActiveShiftStaff(nextName);
                triggerToast(`Đã chuyển ca trực sang nhân viên ${nextName}.`);
              }}
              onSaveStaffRoster={(nextRoster) => {
                setSharedStaffRoster(nextRoster);
                if (!nextRoster.includes(activeShiftStaff)) {
                  setActiveShiftStaff(nextRoster[0] || STAFF_MEMBERS[0]);
                }
                triggerToast(
                  "Đã cập nhật danh sách nhân viên dùng chung tài khoản staff.",
                );
              }}
              staffPermissions={staffPermissions}
              onSaveStaffPermissions={(nextPerms) => {
                setStaffPermissions(nextPerms);
                triggerToast(
                  "Đã lưu và áp dụng phân quyền cho tài khoản staff dùng chung.",
                );
              }}
              products={products}
              orders={lookupEntries}
              bookings={bookings}
              storeSettings={storeSettings}
              paymentGateways={paymentGateways}
              onSaveProduct={handleSaveAdminProduct}
              onDeleteProduct={handleDeleteAdminProduct}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onCreatePosOrder={(entry, soldItems) => {
                handleCreatePosOrder(entry, soldItems);
                triggerToast(
                  `Đã xuất hóa đơn #${entry.id} và tự động cập nhật tồn kho.`,
                );
              }}
              onAddBooking={handleAddAdminBooking}
              onUpdateBookingStatus={handleUpdateBookingStatus}
              onAssignStaff={handleAssignBookingStaff}
              onSaveStoreSettings={(next) => {
                setStoreSettings(next);
                triggerToast("Đã lưu và đồng bộ thông tin cửa hàng.");
              }}
              onSavePaymentGateways={(next) => {
                setPaymentGateways(next);
                void petsFriendApi
                  .updatePaymentGateways(next)
                  .then((saved) => {
                    setPaymentGateways((prev) => ({
                      ...prev,
                      codEnabled: saved.codEnabled ?? next.codEnabled,
                      codNote: saved.codNote ?? next.codNote,
                      vnpayEnabled: saved.vnpayEnabled ?? next.vnpayEnabled,
                      vnpayTmnCode: saved.vnpayTmnCode || next.vnpayTmnCode,
                      vnpayEnvironment:
                        saved.vnpayEnvironment || next.vnpayEnvironment,
                      vnpayHashSecret:
                        saved.vnpayHashSecret || next.vnpayHashSecret,
                      momoEnabled: saved.momoEnabled ?? next.momoEnabled,
                      momoPartnerCode:
                        saved.momoPartnerCode || next.momoPartnerCode,
                      momoEnvironment:
                        saved.momoEnvironment || next.momoEnvironment,
                      momoAccessKey: saved.momoAccessKey || next.momoAccessKey,
                      momoSecretKey: saved.momoSecretKey || next.momoSecretKey,
                    }));
                    triggerToast(
                      "Đã lưu cấu hình các cổng thanh toán vào MySQL.",
                    );
                  })
                  .catch((err) => {
                    triggerToast(
                      getApiErrorMessage(
                        err,
                        "Đã cập nhật tạm thời (chưa lưu được lên MySQL).",
                      ),
                    );
                  });
              }}
              onExitToStorefront={() => navigateTo("home")}
              onLogout={handleLogout}
              onRequestConfirm={(dialog) => setConfirmDialog(dialog)}
              onNotify={triggerToast}
              theme={theme}
              onToggleTheme={toggleWithDroplet}
            />
          </Suspense>
        ) : (
          <>
            {isCompactLayout ? (
              <CompactHeader
                onNavigate={navigateTo}
                isLoggedIn={isLoggedIn}
                theme={theme}
                onToggleTheme={toggleWithDroplet}
              />
            ) : (
              <PetHubHeader
                currentPage={currentPage}
                activeCatalogCategory={selectedCategoryFilter}
                activePetAudience={petScope}
                onNavigate={navigateTo}
                onSelectCategory={handleSelectCategory}
                onSelectPetAudience={handleSelectPetAudience}
                searchQuery={searchQuery}
                onSearchChange={setSearchQuery}
                isLoggedIn={isLoggedIn}
                userName={userName}
                workspaceRole={
                  authRole === "admin" || authRole === "staff" ? authRole : null
                }
                onLogout={handleLogout}
                cartCount={totalCartCount}
                cartTotal={cartFinalTotal.toLocaleString("vi-VN") + "₫"}
                theme={theme}
                onToggleTheme={toggleWithDroplet}
              />
            )}

            <main
              id="main-content"
              tabIndex={-1}
              className="flex-1 relative focus:outline-none"
            >
              <AnimatePresence mode="wait">
                {/* 1. STOREFRONT HOMEPAGE */}
                {currentPage === "home" && (
                  <motion.div
                    key="home"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="w-full pb-12"
                  >
                    {(() => {
                      const activeBanner = HERO_BANNERS[heroSlide];
                      return (
                        <section className="relative w-full overflow-hidden ph-hero-surface border-b border-[#dfe6f0]">
                          <AnimatePresence mode="wait">
                            <motion.img
                              key={activeBanner.id}
                              src={activeBanner.image}
                              alt={activeBanner.imageAlt}
                              fetchPriority={heroSlide === 0 ? "high" : "auto"}
                              decoding="async"
                              initial={{ opacity: 0.35, scale: 1.02 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0.35 }}
                              transition={{
                                type: "spring",
                                bounce: 0,
                                duration: 0.42,
                              }}
                              className="absolute inset-0 w-full h-full object-cover object-[76%_center] sm:object-right"
                            />
                          </AnimatePresence>
                          <div className="absolute inset-0 ph-hero-scrim" />

                          <div className="relative z-10 max-w-[1320px] mx-auto px-3 sm:px-8 lg:px-12 flex items-center min-h-[380px] sm:min-h-[440px] lg:min-h-[480px]">
                            <div className="flex-1 min-w-0 relative flex flex-col justify-center min-h-[380px] sm:min-h-[440px] lg:min-h-[480px] pt-10 pb-16 sm:py-16 px-3 sm:px-14 lg:px-16">
                              <AnimatePresence mode="wait">
                                <motion.div
                                  key={activeBanner.id}
                                  initial={{ opacity: 0, y: 10 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: -8 }}
                                  transition={{
                                    type: "spring",
                                    bounce: 0,
                                    duration: 0.32,
                                  }}
                                  className="max-w-[520px] space-y-5"
                                >
                                  <h1 className="text-[28px] sm:text-[40px] lg:text-[46px] font-extrabold text-[#17324d] leading-[1.08] tracking-[-0.03em]">
                                    {activeBanner.titleTop}
                                    <br />
                                    <span className="text-[#0667d0]">
                                      {activeBanner.titleAccent}
                                    </span>
                                  </h1>

                                  <p className="text-[14px] sm:text-[15.5px] text-[#354c63] max-w-[46ch] leading-relaxed font-medium">
                                    {activeBanner.desc}
                                  </p>

                                  <div className="pt-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        activeBanner.ctaPage
                                          ? navigateTo(activeBanner.ctaPage)
                                          : handleSelectCategory(
                                              activeBanner.ctaCategory ?? "all",
                                            )
                                      }
                                      className="py-3 px-6 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[14px] inline-flex items-center gap-2 shadow-[0_10px_24px_rgba(6,103,208,0.24)] cursor-pointer transition-colors press-tactile"
                                    >
                                      <span>{activeBanner.ctaLabel}</span>
                                      <ArrowRight className="w-4 h-4" />
                                    </button>
                                  </div>
                                </motion.div>
                              </AnimatePresence>

                              <button
                                type="button"
                                aria-label="Banner trước"
                                onClick={() =>
                                  setHeroSlide(
                                    (prev) =>
                                      (prev - 1 + HERO_BANNERS.length) %
                                      HERO_BANNERS.length,
                                  )
                                }
                                className="hidden sm:flex absolute left-1 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full ph-hero-arrow items-center justify-center shadow-xs cursor-pointer transition press-tactile"
                              >
                                <ChevronLeft className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                aria-label="Banner tiếp theo"
                                onClick={() =>
                                  setHeroSlide(
                                    (prev) => (prev + 1) % HERO_BANNERS.length,
                                  )
                                }
                                className="hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full ph-hero-arrow items-center justify-center shadow-xs cursor-pointer transition press-tactile"
                              >
                                <ChevronRight className="w-4 h-4" />
                              </button>

                              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2">
                                {HERO_BANNERS.map((b, idx) => (
                                  <button
                                    key={b.id}
                                    type="button"
                                    aria-label={`Chuyển đến banner ${idx + 1}`}
                                    onClick={() => setHeroSlide(idx)}
                                    className={`h-2.5 rounded-full transition-all cursor-pointer ${
                                      heroSlide === idx
                                        ? "w-7 bg-[#0667d0]"
                                        : "w-2.5 bg-[#17324d]/40 hover:bg-[#17324d]/65"
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                          </div>
                        </section>
                      );
                    })()}

                    <section className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 pt-6 pb-2">
                      <div className="rounded-2xl bg-white border border-[#dfe6f0] px-4 py-4 sm:px-6 sm:py-5 grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                        {[
                          {
                            icon: ShieldCheck,
                            color: "text-[#0667d0]",
                            title: "Chính hãng 100%",
                            sub: "Kiểm định nguồn gốc rõ ràng",
                          },
                          {
                            icon: Truck,
                            color: "text-[#c2410c]",
                            title: "Giao nhanh 2 giờ",
                            sub: "Miễn phí đơn từ 499.000₫",
                          },
                          {
                            icon: Headphones,
                            color: "text-[#0667d0]",
                            title: "Tư vấn thú y",
                            sub: "Đồng hành chuyên môn mỗi ngày",
                          },
                          {
                            icon: RotateCcw,
                            color: "text-[#17324d]",
                            title: "Đổi trả 7 ngày",
                            sub: "Thủ tục nhanh gọn, minh bạch",
                          },
                        ].map((pillar) => {
                          const IconComp = pillar.icon;
                          return (
                            <div
                              key={pillar.title}
                              className="flex items-center gap-3.5"
                            >
                              <div
                                className={`w-10 h-10 rounded-xl bg-[#f8faff] border border-[#dfe6f0] flex items-center justify-center shrink-0 ${pillar.color}`}
                              >
                                <IconComp className="w-5 h-5" />
                              </div>
                              <div>
                                <div className="text-[14px] font-bold text-[#17324d]">
                                  {pillar.title}
                                </div>
                                <div className="text-[13px] text-[#52657a]">
                                  {pillar.sub}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    <section className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 py-10 border-b border-[#dfe6f0]">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div className="space-y-2 max-w-[58ch]">
                          <h2 className="text-[26px] lg:text-[32px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                            Tin chọn bởi hơn 50.000 gia đình Việt.
                          </h2>
                          <p className="text-[14px] text-[#52657a] leading-relaxed max-w-[58ch]">
                            Mỗi sản phẩm tại PetsFriend đều được chọn lọc kỹ
                            lưỡng về thành phần, chất liệu và độ an toàn.
                          </p>
                        </div>
                        <button
                          onClick={() => handleSelectCategory("all")}
                          className="py-2 px-1 text-[13px] font-bold text-[#0667d0] hover:underline flex items-center gap-1.5 cursor-pointer self-start lg:self-auto shrink-0"
                        >
                          <span>Xem toàn bộ sản phẩm</span>
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </section>

                    <section className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 py-12">
                      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
                        <h2 className="text-[26px] lg:text-[30px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                          Danh mục thiết yếu
                        </h2>
                        <button
                          onClick={() => handleSelectCategory("all")}
                          className="py-2 px-1 text-[13px] font-bold text-[#0667d0] hover:underline flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
                        >
                          <span>Tất cả danh mục</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                        {STOREFRONT_SUPPLIES.map((sup) => (
                          <motion.button
                            key={sup.id}
                            type="button"
                            whileHover={{ y: -4 }}
                            onClick={() =>
                              handleSelectCategory(sup.filterCategory)
                            }
                            className="group card-elevate text-left rounded-2xl bg-white border border-[#dfe6f0] hover:border-[#0667d0]/50 p-3 sm:p-5 cursor-pointer transition-colors duration-300 flex flex-col justify-between press-tactile"
                          >
                            <div className="w-full">
                              <div className="h-32 sm:h-48 w-full rounded-xl overflow-hidden mb-3 sm:mb-5 bg-white border border-[#eef2f7] p-2 sm:p-3">
                                <img
                                  src={sup.image}
                                  alt={sup.title}
                                  loading="lazy"
                                  decoding="async"
                                  onError={(e) => handleProductImageError(e)}
                                  className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
                                />
                              </div>
                              <h3 className="text-[15px] sm:text-[19px] font-bold text-[#17324d] group-hover:text-[#0667d0] transition-colors">
                                {sup.title}
                              </h3>
                              <p className="text-[12px] sm:text-[13px] text-[#52657a] mt-1 sm:mt-1.5 leading-relaxed">
                                {sup.desc}
                              </p>
                            </div>
                            <div className="w-full pt-3 sm:pt-4 mt-3 sm:mt-5 border-t border-[#dfe6f0] flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                              <span className="text-[12px] sm:text-[13px] text-[#52657a] font-medium">
                                {sup.meta}
                              </span>
                              <span className="text-[12px] sm:text-[13px] font-bold text-[#0667d0] flex items-center gap-1 shrink-0">
                                <span>Khám phá</span>
                                <ArrowRight
                                  className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform"
                                  aria-hidden="true"
                                />
                              </span>
                            </div>
                          </motion.button>
                        ))}
                      </div>
                    </section>

                    <section className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 py-12 border-t border-[#dfe6f0]">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5 mb-8">
                        <div>
                          <h2 className="text-[26px] lg:text-[30px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                            Sản phẩm nổi bật
                          </h2>
                          <p className="text-[14px] text-[#52657a] mt-1">
                            Được khách hàng đánh giá cao và tin dùng mỗi ngày.
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#f3f7ff] border border-[#dfe6f0] overflow-x-auto no-scrollbar">
                          {[
                            { id: "all", label: "Tất cả" },
                            { id: "food", label: "Dinh dưỡng & Pate" },
                            { id: "hygiene", label: "Thuốc & Làm đẹp" },
                            { id: "bed", label: "Nệm ngủ" },
                            { id: "backpack", label: "Balo & Phụ kiện" },
                          ].map((tab) => (
                            <button
                              key={tab.id}
                              onClick={() =>
                                setHomeCategoryTab(
                                  tab.id as typeof homeCategoryTab,
                                )
                              }
                              className={`px-4 py-2 rounded-lg text-[13px] font-bold transition cursor-pointer whitespace-nowrap ${
                                homeCategoryTab === tab.id
                                  ? "bg-[#0667d0] text-white shadow-xs"
                                  : "text-[#52657a] hover:text-[#17324d]"
                              }`}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                        {featuredProducts.map((item) => (
                          <div
                            key={item.id}
                            className="group card-elevate rounded-2xl bg-white border border-[#dfe6f0] hover:border-[#0667d0]/40 p-2.5 sm:p-4 flex flex-col justify-between transition-colors"
                          >
                            <div>
                              <div className="relative aspect-square w-full rounded-xl bg-white border border-[#eef2f7] overflow-hidden mb-2.5 sm:mb-3.5">
                                {item.discountBadge && (
                                  <span className="pointer-events-none absolute top-2 left-2 sm:top-2.5 sm:left-2.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-[#c2410c] text-white text-[11px] sm:text-[12px] font-bold z-10">
                                    {item.discountBadge}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openProductDetail(item)}
                                  aria-label={`Xem chi tiết ${item.name}`}
                                  className="w-full h-full block cursor-pointer p-2 sm:p-2.5"
                                >
                                  <img
                                    src={item.image}
                                    alt={item.name}
                                    loading="lazy"
                                    decoding="async"
                                    onError={(e) => handleProductImageError(e)}
                                    className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
                                  />
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-1.5 mb-1">
                                <span className="text-[11px] sm:text-[12px] font-bold text-[#0667d0] uppercase tracking-wider truncate">
                                  {item.brand}
                                </span>
                                <span className="inline-flex items-center gap-1 text-[11px] sm:text-[12px] font-semibold text-[#52657a] tabular-nums shrink-0">
                                  <Star
                                    className="w-3 h-3 sm:w-3.5 sm:h-3.5 fill-[#ffb547] text-[#ffb547]"
                                    aria-hidden="true"
                                  />
                                  {item.rating.toFixed(1)} ({item.reviewCount})
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => openProductDetail(item)}
                                className="w-full text-left cursor-pointer"
                              >
                                <h3 className="text-[13.5px] sm:text-[15px] font-bold text-[#17324d] leading-snug line-clamp-2 hover:text-[#0667d0]">
                                  {item.name}
                                </h3>
                              </button>
                              <div className="text-[12px] sm:text-[13px] text-[#52657a] mt-1">
                                {item.packSize}
                              </div>
                            </div>

                            <div className="pt-3 mt-3 border-t border-[#dfe6f0] flex flex-col sm:flex-row sm:items-center items-stretch justify-between gap-2">
                              <div className="tabular-nums flex items-baseline gap-1.5 sm:block">
                                <div className="text-[15px] sm:text-[16px] font-extrabold text-[#17324d]">
                                  {item.price}
                                </div>
                                {item.originalPrice && (
                                  <div className="text-[11px] sm:text-[12px] text-[#52657a] line-through">
                                    {item.originalPrice}
                                  </div>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() => addProductToCart(item)}
                                className="w-full sm:w-auto py-2 px-2.5 sm:px-3.5 rounded-lg bg-[#0667d0] hover:bg-[#0558b5] text-white font-semibold text-[12px] sm:text-[13px] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors press-tactile"
                              >
                                <ShoppingBag
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Thêm vào giỏ</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    <section className="w-full bg-[#f8faff] border-y border-[#dfe6f0] py-12">
                      <div className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#dfe6f0]">
                          <div className="flex items-center gap-3.5">
                            <div className="w-10 h-10 rounded-xl bg-[#c2410c] text-white flex items-center justify-center shrink-0">
                              <Zap className="w-5 h-5" />
                            </div>
                            <div>
                              <h2 className="text-[22px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                                Ưu đãi hôm nay
                              </h2>
                              <p className="text-[13px] text-[#52657a]">
                                Tổng hợp sản phẩm đang giảm giá đặc quyền trong
                                hôm nay.
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center">
                            <button
                              type="button"
                              onClick={() => navigateTo("promotions")}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#dfe6f0] hover:border-[#0667d0] text-[13px] font-bold text-[#0667d0] cursor-pointer transition"
                            >
                              <span>Xem tất cả khuyến mãi</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6 pt-6">
                          {flashSaleProducts.map((item) => (
                            <div
                              key={item.id}
                              className="group card-elevate rounded-2xl bg-white border border-[#dfe6f0] hover:border-[#0667d0]/40 p-2.5 sm:p-4 flex flex-col justify-between transition-colors"
                            >
                              <div>
                                <div className="relative aspect-square w-full rounded-xl bg-white border border-[#eef2f7] overflow-hidden mb-2.5 sm:mb-3">
                                  {item.discountBadge && (
                                    <span className="pointer-events-none absolute top-2 left-2 sm:top-2.5 sm:left-2.5 px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full bg-[#c2410c] text-white text-[11px] sm:text-[12px] font-bold z-10">
                                      {item.discountBadge}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => openProductDetail(item)}
                                    aria-label={`Xem chi tiết ${item.name}`}
                                    className="w-full h-full block cursor-pointer p-2 sm:p-2.5"
                                  >
                                    <img
                                      src={item.image}
                                      alt={item.name}
                                      loading="lazy"
                                      decoding="async"
                                      onError={(e) => handleProductImageError(e)}
                                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-500"
                                    />
                                  </button>
                                </div>

                                <div className="text-[11px] sm:text-[12px] font-bold text-[#0667d0] uppercase tracking-wider truncate">
                                  {item.brand}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openProductDetail(item)}
                                  className="w-full text-left cursor-pointer"
                                >
                                  <h3 className="text-[13.5px] sm:text-[14px] font-bold text-[#17324d] leading-snug line-clamp-2 mt-1 hover:text-[#0667d0]">
                                    {item.name}
                                  </h3>
                                </button>
                                <div className="text-[12px] sm:text-[13px] text-[#52657a] mt-1">
                                  {item.packSize}
                                </div>
                                <div className="inline-flex items-center gap-1 text-[11px] sm:text-[12px] text-[#52657a] mt-1 tabular-nums">
                                  <Star
                                    className="w-3.5 h-3.5 fill-[#ffb547] text-[#ffb547]"
                                    aria-hidden="true"
                                  />
                                  <span>
                                    {item.rating.toFixed(1)} ({item.reviewCount}
                                    )
                                  </span>
                                </div>
                              </div>

                              <div className="pt-3 mt-3 border-t border-[#dfe6f0] space-y-2.5">
                                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 tabular-nums">
                                  <span className="text-[15px] sm:text-[17px] font-extrabold text-[#c2410c]">
                                    {item.price}
                                  </span>
                                  {item.originalPrice && (
                                    <span className="text-[11px] sm:text-[12px] text-[#52657a] line-through">
                                      {item.originalPrice}
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => addProductToCart(item)}
                                  className="w-full py-2 sm:py-2.5 px-2.5 sm:px-4 rounded-lg bg-[#0667d0] hover:bg-[#0558b5] text-white font-semibold text-[12px] sm:text-[13px] flex items-center justify-center whitespace-nowrap cursor-pointer transition-colors"
                                >
                                  Thêm vào giỏ
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </section>

                    <section className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 py-12">
                      <div className="max-w-[54ch] mb-9 space-y-2">
                        <h2 className="text-[28px] lg:text-[32px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                          Chăm sóc chuẩn y khoa.
                        </h2>
                        <p className="text-[14px] text-[#52657a]">
                          Không gian thư giãn riêng biệt, nhẹ nhàng và an toàn
                          tuyệt đối.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <div className="rounded-2xl bg-[#eff5ff] border border-[#dfe6f0] p-8 flex flex-col justify-between min-h-[270px]">
                          <div className="space-y-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-white border border-[#dfe6f0] text-[#0667d0] flex items-center justify-center shrink-0">
                                <Sparkles className="w-5 h-5" />
                              </div>
                              <h3 className="text-[22px] font-bold text-[#17324d]">
                                Dịch vụ chăm sóc &amp; Làm đẹp
                              </h3>
                            </div>
                            <p className="text-[14px] text-[#52657a] leading-relaxed max-w-[46ch]">
                              Tắm thảo mộc, cắt tỉa tạo phom và vệ sinh toàn
                              diện theo quy trình 7 bước dịu nhẹ.
                            </p>
                          </div>

                          <div className="pt-5 mt-6 border-t border-[#dfe6f0] flex items-center justify-between gap-4">
                            <div className="tabular-nums">
                              <div className="text-[13px] text-[#52657a]">
                                Chỉ từ
                              </div>
                              <div className="text-[20px] font-extrabold text-[#0667d0]">
                                180.000₫
                              </div>
                            </div>
                            <button
                              onClick={() => navigateTo("service")}
                              className="py-2.5 px-5 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5"
                            >
                              <span>Đặt lịch chăm sóc</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#fff8f5] border border-[#ffe4d6] p-8 flex flex-col justify-between min-h-[270px]">
                          <div className="space-y-3">
                            <div className="flex items-center gap-3">
                              <div className="w-10 h-10 rounded-xl bg-white border border-[#ffe4d6] text-[#c2410c] flex items-center justify-center shrink-0">
                                <PawPrint className="w-5 h-5" />
                              </div>
                              <h3 className="text-[22px] font-bold text-[#17324d]">
                                Khách sạn thú cưng 5 sao
                              </h3>
                            </div>
                            <p className="text-[14px] text-[#52657a] leading-relaxed max-w-[46ch]">
                              Phòng điều hòa riêng biệt, camera theo dõi 24/7 và
                              chế độ dinh dưỡng theo yêu cầu.
                            </p>
                          </div>

                          <div className="pt-5 mt-6 border-t border-[#ffe4d6] flex items-center justify-between gap-4">
                            <div className="tabular-nums">
                              <div className="text-[13px] text-[#52657a]">
                                Chỉ từ
                              </div>
                              <div className="text-[20px] font-extrabold text-[#c2410c]">
                                150.000₫ / ngày
                              </div>
                            </div>
                            <button
                              onClick={() => {
                                setSelectedPackageId("pkg-4");
                                navigateTo("service");
                              }}
                              className="py-2.5 px-5 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white font-semibold text-[13px] cursor-pointer transition-colors flex items-center gap-1.5"
                            >
                              <span>Đặt phòng ngay</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </section>
                  </motion.div>
                )}

                {/* 2. PRODUCT CATALOG & SEARCH PAGE */}
                {currentPage === "search" && (
                  <motion.div
                    key="search"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 pb-16"
                  >
                    <div className="h-14 flex items-center gap-2.5 text-[13px] flex-wrap">
                      <button
                        onClick={() => navigateTo("home")}
                        className="text-[#52657a] hover:text-[#0667d0] cursor-pointer"
                      >
                        Trang chủ
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-[#52657a]" />
                      {petScope !== "all" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              historySyncModeRef.current = "push";
                              setSelectedCategoryFilter("all");
                            }}
                            className={`cursor-pointer ${
                              selectedCategoryFilter === "all"
                                ? "font-semibold text-[#0667d0]"
                                : "text-[#52657a] hover:text-[#0667d0]"
                            }`}
                          >
                            {petScope === "dog"
                              ? "Đồ dùng cho Chó"
                              : "Đồ dùng cho Mèo"}
                          </button>
                          {selectedCategoryFilter !== "all" && (
                            <>
                              <ChevronRight className="w-3.5 h-3.5 text-[#52657a]" />
                              <span className="font-semibold text-[#0667d0]">
                                {CATEGORY_LABELS[selectedCategoryFilter]}
                              </span>
                            </>
                          )}
                        </>
                      ) : (
                        <span className="font-semibold text-[#0667d0]">
                          {CATEGORY_LABELS[selectedCategoryFilter]}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
                      <div className="lg:hidden flex items-center justify-between gap-3 pb-3 border-b border-[#dfe6f0]">
                        <button
                          type="button"
                          onClick={() => setMobileFilterOpen((v) => !v)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#dfe6f0] bg-white text-[13px] font-bold text-[#17324d] cursor-pointer"
                        >
                          <SlidersHorizontal className="w-4 h-4 text-[#0667d0]" />
                          <span>
                            {mobileFilterOpen
                              ? "Ẩn bộ lọc"
                              : "Danh mục & Bộ lọc"}
                          </span>
                        </button>
                        <select
                          aria-label="Sắp xếp sản phẩm"
                          value={sortBy}
                          onChange={(e) =>
                            setSortBy(e.target.value as typeof sortBy)
                          }
                          className="px-3 py-2.5 rounded-xl border border-[#dfe6f0] bg-white text-[13px] font-semibold text-[#17324d] focus:outline-none focus:border-[#0667d0]"
                        >
                          <option value="popular">Mặc định: Nổi bật</option>
                          <option value="price-asc">Giá: Thấp đến Cao</option>
                          <option value="price-desc">Giá: Cao đến Thấp</option>
                          <option value="rating">Đánh giá cao nhất</option>
                        </select>
                      </div>

                      <aside
                        className={`${
                          mobileFilterOpen ? "block" : "hidden"
                        } lg:block lg:col-span-3 space-y-5`}
                      >
                        <div className="rounded-2xl border border-[#dfe6f0] bg-white overflow-hidden">
                          <div className="px-4 py-3 bg-[#f6f8fb] border-b border-[#dfe6f0] border-l-4 border-l-[#0667d0]">
                            <h2 className="text-[13px] font-extrabold text-[#17324d] uppercase tracking-wider">
                              DANH MỤC
                            </h2>
                          </div>
                          <div className="p-2.5 space-y-1">
                            <button
                              type="button"
                              onClick={() => {
                                historySyncModeRef.current = "push";
                                setSelectedCategoryFilter("all");
                                setSelectedSubTypes([]);
                              }}
                              className={`w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold transition cursor-pointer ${
                                selectedCategoryFilter === "all"
                                  ? "bg-[#eff5ff] text-[#0667d0]"
                                  : "text-[#334155] hover:bg-[#f6f8fb]"
                              }`}
                            >
                              Tất cả sản phẩm
                            </button>
                            {PRODUCT_CATEGORIES.map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() => {
                                  historySyncModeRef.current = "push";
                                  setSelectedCategoryFilter(cat.id);
                                  setSelectedSubTypes([]);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl text-[13.5px] font-semibold transition cursor-pointer ${
                                  selectedCategoryFilter === cat.id
                                    ? "bg-[#eff5ff] text-[#0667d0]"
                                    : "text-[#334155] hover:bg-[#f6f8fb]"
                                }`}
                              >
                                {cat.label}
                              </button>
                            ))}

                            <div className="pt-2 mt-2 border-t border-[#eef2f7]">
                              <div className="px-3 py-1 text-[11px] font-bold text-[#64748b] uppercase tracking-wider">
                                THEO THÚ CƯNG
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  historySyncModeRef.current = "push";
                                  setPetScope("all");
                                }}
                                className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium transition cursor-pointer ${
                                  petScope === "all"
                                    ? "bg-[#eff5ff] text-[#0667d0] font-semibold"
                                    : "text-[#334155] hover:bg-[#f6f8fb]"
                                }`}
                              >
                                Tất cả Chó &amp; Mèo
                              </button>
                              {PET_AUDIENCES.map((aud) => (
                                <button
                                  key={aud.id}
                                  type="button"
                                  onClick={() => {
                                    historySyncModeRef.current = "push";
                                    setPetScope(aud.id);
                                  }}
                                  className={`w-full text-left px-3 py-2 rounded-xl text-[13px] font-medium transition cursor-pointer ${
                                    petScope === aud.id
                                      ? "bg-[#eff5ff] text-[#0667d0] font-semibold"
                                      : "text-[#334155] hover:bg-[#f6f8fb]"
                                  }`}
                                >
                                  {aud.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="rounded-2xl border border-[#dfe6f0] bg-white overflow-hidden">
                          <div className="px-4 py-3 bg-[#f6f8fb] border-b border-[#dfe6f0] border-l-4 border-l-[#0667d0] flex items-center justify-between">
                            <h2 className="text-[13px] font-extrabold text-[#17324d] uppercase tracking-wider">
                              BỘ LỌC
                            </h2>
                            {(selectedSubTypes.length > 0 ||
                              selectedPriceRanges.length > 0 ||
                              selectedCategoryFilter !== "all" ||
                              petScope !== "all" ||
                              searchQuery) && (
                              <button
                                type="button"
                                onClick={resetCatalogFilters}
                                className="text-[12px] font-semibold text-[#0667d0] hover:underline cursor-pointer"
                              >
                                Xóa lọc
                              </button>
                            )}
                          </div>

                          <div className="p-4 space-y-5">
                            <div>
                              <h3 className="text-[12.5px] font-bold text-[#17324d] uppercase tracking-wide mb-3">
                                LOẠI SẢN PHẨM
                              </h3>
                              <div className="space-y-2.5 max-h-[250px] overflow-y-auto pr-1">
                                {(selectedCategoryFilter === "all"
                                  ? PRODUCT_SUBTYPES
                                  : PRODUCT_SUBTYPES.filter(
                                      (st) =>
                                        st.category === selectedCategoryFilter,
                                    )
                                ).map((st) => {
                                  const checked = selectedSubTypes.includes(
                                    st.id,
                                  );
                                  return (
                                    <label
                                      key={st.id}
                                      className="flex items-center gap-2.5 text-[13.5px] text-[#334155] hover:text-[#17324d] cursor-pointer select-none"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          toggleSubTypeFilter(st.id)
                                        }
                                        className="w-4 h-4 rounded border-[#cbd5e1] accent-[#0667d0] cursor-pointer"
                                      />
                                      <span
                                        className={
                                          checked
                                            ? "font-semibold text-[#0667d0]"
                                            : ""
                                        }
                                      >
                                        {st.id}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="pt-4 border-t border-[#eef2f7]">
                              <h3 className="text-[12.5px] font-bold text-[#17324d] uppercase tracking-wide mb-3">
                                GIÁ SẢN PHẨM
                              </h3>
                              <div className="space-y-2.5">
                                {PRICE_RANGES.map((range) => {
                                  const checked = selectedPriceRanges.includes(
                                    range.id,
                                  );
                                  return (
                                    <label
                                      key={range.id}
                                      className="flex items-center gap-2.5 text-[13.5px] text-[#334155] hover:text-[#17324d] cursor-pointer select-none"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          togglePriceRangeFilter(range.id)
                                        }
                                        className="w-4 h-4 rounded border-[#cbd5e1] accent-[#0667d0] cursor-pointer"
                                      />
                                      <span
                                        className={
                                          checked
                                            ? "font-semibold text-[#0667d0]"
                                            : ""
                                        }
                                      >
                                        {range.label}
                                      </span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </aside>

                      <div className="lg:col-span-9 space-y-6 min-w-0">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#dfe6f0]">
                          <div>
                            <h1 className="text-[26px] lg:text-[30px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                              {searchQuery
                                ? `Kết quả cho "${searchQuery}"`
                                : selectedCategoryFilter !== "all"
                                  ? CATEGORY_LABELS[selectedCategoryFilter]
                                  : petScope === "dog"
                                    ? "Đồ dùng dành cho Chó"
                                    : petScope === "cat"
                                      ? "Đồ dùng dành cho Mèo"
                                      : "Tất cả đồ dùng thú cưng"}
                            </h1>
                            <p className="text-[13px] text-[#52657a] mt-1">
                              Hiển thị{" "}
                              <strong className="text-[#17324d]">
                                {filteredSearchList.length}
                              </strong>{" "}
                              sản phẩm phù hợp
                            </p>
                          </div>

                          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
                            <span className="text-[13px] font-medium text-[#52657a]">
                              Sắp xếp:
                            </span>
                            <select
                              aria-label="Sắp xếp sản phẩm"
                              value={sortBy}
                              onChange={(e) =>
                                setSortBy(e.target.value as typeof sortBy)
                              }
                              className="px-3.5 py-2 rounded-xl border border-[#dfe6f0] bg-white text-[13px] font-semibold text-[#17324d] focus:outline-none focus:border-[#0667d0] cursor-pointer"
                            >
                              <option value="popular">Mặc định: Nổi bật</option>
                              <option value="price-asc">
                                Giá: Thấp đến Cao
                              </option>
                              <option value="price-desc">
                                Giá: Cao đến Thấp
                              </option>
                              <option value="rating">Đánh giá cao nhất</option>
                            </select>
                          </div>
                        </div>

                        {(selectedSubTypes.length > 0 ||
                          selectedPriceRanges.length > 0 ||
                          petScope !== "all") && (
                          <div className="flex flex-wrap items-center gap-2">
                            {petScope !== "all" && (
                              <button
                                type="button"
                                onClick={() => {
                                  historySyncModeRef.current = "push";
                                  setPetScope("all");
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#eff5ff] border border-[#b9d7ff] text-xs font-semibold text-[#0667d0] cursor-pointer"
                              >
                                <span>
                                  {petScope === "dog"
                                    ? "Dành cho Chó"
                                    : "Dành cho Mèo"}
                                </span>
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {selectedSubTypes.map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => toggleSubTypeFilter(st)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#eff5ff] border border-[#b9d7ff] text-xs font-semibold text-[#0667d0] cursor-pointer"
                              >
                                <span>{st}</span>
                                <X className="w-3.5 h-3.5" />
                              </button>
                            ))}
                            {selectedPriceRanges.map((rid) => {
                              const rLabel = PRICE_RANGES.find(
                                (r) => r.id === rid,
                              )?.label;
                              return (
                                <button
                                  key={rid}
                                  type="button"
                                  onClick={() => togglePriceRangeFilter(rid)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#eff5ff] border border-[#b9d7ff] text-xs font-semibold text-[#0667d0] cursor-pointer"
                                >
                                  <span>{rLabel}</span>
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {filteredSearchList.length === 0 ? (
                          <div className="rounded-2xl border border-[#dfe6f0] bg-[#f8faff] p-12 text-center space-y-3">
                            <h2 className="text-lg font-bold text-[#17324d]">
                              Không tìm thấy sản phẩm phù hợp
                            </h2>
                            <p className="text-sm text-[#52657a]">
                              Thử bỏ bớt điều kiện lọc hoặc tìm kiếm bằng từ
                              khóa khác.
                            </p>
                            <button
                              type="button"
                              onClick={resetCatalogFilters}
                              className="px-5 py-2.5 rounded-xl bg-[#0667d0] text-white text-[13px] font-bold cursor-pointer"
                            >
                              Đặt lại bộ lọc
                            </button>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5">
                            {filteredSearchList.map((item, idx) => (
                              <TiltCard
                                key={item.id}
                                item={item}
                                index={idx}
                                isLiked={!!likedIds[item.id]}
                                isLoggedIn={isLoggedIn}
                                onToggleLike={toggleLike}
                                onViewProduct={openProductDetail}
                                onAddToCart={(prod) => addProductToCart(prod)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* 2B. PROMOTIONS PAGE */}
                {currentPage === "promotions" && (
                  <motion.div
                    key="promotions"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 py-8 pb-16 space-y-8"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-[#dfe6f0]">
                      <div className="space-y-2 max-w-2xl">
                        <button
                          type="button"
                          onClick={() => navigateTo("home")}
                          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#52657a] hover:text-[#0667d0] transition cursor-pointer"
                        >
                          <span>Trang chủ</span>
                          <span>/</span>
                          <span className="text-[#0667d0]">Khuyến mãi</span>
                        </button>
                        <h1 className="text-[26px] lg:text-[32px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                          Sản phẩm đang giảm giá hôm nay
                        </h1>
                        <p className="text-[14px] text-[#52657a]">
                          Tổng hợp tất cả sản phẩm thức ăn, thuốc &amp; làm đẹp,
                          chuồng nệm và phụ kiện đang áp dụng mức giá ưu đãi
                          trực tiếp.
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 p-1.5 rounded-xl bg-[#f3f7ff] border border-[#dfe6f0] overflow-x-auto no-scrollbar max-w-full shrink-0">
                        {[
                          { id: "all", label: "Tất cả" },
                          { id: "food", label: "Dinh dưỡng & Pate" },
                          { id: "hygiene", label: "Thuốc & Làm đẹp" },
                          { id: "bed", label: "Nệm ngủ" },
                          { id: "backpack", label: "Balo & Phụ kiện" },
                        ].map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() =>
                              setPromoCatFilter(tab.id as typeof promoCatFilter)
                            }
                            className={`px-4 py-2 rounded-lg text-[13px] font-bold transition cursor-pointer whitespace-nowrap ${
                              promoCatFilter === tab.id
                                ? "bg-[#0667d0] text-white shadow-xs"
                                : "text-[#52657a] hover:text-[#17324d]"
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {filteredPromotionsList.length === 0 ? (
                      <div className="rounded-2xl border border-[#dfe6f0] bg-[#f8faff] p-10 text-center space-y-3">
                        <p className="text-sm text-[#52657a]">
                          Không có sản phẩm giảm giá trong nhóm lọc này.
                        </p>
                        <button
                          type="button"
                          onClick={() => setPromoCatFilter("all")}
                          className="px-4 py-2 rounded-xl bg-[#0667d0] text-white text-xs font-bold cursor-pointer"
                        >
                          Xem tất cả ưu đãi
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
                        {filteredPromotionsList.map((item, idx) => (
                          <TiltCard
                            key={item.id}
                            item={item}
                            index={idx}
                            isLiked={!!likedIds[item.id]}
                            isLoggedIn={isLoggedIn}
                            onToggleLike={toggleLike}
                            onViewProduct={openProductDetail}
                            onAddToCart={(prod) => addProductToCart(prod)}
                          />
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* 2C. CUSTOMER ACCOUNT MANAGEMENT PAGE */}
                {currentPage === "account" && (
                  <motion.div
                    key="account"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="pb-14"
                  >
                    <Suspense fallback={workspaceFallback}>
                      <AccountPage
                        isLoggedIn={isLoggedIn}
                        userName={userName}
                        userEmail={userEmail}
                        userPhone={userPhone}
                        userGender={userGender}
                        hasLocalPassword={hasLocalPassword}
                        activeTab={accountTab}
                        onTabChange={setAccountTab}
                        onUpdateProfile={handleUpdateUserProfile}
                        onChangePassword={handleChangePassword}
                        addresses={addresses}
                        onAddAddress={handleAddUserAddress}
                        onUpdateAddress={handleUpdateUserAddress}
                        onSetDefaultAddress={handleSetDefaultUserAddress}
                        onDeleteAddress={handleDeleteUserAddress}
                        onRequestConfirm={(dialog) => setConfirmDialog(dialog)}
                        orders={orders}
                        bookings={customerBookings}
                        likedProducts={products.filter((p) => likedIds[p.id])}
                        onToggleLike={toggleLike}
                        onAddToCart={(prod, qty) => addProductToCart(prod, qty)}
                        onBuyAgain={(order) => {
                          order.items.forEach((ordItem) => {
                            const matched = products.find(
                              (p) => p.id === ordItem.id,
                            );
                            if (matched) {
                              addProductToCart(matched, ordItem.quantity);
                            }
                          });
                          navigateTo("cart");
                        }}
                        onPayOrderQr={(order) => {
                          const gw =
                            order.paymentMethodCode === "momo" ||
                            order.paymentMethod.toLowerCase().includes("momo")
                              ? "momo"
                              : "vnpay";
                          void handleOpenOrderQr(
                            order.id,
                            gw,
                            userPhone,
                            userName,
                          );
                        }}
                        onOpenProduct={(id) => {
                          const found = products.find((p) => p.id === id);
                          if (found) openProductDetail(found);
                        }}
                        onNavigate={navigateTo}
                        onLogout={handleLogout}
                      />
                    </Suspense>
                  </motion.div>
                )}
                {}
                {currentPage === "product" && (
                  <motion.div
                    key="product"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 pb-16"
                  >
                    <div className="h-14 flex items-center gap-2.5 text-[13px] flex-wrap">
                      <button
                        onClick={() => navigateTo("home")}
                        className="text-[#52657a] hover:text-[#0667d0] cursor-pointer"
                      >
                        Trang chủ
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-[#52657a]" />
                      <button
                        onClick={() =>
                          handleSelectCategory(selectedProduct.category)
                        }
                        className="text-[#52657a] hover:text-[#0667d0] cursor-pointer"
                      >
                        {CATEGORY_LABELS[selectedProduct.category]}
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-[#52657a]" />
                      <span className="font-semibold text-[#0667d0] truncate max-w-[180px] sm:max-w-[320px]">
                        {selectedProduct.name}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
                      {/* Left Visual Gallery */}
                      <div className="lg:col-span-7 space-y-4">
                        {(() => {
                          const safeGalleryIdx = Math.min(
                            activeGalleryIdx,
                            Math.max(0, productGallery.length - 1),
                          );
                          const activeImgSrc =
                            productGallery[safeGalleryIdx] ||
                            productGallery[0] ||
                            selectedProduct.image;
                          const thumbGridClass =
                            productGallery.length === 2
                              ? "grid-cols-2 max-w-[272px]"
                              : productGallery.length === 3
                                ? "grid-cols-3 max-w-[412px]"
                                : "grid-cols-4";
                          return (
                            <>
                              <div className="relative aspect-4/3 rounded-2xl bg-white border border-[#dfe6f0] overflow-hidden p-4 sm:p-6 flex items-center justify-center">
                                {selectedProduct.discountBadge && (
                                  <span className="absolute top-4 left-4 px-3 py-1 rounded-full bg-[#c2410c] text-white text-[12px] font-bold z-10">
                                    {selectedProduct.discountBadge}
                                  </span>
                                )}
                                <img
                                  key={`${selectedProduct.id}-${safeGalleryIdx}`}
                                  src={activeImgSrc}
                                  alt={selectedProduct.name}
                                  onError={(e) =>
                                    handleProductImageError(
                                      e,
                                      selectedProduct.image,
                                    )
                                  }
                                  className="w-full h-full object-contain"
                                />
                              </div>

                              {productGallery.length > 1 && (
                                <div className={`grid ${thumbGridClass} gap-3`}>
                                  {productGallery.map((img, idx) => (
                                    <button
                                      key={`${selectedProduct.id}-thumb-${idx}`}
                                      type="button"
                                      onClick={() => setActiveGalleryIdx(idx)}
                                      aria-pressed={safeGalleryIdx === idx}
                                      aria-label={`Xem ảnh ${idx + 1} của ${selectedProduct.name}`}
                                      className={`aspect-square rounded-xl bg-white border-2 overflow-hidden p-1.5 cursor-pointer transition ${
                                        safeGalleryIdx === idx
                                          ? "border-[#0667d0] ring-2 ring-[#0667d0]/20"
                                          : "border-[#dfe6f0] opacity-80 hover:opacity-100 hover:border-[#93c5fd]"
                                      }`}
                                    >
                                      <img
                                        src={img}
                                        alt={`${selectedProduct.name} ảnh ${idx + 1}`}
                                        loading="lazy"
                                        decoding="async"
                                        onError={(e) =>
                                          handleProductImageError(
                                            e,
                                            selectedProduct.image,
                                          )
                                        }
                                        className="w-full h-full object-contain"
                                      />
                                    </button>
                                  ))}
                                </div>
                              )}
                            </>
                          );
                        })()}

                        <div className="p-4 rounded-xl bg-[#f8faff] border border-[#dfe6f0] flex items-center gap-3 text-[13px] text-[#52657a]">
                          <ShieldCheck className="w-5 h-5 text-[#0667d0] shrink-0" />
                          <span>
                            100% chính hãng · Kiểm định chất lượng thú y · Đổi
                            trả trong 7 ngày.
                          </span>
                        </div>
                      </div>

                      {/* Right Details Panel */}
                      <div className="lg:col-span-5 space-y-6 bg-white rounded-2xl border border-[#dfe6f0] p-6 lg:p-8">
                        <div>
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[12px] font-bold text-[#0667d0] uppercase tracking-wider">
                              {selectedProduct.brand}
                            </span>
                            <span className="inline-flex items-center gap-1 text-[12px] font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full">
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                Còn {selectedProduct.stockCount} sản phẩm
                              </span>
                            </span>
                          </div>

                          <h1 className="text-[24px] lg:text-[26px] font-extrabold text-[#17324d] leading-snug">
                            {selectedProduct.name}
                          </h1>
                          <div className="text-[13px] text-[#52657a] mt-1">
                            {selectedProduct.packSize}
                          </div>
                          <div className="text-[13px] font-semibold mt-2.5 flex items-center gap-2 tabular-nums">
                            <span className="inline-flex items-center gap-1 text-[#17324d]">
                              <Star className="w-4 h-4 fill-[#ffb547] text-[#ffb547]" />
                              <span>{selectedProduct.rating.toFixed(1)}</span>
                            </span>
                            <span className="text-[#52657a]">
                              ({productReviews.length} đánh giá từ khách hàng)
                            </span>
                            <a
                              href="#product-reviews"
                              className="text-[#0667d0] hover:underline"
                            >
                              Xem đánh giá
                            </a>
                          </div>
                        </div>

                        <div className="py-3 border-y border-[#dfe6f0] space-y-1.5">
                          <div className="flex items-baseline gap-3 tabular-nums">
                            <span className="text-[28px] font-extrabold text-[#17324d]">
                              {selectedProduct.price}
                            </span>
                            {selectedProduct.originalPrice && (
                              <span className="text-[14px] text-[#52657a] line-through">
                                {selectedProduct.originalPrice}
                              </span>
                            )}
                          </div>
                          <p className="text-[14px] text-[#52657a] leading-relaxed">
                            {selectedProduct.description}
                          </p>
                        </div>

                        <ul className="space-y-2 text-[13px] text-[#17324d]">
                          {selectedProduct.highlights.map((hl, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <CheckCircle2 className="w-4 h-4 text-[#0667d0] shrink-0 mt-0.5" />
                              <span>{hl}</span>
                            </li>
                          ))}
                        </ul>

                        <div className="space-y-2">
                          <label className="text-[13px] font-bold text-[#17324d] block">
                            Quy cách đóng gói
                          </label>
                          <div className="grid grid-cols-3 gap-2">
                            {selectedProduct.sizes.map((size) => (
                              <button
                                key={size}
                                onClick={() => setProductSelectedSize(size)}
                                className={`py-2.5 px-3 rounded-xl text-[13px] font-bold border transition cursor-pointer ${
                                  activeProductSize === size
                                    ? "border-[#0667d0] bg-[#eff5ff] text-[#0667d0]"
                                    : "border-[#dfe6f0] bg-white text-[#52657a] hover:border-[#0667d0]"
                                }`}
                              >
                                {size}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-3 pt-2">
                          <div className="flex items-center gap-3">
                            <div className="py-1.5 rounded-xl border border-[#dfe6f0] flex items-center px-2 bg-white">
                              <button
                                onClick={() =>
                                  setProductQuantity((q) => Math.max(1, q - 1))
                                }
                                className="w-8 h-8 flex items-center justify-center text-[#52657a] hover:text-[#17324d] cursor-pointer"
                                aria-label="Giảm số lượng"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-10 text-center font-bold text-sm text-[#17324d] tabular-nums">
                                {productQuantity}
                              </span>
                              <button
                                onClick={() => setProductQuantity((q) => q + 1)}
                                className="w-8 h-8 flex items-center justify-center text-[#52657a] hover:text-[#17324d] cursor-pointer"
                                aria-label="Tăng số lượng"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <button
                              onClick={() =>
                                addProductToCart(
                                  selectedProduct,
                                  productQuantity,
                                  activeProductSize,
                                )
                              }
                              className="flex-1 py-3 px-4 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                            >
                              <ShoppingBag className="w-4 h-4" />
                              <span>Thêm vào giỏ hàng</span>
                            </button>
                          </div>

                          <button
                            onClick={() => {
                              if (!isLoggedIn) {
                                requireLoginFor(
                                  "cart",
                                  "Vui lòng đăng nhập để mua sản phẩm.",
                                  {
                                    action: "buy-now",
                                    productId: selectedProduct.id,
                                    qty: productQuantity,
                                    size: activeProductSize,
                                  },
                                );
                                return;
                              }
                              if (
                                addProductToCart(
                                  selectedProduct,
                                  productQuantity,
                                  activeProductSize,
                                )
                              ) {
                                navigateTo("cart");
                              }
                            }}
                            className="w-full py-3 px-4 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <span>Mua ngay · Giao nhanh 2 giờ</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Customer Reviews Section */}
                    <section
                      id="product-reviews"
                      className="mt-14 pt-12 border-t border-[#dfe6f0] grid grid-cols-1 lg:grid-cols-12 gap-10"
                    >
                      <div className="lg:col-span-4 space-y-6">
                        <div className="rounded-2xl bg-[#f8faff] border border-[#dfe6f0] p-6 space-y-4">
                          <h2 className="text-[20px] font-extrabold text-[#17324d]">
                            Đánh giá từ khách hàng
                          </h2>
                          <div className="flex items-baseline gap-3 tabular-nums">
                            <span className="text-[40px] font-extrabold text-[#17324d] leading-none">
                              {selectedProduct.rating.toFixed(1)}
                            </span>
                            <div>
                              <div className="flex items-center gap-0.5 text-[#ffb547]">
                                {Array.from({ length: 5 }).map((_, i) => (
                                  <Star
                                    key={i}
                                    className="w-4 h-4 fill-[#ffb547]"
                                  />
                                ))}
                              </div>
                              <div className="text-[13px] text-[#52657a] mt-1">
                                Dựa trên {productReviews.length} nhận xét đã xác
                                thực
                              </div>
                            </div>
                          </div>

                          <div className="space-y-2 pt-2">
                            {[
                              { stars: 5, pct: 88 },
                              { stars: 4, pct: 10 },
                              { stars: 3, pct: 2 },
                            ].map((row) => (
                              <div
                                key={row.stars}
                                className="flex items-center gap-2.5 text-[13px] tabular-nums"
                              >
                                <span className="w-11 text-[#52657a] font-medium">
                                  {row.stars} sao
                                </span>
                                <div className="flex-1 h-1.5 rounded-full bg-[#dfe6f0] overflow-hidden">
                                  <div
                                    className="h-full bg-[#0667d0] rounded-full"
                                    style={{ width: `${row.pct}%` }}
                                  />
                                </div>
                                <span className="w-9 text-right text-[#52657a]">
                                  {row.pct}%
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {isLoggedIn ? (
                          <form
                            onSubmit={handleSubmitReview}
                            className="rounded-2xl bg-white border border-[#dfe6f0] p-6 space-y-4"
                          >
                            <h3 className="text-[15px] font-bold text-[#17324d]">
                              Viết đánh giá của bạn
                            </h3>
                            <div className="flex items-center gap-1.5">
                              {[1, 2, 3, 4, 5].map((starVal) => (
                                <button
                                  key={starVal}
                                  type="button"
                                  onClick={() => setReviewRating(starVal)}
                                  className="cursor-pointer p-0.5"
                                  aria-label={`Đánh giá ${starVal} sao`}
                                >
                                  <Star
                                    className={`w-5 h-5 ${
                                      starVal <= reviewRating
                                        ? "fill-[#ffb547] text-[#ffb547]"
                                        : "text-[#dfe6f0]"
                                    }`}
                                  />
                                </button>
                              ))}
                            </div>
                            <input
                              type="text"
                              value={reviewPetTag}
                              onChange={(e) => setReviewPetTag(e.target.value)}
                              placeholder="Ví dụ: Nuôi Poodle 2 tuổi"
                              className="w-full h-10 px-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] text-[#17324d] focus:outline-none focus:border-[#0667d0]"
                            />
                            <textarea
                              id="product-review-comment"
                              rows={3}
                              value={reviewComment}
                              onChange={(e) => setReviewComment(e.target.value)}
                              placeholder="Chia sẻ trải nghiệm thực tế về sản phẩm..."
                              className="w-full p-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] text-[#17324d] focus:outline-none focus:border-[#0667d0]"
                            />
                            <button
                              type="submit"
                              className="w-full py-2.5 px-4 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white text-[13px] font-bold cursor-pointer transition-colors"
                            >
                              Gửi đánh giá
                            </button>
                          </form>
                        ) : (
                          <div className="rounded-2xl bg-white border border-[#dfe6f0] p-6 space-y-3">
                            <div className="flex items-center gap-2 text-sm font-bold text-[#17324d]">
                              <MessageSquare className="w-4 h-4 text-[#0667d0]" />
                              <span>Chia sẻ cảm nhận sản phẩm</span>
                            </div>
                            <p className="text-[13px] text-[#52657a] leading-relaxed">
                              Chỉ hội viên đã đăng nhập mới có thể gửi đánh giá
                              mới.
                            </p>
                            <button
                              onClick={() =>
                                requireLoginFor(
                                  "product",
                                  "Đăng nhập để gửi đánh giá sản phẩm.",
                                  { action: "focus-review" },
                                )
                              }
                              className="text-[13px] font-bold text-[#0667d0] hover:underline cursor-pointer"
                            >
                              Đăng nhập để viết đánh giá →
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="lg:col-span-8 space-y-4">
                        {productReviews.length === 0 ? (
                          <div className="rounded-2xl bg-white border border-[#dfe6f0] p-8 text-center text-[13px] text-[#52657a]">
                            Chưa có nhận xét nào cho sản phẩm này. Hãy là người
                            đầu tiên đánh giá!
                          </div>
                        ) : (
                          productReviews.map((rev) => (
                            <div
                              key={rev.id}
                              className="rounded-2xl bg-white border border-[#dfe6f0] p-6 space-y-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-sm font-bold text-[#17324d]">
                                      {rev.author}
                                    </span>
                                    {rev.verified && (
                                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-0.5 rounded-full">
                                        <Check className="w-3 h-3" />
                                        <span>Đã mua hàng</span>
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[13px] text-[#52657a] mt-0.5">
                                    {rev.petTag}
                                  </div>
                                </div>

                                <div className="text-right">
                                  <div className="flex items-center gap-0.5 text-[#ffb547] justify-end">
                                    {Array.from({ length: rev.rating }).map(
                                      (_, i) => (
                                        <Star
                                          key={i}
                                          className="w-3.5 h-3.5 fill-[#ffb547]"
                                        />
                                      ),
                                    )}
                                  </div>
                                  <div className="text-[12px] text-[#52657a] mt-1">
                                    {rev.date}
                                  </div>
                                </div>
                              </div>

                              <p className="text-[14px] text-[#17324d] leading-relaxed">
                                {rev.comment}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    </section>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 4. CART & CHECKOUT PAGE (Member-Only Checkout -> MySQL)
                 * =================================================================== */}
                {currentPage === "cart" && (
                  <motion.div
                    key="cart"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className={`w-full transition-colors ${
                      theme === "dark" ? "bg-[#0B0F19]" : "bg-[#f8faff]"
                    }`}
                  >
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-16">
                      {/* Breadcrumb Header */}
                      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2 text-[13px]">
                          <button
                            type="button"
                            onClick={() => navigateTo("home")}
                            className={`cursor-pointer transition-colors ${
                              theme === "dark"
                                ? "text-slate-400 hover:text-[#60a5fa]"
                                : "text-[#52657a] hover:text-[#0667d0]"
                            }`}
                          >
                            Trang chủ
                          </button>
                          <ChevronRight
                            className={`w-3.5 h-3.5 ${
                              theme === "dark"
                                ? "text-slate-500"
                                : "text-[#52657a]"
                            }`}
                          />
                          <span
                            className={`font-semibold ${
                              theme === "dark"
                                ? "text-slate-100"
                                : "text-[#17324d]"
                            }`}
                          >
                            Giỏ hàng &amp; Thanh toán
                          </span>
                        </div>
                      </div>

                      {cartItems.length === 0 ? (
                        <div
                          className={`max-w-[540px] mx-auto rounded-2xl border text-center py-14 px-6 space-y-4 ${
                            theme === "dark"
                              ? "bg-[#111827] border-white/10"
                              : "bg-white border-[#dfe6f0] shadow-[0_8px_28px_rgba(23,50,77,0.05)]"
                          }`}
                        >
                          <div
                            className={`w-16 h-16 rounded-2xl mx-auto flex items-center justify-center ${
                              theme === "dark"
                                ? "bg-[#0667d0]/15 text-[#60a5fa]"
                                : "bg-[#eff5ff] text-[#0667d0]"
                            }`}
                          >
                            <ShoppingBag className="w-8 h-8" />
                          </div>
                          <h2
                            className={`text-xl font-extrabold ${
                              theme === "dark"
                                ? "text-slate-100"
                                : "text-[#17324d]"
                            }`}
                          >
                            Giỏ hàng của bạn đang trống
                          </h2>
                          <p
                            className={`text-sm ${
                              theme === "dark"
                                ? "text-slate-400"
                                : "text-[#52657a]"
                            }`}
                          >
                            Chọn thêm thức ăn dinh dưỡng hoặc phụ kiện chăm sóc
                            cho thú cưng của bạn.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                            <button
                              onClick={() => handleSelectCategory("all")}
                              className="py-3 px-6 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-sm cursor-pointer transition-colors"
                            >
                              Khám phá sản phẩm
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
                          {/* Left Column (7/12): Cart Items, Continue Shopping, Order Note & Trust Badges */}
                          <div className="lg:col-span-7 space-y-5">
                            <div
                              className={`rounded-2xl border p-5 sm:p-6 space-y-5 ${
                                theme === "dark"
                                  ? "bg-[#111827] border-white/10"
                                  : "bg-white border-[#dfe6f0] shadow-[0_6px_24px_rgba(23,50,77,0.04)]"
                              }`}
                            >
                              <div
                                className={`flex items-center justify-between pb-4 border-b ${
                                  theme === "dark"
                                    ? "border-white/10"
                                    : "border-[#dfe6f0]"
                                }`}
                              >
                                <div className="flex items-center gap-2.5">
                                  <div
                                    className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                                      theme === "dark"
                                        ? "bg-[#0667d0]/15 text-[#60a5fa]"
                                        : "bg-[#eff5ff] text-[#0667d0]"
                                    }`}
                                  >
                                    <ShoppingBag className="w-4 h-4" />
                                  </div>
                                  <div>
                                    <h2
                                      className={`text-lg font-extrabold leading-tight ${
                                        theme === "dark"
                                          ? "text-slate-100"
                                          : "text-[#17324d]"
                                      }`}
                                    >
                                      Giỏ hàng của bạn
                                    </h2>
                                    <p
                                      className={`text-[12px] ${
                                        theme === "dark"
                                          ? "text-slate-400"
                                          : "text-[#52657a]"
                                      }`}
                                    >
                                      Đang có {totalCartCount} sản phẩm được
                                      chọn
                                    </p>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDialog({
                                      title: "Xóa toàn bộ giỏ hàng",
                                      message:
                                        "Bạn có chắc chắn muốn xóa tất cả sản phẩm hiện có trong giỏ hàng không?",
                                      confirmLabel: "Xóa giỏ hàng",
                                      tone: "danger",
                                      onConfirm: () => {
                                        clearLocalAndServerCart();
                                        setCheckoutNote("");
                                        triggerToast(
                                          "Đã xóa toàn bộ sản phẩm trong giỏ.",
                                        );
                                      },
                                    });
                                  }}
                                  className={`text-[12.5px] font-semibold inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border cursor-pointer transition-colors ${
                                    theme === "dark"
                                      ? "border-rose-500/25 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                      : "border-rose-200/80 bg-rose-50/60 text-rose-700 hover:bg-rose-100/70"
                                  }`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Xóa tất cả</span>
                                </button>
                              </div>

                              <div
                                className={`divide-y ${
                                  theme === "dark"
                                    ? "divide-white/10"
                                    : "divide-[#dfe6f0]"
                                }`}
                              >
                                {cartItems.map((item) => (
                                  <div
                                    key={item.id}
                                    className="py-4 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center gap-4"
                                  >
                                    <img
                                      src={item.image}
                                      alt={item.name}
                                      onError={(e) => handleProductImageError(e)}
                                      className={`w-20 h-20 rounded-xl object-cover shrink-0 border ${
                                        theme === "dark"
                                          ? "bg-[#0B0F19] border-white/10"
                                          : "bg-[#f3f7ff] border-[#dfe6f0]"
                                      }`}
                                    />
                                    <div className="flex-1 min-w-0 space-y-1">
                                      <span
                                        className={`inline-block text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md ${
                                          theme === "dark"
                                            ? "bg-[#0667d0]/15 text-[#60a5fa]"
                                            : "bg-[#eff5ff] text-[#0667d0]"
                                        }`}
                                      >
                                        {item.category}
                                      </span>
                                      <h3
                                        className={`text-[14px] font-bold leading-snug ${
                                          theme === "dark"
                                            ? "text-slate-100"
                                            : "text-[#17324d]"
                                        }`}
                                      >
                                        {item.name}
                                      </h3>
                                      <p
                                        className={`text-[12.5px] ${
                                          theme === "dark"
                                            ? "text-slate-400"
                                            : "text-[#52657a]"
                                        }`}
                                      >
                                        {item.desc} · Đơn giá{" "}
                                        {item.price.toLocaleString("vi-VN")}₫
                                      </p>
                                      <div
                                        className={`text-[14.5px] font-extrabold tabular-nums pt-0.5 ${
                                          theme === "dark"
                                            ? "text-[#60a5fa]"
                                            : "text-[#0667d0]"
                                        }`}
                                      >
                                        {(
                                          item.price * item.quantity
                                        ).toLocaleString("vi-VN")}
                                        ₫
                                      </div>
                                    </div>

                                    <div className="flex items-center justify-between sm:justify-end gap-3">
                                      <div
                                        className={`flex items-center border rounded-xl overflow-hidden ${
                                          theme === "dark"
                                            ? "border-white/10 bg-[#0B0F19]"
                                            : "border-[#dfe6f0] bg-[#f8faff]"
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateCartQty(item.id, -1)
                                          }
                                          className={`w-8 h-8 flex items-center justify-center cursor-pointer transition-colors ${
                                            theme === "dark"
                                              ? "text-slate-200 hover:bg-white/10"
                                              : "text-[#17324d] hover:bg-[#eff5ff]"
                                          }`}
                                          aria-label="Giảm số lượng"
                                        >
                                          <Minus className="w-3.5 h-3.5" />
                                        </button>
                                        <span
                                          className={`w-9 text-center text-xs font-extrabold tabular-nums ${
                                            theme === "dark"
                                              ? "text-slate-100"
                                              : "text-[#17324d]"
                                          }`}
                                        >
                                          {item.quantity}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            updateCartQty(item.id, 1)
                                          }
                                          className={`w-8 h-8 flex items-center justify-center cursor-pointer transition-colors ${
                                            theme === "dark"
                                              ? "text-slate-200 hover:bg-white/10"
                                              : "text-[#17324d] hover:bg-[#eff5ff]"
                                          }`}
                                          aria-label="Tăng số lượng"
                                        >
                                          <Plus className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => removeCartItem(item.id)}
                                        className={`p-2 rounded-lg cursor-pointer transition-colors ${
                                          theme === "dark"
                                            ? "text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                                            : "text-[#52657a] hover:text-rose-600 hover:bg-rose-50"
                                        }`}
                                        aria-label="Xóa sản phẩm"
                                      >
                                        <Trash2 className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              {/* Footer action bar inside Cart card: Continue Shopping + Order Note */}
                              <div
                                className={`pt-4 border-t space-y-4 ${
                                  theme === "dark"
                                    ? "border-white/10"
                                    : "border-[#dfe6f0]"
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                  <button
                                    type="button"
                                    onClick={() => handleSelectCategory("all")}
                                    className={`py-2 px-3.5 rounded-xl border text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                      theme === "dark"
                                        ? "border-white/10 bg-[#0B0F19] text-slate-200 hover:border-[#60a5fa] hover:text-[#60a5fa]"
                                        : "border-[#dfe6f0] bg-[#f8faff] text-[#17324d] hover:border-[#0667d0] hover:text-[#0667d0]"
                                    }`}
                                  >
                                    <span>← Tiếp tục mua sắm</span>
                                  </button>

                                  <span
                                    className={`text-[12.5px] font-medium ${
                                      theme === "dark"
                                        ? "text-slate-400"
                                        : "text-[#52657a]"
                                    }`}
                                  >
                                    Miễn phí giao hàng tiêu chuẩn toàn quốc
                                  </span>
                                </div>

                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="checkout-order-note"
                                    className={`text-[12.5px] font-bold flex items-center gap-1.5 ${
                                      theme === "dark"
                                        ? "text-slate-200"
                                        : "text-[#17324d]"
                                    }`}
                                  >
                                    <MessageSquare className="w-3.5 h-3.5 text-[#0667d0]" />
                                    <span>Ghi chú cho cửa hàng / shipper</span>
                                    <span
                                      className={`text-[11px] font-normal ${
                                        theme === "dark"
                                          ? "text-slate-400"
                                          : "text-[#52657a]"
                                      }`}
                                    >
                                      (Tùy chọn)
                                    </span>
                                  </label>
                                  <textarea
                                    id="checkout-order-note"
                                    rows={2}
                                    value={checkoutNote}
                                    onChange={(e) =>
                                      setCheckoutNote(e.target.value)
                                    }
                                    placeholder="Ví dụ: Giao giờ hành chính, gọi điện trước khi giao, đóng gói kín đáo..."
                                    className={`w-full px-3.5 py-2.5 text-[13px] rounded-xl border resize-none focus:outline-none transition-colors ${
                                      theme === "dark"
                                        ? "bg-[#0B0F19] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-[#0667d0]"
                                        : "bg-[#f8faff] border-[#dfe6f0] text-[#17324d] placeholder:text-[#52657a]/75 focus:bg-white focus:border-[#0667d0]"
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* 3 Compact Commitment Badges */}
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              {[
                                {
                                  icon: ShieldCheck,
                                  title: "Chính hãng 100%",
                                  desc: "Nguồn gốc rõ ràng, an toàn",
                                },
                                {
                                  icon: RotateCcw,
                                  title: "Đổi trả 7 ngày",
                                  desc: "Miễn phí nếu lỗi nhà sản xuất",
                                },
                                {
                                  icon: Headphones,
                                  title: "Hỗ trợ 24/7",
                                  desc: "Tư vấn dinh dưỡng & đơn hàng",
                                },
                              ].map((badge) => {
                                const BadgeIcon = badge.icon;
                                return (
                                  <div
                                    key={badge.title}
                                    className={`rounded-2xl border p-3.5 flex items-center gap-3 ${
                                      theme === "dark"
                                        ? "bg-[#111827] border-white/10"
                                        : "bg-white border-[#dfe6f0]"
                                    }`}
                                  >
                                    <div
                                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                                        theme === "dark"
                                          ? "bg-[#0667d0]/15 text-[#60a5fa]"
                                          : "bg-[#eff5ff] text-[#0667d0]"
                                      }`}
                                    >
                                      <BadgeIcon className="w-4 h-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <div
                                        className={`text-[12.5px] font-bold truncate ${
                                          theme === "dark"
                                            ? "text-slate-100"
                                            : "text-[#17324d]"
                                        }`}
                                      >
                                        {badge.title}
                                      </div>
                                      <div
                                        className={`text-[11px] truncate ${
                                          theme === "dark"
                                            ? "text-slate-400"
                                            : "text-[#52657a]"
                                        }`}
                                      >
                                        {badge.desc}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Right Summary & Checkout Column (5/12, Sticky) */}
                          <div
                            className={`lg:col-span-5 lg:sticky lg:top-24 rounded-2xl border p-5 sm:p-6 space-y-5 ${
                              theme === "dark"
                                ? "bg-[#111827] border-white/10"
                                : "bg-white border-[#dfe6f0] shadow-[0_8px_28px_rgba(23,50,77,0.05)]"
                            }`}
                          >
                            <div
                              className={`flex items-center justify-between gap-2 pb-3.5 border-b ${
                                theme === "dark"
                                  ? "border-white/10"
                                  : "border-[#dfe6f0]"
                              }`}
                            >
                              <div>
                                <h2
                                  className={`text-[17px] font-extrabold ${
                                    theme === "dark"
                                      ? "text-slate-100"
                                      : "text-[#17324d]"
                                  }`}
                                >
                                  Thông tin &amp; Thanh toán
                                </h2>
                                <p
                                  className={`text-[12px] mt-0.5 ${
                                    theme === "dark"
                                      ? "text-slate-400"
                                      : "text-[#52657a]"
                                  }`}
                                >
                                  Kiểm tra thông tin nhận hàng của hội viên
                                </p>
                              </div>
                            </div>

                            {/* Recipient Contact Inputs with Explicit Labels */}
                            <div className="space-y-3.5">
                              <div className="space-y-1.5">
                                <label
                                  htmlFor="checkout-recipient-name"
                                  className={`text-[12.5px] font-bold block ${
                                    theme === "dark"
                                      ? "text-slate-200"
                                      : "text-[#17324d]"
                                  }`}
                                >
                                  Họ và tên người nhận{" "}
                                  <span className="text-rose-500">*</span>
                                </label>
                                <input
                                  id="checkout-recipient-name"
                                  type="text"
                                  value={checkoutName}
                                  onChange={(e) => {
                                    setCheckoutName(e.target.value);
                                    if (checkoutError) setCheckoutError(null);
                                  }}
                                  placeholder="VD: Nguyễn Minh Anh"
                                  className={`w-full h-10 px-3.5 text-[13px] rounded-xl border focus:outline-none transition-colors ${
                                    checkoutError && !checkoutName.trim()
                                      ? "border-rose-500"
                                      : theme === "dark"
                                        ? "bg-[#0B0F19] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-[#0667d0]"
                                        : "bg-[#f8faff] border-[#dfe6f0] text-[#17324d] focus:bg-white focus:border-[#0667d0]"
                                  }`}
                                />
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="checkout-recipient-phone"
                                    className={`text-[12.5px] font-bold block ${
                                      theme === "dark"
                                        ? "text-slate-200"
                                        : "text-[#17324d]"
                                    }`}
                                  >
                                    Số điện thoại{" "}
                                    <span className="text-rose-500">*</span>
                                  </label>
                                  <input
                                    id="checkout-recipient-phone"
                                    type="tel"
                                    value={checkoutPhone}
                                    onChange={(e) => {
                                      setCheckoutPhone(e.target.value);
                                      if (checkoutError) setCheckoutError(null);
                                    }}
                                    placeholder="VD: 0909 123 456"
                                    className={`w-full h-10 px-3.5 text-[13px] rounded-xl border focus:outline-none transition-colors ${
                                      checkoutError && !checkoutPhone.trim()
                                        ? "border-rose-500"
                                        : theme === "dark"
                                          ? "bg-[#0B0F19] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-[#0667d0]"
                                          : "bg-[#f8faff] border-[#dfe6f0] text-[#17324d] focus:bg-white focus:border-[#0667d0]"
                                    }`}
                                  />
                                </div>

                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="checkout-recipient-email"
                                    className={`text-[12.5px] font-bold block ${
                                      theme === "dark"
                                        ? "text-slate-200"
                                        : "text-[#17324d]"
                                    }`}
                                  >
                                    Email nhận thông báo{" "}
                                    <span className="text-rose-500">*</span>
                                  </label>
                                  <input
                                    id="checkout-recipient-email"
                                    type="email"
                                    value={checkoutEmail}
                                    onChange={(e) => {
                                      setCheckoutEmail(e.target.value);
                                      if (checkoutError) setCheckoutError(null);
                                    }}
                                    placeholder="name@gmail.com"
                                    className={`w-full h-10 px-3.5 text-[13px] rounded-xl border focus:outline-none transition-colors ${
                                      checkoutError && !checkoutEmail.trim()
                                        ? "border-rose-500"
                                        : theme === "dark"
                                          ? "bg-[#0B0F19] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-[#0667d0]"
                                          : "bg-[#f8faff] border-[#dfe6f0] text-[#17324d] focus:bg-white focus:border-[#0667d0]"
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            {/* Delivery Method & 2-Line Address Textarea */}
                            <div
                              className={`space-y-3 pt-4 border-t ${
                                theme === "dark"
                                  ? "border-white/10"
                                  : "border-[#dfe6f0]"
                              }`}
                            >
                              <div
                                className={`text-[13px] font-bold ${
                                  theme === "dark"
                                    ? "text-slate-200"
                                    : "text-[#17324d]"
                                }`}
                              >
                                Hình thức nhận hàng
                              </div>
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeliveryMethod("delivery");
                                    if (checkoutError) setCheckoutError(null);
                                  }}
                                  className={`py-2.5 px-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                                    deliveryMethod === "delivery"
                                      ? theme === "dark"
                                        ? "border-[#0667d0] bg-[#0667d0]/15 text-[#60a5fa] ring-1 ring-[#0667d0]/30"
                                        : "border-[#0667d0] bg-[#eff5ff] text-[#0667d0] ring-1 ring-[#0667d0]/20"
                                      : theme === "dark"
                                        ? "border-white/10 bg-[#0B0F19] text-slate-300 hover:border-white/25"
                                        : "border-[#dfe6f0] bg-white text-[#52657a] hover:border-[#0667d0]"
                                  }`}
                                >
                                  <Truck className="w-4 h-4 shrink-0" />
                                  <span className="text-[12.5px] font-bold">
                                    Giao tận nơi
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeliveryMethod("pickup");
                                    if (checkoutError) setCheckoutError(null);
                                  }}
                                  className={`py-2.5 px-3 rounded-xl border text-left transition cursor-pointer flex items-center gap-2 ${
                                    deliveryMethod === "pickup"
                                      ? theme === "dark"
                                        ? "border-[#0667d0] bg-[#0667d0]/15 text-[#60a5fa] ring-1 ring-[#0667d0]/30"
                                        : "border-[#0667d0] bg-[#eff5ff] text-[#0667d0] ring-1 ring-[#0667d0]/20"
                                      : theme === "dark"
                                        ? "border-white/10 bg-[#0B0F19] text-slate-300 hover:border-white/25"
                                        : "border-[#dfe6f0] bg-white text-[#52657a] hover:border-[#0667d0]"
                                  }`}
                                >
                                  <Store className="w-4 h-4 shrink-0" />
                                  <span className="text-[12.5px] font-bold">
                                    Nhận tại cửa hàng
                                  </span>
                                </button>
                              </div>

                              {deliveryMethod === "delivery" ? (
                                <div className="space-y-1.5">
                                  <label
                                    htmlFor="checkout-shipping-address"
                                    className={`text-[12.5px] font-bold block ${
                                      theme === "dark"
                                        ? "text-slate-200"
                                        : "text-[#17324d]"
                                    }`}
                                  >
                                    Địa chỉ nhận hàng{" "}
                                    <span className="text-rose-500">*</span>
                                  </label>
                                  <textarea
                                    id="checkout-shipping-address"
                                    rows={2}
                                    value={shippingAddress}
                                    onChange={(e) => {
                                      setShippingAddress(e.target.value);
                                      if (checkoutError) setCheckoutError(null);
                                    }}
                                    placeholder="Số nhà, tên đường, phường/xã, quận/huyện, tỉnh/thành phố"
                                    className={`w-full px-3.5 py-2.5 text-[13px] leading-relaxed rounded-xl border resize-none focus:outline-none transition-colors ${
                                      checkoutError && !shippingAddress.trim()
                                        ? "border-rose-500"
                                        : theme === "dark"
                                          ? "bg-[#0B0F19] border-white/10 text-slate-100 placeholder:text-slate-500 focus:border-[#0667d0]"
                                          : "bg-[#f8faff] border-[#dfe6f0] text-[#17324d] focus:bg-white focus:border-[#0667d0]"
                                    }`}
                                  />
                                </div>
                              ) : (
                                <div
                                  className={`rounded-xl border p-3.5 space-y-1 ${
                                    theme === "dark"
                                      ? "bg-[#0B0F19] border-white/10"
                                      : "bg-[#f8faff] border-[#c8ddf8]"
                                  }`}
                                >
                                  <div
                                    className={`flex items-center gap-1.5 text-[12.5px] font-bold ${
                                      theme === "dark"
                                        ? "text-[#60a5fa]"
                                        : "text-[#0667d0]"
                                    }`}
                                  >
                                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                                    <span>
                                      {storeSettings.storeName ||
                                        STORE_PICKUP_INFO.name}
                                    </span>
                                  </div>
                                  <p
                                    className={`text-[12px] font-medium leading-snug ${
                                      theme === "dark"
                                        ? "text-slate-200"
                                        : "text-[#17324d]"
                                    }`}
                                  >
                                    {[
                                      storeSettings.streetAddress,
                                      storeSettings.district,
                                      storeSettings.city,
                                    ]
                                      .filter(Boolean)
                                      .join(", ") || STORE_PICKUP_INFO.address}
                                  </p>
                                  <p
                                    className={`text-[11px] ${
                                      theme === "dark"
                                        ? "text-slate-400"
                                        : "text-[#52657a]"
                                    }`}
                                  >
                                    Giờ nhận hàng:{" "}
                                    {storeSettings.hours ||
                                      STORE_PICKUP_INFO.hours}{" "}
                                    · Giữ đơn miễn phí 48 giờ
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Payment Method Cards (Unified Brand Accent with CTA Button) */}
                            <div
                              className={`space-y-2.5 pt-4 border-t ${
                                theme === "dark"
                                  ? "border-white/10"
                                  : "border-[#dfe6f0]"
                              }`}
                            >
                              <div
                                className={`text-[13px] font-bold ${
                                  theme === "dark"
                                    ? "text-slate-200"
                                    : "text-[#17324d]"
                                }`}
                              >
                                Phương thức thanh toán
                              </div>
                              <div className="space-y-2">
                                {activePaymentOptions.map((opt) => {
                                  const isSelected =
                                    effectivePaymentMethod === opt.id;
                                  const IconComp =
                                    opt.id === "vnpay"
                                      ? QrCode
                                      : opt.id === "momo"
                                        ? Wallet
                                        : Banknote;
                                  return (
                                    <button
                                      key={opt.id}
                                      type="button"
                                      onClick={() => setPaymentMethod(opt.id)}
                                      className={`w-full p-3.5 rounded-xl border text-left transition cursor-pointer flex items-center gap-3 ${
                                        isSelected
                                          ? theme === "dark"
                                            ? "border-[#0667d0] bg-[#0667d0]/15 ring-1 ring-[#0667d0]/35"
                                            : "border-[#0667d0] bg-[#eff5ff] ring-1 ring-[#0667d0]/20"
                                          : theme === "dark"
                                            ? "border-white/10 bg-[#0B0F19] hover:border-white/25"
                                            : "border-[#dfe6f0] bg-white hover:border-[#0667d0]/60"
                                      }`}
                                    >
                                      <div
                                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                                          isSelected
                                            ? "bg-[#0667d0] text-white"
                                            : theme === "dark"
                                              ? "bg-white/5 text-slate-300"
                                              : "bg-[#f3f7ff] text-[#0667d0]"
                                        }`}
                                      >
                                        <IconComp className="w-4 h-4" />
                                      </div>
                                      <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                          <span
                                            className={`text-[13px] font-bold ${
                                              theme === "dark"
                                                ? "text-slate-100"
                                                : "text-[#17324d]"
                                            }`}
                                          >
                                            {opt.label}
                                          </span>
                                          <span
                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                              isSelected
                                                ? theme === "dark"
                                                  ? "border-[#0667d0]/50 bg-[#0667d0]/25 text-blue-200"
                                                  : "border-[#0667d0]/30 bg-white text-[#0667d0]"
                                                : theme === "dark"
                                                  ? "border-white/10 bg-[#111827] text-slate-400"
                                                  : "border-[#dfe6f0] bg-[#f8faff] text-[#52657a]"
                                            }`}
                                          >
                                            {opt.badge}
                                          </span>
                                        </div>
                                        <p
                                          className={`text-[11.5px] mt-0.5 leading-snug ${
                                            theme === "dark"
                                              ? "text-slate-400"
                                              : "text-[#52657a]"
                                          }`}
                                        >
                                          {opt.desc}
                                        </p>
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            {checkoutError && (
                              <div
                                role="alert"
                                className={`rounded-xl border px-3.5 py-2.5 flex items-start gap-2 text-[12px] font-semibold ${
                                  theme === "dark"
                                    ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                                    : "bg-[#fff2e9] border-[#ffddc7] text-[#9a3412]"
                                }`}
                              >
                                <AlertTriangle
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    theme === "dark"
                                      ? "text-rose-400"
                                      : "text-[#c2410c]"
                                  }`}
                                />
                                <span>{checkoutError}</span>
                              </div>
                            )}

                            {/* Order Totals & Unified Primary Brand CTA */}
                            <div
                              className={`space-y-2.5 pt-4 border-t text-[13px] tabular-nums ${
                                theme === "dark"
                                  ? "border-white/10"
                                  : "border-[#dfe6f0]"
                              }`}
                            >
                              <div
                                className={`flex justify-between ${
                                  theme === "dark"
                                    ? "text-slate-400"
                                    : "text-[#52657a]"
                                }`}
                              >
                                <span>Tạm tính ({totalCartCount} món):</span>
                                <span
                                  className={`font-bold ${
                                    theme === "dark"
                                      ? "text-slate-100"
                                      : "text-[#17324d]"
                                  }`}
                                >
                                  {cartSubtotal.toLocaleString("vi-VN")}₫
                                </span>
                              </div>
                              <div className="flex justify-between">
                                <span
                                  className={
                                    theme === "dark"
                                      ? "text-slate-400"
                                      : "text-[#52657a]"
                                  }
                                >
                                  {deliveryMethod === "pickup"
                                    ? "Nhận hàng:"
                                    : "Phí vận chuyển:"}
                                </span>
                                <span
                                  className={`font-bold ${
                                    theme === "dark"
                                      ? "text-emerald-400"
                                      : "text-emerald-600"
                                  }`}
                                >
                                  {deliveryMethod === "pickup"
                                    ? "Tại cửa hàng (Miễn phí)"
                                    : "Miễn phí"}
                                </span>
                              </div>
                            </div>

                            <div
                              className={`pt-3.5 border-t flex justify-between items-baseline tabular-nums ${
                                theme === "dark"
                                  ? "border-white/10"
                                  : "border-[#dfe6f0]"
                              }`}
                            >
                              <span
                                className={`text-[14px] font-bold ${
                                  theme === "dark"
                                    ? "text-slate-100"
                                    : "text-[#17324d]"
                                }`}
                              >
                                Tổng thanh toán:
                              </span>
                              <span
                                className={`text-[22px] font-extrabold ${
                                  theme === "dark"
                                    ? "text-[#60a5fa]"
                                    : "text-[#0667d0]"
                                }`}
                              >
                                {cartFinalTotal.toLocaleString("vi-VN")}₫
                              </span>
                            </div>

                            <button
                              type="button"
                              disabled={isSubmittingCheckout}
                              onClick={handleCheckout}
                              className="w-full py-3.5 px-4 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] disabled:opacity-65 text-white font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-all shadow-[0_8px_20px_rgba(6,103,208,0.26)] press-tactile"
                            >
                              {isSubmittingCheckout ? (
                                <>
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                  <span>Đang khởi tạo giao dịch...</span>
                                </>
                              ) : (
                                <>
                                  <span>
                                    {effectivePaymentMethod === "vnpay"
                                      ? "Tạo đơn & Quét mã VNPay QR"
                                      : effectivePaymentMethod === "momo"
                                        ? "Tạo đơn & Quét mã MoMo QR"
                                        : "Xác nhận đặt hàng (COD)"}
                                  </span>
                                  <ArrowRight className="w-4 h-4" />
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 5. SERVICE BOOKING PAGE (Synced with MySQL SpaPackages & Bookings)
                 * =================================================================== */}
                {currentPage === "service" && (
                  <motion.div
                    key="service"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 pb-16"
                  >
                    <div className="h-14 flex items-center gap-2.5 text-[13px]">
                      <button
                        onClick={() => navigateTo("home")}
                        className="text-[#52657a] hover:text-[#0667d0] cursor-pointer"
                      >
                        Trang chủ
                      </button>
                      <ChevronRight className="w-3.5 h-3.5 text-[#52657a]" />
                      <span className="font-semibold text-[#0667d0]">
                        Dịch vụ chăm sóc &amp; Khách sạn 5 sao
                      </span>
                    </div>

                    <div className="rounded-2xl bg-[#eff5ff] border border-[#dfe6f0] p-8 lg:p-10 mb-8 space-y-2">
                      <h1 className="text-[28px] lg:text-[34px] font-extrabold text-[#17324d] tracking-[-0.02em]">
                        Dịch vụ chăm sóc &amp; Khách sạn thú cưng chuẩn y khoa
                      </h1>
                      <p className="text-[14px] text-[#52657a] max-w-[58ch] leading-relaxed">
                        Quy trình vệ sinh 7 bước nhẹ nhàng, phòng lưu trú riêng
                        biệt và đội ngũ chăm sóc tận tâm.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                      <div className="lg:col-span-7 space-y-6">
                        <div className="space-y-3.5">
                          <h2 className="text-[18px] font-bold text-[#17324d]">
                            Bảng giá gói dịch vụ
                          </h2>

                          <div className="space-y-3">
                            {spaPackages.map((pkg) => {
                              const active = selectedPackageId === pkg.id;
                              return (
                                <div
                                  key={pkg.id}
                                  onClick={() => setSelectedPackageId(pkg.id)}
                                  className={`p-5 rounded-2xl border transition cursor-pointer flex items-center justify-between gap-4 ${
                                    active
                                      ? "bg-[#eff5ff] border-[#0667d0]"
                                      : "bg-white border-[#dfe6f0] hover:border-[#0667d0]/60"
                                  }`}
                                >
                                  <div className="space-y-1.5">
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <span className="text-[15px] font-bold text-[#17324d]">
                                        {pkg.name}
                                      </span>
                                      {pkg.isPopular && (
                                        <span className="px-2.5 py-0.5 rounded-full bg-[#c2410c] text-white text-[12px] font-bold">
                                          Phổ biến nhất
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[13px] text-[#52657a] leading-relaxed">
                                      {pkg.desc}
                                    </p>
                                    <div className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#52657a]">
                                      <Clock className="w-3.5 h-3.5 text-[#0667d0]" />
                                      <span>Thời lượng: {pkg.duration}</span>
                                    </div>
                                  </div>
                                  <div className="text-base font-extrabold text-[#0667d0] shrink-0 tabular-nums">
                                    {pkg.priceStr}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        <form
                          onSubmit={handleServiceBookingSubmit}
                          onFocusCapture={(e) => {
                            if (!isLoggedIn) {
                              e.preventDefault();
                              redirectGuestBookingAttempt();
                            }
                          }}
                          onClickCapture={(e) => {
                            if (!isLoggedIn) {
                              e.preventDefault();
                              redirectGuestBookingAttempt();
                            }
                          }}
                          className="bg-white rounded-2xl border border-[#dfe6f0] p-6 lg:p-8 space-y-6"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h2 className="text-base font-bold text-[#17324d]">
                              Thông tin đặt lịch hẹn
                            </h2>
                            {!isLoggedIn && (
                              <span className="text-[12px] font-semibold text-[#0667d0] bg-[#eff5ff] border border-[#c8ddf8] px-3 py-1 rounded-full">
                                Cần đăng nhập để đặt lịch
                              </span>
                            )}
                          </div>

                          <div className="space-y-2.5">
                            <label className="text-[13px] font-bold text-[#17324d] block">
                              Phân loại thú cưng
                            </label>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                              {[
                                "Chó nhỏ (< 5kg)",
                                "Chó vừa (5–10kg)",
                                "Chó lớn (> 10kg)",
                                "Mèo cưng",
                              ].map((t) => (
                                <button
                                  key={t}
                                  type="button"
                                  onClick={() => setBookingPetType(t)}
                                  className={`py-2.5 px-3 rounded-xl text-[13px] font-bold border transition cursor-pointer ${
                                    bookingPetType === t
                                      ? "bg-[#eff5ff] border-[#0667d0] text-[#0667d0]"
                                      : "bg-white border-[#dfe6f0] text-[#52657a] hover:border-[#0667d0]"
                                  }`}
                                >
                                  {t}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label
                                htmlFor="booking-date-input"
                                className="text-[13px] font-semibold text-[#52657a] flex items-center gap-1.5"
                              >
                                <Calendar className="w-3.5 h-3.5 text-[#0667d0]" />
                                <span>Ngày hẹn</span>
                              </label>
                              <input
                                id="booking-date-input"
                                type="date"
                                min={TODAY_ISO}
                                value={bookingDate}
                                onChange={(e) => setBookingDate(e.target.value)}
                                onClick={(e) => e.currentTarget.showPicker?.()}
                                aria-label="Chọn ngày hẹn lịch chăm sóc"
                                className="w-full h-10 px-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] focus:border-[#0667d0] text-[13px] font-bold text-[#17324d] focus:outline-none cursor-pointer"
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[13px] font-semibold text-[#52657a] flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5 text-[#0667d0]" />
                                <span>Khung giờ</span>
                              </label>
                              <select
                                value={bookingTime}
                                onChange={(e) => setBookingTime(e.target.value)}
                                className="w-full h-10 px-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] font-bold text-[#17324d] focus:outline-none"
                              >
                                <option value="09:00 Sáng">09:00 Sáng</option>
                                <option value="10:30 Sáng">10:30 Sáng</option>
                                <option value="14:00 Chiều">14:00 Chiều</option>
                                <option value="15:30 Chiều">15:30 Chiều</option>
                                <option value="17:00 Chiều">17:00 Chiều</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                              <label className="text-[13px] font-semibold text-[#52657a]">
                                Họ và tên
                              </label>
                              <input
                                type="text"
                                value={ownerName}
                                onChange={(e) => setOwnerName(e.target.value)}
                                placeholder="Ví dụ: Nguyễn Văn A"
                                className="w-full h-10 px-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] font-bold text-[#17324d] focus:outline-none"
                              />
                            </div>
                            <div className="space-y-1.5">
                              <label className="text-[13px] font-semibold text-[#52657a]">
                                Số điện thoại *
                              </label>
                              <input
                                type="text"
                                value={ownerPhone}
                                onChange={(e) => setOwnerPhone(e.target.value)}
                                placeholder="Ví dụ: 0909 123 456"
                                className="w-full h-10 px-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] font-bold text-[#17324d] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <label className="text-[13px] font-semibold text-[#52657a]">
                              Ghi chú về tình trạng thú cưng
                            </label>
                            <textarea
                              value={petNote}
                              onChange={(e) => setPetNote(e.target.value)}
                              placeholder="Ví dụ: Da nhạy cảm, cần tỉa gọn vùng mặt..."
                              rows={2}
                              className="w-full p-3 rounded-xl border border-[#dfe6f0] bg-[#f8faff] text-[13px] text-[#17324d] focus:outline-none"
                            />
                          </div>

                          {bookingConfirmed && (
                            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-[13px] text-emerald-800 flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2.5">
                                <CheckCircle2 className="w-4 h-4 shrink-0" />
                                <span>
                                  Đã lưu lịch hẹn{" "}
                                  <strong>{selectedSpaPackage.name}</strong> (
                                  {bookingPetType}) lúc{" "}
                                  <strong>{bookingTime}</strong> ngày{" "}
                                  <strong>
                                    {formatBookingDate(bookingDate)}
                                  </strong>
                                  .
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => setBookingConfirmed(false)}
                                className="text-[12px] font-bold text-emerald-900 hover:underline cursor-pointer shrink-0"
                              >
                                Đặt thêm dịch vụ khác
                              </button>
                            </div>
                          )}

                          <button
                            type="submit"
                            className="w-full py-3 px-4 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <span>Xác nhận đặt lịch hẹn</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </form>
                      </div>

                      <div className="lg:col-span-5 space-y-6">
                        <div className="bg-white rounded-2xl border border-[#dfe6f0] p-6 space-y-4">
                          <h2 className="text-base font-bold text-[#0667d0] flex items-center gap-2">
                            <ShieldCheck className="w-5 h-5" />
                            <span>Quy trình 7 bước chuẩn y khoa</span>
                          </h2>
                          <div className="space-y-3 text-[13px] text-[#17324d]">
                            {[
                              "1. Kiểm tra tổng quát tình trạng da, lông, tai và móng",
                              "2. Vệ sinh tai, cắt dũa và mài tròn móng an toàn",
                              "3. Chải gỡ lông rối và vệ sinh tuyến hôi nhẹ nhàng",
                              "4. Tắm sạch sâu 2 lần bằng sữa tắm thảo mộc dịu nhẹ",
                              "5. Sấy ấm ion âm hạn chế tiếng ồn và không gây căng thẳng",
                              "6. Cắt tỉa tạo phom chuẩn theo giống thú cưng",
                              "7. Xịt dưỡng phục hồi độ ẩm và kiểm tra lại trước khi bàn giao",
                            ].map((s, idx) => (
                              <div
                                key={idx}
                                className="flex items-start gap-2.5"
                              >
                                <CheckCircle2 className="w-4 h-4 text-[#0667d0] shrink-0 mt-0.5" />
                                <span>{s}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="p-5 rounded-2xl bg-[#eff5ff] border border-[#dfe6f0] flex items-center gap-4">
                          <div className="w-11 h-11 rounded-full bg-[#0667d0] text-white flex items-center justify-center shrink-0">
                            <Phone className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="text-[13px] text-[#52657a]">
                              Tư vấn lịch trống trong ngày
                            </div>
                            <div className="text-lg font-extrabold text-[#0667d0] tabular-nums">
                              1900 6868
                            </div>
                            <div className="text-[13px] text-[#52657a]">
                              Phục vụ 8:00 – 21:00 mỗi ngày
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 5B. CONTACT PAGE (Synced with MySQL ContactMessages)
                 * =================================================================== */}
                {currentPage === "contact" && (
                  <motion.div
                    key="contact"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 sm:px-8 lg:px-12 pb-16"
                  >
                    <div className="py-6 border-b border-[#dfe6f0] space-y-2">
                      <div className="flex items-center gap-2 text-[12px] text-[#52657a]">
                        <button
                          type="button"
                          onClick={() => navigateTo("home")}
                          className="hover:text-[#0667d0] cursor-pointer"
                        >
                          Trang chủ
                        </button>
                        <span>&gt;</span>
                        <span className="font-semibold text-[#0667d0]">
                          Liên hệ
                        </span>
                      </div>
                      <h1 className="text-[28px] sm:text-[32px] font-extrabold text-[#17324d] tracking-tight">
                        Liên hệ PetsFriend
                      </h1>
                      <p className="text-[14px] text-[#52657a] max-w-[60ch]">
                        Hỗ trợ tư vấn dinh dưỡng, đặt lịch dịch vụ chăm sóc và
                        theo dõi đơn hàng trực tiếp.
                      </p>
                    </div>

                    <div className="pt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                      <div className="lg:col-span-5 bg-white rounded-2xl border border-[#dfe6f0] p-6 sm:p-7 space-y-5">
                        <h2 className="text-lg font-extrabold text-[#17324d]">
                          Hệ thống cửa hàng &amp; Tổng đài
                        </h2>

                        <div className="space-y-4 divide-y divide-[#eef2f7]">
                          <div className="flex items-start gap-3.5 pt-1">
                            <div className="w-10 h-10 rounded-xl bg-[#eff5ff] text-[#0667d0] flex items-center justify-center shrink-0">
                              <Phone className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="text-[12px] font-semibold text-[#52657a]">
                                Hotline 24/7
                              </div>
                              <div className="text-[18px] font-extrabold text-[#0667d0] tabular-nums">
                                1900 6868
                              </div>
                              <div className="text-[12px] text-[#52657a]">
                                Hỗ trợ trực tiếp đơn hàng &amp; bác sĩ thú y
                                trực ca
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-3.5 pt-4">
                            <div className="w-10 h-10 rounded-xl bg-[#eff5ff] text-[#0667d0] flex items-center justify-center shrink-0">
                              <Mail className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="text-[12px] font-semibold text-[#52657a]">
                                Email chăm sóc khách hàng
                              </div>
                              <div className="text-[14px] font-bold text-[#17324d]">
                                hello@pethub.vn
                              </div>
                              <div className="text-[12px] text-[#52657a]">
                                Phản hồi trong vòng 2 giờ làm việc
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-3.5 pt-4">
                            <div className="w-10 h-10 rounded-xl bg-[#eff5ff] text-[#0667d0] flex items-center justify-center shrink-0">
                              <MapPin className="w-5 h-5" />
                            </div>
                            <div className="space-y-2">
                              <div className="text-[12px] font-semibold text-[#52657a]">
                                Cơ sở TP. Hồ Chí Minh
                              </div>
                              <div className="text-[13px] font-semibold text-[#17324d]">
                                Quận 1: 128 Nguyễn Trãi, P. Bến Thành, TP.HCM
                              </div>
                              <div className="text-[13px] font-semibold text-[#17324d]">
                                Quận 7: 45 Nguyễn Thị Thập, P. Tân Hưng, TP.HCM
                              </div>
                            </div>
                          </div>

                          <div className="flex items-start gap-3.5 pt-4">
                            <div className="w-10 h-10 rounded-xl bg-[#fff2e9] text-[#c2410c] flex items-center justify-center shrink-0">
                              <Clock className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="text-[12px] font-semibold text-[#52657a]">
                                Giờ mở cửa
                              </div>
                              <div className="text-[14px] font-bold text-[#17324d]">
                                08:00 – 21:00 mỗi ngày
                              </div>
                              <div className="text-[12px] text-[#52657a]">
                                Mở cửa tất cả các ngày cuối tuần &amp; ngày lễ
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="lg:col-span-7 bg-white rounded-2xl border border-[#dfe6f0] p-6 sm:p-8">
                        {contactSent ? (
                          <div className="py-8 text-center space-y-4 max-w-md mx-auto">
                            <div className="w-14 h-14 rounded-2xl bg-[#eff5ff] text-[#0667d0] mx-auto flex items-center justify-center">
                              <CheckCircle2 className="w-8 h-8" />
                            </div>
                            <h2 className="text-[22px] font-extrabold text-[#17324d]">
                              Đã tiếp nhận yêu cầu hỗ trợ
                            </h2>
                            <p className="text-[14px] text-[#52657a] leading-relaxed">
                              Cảm ơn{" "}
                              <span className="font-bold text-[#17324d]">
                                {contactName}
                              </span>
                              . Tư vấn viên PetsFriend sẽ liên hệ qua số{" "}
                              <span className="font-bold text-[#0667d0] tabular-nums">
                                {contactPhone}
                              </span>{" "}
                              trong thời gian sớm nhất.
                            </p>
                            <div className="pt-2 flex flex-wrap justify-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setContactSent(false);
                                  setContactMessage("");
                                }}
                                className="px-5 py-2.5 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white text-[13px] font-bold cursor-pointer transition-colors"
                              >
                                Gửi tin nhắn khác
                              </button>
                              <button
                                type="button"
                                onClick={() => navigateTo("home")}
                                className="px-5 py-2.5 rounded-xl bg-[#f3f7ff] hover:bg-[#e3edff] text-[#17324d] text-[13px] font-bold cursor-pointer transition-colors"
                              >
                                Về trang chủ
                              </button>
                            </div>
                          </div>
                        ) : (
                          <form
                            onSubmit={handleContactSubmit}
                            className="space-y-5"
                          >
                            <div>
                              <h2 className="text-lg font-extrabold text-[#17324d]">
                                Gửi lời nhắn cho PetsFriend
                              </h2>
                              <p className="text-[13px] text-[#52657a] mt-1">
                                Điền thông tin bên dưới để được tư vấn viên
                                PetsFriend phản hồi trực tiếp.
                              </p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div className="space-y-1.5">
                                <label className="text-[12px] font-bold text-[#17324d] block">
                                  Họ và tên
                                </label>
                                <input
                                  type="text"
                                  required
                                  value={contactName}
                                  onChange={(e) =>
                                    setContactName(e.target.value)
                                  }
                                  placeholder="VD: Nguyễn Minh Anh"
                                  className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <label className="text-[12px] font-bold text-[#17324d] block">
                                  Số điện thoại
                                </label>
                                <input
                                  type="tel"
                                  required
                                  value={contactPhone}
                                  onChange={(e) =>
                                    setContactPhone(e.target.value)
                                  }
                                  placeholder="VD: 0901 234 567"
                                  className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none"
                                />
                              </div>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[12px] font-bold text-[#17324d] block">
                                Chủ đề hỗ trợ
                              </label>
                              <select
                                value={contactTopic}
                                onChange={(e) =>
                                  setContactTopic(e.target.value)
                                }
                                className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none cursor-pointer"
                              >
                                <option value="Tư vấn sản phẩm & dinh dưỡng">
                                  Tư vấn sản phẩm &amp; dinh dưỡng
                                </option>
                                <option value="Đặt lịch dịch vụ chăm sóc">
                                  Đặt lịch dịch vụ chăm sóc
                                </option>
                                <option value="Theo dõi đơn hàng & giao nhận">
                                  Theo dõi đơn hàng &amp; giao nhận
                                </option>
                                <option value="Hỗ trợ bảo hành & đổi trả">
                                  Hỗ trợ bảo hành &amp; đổi trả
                                </option>
                              </select>
                            </div>

                            <div className="space-y-1.5">
                              <label className="text-[12px] font-bold text-[#17324d] block">
                                Nội dung lời nhắn
                              </label>
                              <textarea
                                rows={4}
                                required
                                value={contactMessage}
                                onChange={(e) =>
                                  setContactMessage(e.target.value)
                                }
                                placeholder="Mô tả nhu cầu của bé cưng hoặc mã đơn hàng bạn cần kiểm tra..."
                                className="w-full rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] p-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none resize-none"
                              />
                            </div>

                            <button
                              type="submit"
                              className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[14px] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                            >
                              <Send className="w-4 h-4" />
                              <span>Gửi yêu cầu liên hệ</span>
                            </button>
                          </form>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 6. LOGIN & REGISTER PAGES (Synced with MySQL Users)
                 * =================================================================== */}
                {(currentPage === "login" || currentPage === "register") && (
                  <motion.div
                    key={currentPage}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="w-full bg-[#f8faff] py-10 lg:py-14 px-5 flex flex-col items-center justify-center gap-6 min-h-[640px]"
                  >
                    <div className="w-full max-w-[520px] rounded-3xl bg-white border border-[#dfe6f0] shadow-[0_16px_40px_rgba(23,50,77,0.07)] p-7 sm:p-10">
                      <div className="w-full rounded-xl bg-[#f3f7ff] p-1 grid grid-cols-2 gap-1 mb-6">
                        <button
                          type="button"
                          onClick={() => navigateTo("login")}
                          className={`py-2.5 rounded-lg text-[13px] font-bold transition cursor-pointer ${
                            currentPage === "login"
                              ? "bg-white text-[#0667d0] shadow-xs"
                              : "text-[#52657a] hover:text-[#17324d]"
                          }`}
                        >
                          Đăng nhập
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateTo("register")}
                          className={`py-2.5 rounded-lg text-[13px] font-bold transition cursor-pointer ${
                            currentPage === "register"
                              ? "bg-white text-[#0667d0] shadow-xs"
                              : "text-[#52657a] hover:text-[#17324d]"
                          }`}
                        >
                          Đăng ký
                        </button>
                      </div>

                      {currentPage === "login" ? (
                        <form
                          onSubmit={handleLoginSubmit}
                          className="space-y-4"
                        >
                          <div>
                            <h1 className="text-[22px] font-extrabold text-[#17324d]">
                              Đăng nhập tài khoản
                            </h1>
                          </div>

                          {loginError && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[12.5px] font-semibold text-rose-700">
                              {loginError}
                            </div>
                          )}

                          <div className="space-y-1.5">
                            <label className="text-[12px] font-bold text-[#17324d] block">
                              Tên đăng nhập
                            </label>
                            <div className="h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus-within:border-[#0667d0] px-3.5 flex items-center gap-3">
                              <Mail className="w-4 h-4 text-[#0667d0]" />
                              <input
                                type="text"
                                value={loginEmail}
                                onChange={(e) => {
                                  setLoginEmail(e.target.value);
                                  setLoginError(null);
                                }}
                                placeholder="VD: Email hoặc số điện thoại"
                                className="flex-1 bg-transparent text-[13px] font-medium text-[#17324d] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between text-[12px]">
                              <label className="font-bold text-[#17324d]">
                                Mật khẩu
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  triggerToast(
                                    "Vui lòng liên hệ Hotline 1900 6868 để được cấp lại mật khẩu.",
                                  )
                                }
                                className="py-1 font-semibold text-[#0667d0] hover:underline cursor-pointer"
                              >
                                Quên mật khẩu?
                              </button>
                            </div>
                            <div className="h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus-within:border-[#0667d0] px-3.5 flex items-center justify-between gap-3">
                              <div className="flex items-center gap-3 flex-1">
                                <Lock className="w-4 h-4 text-[#52657a]" />
                                <input
                                  type={showPass ? "text" : "password"}
                                  value={loginPassword}
                                  onChange={(e) => {
                                    setLoginPassword(e.target.value);
                                    setLoginError(null);
                                  }}
                                  placeholder="Nhập mật khẩu"
                                  className="flex-1 bg-transparent text-[13px] font-bold text-[#17324d] focus:outline-none"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setShowPass(!showPass)}
                                className="py-1 text-[#52657a] hover:text-[#17324d] cursor-pointer"
                                aria-label="Ẩn hoặc hiện mật khẩu"
                              >
                                {showPass ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <button
                            type="submit"
                            className="w-full py-3 px-4 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <span>Đăng nhập</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </form>
                      ) : (
                        <form
                          onSubmit={handleRegisterSubmit}
                          className="space-y-4"
                        >
                          <div>
                            <h1 className="text-[22px] font-extrabold text-[#17324d]">
                              Đăng ký hội viên mới
                            </h1>
                          </div>

                          {regError && (
                            <div className="px-3.5 py-2.5 rounded-xl bg-[#fff2e9] border border-[#ffddc7] text-[12px] font-semibold text-[#9a3412]">
                              {regError}
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="space-y-1">
                              <label className="text-[12px] font-bold text-[#17324d] block">
                                Họ và tên
                              </label>
                              <input
                                type="text"
                                required
                                value={regName}
                                onChange={(e) => {
                                  setRegName(e.target.value);
                                  if (regError) setRegError(null);
                                }}
                                placeholder="VD: Nguyễn Minh Anh"
                                className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[12px] font-bold text-[#17324d] block">
                                Số điện thoại
                              </label>
                              <input
                                type="tel"
                                required
                                value={regPhone}
                                onChange={(e) => {
                                  setRegPhone(e.target.value);
                                  if (regError) setRegError(null);
                                }}
                                placeholder="VD: 0901 234 567"
                                className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[12px] font-bold text-[#17324d] block">
                              Địa chỉ Email
                            </label>
                            <input
                              type="email"
                              required
                              value={regEmail}
                              onChange={(e) => {
                                setRegEmail(e.target.value);
                                if (regError) setRegError(null);
                              }}
                              placeholder="VD: minhanh@email.com"
                              className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] px-3.5 text-[13px] font-medium text-[#17324d] focus:outline-none"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[12px] font-bold text-[#17324d] block">
                              Mật khẩu
                            </label>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#52657a] absolute left-3.5 top-1/2 -translate-y-1/2" />
                              <input
                                type={showRegPass ? "text" : "password"}
                                required
                                minLength={6}
                                value={regPassword}
                                onChange={(e) => {
                                  setRegPassword(e.target.value);
                                  if (regError) setRegError(null);
                                }}
                                placeholder="Nhập mật khẩu (tối thiểu 6 ký tự)"
                                className="w-full h-11 rounded-xl bg-[#f8faff] border border-[#dfe6f0] focus:border-[#0667d0] pl-10 pr-10 text-[13px] font-medium text-[#17324d] focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => setShowRegPass((p) => !p)}
                                aria-label={
                                  showRegPass ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                                }
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-[#52657a] hover:text-[#17324d] cursor-pointer"
                              >
                                {showRegPass ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </div>

                          <button
                            type="submit"
                            className="w-full py-3 px-4 rounded-xl bg-[#c2410c] hover:bg-[#9a3412] text-white font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <span>Đăng ký hội viên</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                        </form>
                      )}

                      <div className="relative my-5 flex items-center">
                        <div className="flex-1 border-t border-[#dfe6f0]" />
                        <span className="px-3 text-[12px] font-semibold text-[#52657a]">
                          Hoặc tiếp tục với
                        </span>
                        <div className="flex-1 border-t border-[#dfe6f0]" />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          disabled={socialLoading !== null}
                          onClick={() => void handleOAuthClick("google")}
                          className="h-11 px-4 rounded-xl border border-[#dfe6f0] bg-white hover:bg-[#f8faff] text-[#17324d] text-[13px] font-bold flex items-center justify-center gap-2.5 cursor-pointer transition-colors disabled:opacity-60"
                        >
                          {socialLoading === "google" ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#0667d0]" />
                          ) : (
                            <svg
                              aria-hidden="true"
                              className="w-4 h-4 shrink-0"
                              viewBox="0 0 24 24"
                            >
                              <path
                                fill="#4285F4"
                                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                              />
                              <path
                                fill="#34A853"
                                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                              />
                              <path
                                fill="#EA4335"
                                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                              />
                            </svg>
                          )}
                          <span>Tiếp tục với Google</span>
                        </button>

                        <button
                          type="button"
                          disabled={socialLoading !== null}
                          onClick={() => void handleOAuthClick("facebook")}
                          className="h-11 px-4 rounded-xl border border-[#dfe6f0] bg-white hover:bg-[#f8faff] text-[#17324d] text-[13px] font-bold flex items-center justify-center gap-2.5 cursor-pointer transition-colors disabled:opacity-60"
                        >
                          {socialLoading === "facebook" ? (
                            <Loader2 className="w-4 h-4 animate-spin text-[#1877F2]" />
                          ) : (
                            <svg
                              aria-hidden="true"
                              className="w-4 h-4 shrink-0"
                              viewBox="0 0 24 24"
                            >
                              <path
                                fill="#1877F2"
                                d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.412c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
                              />
                            </svg>
                          )}
                          <span>Tiếp tục với Facebook</span>
                        </button>
                      </div>
                    </div>

                    <div className="w-full max-w-[780px] grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        {
                          icon: ShoppingBag,
                          color: "text-[#0667d0]",
                          title: "Giao nhanh 2 giờ",
                          desc: "Lưu địa chỉ & theo dõi đơn tiện lợi",
                        },
                        {
                          icon: Calendar,
                          color: "text-[#c2410c]",
                          title: "Đặt lịch chăm sóc 24/7",
                          desc: "Chủ động chọn khung giờ & gói chăm sóc",
                        },
                        {
                          icon: Tag,
                          color: "text-[#0667d0]",
                          title: "Khuyến mãi hội viên",
                          desc: "Theo dõi sản phẩm giảm giá & lưu lịch sử đơn hàng",
                        },
                      ].map((feat, i) => {
                        const IconComp = feat.icon;
                        return (
                          <div
                            key={i}
                            className="p-4 rounded-2xl bg-white border border-[#dfe6f0] flex items-center gap-3"
                          >
                            <div className="w-9 h-9 rounded-xl bg-[#eff5ff] flex items-center justify-center shrink-0">
                              <IconComp className={`w-4 h-4 ${feat.color}`} />
                            </div>
                            <div>
                              <div className="text-[13px] font-bold text-[#17324d]">
                                {feat.title}
                              </div>
                              <div className="text-[12px] text-[#52657a]">
                                {feat.desc}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 7. CHECKOUT SUCCESS & FAIL PAGES
                 * =================================================================== */}
                {(currentPage === "checkout-success" ||
                  currentPage === "checkout-fail") && (
                  <motion.div
                    key={currentPage}
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 pt-10 pb-16"
                  >
                    <div className="max-w-[600px] mx-auto pt-4 space-y-7 text-center">
                      {currentPage === "checkout-success" ? (
                        <div className="space-y-3">
                          <div className="w-16 h-16 rounded-2xl bg-[#eff5ff] text-[#0667d0] mx-auto flex items-center justify-center">
                            <Check className="w-8 h-8 stroke-[2.5]" />
                          </div>
                          <h1 className="text-[28px] font-extrabold text-[#17324d]">
                            Thanh toán thành công
                          </h1>
                          <p className="text-[14px] text-[#52657a]">
                            Cảm ơn{" "}
                            {lastOrder?.customerName || userName}
                            . Đơn hàng{" "}
                            <span className="font-bold text-[#0667d0]">
                              {lastOrder?.code || "#PH8899"}
                            </span>{" "}
                            đã được lưu vào hệ thống qua{" "}
                            <span className="font-semibold text-[#17324d]">
                              {lastOrder?.paymentMethod || "VNPay"}
                            </span>
                            .
                          </p>
                          <div className="rounded-xl bg-[#eff5ff] border border-[#c8ddf8] px-4 py-3 text-left text-[13px] text-[#17324d] space-y-2">
                            <div className="flex items-start gap-2.5">
                              <Mail className="w-4 h-4 text-[#0667d0] shrink-0 mt-0.5" />
                              <div>
                                <div className="font-bold">
                                  Xác nhận đơn hàng qua Gmail
                                </div>
                                <p className="text-[12.5px] text-[#52657a] mt-0.5">
                                  Vui lòng kiểm tra hộp thư{" "}
                                  <strong className="text-[#17324d]">
                                    {lastOrder?.emailConfirmation
                                      ?.recipientEmail ||
                                      lastOrder?.customerEmail ||
                                      userEmail}
                                  </strong>{" "}
                                  và bấm nút{" "}
                                  <strong className="text-[#0667d0]">
                                    &ldquo;Xác nhận đặt hàng&rdquo;
                                  </strong>{" "}
                                  để chuyển trạng thái đơn về{" "}
                                  <strong>Đã xác nhận</strong> trên hệ thống
                                  Quản trị.
                                </p>
                              </div>
                            </div>
                            {lastOrder?.emailConfirmation?.devConfirmUrl && (
                              <div className="pt-1 flex justify-end">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const devUrl =
                                      lastOrder.emailConfirmation
                                        ?.devConfirmUrl || "";
                                    try {
                                      const u = new URL(
                                        devUrl,
                                        window.location.origin,
                                      );
                                      const oc =
                                        u.searchParams.get("orderCode") ||
                                        lastOrder.code.replace(/^#/, "");
                                      const tk =
                                        u.searchParams.get("token") || "";
                                      if (oc && tk) {
                                        confirmAttemptedKeyRef.current = null;
                                        setConfirmOrderQuery({
                                          orderCode: oc,
                                          token: tk,
                                          confirmed: "",
                                          status: "",
                                          error: "",
                                        });
                                        historySyncModeRef.current = "push";
                                        setCurrentPage("confirm-order");
                                        window.history.pushState(
                                          null,
                                          "",
                                          `/xac-nhan-don-hang?orderCode=${encodeURIComponent(oc)}&token=${encodeURIComponent(tk)}`,
                                        );
                                        return;
                                      }
                                    } catch {
                                      // fallback below
                                    }
                                    if (devUrl) {
                                      window.open(
                                        devUrl,
                                        "_blank",
                                        "noopener,noreferrer",
                                      );
                                    }
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-[#0667d0] hover:bg-[#0558b5] text-white text-[12px] font-bold cursor-pointer transition-colors"
                                >
                                  Mở liên kết xác nhận (Dev)
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="w-16 h-16 rounded-2xl bg-[#fff2e9] text-[#c2410c] mx-auto flex items-center justify-center">
                            <AlertTriangle className="w-8 h-8 stroke-[2.2]" />
                          </div>
                          <h1 className="text-[28px] font-extrabold text-[#c2410c]">
                            Thanh toán không thành công
                          </h1>
                          <p className="text-[14px] text-[#52657a]">
                            Lý do:{" "}
                            <span className="font-bold text-[#c2410c]">
                              {lastOrder?.failReason ||
                                "Hết thời gian thanh toán"}
                            </span>
                            . Phiên giao dịch đã hết hạn, sản phẩm vẫn được giữ
                            trong giỏ hàng để bạn thanh toán lại.
                          </p>
                        </div>
                      )}

                      <div className="rounded-2xl border border-[#dfe6f0] overflow-hidden text-left bg-white">
                        <div className="px-6 py-4 bg-[#f8faff] flex flex-wrap items-center justify-between gap-2 text-[13px] tabular-nums">
                          <span className="font-bold text-[#0667d0]">
                            Mã đơn hàng: {lastOrder?.code || "#PH8899"}
                          </span>
                          <span className="text-[#52657a]">
                            Ngày: {lastOrder?.date || "17/11/2026"}
                          </span>
                        </div>

                        {(lastOrder?.customerPhone ||
                          lastOrder?.shippingAddress ||
                          lastOrder?.paymentMethod) && (
                          <div className="px-6 py-3.5 border-b border-[#dfe6f0] bg-[#fcfdff] grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] text-[#52657a]">
                            <div>
                              <span className="font-semibold text-[#17324d]">
                                Người nhận:{" "}
                              </span>
                              {lastOrder.customerName || userName}
                              {lastOrder.customerPhone
                                ? ` · ${lastOrder.customerPhone}`
                                : ""}
                            </div>
                            <div>
                              <span className="font-semibold text-[#17324d]">
                                Thanh toán:{" "}
                              </span>
                              {lastOrder.paymentMethod || "VNPay"}
                            </div>
                            {lastOrder.shippingAddress && (
                              <div className="sm:col-span-2">
                                <span className="font-semibold text-[#17324d]">
                                  {lastOrder.deliveryMethod === "pickup"
                                    ? "Điểm nhận hàng: "
                                    : "Địa chỉ giao hàng: "}
                                </span>
                                {lastOrder.shippingAddress}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="p-6 divide-y divide-[#dfe6f0]">
                          {(lastOrder?.items.length
                            ? lastOrder.items
                            : [
                                {
                                  id: "fallback-1",
                                  productId: CATALOG_PRODUCTS[0].id,
                                  name: CATALOG_PRODUCTS[0].name,
                                  desc: CATALOG_PRODUCTS[0].packSize,
                                  price: CATALOG_PRODUCTS[0].priceNum,
                                  priceStr: CATALOG_PRODUCTS[0].price,
                                  quantity: 1,
                                  image: CATALOG_PRODUCTS[0].image,
                                  category: "Thức ăn dinh dưỡng",
                                },
                              ]
                          ).map((ordItem) => (
                            <div
                              key={ordItem.id}
                              className="flex items-center gap-4 py-3 first:pt-0 last:pb-0"
                            >
                              <img
                                src={ordItem.image}
                                alt={ordItem.name}
                                onError={(e) => handleProductImageError(e)}
                                className="w-12 h-12 rounded-xl object-cover bg-[#f3f7ff] shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <div className="text-[13px] font-bold text-[#17324d] truncate">
                                  {ordItem.quantity}x {ordItem.name}
                                </div>
                                <div className="text-[12px] text-[#52657a]">
                                  {ordItem.desc}
                                </div>
                              </div>
                              <div className="text-[13px] font-bold text-[#17324d] tabular-nums">
                                {(
                                  ordItem.price * ordItem.quantity
                                ).toLocaleString("vi-VN")}
                                ₫
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="px-6 py-4 border-t border-[#dfe6f0] flex items-center justify-between tabular-nums">
                          <span className="text-[15px] font-bold text-[#17324d]">
                            Tổng thanh toán:{" "}
                            {(
                              lastOrder?.total ?? CATALOG_PRODUCTS[0].priceNum
                            ).toLocaleString("vi-VN")}
                            ₫
                          </span>
                          <span
                            className={`text-[12px] font-bold ${
                              currentPage === "checkout-success"
                                ? "text-[#0667d0]"
                                : "text-[#c2410c]"
                            }`}
                          >
                            {currentPage === "checkout-success"
                              ? "Đã xác nhận"
                              : "Hết thời gian thanh toán"}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <button
                          onClick={() => handleSelectCategory("all")}
                          className="py-3 px-5 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <span>Tiếp tục mua sắm</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                        {currentPage === "checkout-fail" &&
                        lastOrder?.persistedInDb &&
                        (lastOrder.paymentMethodCode === "vnpay" ||
                          lastOrder.paymentMethodCode === "momo") ? (
                          <button
                            type="button"
                            onClick={() =>
                              handleOpenOrderQr(
                                lastOrder.code,
                                lastOrder.paymentMethodCode as "vnpay" | "momo",
                                lastOrder.customerPhone || "",
                                lastOrder.customerName || userName,
                              )
                            }
                            className="py-3 px-5 rounded-xl border border-[#0667d0] bg-[#eff5ff] hover:bg-[#dbeafe] text-[#0667d0] font-bold text-[14px] flex items-center justify-center gap-2 cursor-pointer transition-colors"
                          >
                            <QrCode className="w-4 h-4" />
                            <span>Mở lại mã QR thanh toán</span>
                          </button>
                        ) : currentPage === "checkout-success" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAccountTab("orders");
                              navigateTo("account");
                            }}
                            className="py-3 px-5 rounded-xl border border-[#dfe6f0] hover:border-[#0667d0] text-[#17324d] hover:text-[#0667d0] font-bold text-[14px] cursor-pointer transition-colors"
                          >
                            Theo dõi đơn hàng
                          </button>
                        ) : (
                          <button
                            onClick={() => navigateTo("cart")}
                            className="py-3 px-5 rounded-xl border border-[#dfe6f0] hover:border-[#0667d0] text-[#17324d] font-bold text-[14px] cursor-pointer transition-colors"
                          >
                            Thử thanh toán lại
                          </button>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* ===================================================================
                 * 8. EMAIL ORDER CONFIRMATION PAGE (/xac-nhan-don-hang)
                 * =================================================================== */}
                {currentPage === "confirm-order" && (
                  <motion.div
                    key="confirm-order"
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                    className="max-w-[1320px] mx-auto px-5 pt-10 pb-16"
                  >
                    <div className="max-w-[540px] mx-auto rounded-3xl bg-white border border-[#dfe6f0] shadow-[0_16px_40px_rgba(23,50,77,0.07)] p-7 sm:p-10 text-center space-y-5">
                      {confirmOrderState.status === "loading" ||
                      confirmOrderState.status === "idle" ? (
                        <>
                          <div className="w-16 h-16 rounded-2xl bg-[#eff5ff] text-[#0667d0] mx-auto flex items-center justify-center">
                            <Loader2 className="w-8 h-8 animate-spin" />
                          </div>
                          <h1 className="text-[24px] font-extrabold text-[#17324d]">
                            Đang xác nhận đơn hàng...
                          </h1>
                          <p className="text-[14px] text-[#52657a]">
                            Vui lòng đợi trong giây lát để hệ thống ghi nhận xác
                            nhận cho đơn{" "}
                            <strong className="text-[#0667d0]">
                              #{confirmOrderState.orderCode || "..."}
                            </strong>
                            .
                          </p>
                        </>
                      ) : confirmOrderState.status === "success" ? (
                        <>
                          <div className="w-16 h-16 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 mx-auto flex items-center justify-center">
                            <CheckCircle2 className="w-8 h-8" />
                          </div>
                          <div className="space-y-2">
                            <h1 className="text-[24px] sm:text-[26px] font-extrabold text-[#17324d]">
                              Xác nhận đặt hàng thành công
                            </h1>
                            <p className="text-[14px] font-semibold text-[#0667d0]">
                              Thông tin đã được truyền về trang Quản trị
                            </p>
                          </div>

                          <div className="rounded-2xl bg-[#f8faff] border border-[#dfe6f0] p-4 text-left space-y-2 text-[13px]">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#52657a]">Mã đơn hàng</span>
                              <strong className="text-[#17324d] tabular-nums">
                                #{confirmOrderState.orderCode}
                              </strong>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#52657a]">Trạng thái</span>
                              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#eff5ff] text-[#0667d0] border border-[#b9d7ff]">
                                Đã xác nhận
                              </span>
                            </div>
                            {confirmOrderState.order?.customerConfirmedAt && (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#52657a]">
                                  Thời gian xác nhận
                                </span>
                                <span className="font-semibold text-[#17324d] tabular-nums">
                                  {confirmOrderState.order.customerConfirmedAt}
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setAccountTab("orders");
                                navigateTo("account");
                              }}
                              className="py-3 px-4 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[13.5px] cursor-pointer transition-colors"
                            >
                              Xem đơn hàng của tôi
                            </button>
                            <button
                              type="button"
                              onClick={() => navigateTo("home")}
                              className="py-3 px-4 rounded-xl border border-[#dfe6f0] hover:border-[#0667d0] text-[#17324d] font-bold text-[13.5px] cursor-pointer transition-colors"
                            >
                              Về trang chủ
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="w-16 h-16 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 mx-auto flex items-center justify-center">
                            <AlertTriangle className="w-8 h-8" />
                          </div>
                          <h1 className="text-[24px] font-extrabold text-[#17324d]">
                            Không thể xác nhận đơn hàng
                          </h1>
                          <p className="text-[14px] text-[#52657a]">
                            {confirmOrderState.message}
                          </p>
                          <div className="pt-2">
                            <button
                              type="button"
                              onClick={() => navigateTo("home")}
                              className="py-3 px-6 rounded-xl bg-[#0667d0] hover:bg-[#0558b5] text-white font-bold text-[13.5px] cursor-pointer transition-colors"
                            >
                              Về trang chủ
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </main>

            {/* Footer */}
            {isCompactLayout ? (
              <CompactFooter onNavigate={navigateTo} />
            ) : (
              <PetHubFooter
                onNavigate={navigateTo}
                onSelectCategory={handleSelectCategory}
                isLoggedIn={isLoggedIn}
                onQuickToast={triggerToast}
                onRequestNewsletterRegister={(mail) => {
                  if (mail && !regEmail.trim()) {
                    setRegEmail(mail);
                  }
                  requireLoginFor(
                    currentPage,
                    "Đăng nhập hoặc đăng ký để hoàn tất nhận bản tin PetsFriend.",
                    { action: "newsletter", email: mail },
                  );
                }}
              />
            )}
          </>
        )}

        {/* Confirmation Dialog */}
        <ConfirmDialog
          dialog={confirmDialog}
          onClose={() => setConfirmDialog(null)}
        />

        {/* Payment QR Modal (VNPay / MoMo) */}
        <PaymentQrModal
          session={activeQrSession}
          customerPhone={qrSessionMeta.phone}
          customerName={qrSessionMeta.name}
          theme={theme}
          onPaid={(updatedOrder) => {
            const paidCode = activeQrSession?.orderCode;
            setActiveQrSession(null);
            if (paidCode) {
              const patchOrder = (o: LookupOrderEntry): LookupOrderEntry =>
                o.id === paidCode
                  ? updatedOrder || {
                      ...o,
                      paymentStatus: "paid",
                      paymentStatusLabel: "Đã thanh toán",
                    }
                  : o;
              setLookupEntries((prev) => prev.map(patchOrder));
              setOrders((prev) =>
                prev.map((o) =>
                  o.id === paidCode
                    ? updatedOrder || {
                        ...o,
                        paymentStatus: "paid",
                        paymentStatusLabel: "Đã thanh toán",
                      }
                    : o,
                ),
              );
            }
            setLastOrder((prev) =>
              prev ? { ...prev, failReason: undefined } : prev,
            );
            clearLocalAndServerCart();
            triggerToast("Đã xác nhận thanh toán QR thành công!");
            navigateTo("checkout-success");
          }}
          onFailed={(reason, updatedOrder) => {
            const failedCode = activeQrSession?.orderCode;
            setActiveQrSession(null);
            if (failedCode) {
              setLookupEntries((prev) =>
                prev.map((o) =>
                  o.id === failedCode
                    ? updatedOrder || {
                        ...o,
                        paymentStatus: "failed",
                        paymentStatusLabel: "Thanh toán thất bại",
                      }
                    : o,
                ),
              );
              setOrders((prev) =>
                prev.map((o) =>
                  o.id === failedCode
                    ? updatedOrder || {
                        ...o,
                        paymentStatus: "failed",
                        paymentStatusLabel: "Thanh toán thất bại",
                      }
                    : o,
                ),
              );
            }
            setLastOrder((prev) =>
              prev ? { ...prev, failReason: reason } : prev,
            );
            cartItemsRef.current = [];
            setCartItems([]);
            navigateTo("checkout-fail");
          }}
          onClose={() => {
            setActiveQrSession(null);
            cartItemsRef.current = [];
            setCartItems([]);
            setLastOrder((prev) =>
              prev
                ? {
                    ...prev,
                    failReason: "Đơn hàng đã tạo (Chờ thanh toán QR)",
                  }
                : prev,
            );
            triggerToast(
              "Đơn hàng đã được lưu ở trạng thái Chờ thanh toán. Bạn có thể mở lại mã QR bất cứ lúc nào.",
            );
            navigateTo("checkout-fail");
          }}
          onNotify={triggerToast}
        />

        {/* Floating Contact Stack */}
        {currentPage !== "admin" && (
          <FloatingContact
            onQuickToast={triggerToast}
            zaloUrl={storeSettings.zaloUrl}
            facebookUrl={storeSettings.facebookUrl}
          />
        )}

        {/* Toast Notification */}
        <AnimatePresence>
          {toastMsg && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ type: "spring", bounce: 0, duration: 0.28 }}
              className="fixed left-5 bottom-6 z-50 max-w-[360px] px-4 py-3 rounded-xl bg-[#17324d] text-white text-xs font-semibold shadow-[0_12px_30px_rgba(23,50,77,0.28)] flex items-center gap-2.5 border border-white/10"
            >
              <Sparkles
                className="w-4 h-4 text-[#ffb547] shrink-0"
                aria-hidden="true"
              />
              <span>{toastMsg}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

export default App;
