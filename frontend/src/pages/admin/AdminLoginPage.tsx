import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowLeft, Lock } from "lucide-react";
import { BrandMark } from "../../components/BrandMark";
import { ApiError, api } from "../../lib/api";
import { EASE_OUT_EXPO, PRESS_TAP } from "../../lib/motion";

export function AdminLoginPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .adminMe()
      .then(() => {
        if (active) {
          navigate("/admin", { replace: true });
        }
      })
      .catch(() => {
        // Belum login, tetap di halaman login
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setSubmitting(true);
    try {
      await api.adminLogin(email.trim(), password);
      navigate("/admin", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Tidak dapat terhubung ke server. Periksa apakah backend sudah berjalan");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-[var(--color-admin-bg)] text-[var(--color-ink)]">
      <header className="border-b border-[var(--color-hairline)] bg-[var(--color-admin-bg)]">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="inline-flex min-h-11 items-center">
            <BrandMark />
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 text-[14px] leading-5 text-[var(--color-ink-secondary)] transition-colors duration-150 hover:text-[var(--color-ink)]"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Kembali ke katalog</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
          className="w-full max-w-md rounded-[16px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] p-5 shadow-[0_8px_24px_rgba(31,27,22,0.05)] sm:p-8"
        >
          <div className="flex items-center gap-2 text-[13px] leading-5 text-[var(--color-ink-muted)]">
            <Lock className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Dashboard pengelola Yeshtosa</span>
          </div>

          <h1 className="mt-3 text-[24px] leading-8 font-medium tracking-[-0.01em] text-[var(--color-ink)]">
            Masuk admin
          </h1>
          <p className="mt-1.5 text-[14px] leading-5 text-[var(--color-ink-secondary)]">
            Gunakan email dan kata sandi pemilik untuk mengelola produk, kuota batch Makassar dan
            Jakarta, serta pesanan.
          </p>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="admin-email"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Email
              </label>
              <input
                id="admin-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="admin@yeshtosa.id"
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] transition-colors duration-150 focus:border-[var(--color-maroon)] sm:text-[14px]"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-[13px] leading-5 font-medium text-[var(--color-ink)]"
              >
                Kata sandi
              </label>
              <input
                id="admin-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Masukkan kata sandi"
                className="mt-1.5 h-11 w-full rounded-[8px] border border-[var(--color-hairline-strong)] bg-[var(--color-admin-card)] px-3.5 text-[16px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] transition-colors duration-150 focus:border-[var(--color-maroon)] sm:text-[14px]"
              />
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="rounded-[8px] border border-[var(--color-negative)]/25 bg-[var(--color-negative-soft)] px-3.5 py-2.5 text-[13px] leading-5 text-[var(--color-negative)]"
              >
                {errorMessage}
              </div>
            )}

            <motion.button
              type="submit"
              disabled={submitting || !email.trim() || !password}
              whileTap={PRESS_TAP}
              className="mt-2 flex min-h-12 w-full items-center justify-center rounded-[8px] bg-[var(--color-maroon)] px-4 text-[14px] leading-5 font-medium text-[#fdfbf7] transition-colors duration-150 hover:bg-[var(--color-maroon-hover)] disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-11"
            >
              {submitting ? "Memeriksa sesi..." : "Masuk"}
            </motion.button>
          </form>
        </motion.div>
      </main>
    </div>
  );
}
