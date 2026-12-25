export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export interface StoreLocationPublic {
  id: number;
  slug: string;
  name: string;
  timezone: string;
  timezone_label: string;
  pickup_address: string;
  shipping_flat_fee: number;
}

export interface ProductVariantPublic {
  id: number;
  name: string;
  price: number;
}

export interface ProductPreviewPublic {
  id: number;
  slug: string;
  name: string;
  description: string;
  image_url: string | null;
  allows_custom_request: boolean;
  variants: ProductVariantPublic[];
}

export interface StorePublicResponse {
  store_name: string;
  default_timezone: string;
  default_timezone_label: string;
  server_time_utc: string;
  locations: StoreLocationPublic[];
  products: ProductPreviewPublic[];
}

export interface AdminUserResponse {
  id: number;
  email: string;
  created_at: string;
}

export interface AdminOverviewResponse {
  store_name: string;
  default_timezone: string;
  default_timezone_label: string;
  server_time_utc: string;
  locations: StoreLocationPublic[];
  total_products: number;
  total_variants: number;
  open_batches: number;
  pending_orders: number;
}

export interface AdminProductVariant {
  id: number;
  product_id: number;
  name: string;
  price: number;
  sort_order: number;
  is_active: boolean;
}

export interface AdminProduct {
  id: number;
  name: string;
  slug: string;
  description: string;
  image_url: string | null;
  allows_custom_request: boolean;
  is_active: boolean;
  sort_order: number;
  variants: AdminProductVariant[];
  created_at: string;
  updated_at: string;
}

export interface AdminProductCreatePayload {
  name: string;
  slug?: string | null;
  description: string;
  image_url?: string | null;
  allows_custom_request: boolean;
  is_active: boolean;
  sort_order?: number;
  variants?: Array<{
    name: string;
    price: number;
    sort_order?: number;
    is_active?: boolean;
  }>;
}

export interface AdminProductUpdatePayload {
  name?: string;
  slug?: string;
  description?: string;
  image_url?: string | null;
  allows_custom_request?: boolean;
  is_active?: boolean;
  sort_order?: number;
}

export interface AdminVariantCreatePayload {
  name: string;
  price: number;
  sort_order?: number;
  is_active?: boolean;
}

export interface AdminVariantUpdatePayload {
  name?: string;
  price?: number;
  sort_order?: number;
  is_active?: boolean;
}

export interface AdminBatchQuota {
  id: number;
  batch_id: number;
  variant_id: number;
  product_id: number;
  product_name: string;
  allows_custom_request: boolean;
  variant_name: string;
  price: number;
  quota: number;
  reserved: number;
  remaining: number;
}

export interface AdminBatch {
  id: number;
  location_id: number;
  location_slug: string;
  location_name: string;
  location_timezone: string;
  location_timezone_label: string;
  fulfill_date: string;
  order_deadline: string;
  order_deadline_store_display: string;
  is_open: boolean;
  is_past_deadline: boolean;
  notes: string;
  total_quota: number;
  total_reserved: number;
  total_remaining: number;
  quotas: AdminBatchQuota[];
  created_at: string;
  updated_at: string;
}

export interface AdminBatchCreatePayload {
  location_id: number;
  fulfill_date: string;
  order_deadline: string;
  is_open: boolean;
  notes: string;
  quotas: Array<{ variant_id: number; quota: number }>;
}

export interface AdminBatchUpdatePayload {
  fulfill_date?: string;
  order_deadline?: string;
  is_open?: boolean;
  notes?: string;
}

export interface StoreLocationUpdatePayload {
  pickup_address?: string;
  shipping_flat_fee?: number;
  is_active?: boolean;
}

export interface CatalogVariant {
  variant_id: number;
  name: string;
  price: number;
  quota: number;
  reserved: number;
  remaining: number;
}

export interface CatalogProduct {
  product_id: number;
  slug: string;
  name: string;
  description: string;
  image_url: string | null;
  allows_custom_request: boolean;
  variants: CatalogVariant[];
}

export interface CatalogBatch {
  id: number;
  location_id: number;
  location_slug: string;
  location_name: string;
  location_timezone: string;
  location_timezone_label: string;
  fulfill_date: string;
  order_deadline: string;
  order_deadline_store_display: string;
  notes: string;
  time_slots: string[];
  products: CatalogProduct[];
}

