import React, { useEffect, useState } from 'react';
import { DriveFolderRecoveryBanner } from './components/DriveFolderRecoveryBanner';
import {
  LayoutDashboard,
  Wallet,
  CalendarCheck,
  Award,
  Clock,
  FileCheck2,
  LogIn,
  Settings as SettingsIcon,
  GraduationCap,
  FolderKanban,
  ShoppingCart,
  Keyboard,
  Menu,
  MessageCircle,
  Palette,
  RefreshCw,
  Search,
  Bot,
  Compass,
  Lock,
  ChevronRight,
  ArrowLeft,
  Cloud,
  X,
} from 'lucide-react';
import { WhatsAppManagerModal } from './components/WhatsAppManagerModal';
import { Dashboard } from './pages/Dashboard';
import { StudentsRecordMenu } from './pages/StudentsRecordMenu';
import { EntryTestModule } from './pages/EntryTestModule';
import { InstitutionsAccountMenu } from './pages/InstitutionsAccountMenu';
import { SchoolBankAccounts } from './pages/SchoolBankAccounts';
import { AccountingSuite } from './pages/AccountingSuite';
import { VoucherInput } from './pages/VoucherInput';
import { PocketMoneyDetail } from './pages/PocketMoneyDetail';
import { BudgetingSuite } from './pages/BudgetingSuite';
import { DefineFee } from './pages/DefineFee';
import { MakeFeeBill } from './pages/MakeFeeBill';
import { DefineFormFields } from './pages/DefineFormFields';
import { DefineClasses } from './pages/DefineClasses';
import { DefineSection } from './pages/DefineSection';
import { StudentBioDataForm } from './pages/StudentBioDataForm';
import { PromoteStudents } from './pages/PromoteStudents';
import { StudentPictures } from './pages/StudentPictures';
import { PrintableAdmissionForm } from './pages/PrintableAdmissionForm';
import { ListCurrentStudents } from './pages/ListCurrentStudents';
import { StrengthStatement } from './pages/StrengthStatement';
import { AdmissionWithdrawalRegister } from './pages/AdmissionWithdrawalRegister';
import { StudentMedicalHistory } from './pages/StudentMedicalHistory';
import { StudentsInfoPhoneDir } from './pages/StudentsInfoPhoneDir';
import { StudentIdCards } from './pages/StudentIdCards';
import { BirthdayList, AcademicCalendarView, MakeBooksList, AnnualStatistics, StudentProfileView } from './pages/StudentExtras';
import { SscHsscRegistration } from './pages/SscHsscRegistration';
import { RegistrationProforma } from './pages/RegistrationProforma';
import { FeeCollection } from './pages/FeeCollection';
import { FeeDefaulters } from './pages/FeeDefaulters';
import { FeeRegister } from './pages/FeeRegister';
import { Attendance } from './pages/Attendance';
import { Exams } from './pages/Exams';
import { StaffTimetable } from './pages/StaffTimetable';
import { StaffPayrollPage } from './payroll/StaffPayrollPage';
import { Certificates } from './pages/Certificates';
import { LibraryVisitors } from './pages/LibraryVisitors';
import { Settings } from './pages/Settings';
import { useSchoolBranding } from './components/OfficialSignature';
import { SchoolSplashScreen } from './components/SchoolSplashScreen';
import { LoginScreen } from './components/LoginScreen';
import { ToastContainer } from './components/ToastContainer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CommandPalette } from './components/CommandPalette';
import { StudentLookupBot } from './components/StudentLookupBot';
import { GuideTopic, SoftwareGuideModal, WalkthroughBar } from './components/SoftwareGuideModal';
import { getModuleMeta, ModuleEntry } from './utils/modules';
import { SHORTCUT_LIST } from './utils/shortcuts';
import { showToast } from './utils/toast';
import {
  AppFontSize,
  AppThemeId,
  applyThemeToDom,
  FONT_OPTIONS,
  getSavedFontSize,
  getSavedTheme,
  THEME_OPTIONS,
} from './utils/theme';

const STUDENT_RECORD_TABS = new Set([
  'define-form-fields', 'define-classes', 'define-section',
  'add-student-biodata', 'edit-student-biodata', 'promote-students', 'student-pictures',
  'print-empty-form', 'print-filled-form', 'list-current-students',
  'strength-statement', 'admission-register', 'withdrawal-register',
  'student-medical', 'phone-directory', 'student-id-cards',
  'student-birthdays', 'academic-calendar', 'make-books-list',
  'annual-statistics', 'student-profile', 'ssc-registration', 'ssc-proforma',
]);

const ACCOUNT_TABS = new Set([
  'define-fee', 'make-fee-bill', 'fee-collection', 'fee-defaulters', 'fee-register', 'school-bank-accounts',
  'ledger-book', 'trial-balance', 'simple-trial-balance', 'voucher-input', 'pocket-money',
  'budget-input', 'budget-vs-actual',
]);

