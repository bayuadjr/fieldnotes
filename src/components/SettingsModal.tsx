import React, { useEffect, useRef, useState } from 'react';
import {
  User,
  Lock,
  Sparkles,
  Database,
  Check,
  AlertCircle,
  LogOut,
  Download,
  Upload,
  RefreshCw,
  Trash2,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';
import type {
  FieldNote,
  MediaAttachment,
  NoteLink,
  ProjectFolder,
  ResearcherProfile,
  ThemeSuggestion,
} from '../types/fieldnotes';
import { db, notifyWorkspaceChange } from '../db/localDb';
import {
  clearGeminiKey,
  getSavedGeminiKey,
  hasExternalAiConsent,
  saveGeminiKey,
  setExternalAiConsent,
} from '../services/aiService';
import { createHashedPasswordFields, verifyPassword } from '../utils/localAuth';

interface SettingsModalProps {
  currentUser: ResearcherProfile;
  onClose: () => void;
  onProfileUpdated: (updated: ResearcherProfile) => void;
  onDataRestored?: () => Promise<void>;
  onResetDemoData: () => Promise<void>;
  onLogout: () => void;
}

interface ValidatedBackupPayload {
  schema_version: number;
  exported_at: string;
  projects: ProjectFolder[];
  notes: FieldNote[];
  attachments: MediaAttachment[];
  themes: ThemeSuggestion[];
  links: NoteLink[];
}

export function validateBackupJson(raw: unknown): {
  valid: boolean;
  data?: ValidatedBackupPayload;
  error?: string;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'File JSON harus berupa objek cadangan Fieldnotes yang valid.' };
  }
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.projects) || !Array.isArray(obj.notes)) {
    return {
      valid: false,
      error: 'Struktur cadangan tidak valid: field "projects" dan "notes" berupa array wajib ada.',
    };
  }

  for (const p of obj.projects) {
    if (
      !p ||
      typeof p !== 'object' ||
      typeof (p as any).id !== 'string' ||
      typeof (p as any).title !== 'string' ||
      typeof (p as any).owner_id !== 'string' ||
      !Array.isArray((p as any).members)
    ) {
      return {
        valid: false,
        error: 'Salah satu entri di "projects" tidak memiliki struktur yang valid (id, title, owner_id, members).',
      };
    }
  }

  for (const n of obj.notes) {
    if (
      !n ||
      typeof n !== 'object' ||
      typeof (n as any).id !== 'string' ||
      typeof (n as any).project_id !== 'string' ||
      typeof (n as any).author_id !== 'string' ||
      typeof (n as any).title !== 'string'
    ) {
      return {
        valid: false,
        error: 'Salah satu entri di "notes" tidak memiliki struktur yang valid (id, project_id, author_id, title).',
      };
    }
  }

  const attachments = Array.isArray(obj.attachments)
    ? (obj.attachments as MediaAttachment[]).filter(
        (a) => a && typeof a === 'object' && typeof a.id === 'string' && typeof a.note_id === 'string'
      )
    : [];
  const themes = Array.isArray(obj.themes)
    ? (obj.themes as ThemeSuggestion[]).filter(
        (t) => t && typeof t === 'object' && typeof t.id === 'string' && typeof t.note_id === 'string'
      )
    : [];
  const links = Array.isArray(obj.links)
    ? (obj.links as NoteLink[]).filter(
        (l) =>
          l &&
          typeof l === 'object' &&
          typeof l.id === 'string' &&
          typeof l.source_note_id === 'string' &&
          typeof l.target_note_id === 'string'
      )
    : [];

  return {
    valid: true,
    data: {
      schema_version: typeof obj.schema_version === 'number' ? obj.schema_version : 1,
      exported_at: typeof obj.exported_at === 'string' ? obj.exported_at : '',
      projects: obj.projects as ProjectFolder[],
      notes: obj.notes as FieldNote[],
      attachments,
      themes,
      links,
    },
  };
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentUser,
  onClose,
  onProfileUpdated,
  onDataRestored,
  onResetDemoData,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<
    'profile' | 'security' | 'ai' | 'data'
  >('profile');

  // Profile Form State
  const [fullName, setFullName] = useState(currentUser.full_name);
  const [email, setEmail] = useState(currentUser.email);
  const [institution, setInstitution] = useState(currentUser.institution);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [lens, setLens] = useState(currentUser.theoretical_lens);

  // Password Change State
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // AI Key & Consent State (FN-02, FN-13)
  const [apiKeyInput, setApiKeyInput] = useState(() => getSavedGeminiKey());
  const [externalConsent, setExternalConsent] = useState(() => hasExternalAiConsent());

  // Data Backup / Restore / Reset Confirmation State (FN-06)
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<ValidatedBackupPayload | null>(
    null
  );
  const [isRestoring, setIsRestoring] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  // Status feedback
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const normalizedEmail = email.trim().toLowerCase();
    if (!fullName.trim() || !normalizedEmail) {
      setFeedback({
        type: 'error',
        message: 'Nama lengkap dan email tidak boleh kosong.',
      });
      return;
    }

    // Prevent duplicate email across local profiles
    const allResearchers = await db.researchers.toArray();
    const emailConflict = allResearchers.some(
      (r) => r.id !== currentUser.id && r.email.toLowerCase() === normalizedEmail
    );
    if (emailConflict) {
      setFeedback({
        type: 'error',
        message: 'Alamat email ini sudah digunakan oleh profil lokal lain.',
      });
      return;
    }

    const words = fullName.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : fullName.slice(0, 2).toUpperCase();

    const updatedProfile: ResearcherProfile = {
      ...currentUser,
      full_name: fullName.trim(),
      email: normalizedEmail,
      institution: institution.trim(),
      bio: bio.trim(),
      theoretical_lens: lens.trim(),
      initials,
    };

    await db.transaction('rw', [db.researchers, db.notes, db.projects], async () => {
      await db.researchers.put(updatedProfile);

      const myNotes = await db.notes
        .where('author_id')
        .equals(currentUser.id)
        .toArray();
      for (const n of myNotes) {
        await db.notes.update(n.id, {
          author_name: updatedProfile.full_name,
          author_initials: updatedProfile.initials,
        });
      }

      const allProjs = await db.projects.toArray();
      for (const proj of allProjs) {
        if (proj.members.some((m) => m.user_id === currentUser.id)) {
          const updatedMembers = proj.members.map((m) =>
            m.user_id === currentUser.id
              ? {
                  ...m,
                  full_name: updatedProfile.full_name,
                  institution: updatedProfile.institution,
                  initials: updatedProfile.initials,
                  theoretical_lens: updatedProfile.theoretical_lens,
                }
              : m
          );
          await db.projects.update(proj.id, {
            members: updatedMembers,
            owner_name:
              proj.owner_id === currentUser.id
                ? updatedProfile.full_name
                : proj.owner_name,
          });
        }
      }
    });

    notifyWorkspaceChange('PROFILE_UPDATED');
    onProfileUpdated(updatedProfile);
    setFeedback({
      type: 'success',
      message: 'Profil dan identitas peneliti berhasil diperbarui.',
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const { valid } = await verifyPassword(currentPassword, currentUser);
    if (!valid) {
      setFeedback({
        type: 'error',
        message: 'Kata sandi saat ini tidak sesuai.',
      });
      return;
    }

    if (newPassword.length < 8) {
      setFeedback({
        type: 'error',
        message: 'Kata sandi baru minimal harus terdiri dari 8 karakter.',
      });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setFeedback({
        type: 'error',
        message: 'Konfirmasi kata sandi baru tidak cocok.',
      });
      return;
    }

    const hashed = await createHashedPasswordFields(newPassword);
    const { password: _removed, ...rest } = currentUser;
    const updatedProfile: ResearcherProfile = {
      ...rest,
      password_hash: hashed.password_hash,
      password_salt: hashed.password_salt,
    };

    await db.researchers.put(updatedProfile);
    onProfileUpdated(updatedProfile);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setFeedback({
      type: 'success',
      message: 'Kata sandi lokal berhasil diperbarui dan di-hash dengan PBKDF2-SHA256.',
    });
  };

  const handleSaveAiSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(apiKeyInput);
    setExternalAiConsent(externalConsent);
    setFeedback({
      type: 'success',
      message: apiKeyInput.trim()
        ? 'Gemini API Key disimpan sementara di sessionStorage (otomatis terhapus saat tab ditutup atau keluar).'
        : 'API Key dikosongkan. Hanya mode lokal/ekstraktif yang aktif untuk AI.',
    });
  };

  const handleClearGeminiKey = () => {
    clearGeminiKey();
    setApiKeyInput('');
    setFeedback({
      type: 'success',
      message: 'Gemini API Key telah dihapus dari sesi browser ini.',
    });
  };

  // FN-06: Strictly scoped to currentUser, redacts anonymized note & cell informants, includes attachments
  const handleExportFullBackupJson = async () => {
    const [allProjects, allNotes, allAttachments, allThemes, allLinks] =
      await Promise.all([
        db.projects.toArray(),
        db.notes.toArray(),
        db.attachments.toArray(),
        db.themes.toArray(),
        db.links.toArray(),
      ]);

    const userProjects = allProjects.filter(
      (p) =>
        p.owner_id === currentUser.id ||
        p.members.some((m) => m.user_id === currentUser.id)
    );
    const allowedProjectIds = new Set(userProjects.map((p) => p.id));

    const userNotes = allNotes.filter((n) => allowedProjectIds.has(n.project_id));
    const allowedNoteIds = new Set(userNotes.map((n) => n.id));

    const sanitizedNotes: FieldNote[] = userNotes.map((n) => ({
      ...n,
      informant_name: n.is_anonymized
        ? `[ANONIM: ${n.informant_code || 'Informan Anonim'}]`
        : n.informant_name,
      cells: n.cells?.map((c) => ({
        ...c,
        informant_name:
          n.is_anonymized || c.is_anonymized
            ? `[ANONIM: ${n.informant_code || 'Informan Anonim'}]`
            : c.informant_name,
      })),
    }));

    const userAttachments = allAttachments.filter(
      (a) => allowedProjectIds.has(a.project_id) || allowedNoteIds.has(a.note_id)
    );
    const userThemes = allThemes.filter(
      (t) => allowedProjectIds.has(t.project_id) || allowedNoteIds.has(t.note_id)
    );
    const userLinks = allLinks.filter(
      (l) =>
        allowedProjectIds.has(l.project_id) ||
        (l.project_id === 'GLOBAL_PERSONAL' &&
          allowedNoteIds.has(l.source_note_id) &&
          allowedNoteIds.has(l.target_note_id))
    );

    const payload = {
      app: 'fieldnotes',
      schema_version: 2,
      exported_at: new Date().toISOString(),
      user: {
        id: currentUser.id,
        full_name: currentUser.full_name,
        email: currentUser.email,
      },
      projects: userProjects,
      notes: sanitizedNotes,
      attachments: userAttachments,
      themes: userThemes,
      links: userLinks,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fieldnotes-backup-${currentUser.id}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setFeedback({
      type: 'success',
      message: `Cadangan diekspor (${userProjects.length} folder, ${sanitizedNotes.length} catatan, ${userAttachments.length} lampiran) khusus untuk akun ${currentUser.email}.`,
    });
  };

  // FN-06: Safe JSON Restore/Import validation
  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setFeedback(null);
    setPendingRestore(null);
    if (!file) return;

    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setFeedback({
          type: 'error',
          message: 'File bukan JSON yang valid. Data Anda saat ini tidak diubah.',
        });
        return;
      }

      const validation = validateBackupJson(parsed);
      if (!validation.valid || !validation.data) {
        setFeedback({
          type: 'error',
          message: `${validation.error || 'Format file cadangan tidak sesuai.'} Data Anda saat ini tidak diubah.`,
        });
        return;
      }

      setPendingRestore(validation.data);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal membaca file cadangan.',
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestore) return;
    setIsRestoring(true);
    setFeedback(null);
    try {
      await db.transaction(
        'rw',
        [db.projects, db.notes, db.attachments, db.themes, db.links],
        async () => {
          if (pendingRestore.projects.length > 0) {
            await db.projects.bulkPut(pendingRestore.projects);
          }
          if (pendingRestore.notes.length > 0) {
            await db.notes.bulkPut(pendingRestore.notes);
          }
          if (pendingRestore.attachments.length > 0) {
            await db.attachments.bulkPut(pendingRestore.attachments);
          }
          if (pendingRestore.themes.length > 0) {
            await db.themes.bulkPut(pendingRestore.themes);
          }
          if (pendingRestore.links.length > 0) {
            await db.links.bulkPut(pendingRestore.links);
          }
        }
      );

      notifyWorkspaceChange('BACKUP_RESTORED');
      if (onDataRestored) {
        await onDataRestored();
      }
      setFeedback({
        type: 'success',
        message: `Cadangan berhasil dipulihkan (${pendingRestore.projects.length} folder, ${pendingRestore.notes.length} catatan, ${pendingRestore.attachments.length} lampiran).`,
      });
      setPendingRestore(null);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal memulihkan cadangan ke IndexedDB. Transaksi dibatalkan agar data tidak korup.',
      });
    } finally {
      setIsRestoring(false);
    }
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
    >
      <div className="bg-[#FAF8F3] border border-[#221F1B] rounded-lg max-w-2xl w-full overflow-hidden shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#F4F1EA] border-b border-[#DCD5C7] flex items-center justify-between">
          <h2 id="settings-modal-title" className="text-base font-semibold text-[#221F1B]">
            Pengaturan
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="text-sm text-[#6E665B] hover:text-[#221F1B] px-2 py-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Body with Sidebar Tabs */}
        <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto">
          {/* Left Navigation */}
          <div className="md:col-span-4 bg-[#F4F1EA]/70 border-b md:border-b-0 md:border-r border-[#DCD5C7] p-3 flex md:flex-col gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                setActiveTab('profile');
                setFeedback(null);
              }}
              className={`px-3 py-2 rounded text-xs font-medium flex items-center gap-2 text-left transition cursor-pointer ${
                activeTab === 'profile'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'text-[#3D3831] hover:bg-[#EAE5D9]'
              }`}
            >
              <User className="w-3.5 h-3.5 shrink-0" />
              <span>Profil</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('security');
                setFeedback(null);
              }}
              className={`px-3 py-2 rounded text-xs font-medium flex items-center gap-2 text-left transition cursor-pointer ${
                activeTab === 'security'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'text-[#3D3831] hover:bg-[#EAE5D9]'
              }`}
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Keamanan</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('ai');
                setFeedback(null);
              }}
              className={`px-3 py-2 rounded text-xs font-medium flex items-center gap-2 text-left transition cursor-pointer ${
                activeTab === 'ai'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'text-[#3D3831] hover:bg-[#EAE5D9]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>AI & Privasi</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('data');
                setFeedback(null);
                setShowResetConfirm(false);
              }}
              className={`px-3 py-2 rounded text-xs font-medium flex items-center gap-2 text-left transition cursor-pointer ${
                activeTab === 'data'
                  ? 'bg-[#221F1B] text-[#FAF8F3]'
                  : 'text-[#3D3831] hover:bg-[#EAE5D9]'
              }`}
            >
              <Database className="w-3.5 h-3.5 shrink-0" />
              <span>Data</span>
            </button>
          </div>

          {/* Right Tab Content */}
          <div className="md:col-span-8 p-6 space-y-4 text-xs overflow-y-auto">
            {feedback && (
              <div
                role={feedback.type === 'error' ? 'alert' : 'status'}
                className={`p-3 rounded border flex items-center gap-2 ${
                  feedback.type === 'success'
                    ? 'bg-[#E1EFE7] border-[#2F6F4E]/30 text-[#2F6F4E]'
                    : 'bg-[#F9E3E3] border-[#B83A3A]/30 text-[#B83A3A]'
                }`}
              >
                {feedback.type === 'success' ? (
                  <Check className="w-4 h-4 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            {/* TAB 1: EDIT PROFILE */}
            {activeTab === 'profile' && (
              <form onSubmit={handleSaveProfile} className="space-y-3.5">
                <div className="flex items-center gap-3 pb-3 border-b border-[#DCD5C7]">
                  <span
                    className="w-11 h-11 rounded-full text-sm font-ethno-mono font-bold text-white flex items-center justify-center"
                    style={{ backgroundColor: currentUser.color_hex }}
                  >
                    {currentUser.initials}
                  </span>
                  <div>
                    <div className="font-semibold text-sm text-[#221F1B]">
                      {fullName || currentUser.full_name}
                    </div>
                    <div className="font-ethno-mono text-[11px] text-[#6E665B]">
                      {email}
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="set-fullname" className="block font-medium text-[#3D3831] mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    id="set-fullname"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                  />
                </div>

                <div>
                  <label htmlFor="set-email" className="block font-medium text-[#3D3831] mb-1">
                    Alamat Email
                  </label>
                  <input
                    id="set-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-mono"
                  />
                </div>

                <div>
                  <label htmlFor="set-inst" className="block font-medium text-[#3D3831] mb-1">
                    Institusi / Afiliasi
                  </label>
                  <input
                    id="set-inst"
                    type="text"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                  />
                </div>

                <div>
                  <label htmlFor="set-lens" className="block font-medium text-[#3D3831] mb-1">
                    Fokus Riset
                  </label>
                  <input
                    id="set-lens"
                    type="text"
                    value={lens}
                    onChange={(e) => setLens(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-serif"
                  />
                </div>

                <div>
                  <label htmlFor="set-bio" className="block font-medium text-[#3D3831] mb-1">
                    Bio
                  </label>
                  <textarea
                    id="set-bio"
                    rows={2}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Bio"
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-serif"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold hover:bg-[#3D3831] cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            )}

            {/* TAB 2: SECURITY & CHANGE PASSWORD */}
            {activeTab === 'security' && (
              <div className="space-y-5">
                <div className="p-3 rounded bg-[#F7ECDA] border border-[#A66E1E]/40 text-[11px] text-[#3D3831] space-y-1">
                  <div className="font-semibold text-[#8C5A14] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Gerbang Akses Lokal Browser
                  </div>
                  <p>
                    Kata sandi di-hash lokal (PBKDF2-SHA256 + salt per profil), namun penyimpanan IndexedDB tidak terenkripsi terhadap akses fisik perangkat ini. Jangan gunakan kata sandi asli akun pribadi Anda.
                  </p>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <h3 className="font-semibold text-sm text-[#221F1B]">
                    Ubah Kata Sandi Lokal
                  </h3>

                  <div>
                    <label htmlFor="sec-cur-pass" className="block font-medium text-[#3D3831] mb-1">
                      Kata Sandi Saat Ini
                    </label>
                    <input
                      id="sec-cur-pass"
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Kata sandi saat ini"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                    />
                  </div>

                  <div>
                    <label htmlFor="sec-new-pass" className="block font-medium text-[#3D3831] mb-1">
                      Kata Sandi Baru
                    </label>
                    <input
                      id="sec-new-pass"
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimal 8 karakter"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                    />
                  </div>

                  <div>
                    <label htmlFor="sec-confirm-pass" className="block font-medium text-[#3D3831] mb-1">
                      Konfirmasi Kata Sandi
                    </label>
                    <input
                      id="sec-confirm-pass"
                      type="password"
                      required
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Konfirmasi kata sandi"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                    />
                  </div>

                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold hover:bg-[#3D3831] cursor-pointer"
                  >
                    Perbarui Kata Sandi
                  </button>
                </form>

                <div className="pt-4 border-t border-[#DCD5C7] flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-[#221F1B]">Keluar Sesi</div>
                    <div className="text-[11px] text-[#6E665B]">
                      Keluar dari profil {currentUser.email} dan hapus Gemini API Key sesi ini.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLogout}
                    className="px-3.5 py-2 rounded border border-[#B83A3A] text-[#B83A3A] hover:bg-[#F9E3E3] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar Akun
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: AI SETTINGS & PRIVACY */}
            {activeTab === 'ai' && (
              <form onSubmit={handleSaveAiSettings} className="space-y-4">
                <div className="p-3 rounded bg-[#F7ECDA] border border-[#A66E1E]/40 text-[11px] text-[#3D3831] space-y-1.5">
                  <div className="font-semibold text-[#8C5A14] flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    Transparansi Privasi AI & Penyimpanan API Key
                  </div>
                  <p>
                    • Gemini API Key disimpan <strong>hanya di sessionStorage</strong> (otomatis terhapus saat tab ditutup, keluar akun, atau reset demo) dan tidak pernah diekspor atau dicatat di log error.
                  </p>
                  <p>
                    • Saat AI eksternal diaktifkan, catatan bertanda <strong>Anonim</strong> akan otomatis disamarkan sebelum dikirim ke Google Gemini. Pencarian literatur OpenAlex hanya mengirim kueri kata kunci.
                  </p>
                </div>

                <div>
                  <label htmlFor="ai-gemini-key" className="block font-medium text-[#3D3831] mb-1">
                    Google Gemini API Key (BYOK — Sesi Browser Ini)
                  </label>
                  <input
                    id="ai-gemini-key"
                    type="password"
                    autoComplete="off"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="AIza..."
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                  />
                </div>

                <label className="flex items-start gap-2 p-3 rounded bg-[#F4F1EA] border border-[#DCD5C7] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={externalConsent}
                    onChange={(e) => setExternalConsent(e.target.checked)}
                    className="mt-0.5 accent-[#221F1B]"
                  />
                  <span className="text-[11px] text-[#221F1B]">
                    <strong>Izinkan pengiriman ke layanan eksternal (sesi ini):</strong>{' '}
                    Saya menyetujui pengiriman teks catatan tersamarkan ke Google Gemini API (jika API Key diisi) dan kueri literatur ke OpenAlex API.
                  </span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={handleClearGeminiKey}
                    className="px-3 py-2 rounded border border-[#B83A3A] text-[#B83A3A] hover:bg-[#F9E3E3] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Hapus API Key
                  </button>

                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold hover:bg-[#3D3831] cursor-pointer"
                  >
                    Simpan Pengaturan AI
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: DATA, BACKUP, RESTORE, & RESET */}
            {activeTab === 'data' && (
              <div className="space-y-4">
                {/* Export Scoped JSON Backup */}
                <div className="p-3.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[#221F1B]">
                      Ekspor Cadangan JSON (Khusus Akun Anda)
                    </div>
                    <p className="text-[11px] text-[#6E665B] mt-0.5">
                      Menyertakan folder, catatan, lampiran, tema, dan relasi milik/akses {currentUser.email}. Identitas informan bertanda Anonim tetap disamarkan.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleExportFullBackupJson}
                    className="px-3.5 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh .json
                  </button>
                </div>

                {/* Restore / Import Validated JSON Backup */}
                <div className="p-3.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#221F1B]">
                        Pulihkan / Impor Cadangan (.json)
                      </div>
                      <p className="text-[11px] text-[#6E665B] mt-0.5">
                        Memvalidasi struktur file cadangan terlebih dahulu sebelum menyimpan ke IndexedDB secara atomik. File rusak akan ditolak tanpa mengubah data yang ada.
                      </p>
                    </div>
                    <div>
                      <input
                        ref={restoreInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleSelectRestoreFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => restoreInputRef.current?.click()}
                        className="px-3.5 py-2 rounded bg-[#FAF8F3] border border-[#221F1B] text-[#221F1B] hover:bg-[#EAE5D9] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Pilih File .json
                      </button>
                    </div>
                  </div>

                  {pendingRestore && (
                    <div className="p-3 rounded bg-[#E1EFE7]/70 border border-[#2F6F4E]/40 space-y-2.5">
                      <div className="font-semibold text-[#2F6F4E]">
                        File cadangan valid dan siap dipulihkan:
                      </div>
                      <div className="text-[11px] text-[#221F1B] font-ethno-mono">
                        {pendingRestore.projects.length} folder · {pendingRestore.notes.length} catatan ·{' '}
                        {pendingRestore.attachments.length} lampiran · {pendingRestore.themes.length} tema ·{' '}
                        {pendingRestore.links.length} tautan graph
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isRestoring}
                          onClick={handleConfirmRestoreBackup}
                          className="px-3 py-1.5 rounded bg-[#2F6F4E] text-white font-semibold hover:bg-[#24573D] disabled:opacity-50 cursor-pointer"
                        >
                          {isRestoring ? 'Memulihkan...' : 'Konfirmasi Pulihkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingRestore(null)}
                          className="px-3 py-1.5 rounded bg-[#FAF8F3] border border-[#DCD5C7] text-[#3D3831] cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Reset Demo Data with Explicit Confirmation (FN-06) */}
                <div className="p-3.5 rounded bg-[#F9E3E3]/50 border border-[#B83A3A]/30 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#B83A3A]">
                        Reset Data Demo
                      </div>
                      <p className="text-[11px] text-[#3D3831] mt-0.5">
                        Menghapus seluruh data lokal di browser ini dan mengembalikan dataset demo awal.
                      </p>
                    </div>
                    {!showResetConfirm && (
                      <button
                        type="button"
                        onClick={() => setShowResetConfirm(true)}
                        className="px-3.5 py-2 rounded border border-[#B83A3A] text-[#B83A3A] hover:bg-[#F9E3E3] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Reset
                      </button>
                    )}
                  </div>

                  {showResetConfirm && (
                    <div
                      role="alertdialog"
                      aria-labelledby="reset-confirm-title"
                      className="p-3 rounded bg-[#FAF8F3] border border-[#B83A3A] space-y-2.5"
                    >
                      <div
                        id="reset-confirm-title"
                        className="font-semibold text-[#B83A3A] flex items-center gap-1.5"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        Konfirmasi Reset Total Data Lokal
                      </div>
                      <p className="text-[11px] text-[#3D3831]">
                        Tindakan ini akan <strong>menghapus permanen</strong> seluruh folder, catatan lapangan, rekaman/gambar lampiran, tautan graph, profil lokal tambahan, draf darurat, serta Gemini API Key sesi ini di browser Anda. Pastikan Anda sudah mengunduh cadangan JSON terlebih dahulu.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={onResetDemoData}
                          className="px-3.5 py-1.5 rounded bg-[#B83A3A] text-white font-semibold hover:bg-[#962D2D] cursor-pointer"
                        >
                          Ya, Hapus & Reset Data Demo
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowResetConfirm(false)}
                          className="px-3.5 py-1.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#3D3831] cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
