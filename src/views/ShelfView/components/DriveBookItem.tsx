import React from "react";
import type { BookMeta } from "../../../App";
import {
    AiOutlineCheck,
    AiOutlineCloudDownload,
    AiOutlineLoading3Quarters,
} from "react-icons/ai";

interface DriveBookItemProps {
    book: BookMeta;
    isDownloaded: boolean;
    isDownloading: boolean;
    onDownload: (book: BookMeta) => void;
}

const DriveBookItem: React.FC<DriveBookItemProps> = ({
    book,
    isDownloaded,
    isDownloading,
    onDownload,
}) => {
    const isPdf = book.mimeType === "application/pdf";

    return (
        <div className="rounded-2xl border border-current/25 bg-current/3 hover:bg-current/6 transition-all px-4 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0 flex items-center gap-3">
                <span className="px-2 py-0.5 rounded-md border border-current/25 text-[0.65rem] font-bold uppercase tracking-wider opacity-75 shrink-0">
                    {isPdf ? "PDF" : "EPUB"}
                </span>
                <p className="text-sm font-semibold truncate">{book.name}</p>
            </div>

            <button
                onClick={() => onDownload(book)}
                disabled={isDownloaded || isDownloading}
                className={`shrink-0 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[0.7rem] font-bold uppercase tracking-wider border transition-all ${
                    isDownloaded
                        ? "border-current/20 opacity-50 cursor-default"
                        : "border-current bg-current/10 hover:bg-current/20 disabled:opacity-50"
                }`}
            >
                {isDownloading ? (
                    <>
                        <AiOutlineLoading3Quarters
                            className="animate-spin"
                            size={14}
                        />
                        <span>Downloading</span>
                    </>
                ) : isDownloaded ? (
                    <>
                        <AiOutlineCheck size={14} />
                        <span>Saved</span>
                    </>
                ) : (
                    <>
                        <AiOutlineCloudDownload size={15} />
                        <span>Download</span>
                    </>
                )}
            </button>
        </div>
    );
};

export default DriveBookItem;
