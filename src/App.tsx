import React, { useState, useEffect, useRef, useCallback } from 'react';
import { User } from 'firebase/auth';
import { StudioCandidate, PipelineStatus, ApplicationRecord, EditorialTheme } from './types';
import { SEED_STUDIOS } from './data/seedStudios';
import { sanitizeStudios } from './utils/sanitize';
import { getNextRecordId, sortRecordsStandard } from './utils/idHelper';
import { Header } from './components/Header';
import { RadarDiscovery } from './components/RadarDiscovery';
import { RecordsIndexView } from './components/RecordsIndexView';
import { DiagnosticInspector } from './components/DiagnosticInspector';
import { PipelineView } from './components/PipelineView';
import { DnaProtocolView } from './components/DnaProtocolView';
import { DossierModal } from './components/DossierModal';
import { OutreachModal } from './components/OutreachModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  subscribeOwnerAuth,
  signInWithOwnerGoogle,
  signOutOwner,
} from './lib/firebase';
import {
  loadVaultRecords,
  createVaultRecord,
  updateVaultRecord,
  deleteVaultRecord,
  syncMissingVaultRecords,
  loadVaultStudios,
  saveVaultStudioStatus,
} from './lib/vaultFirestore';

const VISITOR_RECORDS_KEY = 'kylie_career_visitor_records_v1';
const VISITOR_STUDIOS_KEY = 'kylie_career_visitor_studios_v1';
const LEGACY_RECORD_KEYS = [
  'kylie_career_records_v1',
  'kylie_career_records_v2',
  'kylie_career_records_v3',
  'kylie_career_records_v4',
  'kylie_career_records_v5',
  'kylie_career_records_v6',
  'kylie_career_records_v7',
  'kylie_career_records_v8',
  'kylie_career_records_v9',
  'kylie_career_studios_v1',
  'kylie_career_studios_v2',
];

function sanitizePublicStudios(list: StudioCandidate[]): StudioCandidate[] {
  return sanitizeStudios(list).map((s) => ({
    ...s,
    pipelineStatus: 'discovered' as PipelineStatus,
  }));
}

function loadVisitorRecords(): ApplicationRecord[] {
  try {
    const raw = localStorage.getItem(VISITOR_RECORDS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return sortRecordsStandard(parsed);
      }
    }
  } catch (e) {
    console.warn('Failed to parse visitor sandbox records:', e);
  }
  return [];
}

function loadVisitorStudios(): StudioCandidate[] {
  const basePublic = sanitizePublicStudios(SEED_STUDIOS);
  try {
    const raw = localStorage.getItem(VISITOR_STUDIOS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const parsedMap = new Map<string, StudioCandidate>();
        basePublic.forEach((s) => parsedMap.set(s.id, s));
        sanitizeStudios(parsed).forEach((s) => parsedMap.set(s.id, s));
        return Array.from(parsedMap.values());
      }
    }
  } catch (e) {
    console.warn('Failed to parse visitor sandbox studios:', e);
  }
  return basePublic;
}

