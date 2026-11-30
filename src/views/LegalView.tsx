import React from 'react';
import { useReaderState } from '../hooks/useReaderState';

interface LegalViewProps {
  type: 'privacy' | 'terms';
  onBack: () => void;
}

export const LegalView: React.FC<LegalViewProps> = ({ type, onBack }) => {
  const { theme } = useReaderState();

  const themeClasses = {
    oled: 'bg-[#000000] text-[#E5E5E5]',
    sepia: 'bg-[#F4ECD8] text-[#2C221E]',
    night: 'bg-[#1E293B] text-[#94A3B8]',
    light: 'bg-[#D3D3D3] text-[#333333]',
  };

  return (
    <div className={`min-h-screen p-6 sm:p-10 transition-colors ${themeClasses[theme]}`}>
      <div className="max-w-2xl mx-auto space-y-6">
        <button
          onClick={onBack}
          className="text-xs font-bold uppercase tracking-wider px-3 py-1.5 rounded-lg border border-current/25 hover:bg-current/10"
        >
          &larr; Back to ThabReader
        </button>

        {type === 'privacy' ? (
          <article className="space-y-4 text-sm leading-relaxed">
            <h1 className="text-2xl font-bold">Privacy Policy — ThabReader</h1>
            <p className="text-xs opacity-60">Last updated: November 2026</p>
            <p>
              <strong>ThabReader</strong> is a client-side progressive web application for reading
              EPUB and PDF files offline. We respect your privacy and do not operate any backend
              server that collects, stores, or sells your personal data.
            </p>
            <h2 className="text-base font-bold pt-2">1. Google Drive Access</h2>
            <p>
              ThabReader requests read-only access (<code>drive.readonly</code>) to your Google
              Drive solely to list and download EPUB and PDF files stored in your{' '}
              <strong>"Books"</strong> folder directly into your browser&apos;s local storage
              (IndexedDB). Access tokens remain in memory during your active session and are never
              transmitted to third-party servers.
            </p>
            <h2 className="text-base font-bold pt-2">2. Local Data Storage</h2>
            <p>
              All downloaded books, reading progress, bookmarks, and highlights are stored locally
              on your device using IndexedDB and LocalStorage. Deleting a book or clearing your
              browser data permanently removes this information.
            </p>
          </article>
        ) : (
          <article className="space-y-4 text-sm leading-relaxed">
            <h1 className="text-2xl font-bold">Terms of Service — ThabReader</h1>
            <p className="text-xs opacity-60">Last updated: November 2026</p>
            <p>
              By accessing or using <strong>ThabReader</strong>, you agree to these Terms of
              Service.
            </p>
            <h2 className="text-base font-bold pt-2">1. Use of Service</h2>
            <p>
              ThabReader is provided &ldquo;as is&rdquo; for personal, non-commercial document
              reading. You are solely responsible for ensuring you have the legal right to access
              and read any EPUB or PDF files imported from your Google Drive.
            </p>
            <h2 className="text-base font-bold pt-2">2. Limitation of Liability</h2>
            <p>
              Because all files and annotations are stored locally in your browser, we are not
              responsible for data loss resulting from clearing browser cache or device failure.
            </p>
          </article>
        )}
      </div>
    </div>
  );
};