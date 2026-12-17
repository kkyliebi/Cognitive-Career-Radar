import React, { useState, useRef } from 'react';
import { Compass, Database, Download, Upload, RefreshCw, Palette, Lock, Unlock, LogOut, Eye } from 'lucide-react';
import { EditorialTheme } from '../types';
import { EDITORIAL_PALETTES } from '../utils/theme';

interface HeaderProps {
  activeTab: 'radar' | 'records' | 'inspector' | 'pipeline' | 'dna';
  setActiveTab: (tab: 'radar' | 'records' | 'inspector' | 'pipeline' | 'dna') => void;
  editorialTheme: EditorialTheme;
  setEditorialTheme: (theme: EditorialTheme) => void;
  stats: {
    total: number;
    activeRoles: number;
    spontaneous: number;
    highFit: number;
    recordsCount: number;
  };
  onExportBackup?: () => void;
  onImportBackup?: (data: any) => void;
  onResetToMasterSeed?: () => void;
  vaultMode?: 'loading' | 'dev-editor' | 'owner-auth' | 'public';
  isSignedInOwner?: boolean;
  previewAsVisitor?: boolean;
  authBusy?: boolean;
  onOwnerSignIn?: () => void;
  onOwnerSignOut?: () => void;
  onToggleVisitorPreview?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeTab,
  setActiveTab,
  editorialTheme,
  setEditorialTheme,
  stats,
  onExportBackup,
  onImportBackup,
  onResetToMasterSeed,
  vaultMode = 'public',
  isSignedInOwner = false,
  previewAsVisitor = false,
  authBusy = false,
  onOwnerSignIn,
  onOwnerSignOut,
  onToggleVisitorPreview,
}) => {
  const palette = EDITORIAL_PALETTES[editorialTheme] || EDITORIAL_PALETTES.petrol;
  const [showPaletteMenu, setShowPaletteMenu] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const json = JSON.parse(text);
        if (onImportBackup) {
          onImportBackup(json);
        }
      } catch (err) {
        alert('无法解析上传的文件，请确保是合法的 JSON 备份！');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <header className={`sticky top-0 z-40 ${palette.bgClass} ${palette.textClass} border-b ${palette.borderClass} shadow-md transition-all`}>
      {/* Top Editorial Folio Bar (Superside Report Style) */}
      <div className="border-b border-white/10 text-[11px] font-medium tracking-wide uppercase px-4 sm:px-6 lg:px-8 py-2 flex items-center justify-between text-white/70">
        <div className="flex items-center space-x-3">
          <div className="flex items-center space-x-1.5 text-white font-bold tracking-tight text-xs">
            <span className={`w-2 h-2 rounded-full ${palette.dotColor}`} />
            <span className={`font-editorial italic font-normal text-sm lowercase ${palette.headlineAccentClass}`}>.kyliebi</span>
            <span className="text-white/40 font-normal">/</span>
            <span className="tracking-wider uppercase text-[10px] text-white">Career OS</span>
          </div>
          <span className="hidden sm:inline text-white/20">|</span>
          <span className="hidden sm:inline text-[10px] tracking-widest text-white/60">
            Report Issue 2025/2026 · Milan &amp; Europe
          </span>
        </div>

        {/* Action Pills: Data Vault & PDF Palette */}
        <div className="flex items-center space-x-2 sm:space-x-3 text-[10px] tracking-wider">
          {/* Data Backup & Sync Controls */}
          <div className="flex items-center space-x-1 bg-black/25 px-2 py-1 rounded-full border border-white/15">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".json"
              className="hidden"
            />
            {onExportBackup && (
              <button
                type="button"
                onClick={onExportBackup}
                title="导出当前所有数据为 JSON 备份文件"
                className="px-2 py-0.5 rounded-full text-[10px] font-mono transition-all text-white/80 hover:text-white hover:bg-white/10 flex items-center space-x-1"
              >
                <Download className="w-3 h-3 text-[#d4f04c]" />
                <span className="hidden md:inline">Backup</span>
              </button>
            )}
            {onImportBackup && (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="导入 JSON 备份数据"
                className="px-2 py-0.5 rounded-full text-[10px] font-mono transition-all text-white/80 hover:text-white hover:bg-white/10 flex items-center space-x-1"
              >
                <Upload className="w-3 h-3 text-[#9de6c7]" />
                <span className="hidden md:inline">Import</span>
              </button>
            )}
            {onResetToMasterSeed && (vaultMode === 'dev-editor' || vaultMode === 'owner-auth') && !previewAsVisitor && (
              <button
                type="button"
                onClick={onResetToMasterSeed}
                title="Sync master vault from server"
                className="px-2 py-0.5 rounded-full text-[10px] font-mono transition-all text-white/80 hover:text-white hover:bg-white/10 flex items-center space-x-1"
              >
                <RefreshCw className="w-3 h-3 text-cyan-300" />
                <span className="hidden lg:inline">Master Sync</span>
              </button>
            )}
            {(vaultMode === 'dev-editor' || previewAsVisitor) && onToggleVisitorPreview && !isSignedInOwner && (
              <button
                type="button"
                onClick={onToggleVisitorPreview}
                title={previewAsVisitor ? 'Return to owner editor view' : 'Preview empty public visitor experience'}
                className={`px-2 py-0.5 rounded-full text-[10px] font-mono transition-all flex items-center space-x-1 ${
                  previewAsVisitor
                    ? 'bg-[#d4f04c] text-[#0c2b21] font-bold'
                    : 'text-white/80 hover:text-white hover:bg-white/10'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span className="hidden md:inline">{previewAsVisitor ? 'Exit Visitor' : 'Visitor View'}</span>
              </button>
            )}
            {isSignedInOwner && onOwnerSignOut ? (
              <button
                type="button"
                onClick={onOwnerSignOut}
                title="Sign out and lock private records"
                className="px-2 py-0.5 rounded-full text-[10px] font-mono transition-all bg-white/15 text-[#d4f04c] hover:bg-white/25 flex items-center space-x-1"
              >
                <Unlock className="w-3 h-3" />
                <span className="hidden md:inline">Owner</span>
                <LogOut className="w-2.5 h-2.5 ml-0.5 opacity-80" />
              </button>
            ) : (
              vaultMode === 'public' && onOwnerSignIn && (
                <button
                  type="button"
                  onClick={onOwnerSignIn}
                  disabled={authBusy}
                  title="Owner Sign-In (kkyliebi@gmail.com)"
                  className="px-2 py-0.5 rounded-full text-[10px] font-mono transition-all text-white/75 hover:text-white hover:bg-white/10 flex items-center space-x-1 disabled:opacity-50"
                >
                  <Lock className="w-3 h-3 text-[#d4f04c]" />
                  <span className="hidden md:inline">{authBusy ? 'Signing in...' : 'Owner Login'}</span>
                </button>
              )
            )}
          </div>

          {/* PDF Edition Palette Picker Pill */}
          <div className="flex items-center space-x-1.5 bg-black/25 px-2.5 py-1 rounded-full border border-white/15">
            <Palette className="w-3 h-3 text-white/80" />
            <span className="font-mono text-white/60 hidden md:inline">PDF Palette:</span>
            <div className="flex items-center space-x-1">
              {Object.values(EDITORIAL_PALETTES).map((pal) => (
                <button
                  key={pal.id}
                  onClick={() => setEditorialTheme(pal.id)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono transition-all flex items-center space-x-1 ${
                    editorialTheme === pal.id
                      ? `${pal.eyebrowBgClass} ${pal.eyebrowTextClass} font-bold shadow-xs`
                      : 'text-white/70 hover:text-white hover:bg-white/10'
                  }`}
                  title={`${pal.name} (${pal.pdfSource})`}
                >
                  <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: pal.sampleColorHex }} />
                  <span>{pal.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Masthead Headline & Quick Metric Chips */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 mb-1">
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${palette.eyebrowBgClass} ${palette.eyebrowTextClass}`}>
                OVERCOMMITTED REPORT
              </span>
              <span className={`text-xs ${palette.subtitleClass} font-editorial italic`}>
                The State of Autonomous Creative Career Navigation · {palette.name}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-serif font-normal text-white tracking-tight">
              Cognitive Career Radar <span className={`font-editorial italic font-normal ${palette.headlineAccentClass}`}>&amp;</span> Application Index
            </h1>
          </div>

          {/* Quick Metrics in Pastel / Acid Lime Chips */}
          <div className="flex items-center space-x-2 text-xs flex-wrap gap-y-1.5">
            {/* Records Logged */}
            <button
              onClick={() => setActiveTab('records')}
              className={`px-3 py-1.5 rounded-full transition-all flex items-center space-x-2 border text-xs font-medium ${
                activeTab === 'records'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : `${palette.innerBoxBgClass} hover:bg-white/15 ${palette.innerBoxBorderClass} text-white`
              }`}
            >
              <Database className="w-3.5 h-3.5" />
              <span>{stats.recordsCount} Records</span>
            </button>

            {/* Radar Studios */}
            <button
              onClick={() => setActiveTab('radar')}
              className={`px-3 py-1.5 rounded-full transition-all flex items-center space-x-2 border text-xs font-medium ${
                activeTab === 'radar'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : `${palette.innerBoxBgClass} hover:bg-white/15 ${palette.innerBoxBorderClass} text-white`
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>{stats.total} Studios</span>
            </button>

            {/* Spontaneous Pitches (Pastel Coral/Pink) */}
            <div className="hidden sm:flex px-3 py-1.5 rounded-full border border-pink-300/30 bg-pink-400/10 items-center space-x-1.5 text-pink-200 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-pink-300" />
              <span className="font-bold text-white">{stats.spontaneous}</span>
              <span>Spontaneous</span>
            </div>

            {/* Active Roles (Pastel Mint) */}
            <div className="hidden sm:flex px-3 py-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/10 items-center space-x-1.5 text-emerald-200 text-xs font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
              <span className="font-bold text-white">{stats.activeRoles}</span>
              <span>Openings</span>
            </div>
          </div>
        </div>

        {/* Editorial Chapter Navigation Bar */}
        <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between overflow-x-auto">
          <nav className="flex items-center space-x-1.5 sm:space-x-2 text-xs font-medium">
            {/* Tab 01: Records & Index */}
            <button
              onClick={() => setActiveTab('records')}
              className={`px-3.5 py-1.5 rounded-full transition-all flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'records'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="text-[10px] font-mono opacity-80">01</span>
              <span>Application Index</span>
              <span
                className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  activeTab === 'records'
                    ? `${palette.innerBoxBgClass} text-white`
                    : 'bg-white/15 text-white'
                }`}
              >
                {stats.recordsCount}
              </span>
            </button>

            {/* Tab 02: Radar Explorer */}
            <button
              onClick={() => setActiveTab('radar')}
              className={`px-3.5 py-1.5 rounded-full transition-all flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'radar'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="text-[10px] font-mono opacity-80">02</span>
              <span>Radar Explorer</span>
              <span
                className={`ml-1 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                  activeTab === 'radar'
                    ? `${palette.innerBoxBgClass} text-white`
                    : 'bg-white/15 text-white'
                }`}
              >
                {stats.total}
              </span>
            </button>

            {/* Tab 03: Diagnostic Sandbox */}
            <button
              onClick={() => setActiveTab('inspector')}
              className={`px-3.5 py-1.5 rounded-full transition-all flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'inspector'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="text-[10px] font-mono opacity-80">03</span>
              <span>Diagnostic Sandbox</span>
            </button>

            {/* Tab 04: Pipeline */}
            <button
              onClick={() => setActiveTab('pipeline')}
              className={`px-3.5 py-1.5 rounded-full transition-all flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'pipeline'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="text-[10px] font-mono opacity-80">04</span>
              <span>Pipeline Kanban</span>
            </button>

            {/* Tab 05: Career DNA Spec */}
            <button
              onClick={() => setActiveTab('dna')}
              className={`px-3.5 py-1.5 rounded-full transition-all flex items-center space-x-1.5 whitespace-nowrap ${
                activeTab === 'dna'
                  ? `${palette.buttonBgClass} ${palette.buttonTextClass} font-bold shadow-sm`
                  : 'text-white/70 hover:text-white hover:bg-white/10'
              }`}
            >
              <span className="text-[10px] font-mono opacity-80">05</span>
              <span>18-Point Protocol</span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
};