const NAV_ITEMS = [
  { id: 'dashboard', label: 'START (Dashboard)', icon: LayoutDashboard },
  { id: 'students-record', label: "Student's Record", icon: FolderKanban },
  { id: 'institutions-account', label: "Institution's Account", icon: Wallet },
  { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
  { id: 'exams', label: 'Examination Modules', icon: Award },
  { id: 'entry-test', label: 'Entry Test', icon: FileCheck2 },
  { id: 'timetable', label: 'Timetable', icon: Clock },
  { id: 'certificates', label: 'Certificates & Letters', icon: FileCheck2 },
  { id: 'book-pos', label: 'Book Selling POS & Khata', icon: ShoppingCart },
  { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { id: 'visitors', label: 'Administration / Visitors', icon: LogIn },
  { id: 'settings', label: 'Tools & Settings', icon: SettingsIcon },
];

export default function App() {
  const search = typeof window !== 'undefined' ? window.location.search : '';
  const isBookPosWindow = search.includes('mode=bookpos');
  const isFeeBillWindow = search.includes('mode=feebill');
  const isFeeCollectionWindow = search.includes('mode=feecollection');
  const isFeeDefaultersWindow = search.includes('mode=feedefaulters');
  const isFeeRegisterWindow = search.includes('mode=feeregister');
  const isStandaloneSubWindow = isBookPosWindow || isFeeBillWindow || isFeeCollectionWindow || isFeeDefaultersWindow || isFeeRegisterWindow;
  const [showSplash, setShowSplash] = useState(() => !isStandaloneSubWindow);
  const [activeTab, setActiveTab] = useState(() => {
    try {
      const t = new URLSearchParams(search).get('tab');
      return t || 'dashboard';
    } catch {
      return 'dashboard';
    }
  });
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showLookupBot, setShowLookupBot] = useState(false);
  const [lookupBotQuery, setLookupBotQuery] = useState<string | undefined>(undefined);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [activeGuide, setActiveGuide] = useState<{ topic: GuideTopic; stepIndex: number } | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(() => {
    try {
      if (isStandaloneSubWindow) return true;
      if ((window as any).__SMP_BROWSER_PREVIEW__) return true;
      if (localStorage.getItem('smp_login_required') === '0') return true;
      return localStorage.getItem('smp_unlocked') === '1' || sessionStorage.getItem('smp_unlocked') === '1';
    } catch {
      return false;
    }
  });
  const [liveUpdateState, setLiveUpdateState] = useState<any>(null);
  const isMandatoryUpdateLocked =
    liveUpdateState?.status === 'available' ||
    liveUpdateState?.status === 'downloading' ||
    liveUpdateState?.status === 'downloaded';
  const [hideUpdateBanner, setHideUpdateBanner] = useState(false);
  const [whatsappUrl, setWhatsappUrl] = useState('https://web.whatsapp.com');
  const [whatsappPdfHint, setWhatsappPdfHint] = useState('');
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themeId, setThemeId] = useState<AppThemeId>(() => getSavedTheme());
  const [fontSize, setFontSize] = useState<AppFontSize>(() => getSavedFontSize());
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [driveSyncStatus, setDriveSyncStatus] = useState<'idle' | 'pending' | 'syncing' | 'synced' | 'error'>('idle');
  const [driveShortcutOverlay, setDriveShortcutOverlay] = useState<{
    status: 'updating' | 'success' | 'error';
    message: string;
  } | null>(null);
  const driveShortcutBusyRef = React.useRef(false);
  const [closingUpload, setClosingUpload] = useState(false);
  const [newerRemoteBackup, setNewerRemoteBackup] = useState<{
    id: string;
    name: string;
    size: number;
    modifiedTime: string;
    deviceName?: string;
  } | null>(null);
  const [restoringRemoteModal, setRestoringRemoteModal] = useState(false);
  const [sessionLockedByOther, setSessionLockedByOther] = useState<{
    deviceName?: string;
    userEmail?: string;
    branchName?: string;
    lastHeartbeatAt?: string;
  } | null>(null);
  const [checkingSessionLock, setCheckingSessionLock] = useState(false);
  const branding = useSchoolBranding();

  useEffect(() => {
    if (!isUnlocked || isStandaloneSubWindow) return;

    const acquireLock = () => {
      window.api.googleAcquireSessionLock?.().then((res) => {
        if (res && res.ok === false && res.lockedByOther && res.lock) {
          setSessionLockedByOther(res.lock);
          setDriveSyncStatus('pending');
        } else if (res?.ok) {
          setSessionLockedByOther(null);
        }
      }).catch(() => {});
    };

    acquireLock();
    window.api.googleCheckNewerRemote?.().then((res) => {
      if (res?.hasNewer && res?.remote) {
        setNewerRemoteBackup(res.remote);
        setDriveSyncStatus('pending');
      }
    }).catch(() => {});

    const hbTimer = setInterval(() => {
      window.api.googleHeartbeatSessionLock?.().then((res) => {
        if (res && res.ok === false && res.takenOver && res.lock) {
          setSessionLockedByOther(res.lock);
          setDriveSyncStatus('pending');
        }
      }).catch(() => {});
    }, 60 * 1000);

    const onOnlineLock = () => acquireLock();
    window.addEventListener('online', onOnlineLock);
    return () => {
      clearInterval(hbTimer);
      window.removeEventListener('online', onOnlineLock);
    };
  }, [isUnlocked]);

  useEffect(() => {
    const checkRemote = () => {
      window.api.googleCheckNewerRemote?.().then((res) => {
        if (res?.hasNewer && res?.remote) {
          setNewerRemoteBackup(res.remote);
        }
      }).catch(() => {});
    };

    window.api.googleAuthGetState?.().then((st) => {
      if (st?.connected) {
        if (st.pendingCloudBackup || st.blockedByNewerRemote) {
          setDriveSyncStatus('pending');
        }
        checkRemote();
      }
    }).catch(() => {});

    let clearTimer: any = null;
    const unsubSync = window.api.onGoogleDriveSyncStatus?.((payload) => {
      if (!payload?.status) return;
      if (clearTimer) {
        clearTimeout(clearTimer);
        clearTimer = null;
      }
      if (payload.status === 'closing-upload') {
        setClosingUpload(true);
        setDriveSyncStatus('syncing');
      } else if (payload.status === 'syncing') {
        setDriveSyncStatus('syncing');
        showToast('Internet connected — updating Google Drive backup...', 'info');
      } else if (payload.status === 'synced') {
        setClosingUpload(false);
        setDriveSyncStatus('synced');
        showToast('Google Drive backup updated!', 'success');
        clearTimer = setTimeout(() => setDriveSyncStatus('idle'), 6000);
      } else if (payload.status === 'error') {
        setClosingUpload(false);
        setDriveSyncStatus('error');
        showToast('Cloud backup could not finish — will retry automatically when online.', 'error');
      }
    });

    const unsubNewer = window.api.onGoogleNewerBackup?.((remote) => {
      if (remote?.id) {
        setClosingUpload(false);
        setNewerRemoteBackup(remote);
        setDriveSyncStatus('pending');
      }
    });

    const onCustomNewer = (e: any) => {
      if (e?.detail?.id) {
        setNewerRemoteBackup(e.detail);
        setDriveSyncStatus('pending');
      }
    };
    window.addEventListener('app:newer-remote-backup', onCustomNewer);

    const handleOnline = () => {
      setIsOnline(true);
      checkRemote();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      if (clearTimer) clearTimeout(clearTimer);
      if (typeof unsubSync === 'function') unsubSync();
      if (typeof unsubNewer === 'function') unsubNewer();
      window.removeEventListener('app:newer-remote-backup', onCustomNewer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    window.api.getAppVersion?.().then((v) => {
      if (v?.updateState) setLiveUpdateState(v.updateState);
    }).catch(() => {});
    const unsub = window.api.onUpdateState?.((st) => {
      if (st) {
        setLiveUpdateState(st);
        if (st.status === 'downloading' || st.status === 'downloaded') {
          setHideUpdateBanner(false);
        }
      }
    });
    const onOnline = () => {
      window.api.notifyOnline?.().catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    applyThemeToDom(themeId, fontSize);
  }, [themeId, fontSize]);

  useEffect(() => {
    window.api.getAppVersion?.().then((v) => {
      if (v?.updateState) setLiveUpdateState(v.updateState);
    }).catch(() => {});
    const unsub = window.api.onUpdateState?.((st) => {
      if (st) {
        setLiveUpdateState(st);
        if (st.status === 'downloading' || st.status === 'downloaded') {
          setHideUpdateBanner(false);
        }
      }
    });
    const onOnline = () => {
      window.api.notifyOnline?.().catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    const onThemeChange = (e: any) => {
      if (e?.detail?.theme) setThemeId(e.detail.theme);
      if (e?.detail?.fontSize) setFontSize(e.detail.fontSize);
    };
    window.addEventListener('app:theme-change', onThemeChange);
    return () => window.removeEventListener('app:theme-change', onThemeChange);
  }, []);

  useEffect(() => {
    window.api.getAppVersion?.().then((v) => {
      if (v?.updateState) setLiveUpdateState(v.updateState);
    }).catch(() => {});
    const unsub = window.api.onUpdateState?.((st) => {
      if (st) {
        setLiveUpdateState(st);
        if (st.status === 'downloading' || st.status === 'downloaded') {
          setHideUpdateBanner(false);
        }
      }
    });
    const onOnline = () => {
      window.api.notifyOnline?.().catch(() => {});
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (typeof unsub === 'function') unsub();
    };
  }, []);

  useEffect(() => {
    const onOpenShortcuts = () => setShowShortcutsModal(true);
    window.addEventListener('app:open-shortcuts', onOpenShortcuts);

    const onKeyDown = (e: KeyboardEvent) => {
      if (isMandatoryUpdateLocked) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.key === 'Escape') {
        if (showGuideModal) {
          e.preventDefault();
          setShowGuideModal(false);
          return;
        }
        if (showLookupBot) {
          e.preventDefault();
          setShowLookupBot(false);
          return;
        }
        if (showCommandPalette) {
          e.preventDefault();
          setShowCommandPalette(false);
          return;
        }
        if (showShortcutsModal) {
          e.preventDefault();
          setShowShortcutsModal(false);
          return;
        }
        const ev = new CustomEvent('app:escape', { cancelable: true });
        window.dispatchEvent(ev);
        if (ev.defaultPrevented) return;

        if (isBookPosWindow || isFeeBillWindow || isFeeCollectionWindow || isFeeDefaultersWindow || isFeeRegisterWindow) {
          window.close();
          return;
        }
        if (STUDENT_RECORD_TABS.has(activeTab)) {
          setActiveTab('students-record');
        } else if (ACCOUNT_TABS.has(activeTab)) {
          setActiveTab('institutions-account');
        } else if (activeTab !== 'dashboard') {
          setActiveTab('dashboard');
        }
        return;
      }

      if (e.key === 'F1') {
        e.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }

      if (e.key === 'F2' || ((e.ctrlKey || e.metaKey) && (e.code === 'Space' || e.key === ' '))) {
        e.preventDefault();
        setShowLookupBot((v) => !v);
        return;
      }

      if (e.key === 'F3') {
        e.preventDefault();
        setShowGuideModal((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('app:save'));
        window.api.getDataFolder()
          .then(async (info) => {
            if (!info.isCustom && navigator.userAgent.toLowerCase().includes('electron')) {
              const res = await window.api.chooseDataFolder();
              if (!res.canceled && res.dataRoot) {
                showToast(`Data & Daily Backups folder set to ${res.dataRoot}`, 'success');
              }
            } else {
              const snap = await window.api.backupNow();
              if (snap?.ok) showToast(`Saved to Major DB & Daily Backup (${snap.dailyPath || 'school.db'})`, 'success');
            }
          })
          .catch(() => {});
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'p') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        window.api.printPage().catch(() => {});
        return;
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        const tabMap: Record<string, string> = {
          '1': 'dashboard',
          '2': 'students-record',
          '3': 'institutions-account',
          '4': 'attendance',
          '5': 'exams',
          '6': 'timetable',
          '7': 'certificates',
          '9': 'settings',
          'a': 'add-student-biodata',
          'n': 'add-student-biodata',
          'e': 'edit-student-biodata',
          'p': 'student-pictures',
          'm': 'attendance',
          'l': 'list-current-students',
        };
        if (k === '8') {
          e.preventDefault();
          window.api.openBookPosWindow();
          return;
        }
        if (k === 'f' || k === 'c') {
          e.preventDefault();
          window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' });
          return;
        }
        if (k === 'b') {
          e.preventDefault();
          window.api.openModuleWindow({ mode: 'feebill', title: 'Make Fee Bill' });
          return;
        }
        if (k === 'd') {
          e.preventDefault();
          window.api.openModuleWindow({ mode: 'feedefaulters', title: 'Fee Defaulters' });
          return;
        }
        if (k === 'r') {
          e.preventDefault();
          window.api.openModuleWindow({ mode: 'feeregister', title: 'Fee Register' });
          return;
        }
        if (k === 'u') {
          e.preventDefault();
          if (driveShortcutBusyRef.current) return;
          driveShortcutBusyRef.current = true;
          setDriveSyncStatus('syncing');
          setDriveShortcutOverlay({
            status: 'updating',
            message: 'Please wait, data is updating in Google Drive...',
          });
          (async () => {
            try {
              await window.api.backupNow?.().catch(() => null);
              const res = await window.api.googleDriveBackupNow();
              if (res?.ok) {
                setDriveSyncStatus('synced');
                setDriveShortcutOverlay({
                  status: 'success',
                  message: 'Data updated in Google Drive!',
                });
                showToast('Google Drive backup updated!', 'success');
                setTimeout(() => setDriveShortcutOverlay(null), 2200);
              } else {
                setDriveSyncStatus('error');
                const errMsg = res?.error || 'Could not update Google Drive (check internet or sign-in).';
                setDriveShortcutOverlay({ status: 'error', message: errMsg });
                showToast(errMsg, 'error');
                setTimeout(() => setDriveShortcutOverlay(null), 3500);
              }
            } catch (err: any) {
              setDriveSyncStatus('error');
              const errMsg = err?.message || 'Failed to update Google Drive.';
              setDriveShortcutOverlay({ status: 'error', message: errMsg });
              showToast(errMsg, 'error');
              setTimeout(() => setDriveShortcutOverlay(null), 3500);
            } finally {
              driveShortcutBusyRef.current = false;
            }
          })();
          return;
        }
        if (tabMap[k]) {
          e.preventDefault();
          setActiveTab(tabMap[k]);
        }
      }
    };
    const onNavCollectFee = (ev: any) => {
      const admNo = ev?.detail?.admission_no;
      if (admNo) {
        try {
          localStorage.setItem('smp_collect_fee_target', JSON.stringify(ev.detail));
        } catch {}
      }
      setActiveTab('fee-collection');
    };
    window.addEventListener('app:navigate-collect-fee', onNavCollectFee);
    const onNavTab = (ev: any) => {
      if (ev?.detail?.tab) setActiveTab(ev.detail.tab);
    };
    window.addEventListener('app:navigate-tab', onNavTab);
    const onOpenWhatsapp = (ev: any) => {
      if (ev?.detail?.url) setWhatsappUrl(ev.detail.url);
      if (ev?.detail?.filePath) setWhatsappPdfHint(ev.detail.filePath);
      setActiveTab('whatsapp');
    };
    window.addEventListener('app:open-whatsapp', onOpenWhatsapp);

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('app:open-shortcuts', onOpenShortcuts);
      window.removeEventListener('app:navigate-collect-fee', onNavCollectFee);
      window.removeEventListener('app:navigate-tab', onNavTab);
      window.removeEventListener('app:open-whatsapp', onOpenWhatsapp);
    };
  }, [activeTab, showShortcutsModal, showCommandPalette, showLookupBot, showGuideModal, isBookPosWindow, isFeeBillWindow, isFeeCollectionWindow, isFeeDefaultersWindow, isFeeRegisterWindow]);

  const handleCommandSelect = (entry: ModuleEntry) => {
    if (entry.windowAction === 'bookpos') {
      window.api.openBookPosWindow();
      return;
    }
    if (entry.windowAction === 'feebill') {
      window.api.openFeeBillWindow();
      return;
    }
    if (entry.windowAction === 'feecollection') {
      window.api.openModuleWindow({ mode: 'feecollection', title: 'Fee Collection' });
      return;
    }
    if (entry.windowAction === 'feedefaulters') {
      window.api.openModuleWindow({ mode: 'feedefaulters', title: 'FEE DEFAULTERS' });
      return;
    }
    if (entry.windowAction === 'feeregister') {
      window.api.openModuleWindow({ mode: 'feeregister', title: 'FEE REGISTER' });
      return;
    }
    setActiveTab(entry.id);
  };

  const activeMeta = getModuleMeta(activeTab);

  if (isBookPosWindow) {
    return (
      <iframe
        src="./kitabpos/index.html"
        title="KitabPOS — Bookshop & Stationery Suite"
        className="h-screen w-screen border-0 block"
      />
    );
  }

  const renderStandaloneWhatsappOverlay = () => {
    if (activeTab !== 'whatsapp') return null;
    const isElectron = typeof window !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron');
    return (
      <div className="fixed inset-0 z-[9500] bg-slate-900/60 flex flex-col p-3">
        <div className="bg-white rounded-xl border border-slate-300 flex-1 flex flex-col overflow-hidden shadow-2xl">
          <div className="bg-slate-50 border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-green-600" />
              <span className="font-bold text-slate-800">WhatsApp Web (Built-in)</span>
              {whatsappPdfHint && (
                <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px]">
                  Ready PDF: {whatsappPdfHint}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setWhatsappUrl(`https://web.whatsapp.com/?t=${Date.now()}`)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" /> Reload
              </button>
              <button
                type="button"
                onClick={() => window.open(whatsappUrl, '_blank')}
                className="px-2.5 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold"
              >
                Open External
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-bold"
              >
                Close
              </button>
            </div>
          </div>
          {isElectron ? (
            <div className="flex-1 min-h-0 bg-white">
              {React.createElement('webview', {
                src: whatsappUrl,
                partition: 'persist:whatsapp',
                useragent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                style: { width: '100%', height: '100%' },
              })}
            </div>
          ) : (
            <div className="flex-1 p-8 flex flex-col items-center justify-center text-center gap-3">
              <MessageCircle className="w-12 h-12 text-green-600" />
              <h2 className="text-base font-bold text-slate-900">Built-in WhatsApp Runs Inside the Desktop App (.exe)</h2>
              <button
                type="button"
                onClick={() => window.open(whatsappUrl, '_blank')}
                className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold"
              >
                Open WhatsApp Web in New Tab
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (isFeeBillWindow) {
    return (
      <div className="h-screen w-screen bg-[#f1f6bc] text-slate-900 overflow-hidden print:bg-white print:h-auto print:w-full print:overflow-visible">
        <MakeFeeBill onBack={() => window.close()} />
        {renderStandaloneWhatsappOverlay()}
      </div>
    );
  }

  if (isFeeCollectionWindow) {
    return (
      <div className="h-screen w-screen bg-[#f1f6bc] text-slate-900 overflow-hidden print:bg-white print:h-auto print:w-full print:overflow-visible">
        <FeeCollection onBack={() => window.close()} />
      </div>
    );
  }

  if (isFeeDefaultersWindow) {
    return (
      <div className="h-screen w-screen bg-[#f1f6bc] text-slate-900 overflow-hidden print:bg-white print:h-auto print:w-full print:overflow-visible">
        <FeeDefaulters onBack={() => window.close()} />
      </div>
    );
  }

  if (isFeeRegisterWindow) {
    return (
      <div className="h-screen w-screen bg-[#f1f6bc] text-slate-900 overflow-hidden print:bg-white print:h-auto print:w-full print:overflow-visible">
        <FeeRegister onBack={() => window.close()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden print:block print:h-auto print:overflow-visible print:bg-white" style={{ backgroundColor: 'var(--smp-bg)', color: 'var(--smp-text)' }}>
      {showSplash && !isStandaloneSubWindow && (
        <SchoolSplashScreen branding={branding} onFinish={() => setShowSplash(false)} />
      )}
      {!showSplash && !isStandaloneSubWindow && !isUnlocked && (
        <LoginScreen
          branding={branding}
          onUnlock={() => {
            try {
              localStorage.setItem('smp_unlocked', '1');
              sessionStorage.setItem('smp_unlocked', '1');
            } catch {}
            setIsUnlocked(true);
          }}
        />
      )}
      {/* Top Bar */}
      <header
        className="h-13 min-h-[52px] text-white px-3 sm:px-4 flex items-center justify-between gap-2 border-b border-white/10 shrink-0 no-print shadow-sm"
        style={{ backgroundColor: 'var(--smp-header)' }}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) setMobileMenuOpen((v) => !v);
              else setSidebarCollapsed((v) => !v);
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition shrink-0"
            title="Toggle Sidebar"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            onClick={() => setActiveTab('dashboard')}
            className="px-3 py-1 rounded-full text-xs font-bold tracking-wide transition flex items-center gap-1.5 shrink-0 shadow-sm"
            style={{ backgroundColor: 'var(--smp-accent)' }}
          >
            <GraduationCap className="w-4 h-4" /> START
          </button>
          <span className="text-xs sm:text-sm font-semibold text-slate-100 truncate">
            {branding?.school_name || 'Native School for Girls High School'} ({branding?.address || '34-I, A-2 Township, Lahore.'}) &bull; {branding?.session || '2026-2027'}
          </span>
        </div>
        <div className="text-xs text-slate-200 flex items-center gap-2 shrink-0">
          {/* Google Drive Cloud Sync Status Pill */}
          {driveSyncStatus === 'syncing' ? (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/20 border border-sky-300/30 text-sky-100 text-[11px] font-semibold">
              <RefreshCw className="w-3 h-3 animate-spin text-sky-300" />
              <span className="hidden md:inline">Syncing to Drive...</span>
            </span>
          ) : driveSyncStatus === 'synced' ? (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-300/30 text-emerald-100 text-[11px] font-semibold">
              <Cloud className="w-3 h-3 text-emerald-300" />
              <span className="hidden md:inline">Synced &bull; Just now</span>
            </span>
          ) : !isOnline || driveSyncStatus === 'pending' || driveSyncStatus === 'error' ? (
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-300/30 text-amber-100 text-[11px] font-semibold transition"
              title="Open Backup Settings"
            >
              <Cloud className="w-3 h-3 text-amber-300" />
              <span className="hidden md:inline">
                {!isOnline ? 'Offline • Backup Pending' : 'Cloud Backup Pending'}
              </span>
            </button>
          ) : null}
          {/* New User Interactive Guide */}
          <button
            type="button"
            onClick={() => setShowGuideModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-300/30 text-amber-100 text-xs font-semibold transition"
            title="New User Interactive Guide (F3)"
          >
            <Compass className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">User Guide</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-black/25 rounded text-amber-100">
              F3
            </kbd>
          </button>
          {/* Smart Student & Family Lookup Bot */}
          <button
            type="button"
            onClick={() => setShowLookupBot(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-300/30 text-cyan-100 text-xs font-semibold transition"
            title="Smart Student & Family Lookup Bot (F2 or Ctrl+Space)"
          >
            <Bot className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Lookup Bot</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-black/25 rounded text-cyan-100">
              F2
            </kbd>
          </button>
          {/* Quick Search / Command Palette */}
          <button
            type="button"
            onClick={() => setShowCommandPalette(true)}
            className="hidden md:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-slate-200 text-xs transition"
            title="Quick Jump to any module (Ctrl+K)"
          >
            <Search className="w-3.5 h-3.5 text-slate-300" />
            <span className="text-slate-300">Quick Jump...</span>
            <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-black/25 rounded text-slate-200">
              Ctrl+K
            </kbd>
          </button>
          {/* Theme Switcher */}
          <div className="hidden sm:flex items-center gap-1 bg-white/10 border border-white/15 rounded-lg px-2 py-1">
            <Palette className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <select
              value={themeId}
              onChange={(e) => setThemeId(e.target.value as AppThemeId)}
              className="bg-transparent text-white text-xs font-semibold focus:outline-none cursor-pointer"
              title="Switch App Theme"
            >
              {THEME_OPTIONS.map((t) => (
                <option key={t.id} value={t.id} className="text-slate-900 bg-white">
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          {/* Font Size Switcher */}
          <div className="hidden md:flex items-center bg-white/10 border border-white/15 rounded-lg overflow-hidden" title="Adjust Font Size">
            {FONT_OPTIONS.map((f, idx) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFontSize(f.id)}
                className={`px-2 py-1 text-xs font-bold transition ${
                  fontSize === f.id ? 'bg-white text-slate-900' : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                {idx === 0 ? 'A-' : idx === 1 ? 'A' : 'A+'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowShortcutsModal(true)}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-slate-100 flex items-center gap-1.5 text-xs font-semibold"
            title="View Shortcut Keys (F1)"
          >
            <Keyboard className="w-3.5 h-3.5 text-amber-300" /> <span className="hidden lg:inline">Shortcuts (F1)</span>
          </button>
          <span className="hidden xl:inline">User: <strong className="text-white">{branding?.admin_name || 'Admin'}</strong></span>
          <button
            type="button"
            onClick={() => {
              window.api.googleReleaseSessionLock?.().catch(() => {});
              try {
                localStorage.removeItem('smp_unlocked');
                sessionStorage.removeItem('smp_unlocked');
              } catch {}
              setSessionLockedByOther(null);
              setIsUnlocked(false);
            }}
            className="px-2 py-1 rounded-lg bg-white/10 hover:bg-rose-500/80 border border-white/15 text-slate-100 flex items-center gap-1 text-xs font-semibold transition"
            title="Log Out / Lock Screen"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 overflow-hidden relative print:block print:h-auto print:overflow-visible">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 bg-black/50 z-30 md:hidden no-print"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Left Navigation Panel (Collapsible on Desktop, Drawer on Mobile) */}
        <aside
          className={`${
            mobileMenuOpen ? 'fixed inset-y-0 left-0 z-40 flex w-64' : 'hidden md:flex'
          } ${sidebarCollapsed ? 'md:w-16' : 'md:w-60'} text-slate-300 flex-col shrink-0 border-r border-white/10 no-print transition-all duration-200`}
          style={{ backgroundColor: 'var(--smp-sidebar)' }}
        >
          <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id ||
                (item.id === 'students-record' && STUDENT_RECORD_TABS.has(activeTab)) ||
                (item.id === 'institutions-account' && ACCOUNT_TABS.has(activeTab));
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setMobileMenuOpen(false);
                    if (item.id === 'book-pos') {
                      window.api.openBookPosWindow();
                      return;
                    }
                    setActiveTab(item.id);
                  }}
                  title={item.label}
                  className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-2' : 'gap-3 px-3'} py-2.5 rounded-xl text-xs sm:text-[13px] font-semibold transition text-left ${
                    active
                      ? 'text-white shadow-md'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                  style={active ? { backgroundColor: 'var(--smp-accent)' } : undefined}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          {!sidebarCollapsed && (
            <div className="p-3 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
              <span>Local SQLite Ledger</span>
              <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> Ready
              </span>
            </div>
          )}
        </aside>

        {/* Main Workspace */}
        <main
          className={`flex-1 min-h-0 ${(activeTab === 'make-fee-bill' || activeTab === 'fee-collection' || activeTab === 'fee-defaulters' || activeTab === 'fee-register') ? 'overflow-hidden p-1.5 sm:p-2' : 'overflow-y-auto p-3 sm:p-5'} print:bg-white print:p-0 print:overflow-visible`}
          style={{ backgroundColor: 'var(--smp-bg)' }}
        >
          <DriveFolderRecoveryBanner />
          {activeTab !== 'dashboard' && activeMeta?.parentTab && (
            <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-slate-200/80 text-xs no-print">
              <div className="flex items-center gap-1.5 text-slate-500 flex-wrap">
                <button
                  type="button"
                  onClick={() => setActiveTab('dashboard')}
                  className="hover:text-slate-900 font-medium transition"
                >
                  Dashboard
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <button
                  type="button"
                  onClick={() => setActiveTab(activeMeta.parentTab!)}
                  className="hover:text-slate-900 font-medium transition"
                >
                  {activeMeta.category}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-semibold text-slate-900">{activeMeta.label}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab(activeMeta.parentTab!)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-medium transition shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Back
              </button>
            </div>
          )}
          <ErrorBoundary resetKey={activeTab} onResetToDashboard={() => setActiveTab('dashboard')}>
          {activeTab === 'dashboard' && <Dashboard onNavigate={setActiveTab} />}
          {activeTab === 'students-record' && <StudentsRecordMenu onNavigate={setActiveTab} />}
          {activeTab === 'entry-test' && <EntryTestModule />}
          {activeTab === 'institutions-account' && <InstitutionsAccountMenu onNavigate={setActiveTab} />}
          {activeTab === 'define-fee' && <DefineFee onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'make-fee-bill' && <MakeFeeBill onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'fee-collection' && <FeeCollection onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'fee-defaulters' && <FeeDefaulters onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'fee-register' && <FeeRegister onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'school-bank-accounts' && <SchoolBankAccounts onBack={() => setActiveTab('institutions-account')} />}
          {(activeTab === 'ledger-book' || activeTab === 'trial-balance' || activeTab === 'simple-trial-balance') && (
            <AccountingSuite initialMode={activeTab} onBack={() => setActiveTab('institutions-account')} />
          )}
          {activeTab === 'voucher-input' && <VoucherInput onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'pocket-money' && <PocketMoneyDetail onBack={() => setActiveTab('institutions-account')} />}
          {(activeTab === 'budget-input' || activeTab === 'budget-vs-actual') && (
            <BudgetingSuite
              initialMode={activeTab}
              onBack={() => setActiveTab('institutions-account')}
              onOpenLedger={() => setActiveTab('ledger-book')}
            />
          )}
          {activeTab === 'define-form-fields' && <DefineFormFields onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'define-classes' && <DefineClasses onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'define-section' && <DefineSection onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'add-student-biodata' && <StudentBioDataForm mode="add" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'edit-student-biodata' && <StudentBioDataForm mode="edit" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'promote-students' && <PromoteStudents onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'student-pictures' && <StudentPictures onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'print-empty-form' && <PrintableAdmissionForm mode="empty" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'print-filled-form' && <PrintableAdmissionForm mode="filled" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'list-current-students' && <ListCurrentStudents onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'strength-statement' && <StrengthStatement onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'admission-register' && <AdmissionWithdrawalRegister mode="admission" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'withdrawal-register' && <AdmissionWithdrawalRegister mode="withdrawal" onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'student-medical' && <StudentMedicalHistory onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'phone-directory' && <StudentsInfoPhoneDir onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'student-id-cards' && <StudentIdCards onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'student-birthdays' && <BirthdayList onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'academic-calendar' && <AcademicCalendarView onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'make-books-list' && <MakeBooksList onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'annual-statistics' && <AnnualStatistics onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'student-profile' && <StudentProfileView onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'ssc-registration' && <SscHsscRegistration onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'ssc-proforma' && <RegistrationProforma onBack={() => setActiveTab('students-record')} />}
          {activeTab === 'attendance' && <Attendance />}
          {activeTab === 'exams' && <Exams />}
          {activeTab === 'timetable' && <StaffTimetable mode="timetable" />}
          {activeTab === 'staff' && <StaffPayrollPage onBack={() => setActiveTab('institutions-account')} />}
          {activeTab === 'certificates' && <Certificates />}
          {activeTab === 'library' && <LibraryVisitors mode="library" />}
          {activeTab === 'visitors' && <LibraryVisitors mode="visitors" />}
          {activeTab === 'settings' && <Settings />}

          {/* Embedded WhatsApp Web Panel (persists session in Electron desktop app) */}
          <div className={activeTab === 'whatsapp' ? 'h-full flex flex-col gap-2' : 'hidden'}>
            <div className="bg-white rounded-xl border border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm shrink-0">
              <div className="flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-green-600" />
                <span className="font-bold text-slate-800">WhatsApp Web (Built-in)</span>
                {whatsappPdfHint && (
                  <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-[10px]">
                    Ready PDF: {whatsappPdfHint}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {whatsappPdfHint && typeof window.api?.waAttachPdf === 'function' && (
                  <button
                    type="button"
                    onClick={() => window.api.waAttachPdf({ filePath: whatsappPdfHint })}
                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                  >
                    Attach Ready PDF
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setWaModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-emerald-400 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold"
                >
                  Queue &amp; History
                </button>
                <button
                  type="button"
                  onClick={() => setWhatsappUrl(`https://web.whatsapp.com/?t=${Date.now()}`)}
                  className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" /> Reload
                </button>
                <button
                  type="button"
                  onClick={() => window.open(whatsappUrl, '_blank')}
                  className="px-2.5 py-1 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold"
                >
                  Open External
                </button>
              </div>
            </div>
            {typeof window !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron') ? (
              <div className="flex-1 min-h-0 rounded-xl overflow-hidden border border-slate-300 bg-white">
                {React.createElement('webview', {
                  src: whatsappUrl,
                  partition: 'persist:whatsapp',
                  useragent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                  style: { width: '100%', height: '100%' },
                })}
              </div>
            ) : (
              <div className="flex-1 rounded-2xl border border-slate-200 bg-white p-8 flex flex-col items-center justify-center text-center gap-3">
                <MessageCircle className="w-12 h-12 text-green-600" />
                <h2 className="text-base font-bold text-slate-900">Built-in WhatsApp Runs Inside the Desktop App (.exe)</h2>
                <p className="text-xs text-slate-600 max-w-md">
                  Regular browsers block embedding WhatsApp Web inside another page. When you run the installed <strong>School Management Pro</strong> desktop app, WhatsApp Web opens directly inside this tab.
                </p>
                <button
                  type="button"
                  onClick={() => window.open(whatsappUrl, '_blank')}
                  className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold"
                >
                  Open WhatsApp Web in New Tab
                </button>
              </div>
            )}
          </div>
          <WhatsAppManagerModal
            open={waModalOpen}
            initialTab="queue"
            onClose={() => setWaModalOpen(false)}
          />
          </ErrorBoundary>
        </main>
      </div>

      {showShortcutsModal && (
        <div className="fixed inset-0 bg-slate-900/60 flex items-center justify-center z-50 p-4 no-print">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2 font-bold text-sm">
                <Keyboard className="w-4 h-4 text-amber-400" /> Keyboard Shortcuts &amp; ESC Integration
              </div>
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="p-1 rounded hover:bg-slate-800 text-slate-300"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900">
                <strong>Staged ESC Behavior:</strong> Pressing <kbd className="px-1.5 py-0.5 bg-white border border-blue-300 rounded font-mono font-bold">Esc</kbd> closes any active <em>Edit Mode</em>, <em>Modal</em>, or <em>Print Preview</em> first. Press <kbd className="px-1.5 py-0.5 bg-white border border-blue-300 rounded font-mono font-bold">Esc</kbd> again to close the current tab/window. Unsaved form drafts are auto-saved locally.
              </div>
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 text-left border-y border-slate-200">
                    <th className="py-2 px-3 w-32">Shortcut</th>
                    <th className="py-2 px-3">Action</th>
                    <th className="py-2 px-3 w-36">Scope</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SHORTCUT_LIST.map((s) => (
                    <tr key={s.keys} className="hover:bg-slate-50">
                      <td className="py-2 px-3">
                        <kbd className="px-2 py-0.5 bg-slate-100 border border-slate-300 rounded font-mono font-bold text-slate-800">
                          {s.keys}
                        </kbd>
                      </td>
                      <td className="py-2 px-3 text-slate-800">{s.action}</td>
                      <td className="py-2 px-3 text-slate-500">{s.scope}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setShowShortcutsModal(false)}
                className="px-4 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-bold"
              >
                Close (Esc)
              </button>
            </div>
          </div>
        </div>
      )}
      <CommandPalette
        open={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
        onSelect={handleCommandSelect}
      />
      <StudentLookupBot
        open={showLookupBot}
        onClose={() => {
          setShowLookupBot(false);
          setLookupBotQuery(undefined);
        }}
        session={branding?.session || '2026-2027'}
        currency={branding?.currency || 'Rs.'}
        initialQuery={lookupBotQuery}
      />
      <SoftwareGuideModal
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        onStartWalkthrough={(topic, stepIndex) => {
          setShowGuideModal(false);
          setActiveGuide({ topic, stepIndex });
          const targetTab = topic.steps[stepIndex]?.targetTab;
          if (targetTab) setActiveTab(targetTab);
        }}
      />
      {activeGuide && (
        <WalkthroughBar
          topic={activeGuide.topic}
          stepIndex={activeGuide.stepIndex}
          onChangeStep={(nextIdx) => {
            setActiveGuide({ topic: activeGuide.topic, stepIndex: nextIdx });
            const targetTab = activeGuide.topic.steps[nextIdx]?.targetTab;
            if (targetTab) setActiveTab(targetTab);
          }}
          onOpenMenu={() => setShowGuideModal(true)}
          onClose={() => setActiveGuide(null)}
        />
      )}
      {(liveUpdateState?.status === 'available' ||
        liveUpdateState?.status === 'downloading' ||
        liveUpdateState?.status === 'downloaded') && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4 no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Required Software Update"
        >
          <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl w-full max-w-md p-6 text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-indigo-50 border border-indigo-200 flex items-center justify-center">
              <RefreshCw
                className={`w-8 h-8 text-indigo-600 ${
                  liveUpdateState.status === 'downloaded' ? '' : 'animate-spin'
                }`}
              />
            </div>

            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                Required Update
              </div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {liveUpdateState.status === 'downloaded'
                  ? `Update v${liveUpdateState.latestVersion || ''} Ready to Install`
                  : `New Update v${liveUpdateState.latestVersion || ''} Available`}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                A new version of <strong>School Management Pro</strong> has been released.
                Please complete this update before continuing to use the software.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
              <span className="text-slate-500">v{liveUpdateState.version || '—'}</span>
              <span className="text-slate-400">→</span>
              <span className="font-bold text-indigo-700">v{liveUpdateState.latestVersion || 'new'}</span>
            </div>

            {liveUpdateState.status === 'downloading' ? (
              <div className="space-y-2 text-left">
                <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(0, Number(liveUpdateState.progress) || 0))}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-600 font-semibold">
                  <span>{liveUpdateState.progress || 0}% complete</span>
                  <span>
                    {((Number(liveUpdateState.transferredBytes) || 0) / (1024 * 1024)).toFixed(1)} MB done &bull;{' '}
                    {((Number(liveUpdateState.remainingBytes) || 0) / (1024 * 1024)).toFixed(1)} MB left
                  </span>
                </div>
                {Number(liveUpdateState.bytesPerSecond) > 0 && (
                  <div className="text-center text-[11px] text-slate-500">
                    Speed: {(Number(liveUpdateState.bytesPerSecond) / (1024 * 1024)).toFixed(2)} MB/s
                  </div>
                )}
              </div>
            ) : liveUpdateState.status === 'downloaded' ? (
              <button
                type="button"
                onClick={() => window.api.installUpdate()}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold shadow-lg shadow-emerald-600/20 transition"
              >
                Restart &amp; Install Update Now
              </button>
            ) : (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-indigo-700">
                  Starting automatic download...
                </div>
                <button
                  type="button"
                  onClick={() => window.api.checkForUpdates?.()}
                  className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition"
                >
                  Download Update Now
                </button>
              </div>
            )}

            <p className="text-[11px] text-slate-400">
              All your school data, fees, and backups are safely preserved during the update.
            </p>
          </div>
        </div>
      )}
      {/* Closing Backup Upload Overlay */}
      {closingUpload && (
        <div className="fixed inset-0 z-[10000] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-sky-200 p-7 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-sky-50 border border-sky-200 text-sky-600 flex items-center justify-center mx-auto">
              <RefreshCw className="w-8 h-8 animate-spin" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">Uploading Backup to Google Drive</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Please wait while your latest <strong>school.db</strong> backup is saved to Google Drive. The app will close automatically once the upload finishes.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Account Already Active on Another PC Overlay */}
      {isUnlocked && sessionLockedByOther && !closingUpload && (
        <div className="fixed inset-0 z-[9998] bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-amber-200 p-7 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Lock className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">Someone is using this account right now</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                This Gmail account (<strong>{sessionLockedByOther.userEmail || 'your account'}</strong>) is currently active on another PC. Please close the app or log out there first.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-xs space-y-1">
              <div><strong className="text-slate-700">Active PC:</strong> <span className="font-semibold text-slate-900">{sessionLockedByOther.deviceName || 'Another PC'}</span></div>
              {sessionLockedByOther.branchName && (
                <div><strong className="text-slate-700">Branch:</strong> <span className="text-slate-800">{sessionLockedByOther.branchName}</span></div>
              )}
              <div>
                <strong className="text-slate-700">Last Active:</strong>{' '}
                {sessionLockedByOther.lastHeartbeatAt ? new Date(sessionLockedByOther.lastHeartbeatAt).toLocaleString() : 'Just now'}
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={checkingSessionLock}
                onClick={async () => {
                  setCheckingSessionLock(true);
                  try {
                    const res = await window.api.googleAcquireSessionLock?.();
                    if (res?.ok) {
                      setSessionLockedByOther(null);
                      showToast('Session unlocked — you can now work on this PC.', 'success');
                    } else if (res?.lock) {
                      setSessionLockedByOther(res.lock);
                      showToast('Still active on the other PC.', 'info');
                    }
                  } finally {
                    setCheckingSessionLock(false);
                  }
                }}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-extrabold transition"
              >
                {checkingSessionLock ? 'Checking...' : 'Check Again'}
              </button>
              <button
                type="button"
                disabled={checkingSessionLock}
                onClick={async () => {
                  if (!confirm('Force take over this account? Only do this if the other PC crashed or lost power.')) return;
                  setCheckingSessionLock(true);
                  try {
                    const res = await window.api.googleAcquireSessionLock?.({ force: true });
                    if (res?.ok) {
                      setSessionLockedByOther(null);
                      showToast('Session taken over on this PC.', 'success');
                    }
                  } finally {
                    setCheckingSessionLock(false);
                  }
                }}
                className="w-full py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 text-amber-900 text-xs font-bold transition"
              >
                Force Take Over (If Other PC Crashed)
              </button>
              <button
                type="button"
                disabled={checkingSessionLock}
                onClick={() => {
                  try {
                    localStorage.removeItem('smp_unlocked');
                    sessionStorage.removeItem('smp_unlocked');
                  } catch {}
                  setSessionLockedByOther(null);
                  setIsUnlocked(false);
                }}
                className="w-full py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Newer Backup Found on Another PC Modal */}
      {newerRemoteBackup && !closingUpload && (
        <div className="fixed inset-0 z-[9995] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-amber-200 p-7 text-center space-y-4">
            <div className="w-16 h-16 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
              <Cloud className="w-8 h-8" />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-extrabold text-slate-900">Newer Backup Found on Google Drive</h2>
              <p className="text-xs text-slate-600 leading-relaxed">
                Another PC using this account saved a newer backup for this branch. Restore it first before continuing so you do not overwrite newer work.
              </p>
            </div>
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-left text-xs space-y-1">
              <div><strong className="text-slate-700">From PC:</strong> <span className="font-semibold text-slate-900">{newerRemoteBackup.deviceName || 'Another PC'}</span></div>
              <div><strong className="text-slate-700">File:</strong> <span className="font-mono text-slate-800 break-all">{newerRemoteBackup.name}</span></div>
              <div>
                <strong className="text-slate-700">Saved:</strong>{' '}
                {newerRemoteBackup.modifiedTime ? new Date(newerRemoteBackup.modifiedTime).toLocaleString() : '—'}
                {newerRemoteBackup.size ? ` (${Math.round(newerRemoteBackup.size / 1024)} KB)` : ''}
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                disabled={restoringRemoteModal}
                onClick={async () => {
                  setRestoringRemoteModal(true);
                  try {
                    const res = await window.api.googleDriveRestoreBackup(newerRemoteBackup.id);
                    if (res?.ok) {
                      showToast('Latest backup restored from Google Drive! Reloading...', 'success');
                      setNewerRemoteBackup(null);
                      setTimeout(() => window.location.reload(), 800);
                    }
                  } catch (err: any) {
                    showToast(err?.message || 'Failed to restore latest backup.', 'error');
                  } finally {
                    setRestoringRemoteModal(false);
                  }
                }}
                className="w-full py-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-extrabold shadow-sm transition"
              >
                {restoringRemoteModal ? 'Restoring Latest Backup...' : 'Restore Latest Backup Now'}
              </button>
              <button
                type="button"
                disabled={restoringRemoteModal}
                onClick={() => setNewerRemoteBackup(null)}
                className="w-full py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold transition"
              >
                Later (Keep Cloud Upload Blocked Until Restored)
              </button>
            </div>
          </div>
        </div>
      )}

      {driveShortcutOverlay && (
        <div className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-6 text-center space-y-3">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold">
              Shortcut: Alt + U
            </div>
            {driveShortcutOverlay.status === 'updating' && (
              <div className="w-10 h-10 mx-auto rounded-full border-4 border-sky-200 border-t-sky-600 animate-spin" />
            )}
            {driveShortcutOverlay.status === 'success' && (
              <div className="w-10 h-10 mx-auto rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center text-lg font-extrabold">
                ✓
              </div>
            )}
            {driveShortcutOverlay.status === 'error' && (
              <div className="w-10 h-10 mx-auto rounded-full bg-rose-100 text-rose-700 flex items-center justify-center text-lg font-extrabold">
                !
              </div>
            )}
            <p className="text-base font-extrabold text-slate-900">
              {driveShortcutOverlay.message}
            </p>
            {driveShortcutOverlay.status !== 'updating' && (
              <button
                type="button"
                onClick={() => setDriveShortcutOverlay(null)}
                className="px-4 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Close
              </button>
            )}
          </div>
        </div>
      )}

      <ToastContainer />
    </div>
  );
}
