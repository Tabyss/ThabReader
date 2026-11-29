import React from 'react';
import type { Theme } from '../../hooks/useReaderState';
import type { NavPosition } from './BottomNav';

interface SettingsModalProps {
  currentTheme: Theme;
  setTheme: (theme: Theme) => void;
  currentFont: number;
  setFont: (size: number) => void;
  brightness: number;
  setBrightness: (val: number) => void;
  navPosition?: NavPosition;
  setNavPosition?: (pos: NavPosition) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  currentTheme,
  setTheme,
  currentFont,
  setFont,
  brightness,
  setBrightness,
  navPosition,
  setNavPosition,
  onClose,
}) => {
  const themes: { id: Theme; label: string; previewBg: string; previewText: string }[] = [
    { id: 'oled', label: 'OLED', previewBg: '#000000', previewText: '#E5E5E5' },
    { id: 'sepia', label: 'Sepia', previewBg: '#F4ECD8', previewText: '#2C221E' },
    { id: 'night', label: 'Night', previewBg: '#1E293B', previewText: '#94A3B8' },
    { id: 'light', label: 'Light', previewBg: '#D3D3D3', previewText: '#333333' },
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-neutral-900 text-neutral-100 border border-white/15 p-5 shadow-2xl space-y-5"
      >
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="text-sm font-bold uppercase tracking-wider">Reader Settings</h2>
          <button
            onClick={onClose}
            className="text-xs px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20"
          >
            Selesai
          </button>
        </div>

        {/* Theme */}
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
            Tema Tampilan
          </label>
          <div className="grid grid-cols-4 gap-2">
            {themes.map((t) => (
              <button
                key={t.id}
                onClick={() => setTheme(t.id)}
                style={{ backgroundColor: t.previewBg, color: t.previewText }}
                className={`py-2.5 rounded-xl text-xs font-bold border-2 transition-all ${
                  currentTheme === t.id ? 'border-amber-400 scale-[1.03]' : 'border-white/15 opacity-80'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Font Size */}
        <div>
          <div className="flex justify-between text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
            <span>Ukuran Huruf (EPUB)</span>
            <span>{currentFont}px</span>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setFont(currentFont - 1)}
              className="px-3 py-1.5 rounded-lg bg-white/10 font-bold text-sm"
            >
              A-
            </button>
            <input
              type="range"
              min={12}
              max={32}
              value={currentFont}
              onChange={(e) => setFont(Number(e.target.value))}
              className="flex-1 accent-amber-400"
            />
            <button
              onClick={() => setFont(currentFont + 1)}
              className="px-3 py-1.5 rounded-lg bg-white/10 font-bold text-sm"
            >
              A+
            </button>
          </div>
        </div>

        {/* Brightness */}
        <div>
          <div className="flex justify-between text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
            <span>Kecerahan Layar</span>
            <span>{brightness}%</span>
          </div>
          <input
            type="range"
            min={45}
            max={115}
            value={brightness}
            onChange={(e) => setBrightness(Number(e.target.value))}
            className="w-full accent-amber-400"
          />
        </div>

        {/* Nav Position (opsional saat di dalam reader) */}
        {navPosition && setNavPosition && (
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
              Posisi Navigasi Halaman
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(['bottom', 'left', 'right'] as NavPosition[]).map((pos) => (
                <button
                  key={pos}
                  onClick={() => setNavPosition(pos)}
                  className={`py-2 rounded-xl text-xs font-bold uppercase border ${
                    navPosition === pos
                      ? 'bg-white text-black border-white'
                      : 'bg-white/5 border-white/15 opacity-75'
                  }`}
                >
                  {pos}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};