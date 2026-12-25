import { useEffect, useState, type FormEvent } from "react";
import { Pencil, Plus, SlidersHorizontal, Trash2 } from "lucide-react";
import { ModalDialog } from "../../components/ModalDialog";
import {
  ApiError,
  api,
  type AdminProduct,
  type AdminProductVariant,
} from "../../lib/api";
import { formatRupiah } from "../../lib/format";

const DEFAULT_GOGOS_VARIANTS = [
  { name: "Kecil", price: 14000, sort_order: 1, is_active: true },
  { name: "Besar", price: 16500, sort_order: 2, is_active: true },
  { name: "Jumbo", price: 22000, sort_order: 3, is_active: true },
];

interface ProductFormState {
  id: number | null;
  name: string;
  description: string;
  image_url: string;
  allows_custom_request: boolean;
  is_active: boolean;
  includeDefaultVariants: boolean;
}

interface VariantFormState {
  productId: number;
  productName: string;
  variantId: number | null;
  name: string;
  price: string;
  sortOrder: string;
  is_active: boolean;
}

const EMPTY_PRODUCT_FORM: ProductFormState = {
  id: null,
  name: "",
  description: "",
  image_url: "",
  allows_custom_request: false,
  is_active: true,
  includeDefaultVariants: true,
};