export interface CatalogResponse {
  store_name: string;
  server_time_utc: string;
  locations: StoreLocationPublic[];
  selected_location: StoreLocationPublic;
  batches: CatalogBatch[];
}

export interface OrderCreatePayload {
  batch_id: number;
  customer_name: string;
  phone: string;
  method: "AMBIL" | "ANTAR";
  time_slot: string;
  address?: string | null;
  customer_timezone?: string | null;
  items: Array<{
    variant_id: number;
    qty: number;
    custom_request?: string | null;
  }>;
}

export interface OrderItemPublic {
  id: number;
  variant_id: number;
  product_name: string;
  variant_name: string;
  qty: number;
  unit_price: number;
  subtotal: number;
  custom_request: string | null;
}

export interface OrderPublicResponse {
  code: string;
  access_token: string;
  status: string;
  location_slug: string;
  location_name: string;
  location_timezone: string;
  location_timezone_label: string;
  pickup_address: string;
  fulfill_date: string;
  order_deadline: string;
  customer_name: string;
  phone: string;
  method: "AMBIL" | "ANTAR";
  time_slot: string;
  address: string | null;
  subtotal: number;
  shipping_fee: number;
  total: number;
  expires_at: string;
  expires_at_display: string;
  customer_timezone: string;
  needs_admin_review: boolean;
  approval_status: "PENDING" | "APPROVED" | "REJECTED" | string;
  rejection_reason: string | null;
  payment_status: string | null;
  payment_url: string | null;
  payment_mode: string;
  paid_at: string | null;
  items: OrderItemPublic[];
  created_at: string;
}

export interface NotificationLog {
  id: number;
  type: string;
  status: string;
  phone: string;
  message: string;
  sent_at: string | null;
  created_at: string;
}

export interface AdminOrder {
  id: number;
  code: string;
  access_token: string;
  batch_id: number;
  location_id: number;
  location_slug: string;
  location_name: string;
  location_timezone: string;
  location_timezone_label: string;
  fulfill_date: string;
  customer_name: string;
  phone: string;
  method: "AMBIL" | "ANTAR";
  time_slot: string;
  address: string | null;
  subtotal: number;
  shipping_fee: number;
  total: number;
  status: string;
  expires_at: string;
  customer_timezone: string;
  quota_restored: boolean;
  needs_admin_review: boolean;
  approval_status: "PENDING" | "APPROVED" | "REJECTED" | string;
  rejection_reason: string | null;
  payment_status: string | null;
  paid_at: string | null;
  items: OrderItemPublic[];
  notifications: NotificationLog[];
  allowed_next_statuses: string[];
  created_at: string;
  updated_at: string;
}

export interface AdminOrderStatusUpdateResponse {
  order: AdminOrder;
  requires_manual_refund: boolean;
  quota_restored_now: boolean;
}

export interface RecapVariantRow {
  variant_id: number;
  product_name: string;
  variant_name: string;
  allows_custom_request: boolean;
  total_qty: number;
  by_slot: Record<string, number>;
}

export interface RecapCustomRequestRow {
  order_code: string;
  customer_name: string;
  location_name: string;
  time_slot: string;
  product_name: string;
  variant_name: string;
  qty: number;
  custom_request: string;
}

export interface RecapSlotSummary {
  time_slot: string;
  order_count: number;
  total_qty: number;
}

export interface ProductionRecapResponse {
  fulfill_date: string;
  location_id: number | null;
  location_name: string;
  available_dates: string[];
  total_paid_orders: number;
  total_qty: number;
  pickup_orders: number;
  delivery_orders: number;
  by_variant: RecapVariantRow[];
  by_slot: RecapSlotSummary[];
  custom_requests: RecapCustomRequestRow[];
}

export interface SalesDailyPoint {
  date: string;
  orders_count: number;
  total_qty: number;
  revenue: number;
}

export interface TopVariantRow {
  variant_id: number;
  product_name: string;
  variant_name: string;
  total_qty: number;
  revenue: number;
}

