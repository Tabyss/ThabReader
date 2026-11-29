import { keys, set, del, get } from "idb-keyval";
import { useState, useEffect, useMemo, useCallback } from "react";
import type { BookMeta } from "../../App";
import {
    initGoogleAuth,
    fetchDriveFiles,
    downloadDriveFile,
    DriveServiceError,
} from "../../services/gdriveAuth";
import { useReaderState } from "../../hooks/useReaderState";
import type { BookHighlight } from "../../hooks/useHighlights";
import { SettingsModal } from "../../components/ui/SettingsModal";
import DriveTab from "./components/DriveTab";
import LocalTab from "./components/LocalTab";
import HighlightsTab, {
    type ShelfHighlightItem,
} from "./components/HighlightsTab";
import {
    AiOutlineCloudSync,
    AiOutlineSync,
    AiOutlineSetting,
} from "react-icons/ai";

interface ShelfViewProps {
    onOpenBook: (book: BookMeta) => void;
}

export const ShelfView: React.FC<ShelfViewProps> = ({ onOpenBook }) => {
    const [activeTab, setActiveTab] = useState<
        "local" | "drive" | "highlights"
    >("local");
    const [localBooks, setLocalBooks] = useState<BookMeta[]>([]);
    const [driveBooks, setDriveBooks] = useState<BookMeta[]>([]);
    const [allHighlights, setAllHighlights] = useState<ShelfHighlightItem[]>(
        [],
    );
    const [searchQuery, setSearchQuery] = useState("");
    const [token, setToken] = useState<string | null>(null);
    const [isSyncing, setIsSyncing] = useState(false);
    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [showSettings, setShowSettings] = useState(false);
    const [bannerError, setBannerError] = useState<string | null>(null);

    const {
        theme,
        setTheme,
        fontSize,
        setFontSize,
        brightness,
        setBrightness,
    } = useReaderState();

    const loadAllData = useCallback(async () => {
        const storedKeys = await keys();

        // 1. Muat daftar buku lokal
        let parsedLocal: BookMeta[] = [];
        const localMeta = localStorage.getItem("ThabReader-library");
        if (localMeta) {
            const rawLocal: BookMeta[] = JSON.parse(localMeta);
            parsedLocal = rawLocal.filter((book) =>
                storedKeys.includes(book.id),
            );
            setLocalBooks(parsedLocal);
        }

        // 2. Muat daftar buku Drive
        let parsedDrive: BookMeta[] = [];
        const driveMeta = localStorage.getItem("ThabReader-drive-library");
        if (driveMeta) {
            parsedDrive = JSON.parse(driveMeta);
            setDriveBooks(parsedDrive);
        }

        // Peta metadata buku untuk mencocokkan judul & mimeType
        const bookMap = new Map<string, BookMeta>();
        [...parsedDrive, ...parsedLocal].forEach((b) => bookMap.set(b.id, b));

        // 3. Muat seluruh highlight dari IndexedDB (*-highlights)
        const highlightKeys = storedKeys.filter(
            (k): k is string =>
                typeof k === "string" && k.endsWith("-highlights"),
        );

        const collected: ShelfHighlightItem[] = [];
        for (const hKey of highlightKeys) {
            const bookId = hKey.replace(/-highlights$/, "");
            const items = await get<BookHighlight[]>(hKey);
            if (!Array.isArray(items)) continue;

            const meta = bookMap.get(bookId);
            items.forEach((hl) => {
                collected.push({
                    ...hl,
                    bookName: meta?.name || "Buku Lokal",
                    mimeType:
                        meta?.mimeType ||
                        (hl.page ? "application/pdf" : "application/epub+zip"),
                });
            });
        }

        collected.sort((a, b) => b.createdAt - a.createdAt);
        setAllHighlights(collected);
    }, []);

    useEffect(() => {
        void loadAllData();
    }, [loadAllData]);

    const handleGoogleLogin = () => {
        setIsSyncing(true);
        setBannerError(null);

        initGoogleAuth(
            async (accessToken) => {
                setToken(accessToken);
                try {
                    const response = await fetchDriveFiles(accessToken);
                    const files = response.files || [];
                    setDriveBooks(files);
                    localStorage.setItem(
                        "ThabReader-drive-library",
                        JSON.stringify(files),
                    );
                    setActiveTab("drive");
                } catch (error) {
                    if (
                        error instanceof DriveServiceError &&
                        error.code === "AUTH_EXPIRED"
                    ) {
                        setToken(null);
                    }
                    setBannerError(
                        error instanceof Error
                            ? error.message
                            : "Gagal sinkronisasi Drive.",
                    );
                } finally {
                    setIsSyncing(false);
                }
            },
            (authErr) => {
                setIsSyncing(false);
                setBannerError(authErr.message);
            },
        );
    };

    const handleDownloadBook = async (book: BookMeta) => {
        setBannerError(null);

        const startDownload = async (
            accessToken: string,
            allowRetry = true,
        ) => {
            setDownloadingId(book.id);
            try {
                const blob = await downloadDriveFile(accessToken, book.id);
                await set(book.id, blob);

                setLocalBooks((prevLocal) => {
                    if (prevLocal.some((b) => b.id === book.id))
                        return prevLocal;
                    const updatedLibrary = [...prevLocal, book];
                    localStorage.setItem(
                        "ThabReader-library",
                        JSON.stringify(updatedLibrary),
                    );
                    return updatedLibrary;
                });

                setActiveTab("local");
            } catch (error) {
                if (
                    allowRetry &&
                    error instanceof DriveServiceError &&
                    error.code === "AUTH_EXPIRED"
                ) {
                    setToken(null);
                    initGoogleAuth(
                        (freshToken) => {
                            setToken(freshToken);
                            startDownload(freshToken, false);
                        },
                        (authErr) => {
                            setDownloadingId(null);
                            setBannerError(authErr.message);
                        },
                    );
                    return;
                }
                setBannerError(
                    error instanceof Error
                        ? error.message
                        : "Gagal mengunduh file.",
                );
            } finally {
                setDownloadingId(null);
            }
        };

        if (!token) {
            initGoogleAuth(
                (accessToken) => {
                    setToken(accessToken);
                    startDownload(accessToken);
                },
                (authErr) => setBannerError(authErr.message),
            );
        } else {
            startDownload(token);
        }
    };

    const handleOpenLocalBook = async (book: BookMeta) => {
        const existingBlob = await get(book.id);
        if (existingBlob) {
            onOpenBook(book);
        } else {
            setBannerError(
                "File buku tidak ditemukan di penyimpanan lokal. Silakan unduh ulang.",
            );
        }
    };

    const handleDeleteLocalBook = async (
        e: React.MouseEvent,
        bookId: string,
    ) => {
        e.stopPropagation();
        if (
            !window.confirm(
                "Hapus buku ini beserta cache lokasinya dari perangkat?",
            )
        )
            return;

        try {
            await del(bookId);
            await del(`${bookId}-locations`);
            await del(`${bookId}-highlights`);
            localStorage.removeItem(`${bookId}-cfi`);
            localStorage.removeItem(`${bookId}-pdf-page`);

            setLocalBooks((prev) => {
                const updatedLibrary = prev.filter((b) => b.id !== bookId);
                localStorage.setItem(
                    "ThabReader-library",
                    JSON.stringify(updatedLibrary),
                );
                return updatedLibrary;
            });
            setAllHighlights((prev) => prev.filter((h) => h.bookId !== bookId));
        } catch {
            setBannerError("Gagal menghapus buku dari penyimpanan lokal.");
        }
    };

    // Aksi langsung dari tab Highlights
    const handleJumpToHighlight = async (item: ShelfHighlightItem) => {
        const blob = await get<Blob>(item.bookId);
        if (!blob) {
            setBannerError(
                "Buku belum tersedia di perangkat. Unduh dari tab Drive terlebih dahulu.",
            );
            return;
        }

        if (item.cfiRange) {
            localStorage.setItem(`${item.bookId}-cfi`, item.cfiRange);
        }
        if (item.page) {
            localStorage.setItem(`${item.bookId}-pdf-page`, String(item.page));
        }

        onOpenBook({
            id: item.bookId,
            name: item.bookName,
            mimeType: item.mimeType,
        });
    };

    const handleUpdateShelfHighlight = async (
        bookId: string,
        highlightId: string,
        patch: Partial<Pick<BookHighlight, "comment" | "color">>,
    ) => {
        const storageKey = `${bookId}-highlights`;
        const existing = (await get<BookHighlight[]>(storageKey)) || [];
        const updated = existing.map((h) =>
            h.id === highlightId ? { ...h, ...patch } : h,
        );
        await set(storageKey, updated);

        setAllHighlights((prev) =>
            prev.map((h) => (h.id === highlightId ? { ...h, ...patch } : h)),
        );
    };

    const handleDeleteShelfHighlight = async (
        bookId: string,
        highlightId: string,
    ) => {
        const storageKey = `${bookId}-highlights`;
        const existing = (await get<BookHighlight[]>(storageKey)) || [];
        const updated = existing.filter((h) => h.id !== highlightId);
        await set(storageKey, updated);

        setAllHighlights((prev) => prev.filter((h) => h.id !== highlightId));
    };

    const filteredLocalBooks = useMemo(
        () =>
            localBooks.filter((b) =>
                b.name.toLowerCase().includes(searchQuery.toLowerCase()),
            ),
        [localBooks, searchQuery],
    );

    const filteredDriveBooks = useMemo(
        () =>
            driveBooks.filter((b) =>
                b.name.toLowerCase().includes(searchQuery.toLowerCase()),
            ),
        [driveBooks, searchQuery],
    );

    const filteredHighlights = useMemo(() => {
        const q = searchQuery.toLowerCase();
        if (!q) return allHighlights;
        return allHighlights.filter(
            (h) =>
                h.quote.toLowerCase().includes(q) ||
                h.comment.toLowerCase().includes(q) ||
                h.bookName.toLowerCase().includes(q),
        );
    }, [allHighlights, searchQuery]);

    const shelfThemeClasses = {
        oled: "bg-[#000000] text-[#E5E5E5]",
        sepia: "bg-[#F4ECD8] text-[#2C221E]",
        night: "bg-[#1E293B] text-[#94A3B8]",
        light: "bg-[#D3D3D3] text-[#333333]",
    };

    return (
        <div
            style={{ filter: `brightness(${brightness}%)` }}
            className={`min-h-screen p-6 mx-auto transition-colors duration-300 ${shelfThemeClasses[theme]}`}
        >
            <header className="flex justify-between items-center pb-4 mb-4">
                <h1 className="text-3xl font-bold tracking-tight">
                    ThabReader
                </h1>
                <div className="flex items-center gap-2">
                    <button
                        onClick={() => setShowSettings(true)}
                        title="Reader Settings"
                        className="w-max bg-current/10 hover:bg-current/20 border border-current/25 px-2.5 py-2 rounded-full font-semibold transition-colors"
                    >
                        <AiOutlineSetting size={18} />
                    </button>
                    <button
                        onClick={handleGoogleLogin}
                        disabled={isSyncing}
                        title="Sync Google Drive"
                        className="w-max bg-[#333333] hover:bg-[#222222] border border-[#333333] text-white px-2.5 py-2 rounded-full font-semibold transition-colors disabled:opacity-50"
                    >
                        {isSyncing ? (
                            <AiOutlineSync className="animate-spin" size={18} />
                        ) : (
                            <AiOutlineCloudSync size={18} />
                        )}
                    </button>
                </div>
            </header>

            {bannerError && (
                <div className="mb-4 px-4 py-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-xs flex justify-between items-center">
                    <span>{bannerError}</span>
                    <button
                        onClick={() => setBannerError(null)}
                        className="font-bold ml-4"
                    >
                        &times;
                    </button>
                </div>
            )}

            {/* Search Buku & Highlight */}
            <div className="mb-4">
                <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                        activeTab === "highlights"
                            ? "Cari kutipan, komentar, atau judul buku..."
                            : "Cari judul buku di Library atau Drive..."
                    }
                    className="w-full sm:max-w-sm text-xs px-3.5 py-2 rounded-xl bg-current/5 border border-current/20 focus:outline-none"
                />
            </div>

            {/* Tab Navigasi: Library | Drive | Highlights */}
            <div className="flex gap-6 border-b border-current/25 mb-2 overflow-x-auto">
                <button
                    onClick={() => setActiveTab("local")}
                    className={`pb-3 text-[0.75rem] font-bold uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
                        activeTab === "local"
                            ? "border-current opacity-100"
                            : "border-transparent opacity-50 hover:opacity-90"
                    }`}
                >
                    Library ({filteredLocalBooks.length})
                </button>
                <button
                    onClick={() => setActiveTab("drive")}
                    className={`pb-3 text-[0.75rem] font-bold uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
                        activeTab === "drive"
                            ? "border-current opacity-100"
                            : "border-transparent opacity-50 hover:opacity-90"
                    }`}
                >
                    Drive ({filteredDriveBooks.length})
                </button>
                <button
                    onClick={() => setActiveTab("highlights")}
                    className={`pb-3 text-[0.75rem] font-bold uppercase tracking-widest transition-all border-b-2 whitespace-nowrap ${
                        activeTab === "highlights"
                            ? "border-current opacity-100"
                            : "border-transparent opacity-50 hover:opacity-90"
                    }`}
                >
                    Highlights ({filteredHighlights.length})
                </button>
            </div>

            {activeTab === "local" && (
                <LocalTab
                    localBooks={filteredLocalBooks}
                    onOpenBook={handleOpenLocalBook}
                    onDeleteBook={handleDeleteLocalBook}
                />
            )}

            {activeTab === "drive" && (
                <DriveTab
                    driveBooks={filteredDriveBooks}
                    localBooks={localBooks}
                    downloadingId={downloadingId}
                    onDownloadBook={handleDownloadBook}
                />
            )}

            {activeTab === "highlights" && (
                <HighlightsTab
                    highlights={filteredHighlights}
                    onJumpToHighlight={handleJumpToHighlight}
                    onUpdateHighlight={handleUpdateShelfHighlight}
                    onDeleteHighlight={handleDeleteShelfHighlight}
                />
            )}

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
