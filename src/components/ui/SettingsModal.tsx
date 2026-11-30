import React from "react";
import type { Theme } from "../../hooks/useReaderState";
import type { NavPosition } from "./BottomNav";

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

const MODAL_THEME_CLASSES: Record<Theme, string> = {
    oled: "bg-[#0A0A0A] text-[#E5E5E5] border-white/15",
    sepia: "bg-[#F4ECD8] text-[#2C221E] border-[#2C221E]/20",
    night: "bg-[#1E293B] text-[#E2E8F0] border-white/15",
    light: "bg-[#E5E5E5] text-[#222222] border-black/20",
};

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
    const themes: {
        id: Theme;
        label: string;
        previewBg: string;
        previewText: string;
    }[] = [
        {
            id: "oled",
            label: "OLED",
            previewBg: "#000000",
            previewText: "#E5E5E5",
        },
        {
            id: "sepia",
            label: "Sepia",
            previewBg: "#F4ECD8",
            previewText: "#2C221E",
        },
        {
            id: "night",
            label: "Night",
            previewBg: "#1E293B",
            previewText: "#94A3B8",
        },
        {
            id: "light",
            label: "Light",
            previewBg: "#D3D3D3",
            previewText: "#333333",
        },
    ];

    return (
        <div
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
        >
            <div
                onClick={(e) => e.stopPropagation()}
                className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl space-y-5 transition-colors duration-300 ${MODAL_THEME_CLASSES[currentTheme]}`}
            >
                <div className="flex items-center justify-between border-b border-current/15 pb-3">
                    <h2 className="text-sm font-bold uppercase tracking-wider">
                        Reader Settings
                    </h2>
                    <button
                        onClick={onClose}
                        className="text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-lg bg-current/10 hover:bg-current/20 transition-colors"
                    >
                        Done
                    </button>
                </div>

                {/* Theme */}
                <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
                        Display Theme
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                        {themes.map((t) => (
                            <button
                                key={t.id}
                                onClick={() => setTheme(t.id)}
                                style={{
                                    backgroundColor: t.previewBg,
                                    color: t.previewText,
                                }}
                                className={`py-2.5 rounded-xl text-xs font-bold border-2 transition-all ${
                                    currentTheme === t.id
                                        ? "border-current scale-[1.03] shadow-sm"
                                        : "border-current/20 opacity-80 hover:opacity-100"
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
                        <span>Font Size (EPUB)</span>
                        <span>{currentFont}px</span>
                    </div>
                    <div className="flex items-center gap-3">
                        <button
                            onClick={() => setFont(currentFont - 1)}
                            className="px-3 py-1.5 rounded-lg bg-current/10 hover:bg-current/20 font-bold text-sm transition-colors"
                        >
                            A-
                        </button>
                        <input
                            type="range"
                            min={12}
                            max={32}
                            value={currentFont}
                            onChange={(e) => setFont(Number(e.target.value))}
                            className="flex-1 accent-current cursor-pointer"
                        />
                        <button
                            onClick={() => setFont(currentFont + 1)}
                            className="px-3 py-1.5 rounded-lg bg-current/10 hover:bg-current/20 font-bold text-sm transition-colors"
                        >
                            A+
                        </button>
                    </div>
                </div>

                {/* Brightness */}
                <div>
                    <div className="flex justify-between text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
                        <span>Screen Brightness</span>
                        <span>{brightness}%</span>
                    </div>
                    <input
                        type="range"
                        min={45}
                        max={115}
                        value={brightness}
                        onChange={(e) => setBrightness(Number(e.target.value))}
                        className="w-full accent-current cursor-pointer"
                    />
                </div>

                {/* Nav Position (optional inside reader) */}
                {navPosition && setNavPosition && (
                    <div>
                        <label className="block text-xs font-semibold uppercase tracking-wider opacity-70 mb-2">
                            Page Navigation Position
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            {(["bottom", "left", "right"] as NavPosition[]).map(
                                (pos) => (
                                    <button
                                        key={pos}
                                        onClick={() => setNavPosition(pos)}
                                        className={`py-2 rounded-xl text-xs font-bold uppercase border transition-all ${
                                            navPosition === pos
                                                ? "bg-current/20 border-current opacity-100"
                                                : "bg-current/5 border-current/20 opacity-65 hover:opacity-100"
                                        }`}
                                    >
                                        {pos}
                                    </button>
                                ),
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};
