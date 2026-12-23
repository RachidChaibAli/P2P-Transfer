import { useEffect, useId } from 'react';
import { useConnectionStore } from './stores/useConnectionStore';
import { useTransferStore } from './stores/useTransferStore';
import { PeerIdentityCard } from './components/connection/PeerIdentityCard';
import { ConnectForm } from './components/connection/ConnectForm';
import { IncomingPairModal } from './components/connection/IncomingPairModal';
import { IncomingTransferModal } from './components/transfer/IncomingTransferModal';
import { FileDropzone } from './components/transfer/FileDropzone';
import { TransferProgressList } from './components/transfer/TransferProgressList';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { LANGUAGE_NAMES, type Language } from './i18n/translations';
import { cn } from './utils/cn';

function PairStatus() {
  const pairState = useConnectionStore((s) => s.pairState);
  const webrtcState = useConnectionStore((s) => s.webrtcState);
  const { t } = useI18n();

  const isPaired = pairState === 'paired';
  const isConnected = isPaired && webrtcState === 'connected';
  const label = isConnected ? t.app.p2pActive : isPaired ? t.app.p2pConnecting : t.app.notPaired;

  return (
    <div className="flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs text-slate-400">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full',
          isConnected ? 'bg-emerald-400' : isPaired ? 'bg-amber-400 motion-safe:animate-pulse' : 'bg-slate-600'
        )}
      />
      <span>{label}</span>
    </div>
  );
}

function LanguageSelect() {
  const { language, setLanguage, t } = useI18n();
  const id = useId();

  return (
    <div className="flex items-center gap-2 text-xs text-slate-400">
      <label htmlFor={id} className="sr-only">
        {t.app.languageLabel}
      </label>
      <select
        id={id}
        value={language}
        onChange={(e) => setLanguage(e.target.value as Language)}
        className="rounded-lg border border-slate-800 bg-slate-900 px-2 py-1.5 text-slate-200"
      >
        {(Object.keys(LANGUAGE_NAMES) as Language[]).map((lang) => (
          <option key={lang} value={lang}>
            {LANGUAGE_NAMES[lang]}
          </option>
        ))}
      </select>
    </div>
  );
}

function MainApp() {
  const initConnection = useConnectionStore((s) => s.init);
  const initTransferEvents = useTransferStore((s) => s.initTransferEvents);
  const { t } = useI18n();

  useEffect(() => {
    const unsubConn = initConnection();
    const unsubTransfer = initTransferEvents();
    return () => {
      unsubConn();
      unsubTransfer();
    };
  }, [initConnection, initTransferEvents]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 font-sans text-slate-100">
      <IncomingPairModal />
      <IncomingTransferModal />

      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-900/60 px-6 py-4">
        <h1 className="text-lg font-bold tracking-tight">{t.app.title}</h1>
        <div className="flex items-center gap-3">
          <PairStatus />
          <LanguageSelect />
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-6">
        <PeerIdentityCard />
        <ConnectForm />
        <FileDropzone />
        <TransferProgressList />
      </main>
    </div>
  );
}

export function App() {
  return (
    <I18nProvider>
      <MainApp />
    </I18nProvider>
  );
}

export default App;
