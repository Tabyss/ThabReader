import React, { useState } from 'react';
import { useReaderState } from '../hooks/useReaderState';
import { SettingsModal } from '../components/ui/SettingsModal';
import { AiOutlineSetting } from 'react-icons/ai';

interface LegalViewProps {
  type: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalView: React.FC<LegalViewProps> = ({ type, onBack }) => {
  const {
    theme,
    setTheme,
    fontSize,
    setFontSize,
    brightness,
    setBrightness,
  } = useReaderState();

  const [showSettings, setShowSettings] = useState(false);

  const themeClasses = {
    oled: 'bg-[#000000] text-[#E5E5E5]',
    sepia: 'bg-[#F4ECD8] text-[#2C221E]',
    night: 'bg-[#1E293B] text-[#94A3B8]',
    light: 'bg-[#D3D3D3] text-[#333333]',
  };

  const switchTab = (target: 'privacy' | 'terms') => {
    if (target === type) return;
    window.history.pushState({}, '', `/${target}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  return (
    <div
      style={{ filter: `brightness(${brightness}%)` }}
      className={`min-h-screen p-6 transition-colors duration-300 ${themeClasses[theme]}`}
    >
      <div className="max-w-3xl mx-auto">
        {/* Header matching ShelfView */}
        <header className="flex justify-between items-center pb-4 mb-4">
          <div
            onClick={onBack}
            className="flex items-center gap-3 cursor-pointer"
          >
            <span
              aria-hidden="true"
              className="w-7 h-7 bg-current shrink-0 transition-colors duration-300"
              style={{
                WebkitMaskImage: 'url(/favicon.svg)',
                maskImage: 'url(/favicon.svg)',
                WebkitMaskRepeat: 'no-repeat',
                maskRepeat: 'no-repeat',
                WebkitMaskPosition: 'center',
                maskPosition: 'center',
                WebkitMaskSize: 'contain',
                maskSize: 'contain',
              }}
            />
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              ThabReader
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSettings(true)}
              title="Reader Settings"
              className="w-max bg-current/10 hover:bg-current/20 border border-current/25 px-2.5 py-2 rounded-full font-semibold transition-colors"
            >
              <AiOutlineSetting size={18} />
            </button>
            <button
              onClick={onBack}
              className="bg-current/10 hover:bg-current/20 border border-current/25 px-3.5 py-2 rounded-full text-[0.7rem] font-bold uppercase tracking-wider transition-colors"
            >
              &larr; Library
            </button>
          </div>
        </header>

        {/* Tab Bar matching ShelfView */}
        <div className="flex gap-6 border-b border-current/25 mb-6 overflow-x-auto">
          <button
            onClick={() => switchTab('privacy')}
            className={`pb-3 text-[0.75rem] font-bold uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
              type === 'privacy'
                ? 'border-current opacity-100'
                : 'border-transparent opacity-50 hover:opacity-90'
            }`}
          >
            Privacy Policy
          </button>
          <button
            onClick={() => switchTab('terms')}
            className={`pb-3 text-[0.75rem] font-bold uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
              type === 'terms'
                ? 'border-current opacity-100'
                : 'border-transparent opacity-50 hover:opacity-90'
            }`}
          >
            Terms of Service
          </button>
        </div>

        {/* Content Card matching DriveBookItem / HighlightsTab cards */}
        {type === 'privacy' ? (
          <article className="rounded-2xl border border-current/25 bg-current/3 p-5 sm:p-7 space-y-5 text-xs sm:text-sm leading-relaxed">
            <div className="border-b border-current/15 pb-4">
              <span className="inline-block px-2.5 py-0.5 mb-2 rounded-md border border-current/25 text-[0.65rem] font-bold uppercase tracking-wider opacity-75">
                Legal &amp; Data Compliance
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Privacy Policy
              </h2>
              <p className="text-xs opacity-60 mt-1">
                Effective Date: November 30, 2026
              </p>
            </div>

            <p className="opacity-90">
              <strong>ThabReader</strong> (accessible at{' '}
              <a
                href="https://reader.thabys.my.id/"
                className="underline font-semibold"
              >
                https://reader.thabys.my.id/
              </a>
              ) is a client-side progressive web application designed for
              reading EPUB and PDF documents offline. This Privacy Policy
              explains how ThabReader accesses, uses, stores, and protects user
              data when you connect your Google account.
            </p>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                1. Information We Access
              </h3>
              <p className="opacity-90">
                When you choose to connect Google Drive, ThabReader requests
                read-only authorization via the{' '}
                <code className="px-1.5 py-0.5 rounded bg-current/10 text-[0.75em]">
                  https://www.googleapis.com/auth/drive.readonly
                </code>{' '}
                scope. Through this permission, the application accesses:
              </p>
              <ul className="list-disc pl-5 space-y-1.5 opacity-90">
                <li>
                  File metadata (file ID, file name, and MIME type) for EPUB and
                  PDF files located inside your <strong>&ldquo;Books&rdquo;</strong>{' '}
                  folder on Google Drive.
                </li>
                <li>
                  The binary content of the specific EPUB or PDF files you
                  explicitly choose to download for offline reading.
                </li>
              </ul>
              <p className="opacity-90">
                ThabReader does <strong>not</strong> access, modify, upload, or
                delete any files in your Google Drive, nor does it collect your
                Google account password.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                2. How We Use Your Information
              </h3>
              <p className="opacity-90">
                Accessed Google Drive data is used exclusively to display your
                available e-books in the Drive tab and download selected files
                into your browser for offline reading, in-book search, and
                personal text highlighting.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                3. Data Storage &amp; Security
              </h3>
              <p className="opacity-90">
                ThabReader operates entirely within your web browser without an
                external backend database. OAuth access tokens are held strictly
                in volatile browser memory during your active session.
                Downloaded EPUB/PDF files, cover thumbnails, reading progress,
                and highlights are stored locally on your own device via browser
                IndexedDB and LocalStorage.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                4. Data Sharing &amp; Third Parties
              </h3>
              <p className="opacity-90">
                We do <strong>not</strong> sell, rent, trade, or transfer your
                Google user data or downloaded documents to any third parties,
                advertisers, or external servers.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                5. Google API Services User Data Policy Compliance
              </h3>
              <p className="opacity-90">
                ThabReader&apos;s use and transfer to any other app of
                information received from Google APIs will adhere to the{' '}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  Google API Services User Data Policy
                </a>
                , including the Limited Use requirements.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                6. Data Retention &amp; Revoking Access
              </h3>
              <p className="opacity-90">
                You may delete any locally stored book and its associated
                highlights at any time using the Delete button inside ThabReader
                or by clearing your browser site data. You can also revoke
                ThabReader&apos;s access to your Google Drive at any time via
                your{' '}
                <a
                  href="https://myaccount.google.com/permissions"
                  target="_blank"
                  rel="noreferrer"
                  className="underline font-semibold"
                >
                  Google Account Permissions
                </a>{' '}
                page.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                7. Contact
              </h3>
              <p className="opacity-90">
                If you have any questions about this Privacy Policy, please
                contact the developer at{' '}
                <a
                  href="mailto:shabbahatha86@gmail.com"
                  className="underline font-semibold"
                >
                  shabbahatha86@gmail.com
                </a>
                .
              </p>
            </section>
          </article>
        ) : (
          <article className="rounded-2xl border border-current/25 bg-current/3 p-5 sm:p-7 space-y-5 text-xs sm:text-sm leading-relaxed">
            <div className="border-b border-current/15 pb-4">
              <span className="inline-block px-2.5 py-0.5 mb-2 rounded-md border border-current/25 text-[0.65rem] font-bold uppercase tracking-wider opacity-75">
                Usage Agreement
              </span>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                Terms of Service
              </h2>
              <p className="text-xs opacity-60 mt-1">
                Effective Date: November 30, 2026
              </p>
            </div>

            <p className="opacity-90">
              By accessing or using <strong>ThabReader</strong> (
              <a
                href="https://reader.thabys.my.id/"
                className="underline font-semibold"
              >
                https://reader.thabys.my.id/
              </a>
              ), you agree to be bound by these Terms of Service.
            </p>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                1. Use of Service
              </h3>
              <p className="opacity-90">
                ThabReader is provided &ldquo;as is&rdquo; for personal,
                non-commercial document reading. You are solely responsible for
                ensuring you have the legal right to access and read any EPUB or
                PDF files imported from your Google Drive.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                2. Local Storage &amp; Data Responsibility
              </h3>
              <p className="opacity-90">
                All downloaded books, reading progress, and annotations are
                stored locally in your browser&apos;s IndexedDB and
                LocalStorage. We are not liable for data loss resulting from
                clearing browser storage, device failure, or uninstalling the
                application.
              </p>
            </section>

            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider opacity-75">
                3. Changes to Terms
              </h3>
              <p className="opacity-90">
                We may update these Terms of Service from time to time.
                Continued use of ThabReader after updates constitutes acceptance
                of the revised terms.
              </p>
            </section>
          </article>
        )}
      </div>

      {showSettings && (
        <SettingsModal
          currentTheme={theme}
          setTheme={setTheme}
          currentFont={fontSize}
          setFont={setFontSize}
          brightness={brightness}
          setBrightness={setBrightness}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};