export interface RegionSalesRow {
  location_id: number;
  location_name: string;
  timezone_label: string;
  orders_count: number;
  total_qty: number;
  revenue: number;
}

export interface SalesReportResponse {
  start_date: string;
  end_date: string;
  location_id: number | null;
  location_name: string;
  total_orders: number;
  total_qty: number;
  product_revenue: number;
  shipping_revenue: number;
  gross_revenue: number;
  daily_trend: SalesDailyPoint[];
  top_variants: TopVariantRow[];
  by_region: RegionSalesRow[];
}

const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, "") ?? "";

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    let detail = "Terjadi kesalahan saat menghubungi server";
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string" && data.detail.trim().length > 0) {
        detail = data.detail;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        const first = data.detail[0] as { msg?: unknown };
        if (typeof first.msg === "string") {
          detail = first.msg;
        }
      }
    } catch {
      // Gunakan pesan default jika respons bukan JSON
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

export const api = {
  getStore: (): Promise<StorePublicResponse> => apiRequest<StorePublicResponse>("/api/store"),

  getCatalog: (locationSlug?: string): Promise<CatalogResponse> => {
    const query = locationSlug ? `?location=${encodeURIComponent(locationSlug)}` : "";
    return apiRequest<CatalogResponse>(`/api/catalog${query}`);
  },

  createOrder: (payload: OrderCreatePayload): Promise<OrderPublicResponse> =>
    apiRequest<OrderPublicResponse>("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  getOrderByToken: (accessToken: string): Promise<OrderPublicResponse> =>
    apiRequest<OrderPublicResponse>(`/api/orders/${encodeURIComponent(accessToken)}`),

  initiateOrderPayment: (accessToken: string): Promise<OrderPublicResponse> =>
    apiRequest<OrderPublicResponse>(`/api/orders/${encodeURIComponent(accessToken)}/pay`, {
      method: "POST",
    }),

  adminLogin: (email: string, password: string): Promise<AdminUserResponse> =>
    apiRequest<AdminUserResponse>("/api/admin/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),

  adminLogout: (): Promise<{ message: string }> =>
    apiRequest<{ message: string }>("/api/admin/auth/logout", {
      method: "POST",
    }),

  adminMe: (): Promise<AdminUserResponse> => apiRequest<AdminUserResponse>("/api/admin/auth/me"),

  adminOverview: (): Promise<AdminOverviewResponse> =>
    apiRequest<AdminOverviewResponse>("/api/admin/overview"),

  // Produk & varian (Tahap 2)
  adminListProducts: (): Promise<AdminProduct[]> =>
    apiRequest<AdminProduct[]>("/api/admin/products"),

  adminCreateProduct: (payload: AdminProductCreatePayload): Promise<AdminProduct> =>
    apiRequest<AdminProduct>("/api/admin/products", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  adminUpdateProduct: (
    productId: number,
    payload: AdminProductUpdatePayload,
  ): Promise<AdminProduct> =>
    apiRequest<AdminProduct>(`/api/admin/products/${productId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  adminDeleteProduct: (productId: number): Promise<{ message: string }> =>
    apiRequest<{ message: string }>(`/api/admin/products/${productId}`, {
      method: "DELETE",
    }),

  adminCreateVariant: (
    productId: number,
    payload: AdminVariantCreatePayload,
  ): Promise<AdminProductVariant> =>
    apiRequest<AdminProductVariant>(`/api/admin/products/${productId}/variants`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  adminUpdateVariant: (
    variantId: number,
    payload: AdminVariantUpdatePayload,
  ): Promise<AdminProductVariant> =>
    apiRequest<AdminProductVariant>(`/api/admin/variants/${variantId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  adminDeleteVariant: (variantId: number): Promise<{ message: string }> =>
    apiRequest<{ message: string }>(`/api/admin/variants/${variantId}`, {
      method: "DELETE",
    }),

  // Wilayah, batch, dan kuota (Tahap 2)
  adminListLocations: (): Promise<StoreLocationPublic[]> =>
    apiRequest<StoreLocationPublic[]>("/api/admin/locations"),

  adminUpdateLocation: (
    locationId: number,
    payload: StoreLocationUpdatePayload,
  ): Promise<StoreLocationPublic> =>
    apiRequest<StoreLocationPublic>(`/api/admin/locations/${locationId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  adminListBatches: (locationId?: number): Promise<AdminBatch[]> => {
    const query = locationId ? `?location_id=${locationId}` : "";
    return apiRequest<AdminBatch[]>(`/api/admin/batches${query}`);
  },

  adminCreateBatch: (payload: AdminBatchCreatePayload): Promise<AdminBatch> =>
    apiRequest<AdminBatch>("/api/admin/batches", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  adminUpdateBatch: (batchId: number, payload: AdminBatchUpdatePayload): Promise<AdminBatch> =>
    apiRequest<AdminBatch>(`/api/admin/batches/${batchId}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    }),

  adminUpsertBatchQuotas: (
    batchId: number,
    quotas: Array<{ variant_id: number; quota: number }>,
  ): Promise<AdminBatch> =>
    apiRequest<AdminBatch>(`/api/admin/batches/${batchId}/quotas`, {
      method: "PUT",
      body: JSON.stringify({ quotas }),
    }),

  adminDeleteBatch: (batchId: number): Promise<{ message: string }> =>
    apiRequest<{ message: string }>(`/api/admin/batches/${batchId}`, {
      method: "DELETE",
    }),

  // Pesanan & notifikasi admin (Tahap 5)
  adminListOrders: (params?: {
    locationId?: number;
    status?: string;
    approvalStatus?: string;
    needsReview?: boolean;
    search?: string;
  }): Promise<AdminOrder[]> => {
    const query = new URLSearchParams();
    if (params?.locationId) query.set("location_id", String(params.locationId));
    if (params?.status) query.set("status", params.status);
    if (params?.approvalStatus) query.set("approval_status", params.approvalStatus);
    if (params?.needsReview) query.set("needs_review", "true");
    if (params?.search?.trim()) query.set("search", params.search.trim());
    const qs = query.toString();
    return apiRequest<AdminOrder[]>(`/api/admin/orders${qs ? `?${qs}` : ""}`);
  },

  adminDecideOrder: (
    orderId: number,
    decision: "ACCEPT" | "REJECT",
    reason?: string,
  ): Promise<AdminOrderStatusUpdateResponse> =>
    apiRequest<AdminOrderStatusUpdateResponse>(`/api/admin/orders/${orderId}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, reason: reason?.trim() || null }),
    }),

  adminUpdateOrderStatus: (
    orderId: number,
    status: "DIBAYAR" | "DIPROSES" | "SIAP" | "SELESAI" | "DIBATALKAN",
  ): Promise<AdminOrderStatusUpdateResponse> =>
    apiRequest<AdminOrderStatusUpdateResponse>(`/api/admin/orders/${orderId}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    }),

  adminResolveOrderReview: (orderId: number): Promise<AdminOrder> =>
    apiRequest<AdminOrder>(`/api/admin/orders/${orderId}/resolve-review`, {
      method: "POST",
    }),

  adminResendOrderNotification: (orderId: number): Promise<AdminOrder> =>
    apiRequest<AdminOrder>(`/api/admin/orders/${orderId}/notify`, {
      method: "POST",
    }),

  // Rekap produksi & laporan penjualan (Tahap 6)
  adminGetProductionRecap: (params?: {
    fulfillDate?: string;
    locationId?: number;
  }): Promise<ProductionRecapResponse> => {
    const query = new URLSearchParams();
    if (params?.fulfillDate) query.set("fulfill_date", params.fulfillDate);
    if (params?.locationId) query.set("location_id", String(params.locationId));
    const qs = query.toString();
    return apiRequest<ProductionRecapResponse>(`/api/admin/recap${qs ? `?${qs}` : ""}`);
  },

  adminGetSalesReport: (params?: {
    startDate?: string;
    endDate?: string;
    locationId?: number;
  }): Promise<SalesReportResponse> => {
    const query = new URLSearchParams();
    if (params?.startDate) query.set("start_date", params.startDate);
    if (params?.endDate) query.set("end_date", params.endDate);
    if (params?.locationId) query.set("location_id", String(params.locationId));
    const qs = query.toString();
    return apiRequest<SalesReportResponse>(`/api/admin/reports/sales${qs ? `?${qs}` : ""}`);
  },
};
