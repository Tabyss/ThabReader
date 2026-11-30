import { useState, useEffect } from "react";
import { ShelfView } from "./views/ShelfView/ShelfView";
import { ReaderView } from "./views/ReaderView";
import { LegalView } from "./views/LegalView";

export interface BookMeta {
    id: string;
    name: string;
    mimeType: string;
}

type LegalRoute = "privacy" | "terms" | null;

const getLegalRoute = (): LegalRoute => {
    const path = window.location.pathname.replace(/\/+$/, "");
    if (path === "/privacy") return "privacy";
    if (path === "/terms") return "terms";
    return null;
};

export default function App() {
    const [currentBook, setCurrentBook] = useState<BookMeta | null>(null);
    const [legalRoute, setLegalRoute] = useState<LegalRoute>(() =>
        getLegalRoute(),
    );

    useEffect(() => {
        const handlePopState = () => {
            setLegalRoute(getLegalRoute());
        };
        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, []);

    const handleCloseLegal = () => {
        window.history.pushState({}, "", "/");
        setLegalRoute(null);
    };

    if (legalRoute) {
        return (
            <div className="min-h-screen font-sans antialiased">
                <LegalView type={legalRoute} onBack={handleCloseLegal} />
            </div>
        );
    }

    return (
        <div className="min-h-screen font-sans antialiased">
            {currentBook ? (
                <ReaderView
                    fileId={currentBook.id}
                    mimeType={currentBook.mimeType}
                    onClose={() => setCurrentBook(null)}
                />
            ) : (
                <ShelfView onOpenBook={(book) => setCurrentBook(book)} />
            )}
        </div>
    );
}