export function AdminProductsPage() {
  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [productModalOpen, setProductModalOpen] = useState<boolean>(false);
  const [productForm, setProductForm] = useState<ProductFormState>(EMPTY_PRODUCT_FORM);
  const [productSubmitting, setProductSubmitting] = useState<boolean>(false);
  const [productFormError, setProductFormError] = useState<string | null>(null);

  const [variantForm, setVariantForm] = useState<VariantFormState | null>(null);
  const [variantSubmitting, setVariantSubmitting] = useState<boolean>(false);
  const [variantFormError, setVariantFormError] = useState<string | null>(null);

  async function loadProducts() {
    setPageError(null);
    try {
      const data = await api.adminListProducts();
      setProducts(data);
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal memuat daftar produk");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadProducts();
  }, []);

  function openCreateProduct() {
    setProductFormError(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductModalOpen(true);
  }

  function openEditProduct(product: AdminProduct) {
    setProductFormError(null);
    setProductForm({
      id: product.id,
      name: product.name,
      description: product.description,
      image_url: product.image_url ?? "",
      allows_custom_request: product.allows_custom_request,
      is_active: product.is_active,
      includeDefaultVariants: false,
    });
    setProductModalOpen(true);
  }

  async function handleSaveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProductFormError(null);
    const trimmedName = productForm.name.trim();
    if (!trimmedName) {
      setProductFormError("Nama produk wajib diisi");
      return;
    }

    setProductSubmitting(true);
    try {
      if (productForm.id === null) {
        await api.adminCreateProduct({
          name: trimmedName,
          description: productForm.description.trim(),
          image_url: productForm.image_url.trim() || null,
          allows_custom_request: productForm.allows_custom_request,
          is_active: productForm.is_active,
          sort_order: products.length + 1,
          variants: productForm.includeDefaultVariants ? DEFAULT_GOGOS_VARIANTS : [],
        });
        setNotice(`Produk "${trimmedName}" ditambahkan`);
      } else {
        await api.adminUpdateProduct(productForm.id, {
          name: trimmedName,
          description: productForm.description.trim(),
          image_url: productForm.image_url.trim() || null,
          allows_custom_request: productForm.allows_custom_request,
          is_active: productForm.is_active,
        });
        setNotice(`Perubahan pada "${trimmedName}" disimpan`);
      }
      setProductModalOpen(false);
      await loadProducts();
    } catch (err) {
      setProductFormError(err instanceof ApiError ? err.message : "Gagal menyimpan produk");
    } finally {
      setProductSubmitting(false);
    }
  }

  async function handleDeleteProduct(product: AdminProduct) {
    const confirmed = window.confirm(
      `Hapus produk "${product.name}" beserta variannya? Jika sudah dipakai di batch atau pesanan, nonaktifkan saja.`,
    );
    if (!confirmed) return;

    setPageError(null);
    setNotice(null);
    try {
      await api.adminDeleteProduct(product.id);
      setNotice(`Produk "${product.name}" dihapus`);
      await loadProducts();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menghapus produk");
    }
  }

  function openCreateVariant(product: AdminProduct) {
    setVariantFormError(null);
    setVariantForm({
      productId: product.id,
      productName: product.name,
      variantId: null,
      name: "",
      price: "14000",
      sortOrder: String(product.variants.length + 1),
      is_active: true,
    });
  }

  function openEditVariant(product: AdminProduct, variant: AdminProductVariant) {
    setVariantFormError(null);
    setVariantForm({
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      name: variant.name,
      price: String(variant.price),
      sortOrder: String(variant.sort_order),
      is_active: variant.is_active,
    });
  }

  async function handleSaveVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!variantForm) return;
    setVariantFormError(null);

    const trimmedName = variantForm.name.trim();
    const parsedPrice = Number.parseInt(variantForm.price, 10);
    const parsedSort = Number.parseInt(variantForm.sortOrder, 10);

    if (!trimmedName) {
      setVariantFormError("Nama ukuran atau varian wajib diisi");
      return;
    }
    if (Number.isNaN(parsedPrice) || parsedPrice < 0) {
      setVariantFormError("Harga harus berupa angka rupiah 0 atau lebih");
      return;
    }

    setVariantSubmitting(true);
    try {
      if (variantForm.variantId === null) {
        await api.adminCreateVariant(variantForm.productId, {
          name: trimmedName,
          price: parsedPrice,
          sort_order: Number.isNaN(parsedSort) ? 0 : Math.max(0, parsedSort),
          is_active: variantForm.is_active,
        });
        setNotice(`Varian "${trimmedName}" ditambahkan ke ${variantForm.productName}`);
      } else {
        await api.adminUpdateVariant(variantForm.variantId, {
          name: trimmedName,
          price: parsedPrice,
          sort_order: Number.isNaN(parsedSort) ? 0 : Math.max(0, parsedSort),
          is_active: variantForm.is_active,
        });
        setNotice(`Varian "${trimmedName}" diperbarui`);
      }
      setVariantForm(null);
      await loadProducts();
    } catch (err) {
      setVariantFormError(err instanceof ApiError ? err.message : "Gagal menyimpan varian");
    } finally {
      setVariantSubmitting(false);
    }
  }

  async function handleDeleteVariant(product: AdminProduct, variant: AdminProductVariant) {
    const confirmed = window.confirm(
      `Hapus varian "${variant.name}" dari ${product.name}?`,
    );
    if (!confirmed) return;

    setPageError(null);
    setNotice(null);
    try {
      await api.adminDeleteVariant(variant.id);
      setNotice(`Varian "${variant.name}" dihapus`);
      await loadProducts();
    } catch (err) {
      setPageError(err instanceof ApiError ? err.message : "Gagal menghapus varian");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[24px] leading-[1.15] font-medium tracking-[-0.01em] text-[var(--color-ink)] sm:text-[28px]">
            Produk dan varian
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Kelola rasa gogos, izin catatan request pelanggan, dan harga per ukuran
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateProduct}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] leading-5 font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] sm:w-auto"
        >
          <Plus className="h-4 w-4 shrink-0" strokeWidth={1.5} />
          <span>Tambah produk</span>
        </button>
      </div>

      {pageError && (
        <div
          role="alert"
          className="rounded-[10px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-4 py-3 text-[14px] text-[var(--color-negative)]"
        >
          {pageError}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-[10px] border border-[var(--color-positive)]/25 bg-[var(--color-positive-soft)] px-4 py-3 text-[14px] text-[var(--color-positive)]"
        >
          {notice}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-44 rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-5"
            />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)] p-8 text-center">
          <p className="text-[15px] font-medium text-[var(--color-ink)]">Belum ada produk</p>
          <p className="mt-1 text-[14px] text-[var(--color-ink-secondary)]">
            Tambahkan produk gogos pertama Anda untuk mulai mengatur batch dan kuota.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {products.map((product) => (
            <section
              key={product.id}
              className="rounded-[12px] border border-[var(--color-hairline)] bg-[var(--color-admin-card)]"
            >
              {/* Header kartu produk */}
              <div className="flex flex-col gap-4 border-b border-[var(--color-hairline)] p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-[16px] leading-6 font-medium text-[var(--color-ink)]">
                      {product.name}
                    </h2>
                    <span
                      className={`font-mono text-[12px] leading-4 ${
                        product.is_active
                          ? "text-[var(--color-positive)]"
                          : "text-[var(--color-ink-muted)]"
                      }`}
                    >
                      {product.is_active ? "Aktif" : "Nonaktif"}
                    </span>
                    {product.allows_custom_request && (
                      <span className="inline-flex items-center gap-1 font-mono text-[12px] leading-4 text-[var(--color-maroon-ink)]">
                        <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
                        <span>Request kustom</span>
                      </span>
                    )}
                  </div>
                  {product.description && (
                    <p className="max-w-2xl text-[14px] leading-5 text-[var(--color-ink-secondary)]">
                      {product.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openCreateVariant(product)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)]"
                  >
                    <Plus className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                    <span>Varian</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProduct(product)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3 text-[13px] font-medium text-[var(--color-ink)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)]"
                  >
                    <Pencil className="h-4 w-4 text-[var(--color-ink-muted)]" strokeWidth={1.5} />
                    <span>Ubah</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Hapus ${product.name}`}
                    onClick={() => void handleDeleteProduct(product)}
                    className="inline-flex h-11 w-11 items-center justify-center rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:border-[var(--color-negative)]/30 hover:bg-[var(--color-negative-soft)] hover:text-[var(--color-negative)]"
                  >
                    <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                  </button>
                </div>
              </div>

              {/* Daftar varian ukuran */}
              <div className="divide-y divide-[var(--color-hairline)]">
                {product.variants.length === 0 ? (
                  <p className="px-4 py-4 text-[13px] text-[var(--color-ink-muted)] sm:px-5">
                    Belum ada varian ukuran untuk produk ini.
                  </p>
                ) : (
                  product.variants.map((variant) => (
                    <div
                      key={variant.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="text-[14px] leading-5 font-medium text-[var(--color-ink)]">
                          {variant.name}
                        </span>
                        {!variant.is_active && (
                          <span className="font-mono text-[12px] text-[var(--color-ink-muted)]">
                            Nonaktif
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-3 sm:gap-4">
                        <span className="font-mono text-[14px] leading-5 font-medium text-[var(--color-ink)] tabular-nums">
                          {formatRupiah(variant.price)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Ubah varian ${variant.name}`}
                            onClick={() => openEditVariant(product, variant)}
                            className="flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:bg-[var(--color-admin-raised)] hover:text-[var(--color-ink)]"
                          >
                            <Pencil className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                          <button
                            type="button"
                            aria-label={`Hapus varian ${variant.name}`}
                            onClick={() => void handleDeleteVariant(product, variant)}
                            className="flex h-10 w-10 items-center justify-center rounded-[8px] text-[var(--color-ink-secondary)] transition-colors duration-150 hover:bg-[var(--color-negative-soft)] hover:text-[var(--color-negative)]"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.5} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Modal Produk */}
      <ModalDialog
        open={productModalOpen}
        title={productForm.id === null ? "Tambah produk" : "Ubah produk"}
        description="Atur nama rasa gogos, deskripsi singkat, dan apakah pelanggan boleh mengisi catatan request sendiri"
        onClose={() => setProductModalOpen(false)}
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          <div>
            <label
              htmlFor="product-name"
              className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
            >
              Nama produk
            </label>
            <input
              id="product-name"
              type="text"
              required
              value={productForm.name}
              onChange={(event) =>
                setProductForm((prev) => ({ ...prev, name: event.target.value }))
              }
              placeholder="Contoh: Gogos Pedas"
              className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="product-description"
              className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
            >
              Deskripsi
            </label>
            <textarea
              id="product-description"
              rows={3}
              value={productForm.description}
              onChange={(event) =>
                setProductForm((prev) => ({ ...prev, description: event.target.value }))
              }
              placeholder="Penjelasan singkat rasa atau bahan gogos"
              className="mt-1.5 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] p-3 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div>
            <label
              htmlFor="product-image-url"
              className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
            >
              URL foto produk (opsional)
            </label>
            <input
              id="product-image-url"
              type="url"
              value={productForm.image_url}
              onChange={(event) =>
                setProductForm((prev) => ({ ...prev, image_url: event.target.value }))
              }
              placeholder="https://..."
              className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
            />
          </div>

          <div className="space-y-3 rounded-[10px] border border-[var(--color-hairline)] bg-[var(--color-admin-bg)] p-3.5">
            <label className="flex min-h-9 cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={productForm.allows_custom_request}
                onChange={(event) =>
                  setProductForm((prev) => ({
                    ...prev,
                    allows_custom_request: event.target.checked,
                  }))
                }
                className="mt-1 h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span className="text-[14px] leading-5 text-[var(--color-ink)]">
                Izinkan catatan request pelanggan
                <span className="block text-[12px] text-[var(--color-ink-muted)]">
                  Aktifkan agar pembeli bisa menulis permintaan rasa atau isian sendiri
                </span>
              </span>
            </label>

            <label className="flex min-h-9 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={productForm.is_active}
                onChange={(event) =>
                  setProductForm((prev) => ({ ...prev, is_active: event.target.checked }))
                }
                className="h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span className="text-[14px] leading-5 text-[var(--color-ink)]">
                Tampilkan di katalog pelanggan
              </span>
            </label>

            {productForm.id === null && (
              <label className="flex min-h-9 cursor-pointer items-start gap-3 border-t border-[var(--color-hairline)] pt-3">
                <input
                  type="checkbox"
                  checked={productForm.includeDefaultVariants}
                  onChange={(event) =>
                    setProductForm((prev) => ({
                      ...prev,
                      includeDefaultVariants: event.target.checked,
                    }))
                  }
                  className="mt-1 h-4 w-4 accent-[var(--color-maroon)]"
                />
                <span className="text-[14px] leading-5 text-[var(--color-ink)]">
                  Sertakan 3 ukuran standar Yeshtosa
                  <span className="block font-mono text-[12px] text-[var(--color-ink-muted)]">
                    Kecil Rp14.000 · Besar Rp16.500 · Jumbo Rp22.000
                  </span>
                </span>
              </label>
            )}
          </div>

          {productFormError && (
            <div
              role="alert"
              className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
            >
              {productFormError}
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setProductModalOpen(false)}
              className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={productSubmitting}
              className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
            >
              {productSubmitting ? "Menyimpan..." : "Simpan produk"}
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* Modal Varian */}
      <ModalDialog
        open={variantForm !== null}
        title={variantForm?.variantId === null ? "Tambah varian" : "Ubah varian"}
        description={variantForm ? `Produk: ${variantForm.productName}` : undefined}
        onClose={() => setVariantForm(null)}
      >
        {variantForm && (
          <form onSubmit={handleSaveVariant} className="space-y-4">
            <div>
              <label
                htmlFor="variant-name"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Nama ukuran atau varian
              </label>
              <input
                id="variant-name"
                type="text"
                required
                value={variantForm.name}
                onChange={(event) =>
                  setVariantForm((prev) =>
                    prev ? { ...prev, name: event.target.value } : null,
                  )
                }
                placeholder="Contoh: Kecil, Besar, Jumbo"
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] sm:text-[14px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="variant-price"
                  className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                >
                  Harga (rupiah)
                </label>
                <input
                  id="variant-price"
                  type="number"
                  min={0}
                  step={500}
                  required
                  value={variantForm.price}
                  onChange={(event) =>
                    setVariantForm((prev) =>
                      prev ? { ...prev, price: event.target.value } : null,
                    )
                  }
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
                />
              </div>

              <div>
                <label
                  htmlFor="variant-sort"
                  className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
                >
                  Urutan tampil
                </label>
                <input
                  id="variant-sort"
                  type="number"
                  min={0}
                  value={variantForm.sortOrder}
                  onChange={(event) =>
                    setVariantForm((prev) =>
                      prev ? { ...prev, sortOrder: event.target.value } : null,
                    )
                  }
                  className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 font-mono text-[16px] text-[var(--color-ink)] tabular-nums sm:text-[14px]"
                />
              </div>
            </div>

            <label className="flex min-h-10 cursor-pointer items-center gap-3">
              <input
                type="checkbox"
                checked={variantForm.is_active}
                onChange={(event) =>
                  setVariantForm((prev) =>
                    prev ? { ...prev, is_active: event.target.checked } : null,
                  )
                }
                className="h-4 w-4 accent-[var(--color-maroon)]"
              />
              <span className="text-[14px] leading-5 text-[var(--color-ink)]">Varian aktif</span>
            </label>

            {variantFormError && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] text-[var(--color-negative)]"
              >
                {variantFormError}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setVariantForm(null)}
                className="min-h-11 rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-4 text-[14px] font-medium text-[var(--color-ink)] hover:bg-[var(--color-admin-raised)]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={variantSubmitting}
                className="min-h-11 rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] font-medium text-[#fdfbf7] hover:bg-[var(--color-maroon-hover)] disabled:opacity-55"
              >
                {variantSubmitting ? "Menyimpan..." : "Simpan varian"}
              </button>
            </div>
          </form>
        )}
      </ModalDialog>
    </div>
  );
}
