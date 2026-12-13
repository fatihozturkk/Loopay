import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Mail, RefreshCw, Trash2, X } from 'lucide-react';
import type { ConnectedEmailAccount } from '@loopay/shared';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const MULTI_GMAIL_CONSENT_HINT =
  'Açılacak ekranda ikinci Gmail hesabınızı seçip e-posta okuma kutucuğunu işaretleyin.';

export function ConnectedGmailAccountsPanel({
  onScanAccount,
  onAccountDisconnected,
  parsing = false,
  openImportOnLink = true,
}: {
  onScanAccount?: (accountId: string) => Promise<void> | void;
  onAccountDisconnected?: () => Promise<void> | void;
  parsing?: boolean;
  openImportOnLink?: boolean;
}) {
  const {
    connectedAccounts,
    googleConfigured,
    startGoogleLink,
    disconnectGoogleAccount,
  } = useAuth();
  const { showToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<ConnectedEmailAccount | null>(null);
  const [deleteSubsChecked, setDeleteSubsChecked] = useState(false);

  const isConfirming = Boolean(confirmTarget && busyId === confirmTarget.id);

  useEffect(() => {
    if (!confirmTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isConfirming) {
        setConfirmTarget(null);
        setDeleteSubsChecked(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmTarget, isConfirming]);

  const handleLinkClick = async () => {
    setLinking(true);
    try {
      await startGoogleLink({ openImport: openImportOnLink });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gmail bağlama başlatılamadı.', 'error');
      setLinking(false);
    }
  };

  const openDisconnectModal = (acct: ConnectedEmailAccount) => {
    setConfirmTarget(acct);
    setDeleteSubsChecked(false);
  };

  const closeDisconnectModal = () => {
    if (isConfirming) return;
    setConfirmTarget(null);
    setDeleteSubsChecked(false);
  };

  const handleConfirmRemove = async () => {
    if (!confirmTarget) return;
    const target = confirmTarget;
    const shouldDeleteSubs =
      (target.subscription_count ?? 0) > 0 && deleteSubsChecked;
    setBusyId(target.id);
    try {
      const res = await disconnectGoogleAccount(target.id, shouldDeleteSubs);
      await onAccountDisconnected?.();
      setConfirmTarget(null);
      setDeleteSubsChecked(false);
      if (res.deleted_subscriptions_count > 0) {
        showToast(
          `Gmail hesabı bağlantısı kaldırıldı ve ${res.deleted_subscriptions_count} abonelik silindi.`
        );
      } else {
        showToast('Gmail hesabı bağlantısı kaldırıldı.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bağlantı kaldırılamadı.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const subCount = confirmTarget?.subscription_count ?? 0;

  return (
    <div className="space-y-3 rounded-xl border border-[#ECE8DF] bg-[#FAF8F4] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-[#0B5D47]" />
          <h4 className="text-xs font-extrabold text-[#141413]">Bağlı Gmail Hesapları</h4>
        </div>
        <span className="tabular-nums rounded-full bg-[#F0ECE4] px-2 py-0.5 text-[10px] font-bold text-[#64625D]">
          {connectedAccounts.length} hesap
        </span>
      </div>

      {connectedAccounts.length === 0 ? (
        <p className="text-xs text-[#64625D]">
          Henüz bağlı Gmail hesabı yok. Şahsi ve iş maillerinizi tek panelde taramak için Gmail bağlayın.
        </p>
      ) : (
        <div className="divide-y divide-[#ECE8DF] rounded-xl border border-[#E7E3DA] bg-white">
          {connectedAccounts.map((acct) => (
            <div
              key={acct.id}
              className="flex flex-col gap-2.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className="min-w-0 truncate text-xs font-bold text-[#141413]">
                  {acct.email}
                </span>
                {acct.gmail_connected ? (
                  <span className="shrink-0 rounded-full border border-[#CBE0D8] bg-[#EAF3F0] px-2 py-0.5 text-[10px] font-bold text-[#0B5D47]">
                    Bağlı
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full border border-[#F0C7BE] bg-[#FDF4F2] px-2 py-0.5 text-[10px] font-bold text-[#B93824]">
                    İzin eksik
                  </span>
                )}
                {(acct.subscription_count ?? 0) > 0 && (
                  <span className="tabular-nums shrink-0 rounded-full bg-[#F4F1EA] px-2 py-0.5 text-[10px] font-semibold text-[#64625D]">
                    {acct.subscription_count} abonelik
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {onScanAccount && acct.gmail_connected && (
                  <button
                    type="button"
                    disabled={parsing || busyId === acct.id}
                    onClick={() => void onScanAccount(acct.id)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#CBE0D8] bg-[#EAF3F0]/60 px-2.5 py-1 text-[11px] font-bold text-[#0B5D47] transition hover:bg-[#EAF3F0] disabled:opacity-50 sm:min-h-0"
                  >
                    <RefreshCw className={`h-3 w-3 ${parsing ? 'animate-spin' : ''}`} />
                    Tara
                  </button>
                )}
                {!acct.gmail_connected && googleConfigured && (
                  <button
                    type="button"
                    disabled={linking}
                    onClick={() => void handleLinkClick()}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0B5D47] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#084736] disabled:opacity-50 sm:min-h-0"
                  >
                    İzin Ver
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === acct.id}
                  onClick={() => openDisconnectModal(acct)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E7E3DA] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#64625D] transition hover:border-[#F0C7BE] hover:bg-[#FDF4F2] hover:text-[#B93824] disabled:opacity-50 sm:min-h-0"
                >
                  <Trash2 className="h-3 w-3" />
                  {busyId === acct.id ? 'Kaldırılıyor...' : 'Bağlantıyı Kaldır'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-1.5 pt-0.5">
        <button
          type="button"
          disabled={!googleConfigured || linking}
          onClick={() => void handleLinkClick()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#CBE0D8] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0B5D47] shadow-sm transition hover:bg-[#EAF3F0] disabled:cursor-not-allowed disabled:opacity-50 sm:min-h-0"
        >
          <Mail className="h-3.5 w-3.5" />
          {linking
            ? 'Google ekranına yönlendiriliyor...'
            : connectedAccounts.length > 0
              ? '+ Başka Gmail Bağla'
              : 'Gmail Bağla'}
        </button>
        <p className="text-[11px] leading-snug text-[#64625D]">{MULTI_GMAIL_CONSENT_HINT}</p>
      </div>

      {confirmTarget &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
            onClick={closeDisconnectModal}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="disconnect-gmail-title"
              className="w-full max-w-md rounded-2xl border border-[#E7E3DA] bg-[#F7F5F0] p-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                      deleteSubsChecked
                        ? 'border-[#F0C7BE] bg-[#FDF0ED] text-[#D94832]'
                        : 'border-[#CBE0D8] bg-[#EAF3F0] text-[#0B5D47]'
                    }`}
                  >
                    <Mail className="h-4 w-4" />
                  </div>
                  <div>
                    <h3
                      id="disconnect-gmail-title"
                      className="text-sm font-extrabold text-[#141413]"
                    >
                      Gmail Bağlantısını Kaldır
                    </h3>
                    <p className="text-xs font-medium text-[#64625D]">{confirmTarget.email}</p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={isConfirming}
                  onClick={closeDisconnectModal}
                  aria-label="Kapat"
                  className="rounded-lg p-1 text-[#64625D] transition hover:bg-[#ECE8DF] hover:text-[#141413] disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3 rounded-xl border border-[#E7E3DA] bg-white p-4">
                <p className="text-xs leading-relaxed text-[#141413]">
                  <span className="font-bold">{confirmTarget.email}</span> hesabının Loopay ile olan
                  salt okunur Gmail bağlantısını kaldırmak istediğinize emin misiniz?
                </p>

                {subCount > 0 && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#ECE8DF] bg-[#FAF8F4] p-3 transition hover:border-[#DDD8CE]">
                    <input
                      type="checkbox"
                      checked={deleteSubsChecked}
                      disabled={isConfirming}
                      onChange={(e) => setDeleteSubsChecked(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#C7C2B8] text-[#D94832] focus:ring-[#D94832]"
                    />
                    <span className="tabular-nums text-xs font-semibold leading-snug text-[#141413]">
                      Bu hesaptan çekilen {subCount} aboneliği de kalıcı olarak sil
                    </span>
                  </label>
                )}

                {subCount > 0 && deleteSubsChecked && (
                  <div className="flex items-start gap-2 rounded-xl border border-[#F0C7BE] bg-[#FDF4F2] p-3 text-[11px] leading-snug text-[#B93824]">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      Dikkat: Seçili {subCount} abonelik kaydı tüm çalışma alanlarından kalıcı olarak
                      silinecek ve toplam harcamanız yeniden hesaplanacaktır.
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  disabled={isConfirming}
                  onClick={closeDisconnectModal}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[#DDD8CE] bg-white px-4 py-2 text-xs font-bold text-[#141413] transition hover:bg-[#FAF8F4] disabled:opacity-50 sm:min-h-0"
                >
                  Vazgeç
                </button>
                <button
                  type="button"
                  disabled={isConfirming}
                  onClick={() => void handleConfirmRemove()}
                  className={`inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition disabled:opacity-60 sm:min-h-0 ${
                    deleteSubsChecked
                      ? 'bg-[#D94832] hover:bg-[#B93824]'
                      : 'bg-[#0B5D47] hover:bg-[#084736]'
                  }`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isConfirming
                    ? 'Kaldırılıyor...'
                    : deleteSubsChecked
                      ? `Bağlantıyı ve ${subCount} Aboneliği Sil`
                      : 'Bağlantıyı Kaldır'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
