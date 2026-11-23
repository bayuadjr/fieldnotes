import React, { useState } from 'react';
import {
  BookOpen,
  LogIn,
  UserPlus,
  Eye,
  EyeOff,
  AlertCircle,
} from 'lucide-react';
import type { ResearcherProfile } from '../types/fieldnotes';
import { db } from '../db/localDb';

interface AuthGateProps {
  researchers: ResearcherProfile[];
  onAuthenticated: (profile: ResearcherProfile) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  researchers,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login State
  const [loginEmail, setLoginEmail] = useState('bayu@fieldnotes.id');
  const [loginPassword, setLoginPassword] = useState('password123');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Register State
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [institution, setInstitution] = useState('');
  const [lens, setLens] = useState('');

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const normalizedEmail = loginEmail.trim().toLowerCase();
    const matched = researchers.find(
      (r) => r.email.toLowerCase() === normalizedEmail
    );

    if (!matched) {
      setAuthError(
        'Email tidak terdaftar. Silakan periksa kembali atau daftar akun baru.'
      );
      return;
    }

    const expectedPass = matched.password || 'password123';
    if (loginPassword !== expectedPass) {
      setAuthError('Kata sandi yang Anda masukkan salah.');
      return;
    }

    onAuthenticated(matched);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const normalizedEmail = regEmail.trim().toLowerCase();
    if (!fullName.trim() || !normalizedEmail || !regPassword) {
      setAuthError('Mohon lengkapi nama, email, dan kata sandi.');
      return;
    }

    if (regPassword.length < 6) {
      setAuthError('Kata sandi minimal terdiri dari 6 karakter.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setAuthError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    const exists = researchers.some(
      (r) => r.email.toLowerCase() === normalizedEmail
    );
    if (exists) {
      setAuthError('Email ini sudah terdaftar. Silakan masuk melalui tab Masuk.');
      return;
    }

    const words = fullName.trim().split(/\s+/);
    const initials =
      words.length >= 2
        ? `${words[0][0]}${words[1][0]}`.toUpperCase()
        : fullName.slice(0, 2).toUpperCase();

    const newProfile: ResearcherProfile = {
      id: `res_${Date.now()}`,
      full_name: fullName.trim(),
      email: normalizedEmail,
      password: regPassword,
      institution: institution.trim() || 'Peneliti Etnografi',
      color_hex: '#2B5B84',
      initials,
      theoretical_lens:
        lens.trim() || 'Observasi Partisipatoris & Etnografi Reflektif',
      created_at: new Date().toISOString(),
    };

    await db.researchers.put(newProfile);
    onAuthenticated(newProfile);
  };

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#221F1B] flex flex-col justify-between p-6 md:p-12">
      {/* Top Header */}
      <header className="max-w-5xl w-full mx-auto flex items-center justify-between border-b border-[#221F1B] pb-4">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded bg-[#221F1B] text-[#FAF8F3] flex items-center justify-center">
            <BookOpen className="w-4 h-4" />
          </div>
          <span className="font-ethno-serif font-semibold text-lg tracking-tight">
            Fieldnotes
          </span>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-5xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        {/* Left Editorial Column */}
        <div className="lg:col-span-6 space-y-4">
          <h1 className="text-3xl md:text-5xl font-ethno-serif font-normal leading-[1.12] text-[#221F1B]">
            Catatan lapangan untuk riset individu dan tim.
          </h1>
          <p className="text-sm md:text-base font-ethno-serif text-[#3D3831] leading-relaxed">
            Ruang kerja etnografi yang terstruktur, dari observasi lapangan hingga
            penyusunan pustaka.
          </p>
        </div>

        {/* Right Email & Password Login / Register Form */}
        <div className="lg:col-span-6">
          <div className="bg-[#FAF8F3] border border-[#221F1B] rounded-lg p-6 md:p-7 shadow-xs">
            {/* Mode Switch Tabs */}
            <div className="grid grid-cols-2 gap-1 p-1 rounded bg-[#F4F1EA] border border-[#DCD5C7] mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setAuthError(null);
                }}
                className={`py-2 rounded text-xs font-semibold transition cursor-pointer ${
                  mode === 'login'
                    ? 'bg-[#221F1B] text-[#FAF8F3]'
                    : 'text-[#3D3831] hover:bg-[#EAE5D9]'
                }`}
              >
                Masuk Akun
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setAuthError(null);
                }}
                className={`py-2 rounded text-xs font-semibold transition cursor-pointer ${
                  mode === 'register'
                    ? 'bg-[#221F1B] text-[#FAF8F3]'
                    : 'text-[#3D3831] hover:bg-[#EAE5D9]'
                }`}
              >
                Daftar Baru
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded bg-[#F9E3E3] border border-[#B83A3A]/30 text-xs text-[#B83A3A] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Alamat Email
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3.5 py-2.5 rounded bg-[#F4F1EA] border border-[#DCD5C7] focus:border-[#221F1B] focus:outline-none text-[#221F1B] font-ethno-mono text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Kata sandi"
                      className="w-full px-3.5 py-2.5 pr-10 rounded bg-[#F4F1EA] border border-[#DCD5C7] focus:border-[#221F1B] focus:outline-none text-[#221F1B] font-ethno-mono text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-[#6E665B] hover:text-[#221F1B]"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold flex items-center justify-center gap-2 hover:bg-[#3D3831] cursor-pointer transition"
                >
                  <LogIn className="w-4 h-4" />
                  Masuk
                </button>

                <div className="pt-3 border-t border-[#DCD5C7] text-[11px] text-[#6E665B] space-y-1">
                  <div className="font-medium text-[#3D3831]">Akun demo:</div>
                  <div className="font-ethno-mono">
                    bayu@fieldnotes.id · andi@fieldnotes.id · citra@fieldnotes.id
                  </div>
                  <div className="font-ethno-mono">Sandi: password123</div>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRegisterSubmit} className="space-y-3.5 text-xs">
                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama lengkap"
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
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-mono"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-medium text-[#3D3831] mb-1">
                      Kata Sandi
                    </label>
                    <input
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min. 6 karakter"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#3D3831] mb-1">
                      Konfirmasi Sandi
                    </label>
                    <input
                      type="password"
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Ulangi kata sandi"
                      className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Institusi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={institution}
                    onChange={(e) => setInstitution(e.target.value)}
                    placeholder="Institusi"
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B]"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#3D3831] mb-1">
                    Fokus Riset (Opsional)
                  </label>
                  <input
                    type="text"
                    value={lens}
                    onChange={(e) => setLens(e.target.value)}
                    placeholder="Fokus riset"
                    className="w-full px-3 py-2 rounded bg-[#F4F1EA] border border-[#DCD5C7] text-[#221F1B] font-ethno-serif"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 rounded bg-[#221F1B] text-[#FAF8F3] font-semibold flex items-center justify-center gap-2 hover:bg-[#3D3831] cursor-pointer mt-2"
                >
                  <UserPlus className="w-4 h-4" />
                  Daftar & Masuk
                </button>
              </form>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="max-w-5xl w-full mx-auto pt-4 border-t border-[#DCD5C7] flex flex-wrap items-center justify-between text-xs text-[#6E665B]">
        <span>Fieldnotes</span>
      </footer>
    </div>
  );
};