export default function App() {
  const [authState, setAuthState] = useState<{
    ready: boolean;
    user: User | null;
    isOwner: boolean;
  }>({ ready: false, user: null, isOwner: false });

  const [vaultMode, setVaultMode] = useState<'loading' | 'dev-editor' | 'owner-auth' | 'public'>('loading');
  const [previewAsVisitor, setPreviewAsVisitor] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const [studios, setStudios] = useState<StudioCandidate[]>(() => sanitizePublicStudios(SEED_STUDIOS));
  const [records, setRecords] = useState<ApplicationRecord[]>([]);

  const [activeTab, setActiveTab] = useState<'radar' | 'records' | 'inspector' | 'pipeline' | 'dna'>('records');
  const [editorialTheme, setEditorialTheme] = useState<EditorialTheme>('petrol');
  const [selectedDossierStudio, setSelectedDossierStudio] = useState<StudioCandidate | null>(null);
  const [selectedOutreachStudio, setSelectedOutreachStudio] = useState<StudioCandidate | null>(null);

  const vaultRecordIdsRef = useRef<Set<string>>(new Set());
  const vaultStudioIdsRef = useRef<Set<string>>(new Set());
  const skipNextServerSyncRef = useRef(true);

  const isOwnerUnlocked = (vaultMode === 'dev-editor' || vaultMode === 'owner-auth') && !previewAsVisitor;

  // Clear legacy unpartitioned localStorage keys so shared browsers never leak private snapshots
  useEffect(() => {
    try {
      LEGACY_RECORD_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore storage access issues
    }
  }, []);

  // Subscribe to Firebase owner auth state
  useEffect(() => {
    return subscribeOwnerAuth((next) => {
      setAuthState(next);
    });
  }, []);

  // Resolve active workspace data (dev-editor, owner Firebase vault, or public empty sandbox)
  const loadWorkspaceState = useCallback(async () => {
    if (!authState.ready) return;

    if (previewAsVisitor) {
      skipNextServerSyncRef.current = true;
      setVaultMode('public');
      setRecords(loadVisitorRecords());
      setStudios(loadVisitorStudios());
      return;
    }

    // Case 1: Authenticated Verified Owner (Google Sign-In)
    if (authState.isOwner && authState.user) {
      try {
        const idToken = await authState.user.getIdToken();
        const [serverRes, fsRecordsData, fsStudiosMap] = await Promise.all([
          fetch('/api/state', {
            headers: { Authorization: `Bearer ${idToken}` },
          }),
          loadVaultRecords(authState.user.uid),
          loadVaultStudios(authState.user.uid),
        ]);

        const serverData = serverRes.ok ? await serverRes.json() : { records: [], studios: null };
        const serverRecords: ApplicationRecord[] = Array.isArray(serverData.records) ? serverData.records : [];
        const serverStudios: StudioCandidate[] = Array.isArray(serverData.studios)
          ? serverData.studios
          : SEED_STUDIOS;

        // Merge server records + Firestore live overrides
        const recordMap = new Map<string, ApplicationRecord>();
        serverRecords.forEach((r) => recordMap.set(r.id, r));
        fsRecordsData.records.forEach((r) => recordMap.set(r.id, r));
        const mergedRecords = sortRecordsStandard(Array.from(recordMap.values()));

        vaultRecordIdsRef.current = new Set(fsRecordsData.vaultIds);
        vaultStudioIdsRef.current = new Set(fsStudiosMap.keys());

        // Seed any server records missing in Firestore on first login
        if (mergedRecords.length > fsRecordsData.vaultIds.size) {
          void syncMissingVaultRecords(mergedRecords, vaultRecordIdsRef.current, authState.user.uid);
        }

        const studioMap = new Map<string, StudioCandidate>();
        sanitizeStudios(SEED_STUDIOS).forEach((s) => studioMap.set(s.id, s));
        sanitizeStudios(serverStudios).forEach((s) => studioMap.set(s.id, s));
        fsStudiosMap.forEach((override, id) => {
          const existing = studioMap.get(id);
          if (existing) {
            studioMap.set(id, {
              ...existing,
              pipelineStatus: override.pipelineStatus,
              ...(override.notes !== undefined ? { notes: override.notes } : {}),
            });
          }
        });

        skipNextServerSyncRef.current = true;
        setVaultMode('owner-auth');
        setRecords(mergedRecords);
        setStudios(sanitizeStudios(Array.from(studioMap.values())));
        return;
      } catch (err) {
        console.error('Owner vault hydration failed:', err);
        setBannerMessage({
          type: 'error',
          text: 'Could not sync private vault. Please check your connection and try again.',
        });
      }
    }

    // Case 2: Check whether running inside AI Studio Dev Editor or Public Shared URL
    try {
      const res = await fetch('/api/state');
      if (res.ok) {
        const data = await res.json();
        if (data?.mode === 'dev-editor') {
          skipNextServerSyncRef.current = true;
          setVaultMode('dev-editor');
          const serverRecords: ApplicationRecord[] = Array.isArray(data.records) ? data.records : [];
          const serverStudios: StudioCandidate[] = Array.isArray(data.studios) && data.studios.length > 0
            ? data.studios
            : SEED_STUDIOS;
          setRecords(sortRecordsStandard(serverRecords));
          setStudios(sanitizeStudios(serverStudios));
          return;
        }
      }
    } catch (err) {
      console.warn('Server state check fell back to public mode:', err);
    }

    // Case 3: Public Visitor (kyliebi-cognitive-career-radar.ai.studio) — empty records sandbox
    skipNextServerSyncRef.current = true;
    setVaultMode('public');
    setRecords(loadVisitorRecords());
    setStudios(loadVisitorStudios());
  }, [authState.ready, authState.user, authState.isOwner, previewAsVisitor]);

  useEffect(() => {
    void loadWorkspaceState();
  }, [loadWorkspaceState]);

  // Persist visitor sandbox only when in public mode
  useEffect(() => {
    if (vaultMode !== 'public') return;
    try {
      localStorage.setItem(VISITOR_RECORDS_KEY, JSON.stringify(records));
    } catch (e) {
      console.warn('Failed to save visitor sandbox records:', e);
    }
  }, [records, vaultMode]);

  useEffect(() => {
    if (vaultMode !== 'public') return;
    try {
      localStorage.setItem(VISITOR_STUDIOS_KEY, JSON.stringify(studios));
    } catch (e) {
      console.warn('Failed to save visitor sandbox studios:', e);
    }
  }, [studios, vaultMode]);

  // Sync owner edits back to /api/state (dev-editor or authenticated owner)
  useEffect(() => {
    if (skipNextServerSyncRef.current) {
      skipNextServerSyncRef.current = false;
      return;
    }
    if (!isOwnerUnlocked) return;

    const syncToServer = async () => {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (authState.isOwner && authState.user) {
          headers.Authorization = `Bearer ${await authState.user.getIdToken()}`;
        }
        await fetch('/api/state', {
          method: 'POST',
          headers,
          body: JSON.stringify({ studios, records }),
        });
      } catch (err) {
        console.warn('Server state sync skipped:', err);
      }
    };

    void syncToServer();
  }, [studios, records, isOwnerUnlocked, authState.isOwner, authState.user]);

  const handleOwnerSignIn = async () => {
    setAuthBusy(true);
    setBannerMessage(null);
    try {
      setPreviewAsVisitor(false);
      await signInWithOwnerGoogle();
    } catch (err: any) {
      setBannerMessage({
        type: 'error',
        text: err?.message || 'Sign-in cancelled or unauthorized.',
      });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleOwnerSignOut = async () => {
    setBannerMessage(null);
    await signOutOwner();
    skipNextServerSyncRef.current = true;
    setVaultMode('public');
    setRecords(loadVisitorRecords());
    setStudios(loadVisitorStudios());
  };

  const handleToggleVisitorPreview = () => {
    setPreviewAsVisitor((prev) => !prev);
  };

  // Master Backup Export & Import Handlers
  const handleExportBackup = () => {
    const backupData = {
      kylie_career_studios_v1: studios,
      kylie_career_records_v1: records,
      exportedAt: new Date().toISOString(),
      version: '1.0',
    };
    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kylie_career_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = (jsonData: any) => {
    try {
      let importedStudios: StudioCandidate[] = [];
      let importedRecords: ApplicationRecord[] = [];

      if (jsonData.kylie_career_studios_v1) {
        const val = jsonData.kylie_career_studios_v1;
        importedStudios = typeof val === 'string' ? JSON.parse(val) : val;
      } else if (Array.isArray(jsonData.studios)) {
        importedStudios = jsonData.studios;
      }

      if (jsonData.kylie_career_records_v1) {
        const val = jsonData.kylie_career_records_v1;
        importedRecords = typeof val === 'string' ? JSON.parse(val) : val;
      } else if (Array.isArray(jsonData.records)) {
        importedRecords = jsonData.records;
      }

      if (importedStudios.length > 0) {
        setStudios(sanitizeStudios(importedStudios));
      }
      if (importedRecords.length > 0) {
        const sorted = sortRecordsStandard(importedRecords);
        setRecords(sorted);
        if (isOwnerUnlocked && authState.isOwner && authState.user) {
          void syncMissingVaultRecords(sorted, vaultRecordIdsRef.current, authState.user.uid);
        }
      }
      setBannerMessage({
        type: 'info',
        text: `Imported ${importedStudios.length} studios and ${importedRecords.length} records into this session.`,
      });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: 'Import failed. Please verify the uploaded JSON backup file.',
      });
      console.error('Import backup error:', err);
    }
  };

  const handleResetToMasterSeed = async () => {
    if (!isOwnerUnlocked) return;
    await loadWorkspaceState();
    setBannerMessage({
      type: 'info',
      text: 'Synced workspace with master vault.',
    });
  };

  // Record Handlers
  const handleUpdateRecord = (updated: ApplicationRecord) => {
    setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    if (isOwnerUnlocked && authState.isOwner && authState.user) {
      const exists = vaultRecordIdsRef.current.has(updated.id);
      if (exists) {
        void updateVaultRecord(updated, authState.user.uid);
      } else {
        vaultRecordIdsRef.current.add(updated.id);
        void createVaultRecord(updated, authState.user.uid);
      }
    }
  };

  const handleAddRecord = (newRecord: ApplicationRecord) => {
    setRecords((prev) => [newRecord, ...prev]);
    if (isOwnerUnlocked && authState.isOwner && authState.user) {
      vaultRecordIdsRef.current.add(newRecord.id);
      void createVaultRecord(newRecord, authState.user.uid);
    }
  };

  const handleBulkImportRecords = (newRecords: ApplicationRecord[]) => {
    const sorted = sortRecordsStandard(newRecords);
    setRecords(sorted);
    if (isOwnerUnlocked && authState.isOwner && authState.user) {
      void syncMissingVaultRecords(sorted, vaultRecordIdsRef.current, authState.user.uid);
    }
  };

  const handleDeleteRecord = (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
    if (isOwnerUnlocked && authState.isOwner && authState.user) {
      vaultRecordIdsRef.current.delete(id);
      void deleteVaultRecord(id);
    }
  };

  // Quick log a studio from Radar straight into the Application Index
  const handleQuickLogStudioToRecords = (studio: StudioCandidate) => {
    const nextId = getNextRecordId(records, 'application');
    const today = new Date().toISOString().split('T')[0];

    const newRecord: ApplicationRecord = {
      id: nextId,
      category: 'application',
      date: today,
      company: studio?.name || 'Studio Candidate',
      position: studio?.activeRoles?.[0] || 'Spontaneous Creative Producer & Strategist',
      applicationLink: studio?.website || 'https://',
      applicationChannels: 'Website + Direct Email',
      cvVersion: studio?.recommendedCVTrack || 'Creative / Design version',
      status: 'Applied',
      feedback: 'Logged via Radar',
      compensation: '—',
      lastUpdate: today,
      notes: studio?.corePhilosophy || '',
    };

    handleAddRecord(newRecord);
    setActiveTab('records');
  };

  const handleAddStudios = (newStudios: StudioCandidate[]) => {
    const sanitized = sanitizeStudios(newStudios);
    setStudios((prev) => {
      const existingIds = new Set(prev.map((s) => s.id));
      const filteredNew = sanitized.filter((s) => !existingIds.has(s.id));
      return [...filteredNew, ...prev];
    });
  };

  const handleDeleteStudio = (id: string) => {
    setStudios((prev) => prev.filter((s) => s.id !== id));
    if (selectedDossierStudio?.id === id) {
      setSelectedDossierStudio(null);
    }
    if (selectedOutreachStudio?.id === id) {
      setSelectedOutreachStudio(null);
    }
  };

  const handleUpdateStatus = (id: string, newStatus: PipelineStatus) => {
    setStudios((prev) =>
      prev.map((s) => (s.id === id ? { ...s, pipelineStatus: newStatus } : s))
    );
    if (isOwnerUnlocked && authState.isOwner && authState.user) {
      const existed = vaultStudioIdsRef.current.has(id);
      vaultStudioIdsRef.current.add(id);
      void saveVaultStudioStatus(id, newStatus, authState.user.uid, existed);
    }
  };

  const safeStudios = Array.isArray(studios) ? studios : [];
  const safeRecords = Array.isArray(records) ? records : [];

  const stats = {
    total: safeStudios.length,
    activeRoles: safeStudios.filter((s) => s && s.hiringStatus === 'active_role' && s.pipelineStatus !== 'dismissed').length,
    spontaneous: safeStudios.filter((s) => s && s.hiringStatus === 'spontaneous_outreach' && s.pipelineStatus !== 'dismissed').length,
    highFit: safeStudios.filter((s) => s && (s.companyFitScore ?? 0) >= 90 && s.pipelineStatus !== 'dismissed').length,
    recordsCount: safeRecords.length,
  };

  return (
    <div className="min-h-screen bg-[#f8f7f2] text-[#0c2b21] font-sans antialiased selection:bg-[#d4f04c] selection:text-[#0c2b21] flex flex-col">
      {/* Editorial Masthead & Navigation */}
      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        editorialTheme={editorialTheme}
        setEditorialTheme={setEditorialTheme}
        stats={stats}
        onExportBackup={handleExportBackup}
        onImportBackup={handleImportBackup}
        onResetToMasterSeed={handleResetToMasterSeed}
        vaultMode={vaultMode}
        isSignedInOwner={authState.isOwner}
        previewAsVisitor={previewAsVisitor}
        authBusy={authBusy}
        onOwnerSignIn={handleOwnerSignIn}
        onOwnerSignOut={handleOwnerSignOut}
        onToggleVisitorPreview={handleToggleVisitorPreview}
      />

      {bannerMessage && (
        <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 pt-4">
          <div
            className={`px-4 py-2.5 rounded-xl border text-xs flex items-center justify-between ${
              bannerMessage.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-800'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <span>{bannerMessage.text}</span>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="ml-4 font-bold opacity-70 hover:opacity-100"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <ErrorBoundary fallbackTitle="Error loading view">
          {/* Tab 01: Radar Explorer */}
          {activeTab === 'radar' && (
            <RadarDiscovery
              studios={safeStudios}
              records={safeRecords}
              onAddStudios={handleAddStudios}
              onOpenDossier={(studio) => setSelectedDossierStudio(studio)}
              onDraftOutreach={(studio) => setSelectedOutreachStudio(studio)}
              onUpdateStatus={handleUpdateStatus}
              onDeleteStudio={handleDeleteStudio}
              onQuickLogToRecords={handleQuickLogStudioToRecords}
            />
          )}

          {/* Tab 02: Records & Master Index */}
          {activeTab === 'records' && (
            <RecordsIndexView
              records={safeRecords}
              onUpdateRecord={handleUpdateRecord}
              onAddRecord={handleAddRecord}
              onDeleteRecord={handleDeleteRecord}
              onBulkImportRecords={handleBulkImportRecords}
              editorialTheme={editorialTheme}
              onJumpToRadar={() => {
                setActiveTab('radar');
              }}
            />
          )}

          {/* Tab 03: Diagnostic Inspector (18-Point Protocol) */}
          {activeTab === 'inspector' && (
            <DiagnosticInspector
              onSaveAsCandidate={(newCandidate) => {
                handleAddStudios([newCandidate]);
                setActiveTab('radar');
              }}
              onDraftOutreach={(studio) => setSelectedOutreachStudio(studio)}
            />
          )}

          {/* Tab 04: Pipeline Kanban */}
          {activeTab === 'pipeline' && (
            <PipelineView
              studios={safeStudios}
              onOpenDossier={(studio) => setSelectedDossierStudio(studio)}
              onDraftOutreach={(studio) => setSelectedOutreachStudio(studio)}
              onUpdateStatus={handleUpdateStatus}
            />
          )}

          {/* Tab 05: Career DNA Protocol Spec */}
          {activeTab === 'dna' && <DnaProtocolView />}
        </ErrorBoundary>
      </main>

      {/* 18-Point Dossier Modal */}
      {selectedDossierStudio && (
        <DossierModal
          studio={selectedDossierStudio}
          onClose={() => setSelectedDossierStudio(null)}
          onDraftOutreach={(studio) => {
            setSelectedDossierStudio(null);
            setSelectedOutreachStudio(studio);
          }}
          onUpdateStatus={handleUpdateStatus}
          onDeleteStudio={handleDeleteStudio}
        />
      )}

      {/* Spontaneous Cold Outreach Modal */}
      {selectedOutreachStudio && (
        <OutreachModal
          studio={selectedOutreachStudio}
          onClose={() => setSelectedOutreachStudio(null)}
        />
      )}

      {/* Editorial Publication Colophon Footer */}
      <footer className="border-t border-[#ded9cb] bg-white/90 backdrop-blur-md py-7 text-xs text-[#557164]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center space-x-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#d4f04c] border border-[#0c2b21]/20" />
            <span className="font-serif font-bold text-[#0c2b21] text-sm">KYLIE BI // CAREER OPERATING SYSTEM</span>
            <span className="text-[#a4b5ad] font-mono">/</span>
            <span className="font-mono text-[11px] text-[#557164]">MILAN &amp; EUROPE DESIGN REGISTRY</span>
          </div>
          <div className="flex items-center space-x-3 text-xs text-[#557164] font-mono flex-wrap justify-center">
            <span className="text-[#0c2b21] font-bold bg-[#d4f04c] px-2.5 py-0.5 rounded-full text-[10px] uppercase">PRIME OBJECTIVE: PHILOSOPHICAL FIT</span>
            <span className="text-[#a4b5ad]">·</span>
            <span>{safeRecords.length} Records In Ledger</span>
            <span className="text-[#a4b5ad]">·</span>
            <span>{safeStudios.length} Practices On Radar</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
