import React, { useState } from 'react';
import {
  User,
  Lock,
  Sparkles,
  Database,
  Check,
  AlertCircle,
  LogOut,
  Download,
  RefreshCw,
} from 'lucide-react';
import type { ResearcherProfile } from '../types/fieldnotes';
import { db } from '../db/localDb';
import { getSavedGeminiKey, saveGeminiKey } from '../services/aiService';

interface SettingsModalProps {
  currentUser: ResearcherProfile;
  onClose: () => void;
  onProfileUpdated: (updated: ResearcherProfile) => void;
  onResetDemoData: () => Promise<void>;
  onLogout: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentUser,
  onClose,
  onProfileUpdated,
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

  // AI Key State
  const [apiKeyInput, setApiKeyInput] = useState(getSavedGeminiKey());

  // Status feedback
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!fullName.trim() || !email.trim()) {
      setFeedback({
        type: 'error',
        message: 'Nama lengkap dan email tidak boleh kosong.',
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
      email: email.trim().toLowerCase(),
      institution: institution.trim(),
      bio: bio.trim(),
      theoretical_lens: lens.trim(),
      initials,
    };

    await db.researchers.put(updatedProfile);

    // Update author metadata on user's notes so Graph reflects new name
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

    // Update member metadata inside projects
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

    onProfileUpdated(updatedProfile);
    setFeedback({
      type: 'success',
      message: 'Profil dan identitas peneliti berhasil diperbarui.',
    });
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const expectedCurrent = currentUser.password || 'password123';
    if (currentPassword !== expectedCurrent) {
      setFeedback({
        type: 'error',
        message: 'Kata sandi saat ini tidak sesuai.',
      });
      return;
    }

    if (newPassword.length < 6) {
      setFeedback({
        type: 'error',
        message: 'Kata sandi baru minimal harus terdiri dari 6 karakter.',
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

    const updatedProfile: ResearcherProfile = {
      ...currentUser,
      password: newPassword,
    };

    await db.researchers.put(updatedProfile);
    onProfileUpdated(updatedProfile);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setFeedback({
      type: 'success',
      message: 'Kata sandi akun berhasil diubah.',
    });
  };

  const handleSaveAiSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiKey(apiKeyInput);
    setFeedback({
      type: 'success',
      message: apiKeyInput.trim()
        ? 'Google Gemini API Key berhasil disimpan di browser Anda.'
        : 'API Key dikosongkan. Mode Offline Co-Thinker aktif.',
    });
  };

  const handleExportFullBackupJson = async () => {
    const [projects, notes, themes, links] = await Promise.all([
      db.projects.toArray(),
      db.notes.toArray(),
      db.themes.toArray(),
      db.links.toArray(),
    ]);
    const sanitizedNotes = notes.map((n) => ({
      ...n,
      informant_name: n.is_anonymized
        ? `[ANONIM: ${n.informant_code}]`
        : n.informant_name,
    }));
    const payload = {
      exported_at: new Date().toISOString(),
      user: {
        id: currentUser.id,
        full_name: currentUser.full_name,
        email: currentUser.email,
      },
      projects,
      notes: sanitizedNotes,
      themes,
      links,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fieldnotes-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="bg-[#FAF8F3] border border-[#221F1B] rounded-lg max-w-2xl w-full overflow-hidden shadow-xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 bg-[#F4F1EA] border-b border-[#DCD5C7] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#221F1B]">
            Pengaturan
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-sm text-[#6E665B] hover:text-[#221F1B] px-2 py-1"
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
              <span>AI</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('data');
                setFeedback(null);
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
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Alamat Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-mono"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Institusi / Afiliasi
                  </label>
                  <input
                    type="text"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Fokus Riset
                  </label>
                  <input
                    type="text"
                    value={lens}
                    onChange={(e) => setLens(e.target.value)}
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-serif"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Bio
                  </label>
                  <textarea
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
                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <h3 className="font-semibold text-sm text-[#221F1B]">
                    Ubah Kata Sandi Akun
                  </h3>

                  <div>
                    <label className="block font-medium text-[#3D3831] mb-1">
                      Kata Sandi Saat Ini
                    </label>
                    <input
                      type="password"
                      required
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Kata sandi saat ini"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#3D3831] mb-1">
                      Kata Sandi Baru
                    </label>
                    <input
                      type="password"
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#3D3831] mb-1">
                      Konfirmasi Kata Sandi
                    </label>
                    <input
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
                      Keluar dari akun {currentUser.email} di perangkat ini.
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

            {/* TAB 3: AI SETTINGS */}
            {activeTab === 'ai' && (
              <form onSubmit={handleSaveAiSettings} className="space-y-4">
                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Gemini API Key
                  </label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="API Key"
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] font-ethno-mono"
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-4 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold cursor-pointer"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            )}

            {/* TAB 4: DATA & BACKUP */}
            {activeTab === 'data' && (
              <div className="space-y-4">
                <div className="p-3.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] flex items-center justify-between gap-3">
                  <div className="font-semibold text-[#221F1B]">
                    Ekspor Cadangan (.json)
                  </div>
                  <button
                    type="button"
                    onClick={handleExportFullBackupJson}
                    className="px-3.5 py-2 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh
                  </button>
                </div>

                <div className="p-3.5 rounded bg-[#F9E3E3]/50 border border-[#B83A3A]/30 flex items-center justify-between gap-3">
                  <div className="font-semibold text-[#B83A3A]">
                    Reset Data Demo
                  </div>
                  <button
                    type="button"
                    onClick={onResetDemoData}
                    className="px-3.5 py-2 rounded border border-[#B83A3A] text-[#B83A3A] hover:bg-[#F9E3E3] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Reset
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
