import React, { useState } from 'react';
import {
  Sparkles,
  BookMarked,
  FileText,
  Copy,
  Check,
  Download,
  ExternalLink,
  Search,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import type {
  BibliographyEntry,
  CitationStyle,
  FieldNote,
  FolderSummaryResult,
  ProjectFolder,
} from '../types/fieldnotes';
import {
  generateFolderBibliography,
  generateFolderSummary,
  getSavedGeminiKey,
  hasExternalAiConsent,
  setExternalAiConsent,
} from '../services/aiService';
import {
  exportBibliographyToBibtex,
  sanitizeHttpsUrl,
} from '../utils/exportHelper';

interface FolderAiPanelProps {
  project: ProjectFolder;
  notes: FieldNote[];
}

export const FolderAiPanel: React.FC<FolderAiPanelProps> = ({
  project,
  notes,
}) => {
  // Explicit external AI / OpenAlex opt-in consent (FN-02)
  const [externalConsent, setExternalConsent] = useState<boolean>(() =>
    hasExternalAiConsent()
  );
  const hasGeminiKey = Boolean(getSavedGeminiKey());

  // 1. Folder Abstract State
  const [summary, setSummary] = useState<FolderSummaryResult | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // 2. Folder Bibliography State (OpenAlex API + Offline Catalog)
  const [bibliography, setBibliography] = useState<BibliographyEntry[]>([]);
  const [bibUsedLiveApi, setBibUsedLiveApi] = useState(false);
  const [bibSearchQuery, setBibSearchQuery] = useState('');
  const [bibErrorMessage, setBibErrorMessage] = useState<string | null>(null);
  const [isGeneratingBib, setIsGeneratingBib] = useState(false);
  const [citationStyle, setCitationStyle] = useState<CitationStyle>('apa');
  const [copiedBibId, setCopiedBibId] = useState<string | null>(null);

  const handleToggleConsent = (checked: boolean) => {
    setExternalAiConsent(checked);
    setExternalConsent(checked);
  };

  const handleRunSummary = async () => {
    setIsSummarizing(true);
    try {
      const result = await generateFolderSummary(project, notes);
      setSummary(result);
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleRunBibliography = async (overrideQuery?: string) => {
    setIsGeneratingBib(true);
    setBibErrorMessage(null);
    try {
      const { entries, usedLiveApi, searchQuery, errorMessage } =
        await generateFolderBibliography(project, notes, overrideQuery);
      setBibliography(entries);
      setBibUsedLiveApi(usedLiveApi);
      if (searchQuery) setBibSearchQuery(searchQuery);
      if (errorMessage) setBibErrorMessage(errorMessage);
    } finally {
      setIsGeneratingBib(false);
    }
  };

  const getFormattedCitation = (entry: BibliographyEntry): string => {
    if (citationStyle === 'chicago') return entry.formatted_chicago;
    if (citationStyle === 'asa') return entry.formatted_asa;
    return entry.formatted_apa;
  };

  const handleCopySummary = () => {
    if (!summary) return;
    const kwList =
      summary.keywords && summary.keywords.length > 0
        ? summary.keywords
        : summary.dominant_themes;
    const text = [
      `DRAF ABSTRAK — ${summary.folder_title}`,
      '',
      summary.executive_synthesis,
      kwList.length > 0 ? `\nKata Kunci: ${kwList.join('; ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    navigator.clipboard?.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const handleCopyAllBibliography = () => {
    if (bibliography.length === 0) return;
    const allFormatted = bibliography
      .map((entry) => getFormattedCitation(entry))
      .join('\n\n');
    navigator.clipboard?.writeText(allFormatted);
    setCopiedBibId('ALL');
    setTimeout(() => setCopiedBibId(null), 2000);
  };

  const handleCopySingleCitation = (entry: BibliographyEntry) => {
    navigator.clipboard?.writeText(getFormattedCitation(entry));
    setCopiedBibId(entry.id);
    setTimeout(() => setCopiedBibId(null), 2000);
  };

  const keywordsToRender =
    summary?.keywords && summary.keywords.length > 0
      ? summary.keywords
      : summary?.dominant_themes || [];

  return (
    <div className="space-y-4">
      {/* ================================================================== */}
      {/* EXPLICIT PRIVACY DISCLOSURE & OPT-IN CONSENT BANNER (FN-02)        */}
      {/* ================================================================== */}
      <div className="p-3.5 sm:p-4 rounded-lg bg-[#F7ECDA]/70 border border-[#A66E1E]/40 text-xs text-[#221F1B] space-y-2">
        <div className="flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-[#8C5A14] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">
              Kontrol Privasi Layanan Eksternal (Gemini & OpenAlex)
            </div>
            <p className="text-[11px] text-[#3D3831] leading-relaxed">
              Secara default, data catatan tetap di browser lokal (mode ekstraktif/katalog offline). Jika Anda mengaktifkan persetujuan di bawah:
              (1) <strong>Google Gemini API</strong> (bila API Key aktif di Pengaturan → AI) menerima teks catatan folder dengan identitas informan <em>otomatis disamarkan</em> untuk catatan bertanda Anonim;
              (2) <strong>OpenAlex API</strong> hanya menerima kata kunci kueri literatur (bukan teks mentah catatan lapangan).
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={externalConsent}
            onChange={(e) => handleToggleConsent(e.target.checked)}
            className="accent-[#221F1B]"
          />
          <span className="text-xs font-medium text-[#221F1B]">
            Saya memahami dan menyetujui pengiriman data tersamarkan ke{' '}
            {hasGeminiKey ? 'Google Gemini API & OpenAlex API' : 'OpenAlex API'} pada sesi ini.
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ================================================================== */}
        {/* AI FEATURE 1: DRAF ABSTRAK FOLDER                                  */}
        {/* ================================================================== */}
        <section className="lg:col-span-6 bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-5 space-y-4">
          <div
            data-tour="ai-panel"
            className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCD5C7]"
          >
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2B5B84]" />
              <h3 className="text-sm font-semibold text-[#221F1B]">
                Draf Abstrak Folder
              </h3>
            </div>

            <button
              type="button"
              onClick={handleRunSummary}
              disabled={isSummarizing || notes.length === 0}
              className="px-3 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#C85A32]" />
              {isSummarizing ? 'Menyusun...' : 'Buat Draf Abstrak'}
            </button>
          </div>

          {!summary ? (
            <div className="py-10 text-center">
              <p className="text-xs text-[#6E665B]">
                Belum ada draf abstrak untuk {project.title}.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {summary.error_message && (
                <div className="p-2.5 rounded bg-[#F7ECDA] border border-[#A66E1E]/40 text-[11px] text-[#3D3831] flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#8C5A14] shrink-0 mt-0.5" />
                  <span>{summary.error_message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-ethno-mono text-[#6E665B]">
                <span
                  className={`px-2 py-0.5 rounded font-semibold ${
                    summary.used_live_api
                      ? 'bg-[#E2ECF5] text-[#2B5B84]'
                      : 'bg-[#EAE5D9] text-[#3D3831]'
                  }`}
                >
                  {summary.used_live_api
                    ? 'Draf AI (Gemini) — Perlu Verifikasi Peneliti'
                    : 'Ringkasan Ekstraktif Lokal (Tanpa AI)'}
                </span>

                <div className="flex items-center gap-3">
                  <span>
                    {new Date(summary.generated_at).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="flex items-center gap-1 text-[#221F1B] hover:underline cursor-pointer"
                  >
                    {copiedSummary ? (
                      <>
                        <Check className="w-3 h-3 text-[#2F6F4E]" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" /> Salin
                      </>
                    )}
                  </button>
                </div>
              </div>

              <article className="p-4 sm:p-5 rounded bg-[#F4F1EA] border border-[#DCD5C7] space-y-3">
                <div className="font-ethno-serif text-sm text-[#221F1B] leading-[1.75] whitespace-pre-line text-justify">
                  {summary.executive_synthesis}
                </div>

                {keywordsToRender.length > 0 && (
                  <div className="pt-2.5 border-t border-[#DCD5C7] text-xs font-ethno-serif text-[#3D3831]">
                    <span className="font-semibold italic text-[#221F1B]">
                      Kata Kunci:{' '}
                    </span>
                    <span className="italic">{keywordsToRender.join('; ')}</span>
                  </div>
                )}
              </article>
            </div>
          )}
        </section>

        {/* ================================================================== */}
        {/* AI FEATURE 2: BIBLIOGRAFI & PENCARIAN LITERATUR (OPENALEX API)     */}
        {/* ================================================================== */}
        <section className="lg:col-span-6 bg-[#FAF8F3] border border-[#DCD5C7] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#DCD5C7]">
            <div className="flex items-center gap-2">
              <BookMarked className="w-4 h-4 text-[#C85A32]" />
              <h3 className="text-sm font-semibold text-[#221F1B]">
                Pustaka & Bibliografi
              </h3>
            </div>

            <button
              type="button"
              onClick={() => handleRunBibliography()}
              disabled={isGeneratingBib || notes.length === 0}
              className="px-3 py-1.5 rounded bg-[#C85A32] text-[#FAF8F3] hover:bg-[#B04B25] disabled:opacity-40 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {isGeneratingBib ? 'Mencari...' : 'Cari Pustaka'}
            </button>
          </div>

          {bibErrorMessage && (
            <div className="p-2.5 rounded bg-[#F7ECDA] border border-[#A66E1E]/40 text-[11px] text-[#3D3831] flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-[#8C5A14] shrink-0 mt-0.5" />
              <span>{bibErrorMessage}</span>
            </div>
          )}

          {/* Editable Scholarly Query Bar once generated */}
          {bibSearchQuery && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunBibliography(bibSearchQuery);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#6E665B] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={bibSearchQuery}
                  onChange={(e) => setBibSearchQuery(e.target.value)}
                  placeholder="Kata kunci literatur (Indonesia / Inggris)..."
                  aria-label="Kata kunci literatur"
                  className="w-full pl-8 pr-3 py-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-xs font-ethno-mono text-[#221F1B] focus:border-[#221F1B] focus:ring-2 focus:ring-[#221F1B]/25"
                />
              </div>
              <a
                href={`https://scholar.google.com/scholar?q=${encodeURIComponent(
                  bibSearchQuery
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] hover:border-[#221F1B] text-xs font-medium text-[#2B5B84] flex items-center gap-1 shrink-0"
              >
                Google Scholar <ExternalLink className="w-3 h-3" />
              </a>
            </form>
          )}

          {bibliography.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-xs text-[#6E665B]">
                Belum ada daftar pustaka.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Zotero CSL Style Selector + Copy All + Export .bib */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-[#F4F1EA] p-1 rounded border border-[#DCD5C7]">
                  {(['apa', 'chicago', 'asa'] as CitationStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setCitationStyle(style)}
                      className={`px-2.5 py-1 rounded text-xs font-medium uppercase cursor-pointer transition ${
                        citationStyle === style
                          ? 'bg-[#221F1B] text-[#FAF8F3]'
                          : 'text-[#3D3831] hover:bg-[#EAE5D9]'
                      }`}
                    >
                      {style === 'apa'
                        ? 'APA 7th'
                        : style === 'chicago'
                        ? 'Chicago'
                        : 'ASA'}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyAllBibliography}
                    className="px-2.5 py-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] hover:bg-[#EAE5D9] text-xs font-medium flex items-center gap-1 cursor-pointer"
                  >
                    {copiedBibId === 'ALL' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#2F6F4E]" /> Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" /> Salin Semua
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      exportBibliographyToBibtex(project.title, bibliography)
                    }
                    className="px-2.5 py-1.5 rounded bg-[#221F1B] text-[#FAF8F3] hover:bg-[#3D3831] text-xs font-medium flex items-center gap-1 cursor-pointer"
                    title="Ekspor .bib untuk Zotero"
                  >
                    <Download className="w-3.5 h-3.5" />
                    .bib (Zotero)
                  </button>
                </div>
              </div>

              <div className="text-[11px] font-ethno-mono text-[#6E665B]">
                {bibliography.length} referensi ·{' '}
                {bibUsedLiveApi ? 'OpenAlex API' : 'Katalog Offline Lokal'}
              </div>

              {/* Bibliography Entries List */}
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                {bibliography.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-md bg-[#F4F1EA] border border-[#DCD5C7] space-y-2"
                  >
                    <p className="text-xs font-ethno-serif text-[#221F1B] leading-relaxed pl-4 -indent-4">
                      {getFormattedCitation(entry)}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#DCD5C7]/60 text-[11px]">
                      <span className="font-ethno-mono text-[#6E665B] truncate max-w-[200px]">
                        {typeof entry.cited_by_count === 'number'
                          ? `Sitasi: ${entry.cited_by_count}`
                          : entry.source}
                      </span>

                      <div className="flex items-center gap-3">
                        {sanitizeHttpsUrl(entry.scholar_url) && (
                          <a
                            href={sanitizeHttpsUrl(entry.scholar_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[#3D3831] hover:text-[#221F1B] flex items-center gap-1"
                          >
                            Cari di Scholar <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {sanitizeHttpsUrl(entry.doi_url) && (
                          <a
                            href={sanitizeHttpsUrl(entry.doi_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-medium text-[#3D3831] hover:text-[#221F1B] flex items-center gap-1"
                          >
                            DOI <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopySingleCitation(entry)}
                          className="font-medium text-[#2B5B84] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          {copiedBibId === entry.id ? (
                            <>
                              <Check className="w-3 h-3 text-[#2F6F4E]" /> Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" /> Salin
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
