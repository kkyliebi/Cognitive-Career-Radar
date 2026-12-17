import React, { useState, useEffect, useRef } from 'react';
import { StudioCandidate, PipelineStatus, ApplicationRecord, EditorialTheme } from './types';
import { SEED_STUDIOS } from './data/seedStudios';
import { SEED_RECORDS } from './data/seedRecords';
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

export default function App() {
  // Studios state (Autonomous Radar discovery candidates)
  const [studios, setStudios] = useState<StudioCandidate[]>(() => {
    const saved = localStorage.getItem('kylie_career_studios_v2');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const parsedIds = new Set(parsed.map((s) => s.id));
          const missingSeeds = SEED_STUDIOS.filter((s) => !parsedIds.has(s.id));
          return sanitizeStudios([...parsed, ...missingSeeds]);
        }
      } catch (e) {
        console.error('Failed to parse saved studios from localStorage', e);
      }
    }
    return sanitizeStudios(SEED_STUDIOS);
  });

  // Records state (User's master application index, target list, and direct outreach)
  const [records, setRecords] = useState<ApplicationRecord[]>(() => {
    const savedV9 = localStorage.getItem('kylie_career_records_v9');
    if (savedV9) {
      try {
        const parsed = JSON.parse(savedV9);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const parsedIds = new Set(parsed.map((r) => r.id));
          const missingSeeds = SEED_RECORDS.filter((r) => !parsedIds.has(r.id));
          return sortRecordsStandard([...parsed, ...missingSeeds]);
        }
      } catch (e) {
        console.error('Failed to parse saved records v9 from localStorage', e);
      }
    }
    // Seed fresh MASTER_RECORDS to pick up enriched updates
    return sortRecordsStandard(SEED_RECORDS);
  });

  const [activeTab, setActiveTab] = useState<'radar' | 'records' | 'inspector' | 'pipeline' | 'dna'>('records');
  const [editorialTheme, setEditorialTheme] = useState<EditorialTheme>('petrol');
  const [selectedDossierStudio, setSelectedDossierStudio] = useState<StudioCandidate | null>(null);
  const [selectedOutreachStudio, setSelectedOutreachStudio] = useState<StudioCandidate | null>(null);

  // Initial Sync from Server Storage (Dual-layer persistence: localStorage + Server Disk)
  const isInitialMount = useRef(true);

  useEffect(() => {
    const fetchServerState = async () => {
      try {
        const res = await fetch('/api/state');
        if (res.ok) {
          const data = await res.json();
          if (data && Array.isArray(data.records) && data.records.length > 0) {
            setRecords((prev) => {
              // Lossless union merge: SEED_RECORDS + Server Records + Local Records
              const map = new Map<string, ApplicationRecord>();
              SEED_RECORDS.forEach((r) => map.set(r.id, r));
              data.records.forEach((r: ApplicationRecord) => {
                map.set(r.id, r);
              });
              prev.forEach((r) => {
                if (!map.has(r.id)) {
                  map.set(r.id, r);
                }
              });
              return sortRecordsStandard(Array.from(map.values()));
            });
          }
          if (data && Array.isArray(data.studios) && data.studios.length > 0) {
            setStudios((prev) => {
              const map = new Map<string, StudioCandidate>();
              SEED_STUDIOS.forEach((s) => map.set(s.id, s));
              data.studios.forEach((s: StudioCandidate) => map.set(s.id, s));
              prev.forEach((s) => map.set(s.id, s));
              return sanitizeStudios(Array.from(map.values()));
            });
          }
        }
      } catch (e) {
        console.warn('Server state sync failed, using localStorage cache:', e);
      }
    };
    fetchServerState();
  }, []);

  // Save to LocalStorage immediately
  useEffect(() => {
    try {
      localStorage.setItem('kylie_career_studios_v2', JSON.stringify(studios));
      localStorage.removeItem('kylie_career_studios_v1');
    } catch (e) {
      console.warn('LocalStorage save failed for studios:', e);
    }
  }, [studios]);

  useEffect(() => {
    try {
      localStorage.setItem('kylie_career_records_v9', JSON.stringify(records));
      // Clean up legacy keys
      localStorage.removeItem('kylie_career_records_v1');
      localStorage.removeItem('kylie_career_records_v2');
      localStorage.removeItem('kylie_career_records_v3');
      localStorage.removeItem('kylie_career_records_v4');
      localStorage.removeItem('kylie_career_records_v5');
      localStorage.removeItem('kylie_career_records_v6');
      localStorage.removeItem('kylie_career_records_v7');
      localStorage.removeItem('kylie_career_records_v8');
    } catch (e) {
      console.warn('LocalStorage save failed for records:', e);
    }
  }, [records]);

  // Server disk sync: sync immediately on data changes
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }

    const payload = JSON.stringify({ studios, records });
    fetch('/api/state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
    }).catch((err) => {
      console.warn('Server state save failed:', err);
    });
  }, [studios, records]);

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
        setRecords(importedRecords);
      }
      alert(`🎉 成功导入 ${importedStudios.length} 个工作室与 ${importedRecords.length} 条求职记录！`);
    } catch (err) {
      alert('导入失败，请确保上传的是有效的 JSON 备份文件。');
      console.error('Import backup error:', err);
    }
  };

  const handleResetToMasterSeed = () => {
    if (window.confirm(`确定要同步并重置为主数据库（${SEED_STUDIOS.length} 个工作室 & ${SEED_RECORDS.length} 条记录）吗？`)) {
      setStudios(sanitizeStudios(SEED_STUDIOS));
      setRecords(SEED_RECORDS);
    }
  };

  // Record Handlers
  const handleUpdateRecord = (updated: ApplicationRecord) => {
    setRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  };

  const handleAddRecord = (newRecord: ApplicationRecord) => {
    setRecords((prev) => [newRecord, ...prev]);
  };

  const handleBulkImportRecords = (newRecords: ApplicationRecord[]) => {
    setRecords(newRecords);
  };

  const handleDeleteRecord = (id: string) => {
    setRecords((prev) => prev.filter((r) => r.id !== id));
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
      />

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
