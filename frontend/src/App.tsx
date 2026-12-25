import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { CartProvider } from "./features/cart/CartContext";
import { StorefrontPage } from "./pages/StorefrontPage";

const CheckoutPage = lazy(() =>
  import("./pages/CheckoutPage").then((m) => ({ default: m.CheckoutPage })),
);
const OrderStatusPage = lazy(() =>
  import("./pages/OrderStatusPage").then((m) => ({ default: m.OrderStatusPage })),
);
const AdminLoginPage = lazy(() =>
  import("./pages/admin/AdminLoginPage").then((m) => ({ default: m.AdminLoginPage })),
);
const AdminLayout = lazy(() =>
  import("./components/admin/AdminLayout").then((m) => ({ default: m.AdminLayout })),
);
const AdminOverviewPage = lazy(() =>
  import("./pages/admin/AdminOverviewPage").then((m) => ({ default: m.AdminOverviewPage })),
);
const AdminProductsPage = lazy(() =>
  import("./pages/admin/AdminProductsPage").then((m) => ({ default: m.AdminProductsPage })),
);
const AdminBatchesPage = lazy(() =>
  import("./pages/admin/AdminBatchesPage").then((m) => ({ default: m.AdminBatchesPage })),
);
const AdminOrdersPage = lazy(() =>
  import("./pages/admin/AdminOrdersPage").then((m) => ({ default: m.AdminOrdersPage })),
);
const AdminRecapPage = lazy(() =>
  import("./pages/admin/AdminRecapPage").then((m) => ({ default: m.AdminRecapPage })),
);
const AdminReportsPage = lazy(() =>
  import("./pages/admin/AdminReportsPage").then((m) => ({ default: m.AdminReportsPage })),
);

function RouteLoadingFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)] px-4 text-[14px] text-[var(--color-ink-secondary)]">
      Memuat halaman...
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <CartProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/" element={<StorefrontPage />} />
              <Route path="/checkout" element={<CheckoutPage />} />
              <Route path="/pesanan/:token" element={<OrderStatusPage />} />
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminOverviewPage />} />
                <Route path="produk" element={<AdminProductsPage />} />
                <Route path="batch" element={<AdminBatchesPage />} />
                <Route path="pesanan" element={<AdminOrdersPage />} />
                <Route path="rekap" element={<AdminRecapPage />} />
                <Route path="laporan" element={<AdminReportsPage />} />
              </Route>
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </CartProvider>
    </MotionConfig>
  );
}

export default App;
