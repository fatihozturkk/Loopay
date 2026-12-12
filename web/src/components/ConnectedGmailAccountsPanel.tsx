import { useState } from 'react';
import { Mail, RefreshCw, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export const MULTI_GMAIL_CONSENT_HINT =
  'Açılacak ekranda ikinci Gmail hesabınızı seçip e-posta okuma kutucuğunu işaretleyin.';

export function ConnectedGmailAccountsPanel({
  onScanAccount,
  parsing = false,
  openImportOnLink = true,
}: {
  onScanAccount?: (accountId: string) => Promise<void> | void;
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

  const handleLinkClick = async () => {
    setLinking(true);
    try {
      await startGoogleLink({ openImport: openImportOnLink });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gmail bağlama başlatılamadı.', 'error');
      setLinking(false);
    }
  };

  const handleRemove = async (accountId: string) => {
    setBusyId(accountId);
    try {
      await disconnectGoogleAccount(accountId);
      showToast('Gmail hesabı bağlantısı kaldırıldı.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Bağlantı kaldırılamadı.', 'error');
    } finally {
      setBusyId(null);
    }
  };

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
                  onClick={() => void handleRemove(acct.id)}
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
    </div>
  );
}
