import type { BookMeta } from "../App";

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || import.meta.env.GOOGLE_CLIENT_ID;
const SCOPES = "https://www.googleapis.com/auth/drive.readonly";

const ALLOWED_MIME_TYPES = new Set(["application/epub+zip", "application/pdf"]);
const MAX_FILE_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB

export type DriveErrorCode =
    | "AUTH_EXPIRED"
    | "AUTH_CANCELLED"
    | "INVALID_FILE"
    | "NETWORK_ERROR";

export class DriveServiceError extends Error {
    code: DriveErrorCode;

    constructor(message: string, code: DriveErrorCode) {
        super(message);
        this.name = "DriveServiceError";
        this.code = code;
    }
}

const escapeDriveQueryValue = (value: string): string => {
    return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
};

const assertDriveResponse = (response: Response, fallbackMessage: string) => {
    if (response.status === 401 || response.status === 403) {
        throw new DriveServiceError(
            "Sesi Google Drive kedaluwarsa atau izin ditolak.",
            "AUTH_EXPIRED",
        );
    }
    if (!response.ok) {
        throw new DriveServiceError(
            `${fallbackMessage} (HTTP ${response.status})`,
            "NETWORK_ERROR",
        );
    }
};

export const initGoogleAuth = (
    onSuccess: (token: string) => void,
    onError?: (error: DriveServiceError) => void,
) => {
    const googleApi = (window as any).google;

    if (!CLIENT_ID || !googleApi?.accounts?.oauth2) {
        onError?.(
            new DriveServiceError(
                "Layanan Google Sign-In belum siap atau VITE_GOOGLE_CLIENT_ID belum diatur.",
                "NETWORK_ERROR",
            ),
        );
        return;
    }

    let isSettled = false;
    const timeoutId = window.setTimeout(() => {
        if (!isSettled) {
            isSettled = true;
            onError?.(
                new DriveServiceError(
                    "Autentikasi Google dibatalkan atau waktu habis.",
                    "AUTH_CANCELLED",
                ),
            );
        }
    }, 30000);

    const client = googleApi.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: (response: any) => {
            if (isSettled) return;
            isSettled = true;
            window.clearTimeout(timeoutId);

            if (response?.error || !response?.access_token) {
                onError?.(
                    new DriveServiceError(
                        response?.error_description ||
                            "Autentikasi Google gagal atau dibatalkan.",
                        "AUTH_CANCELLED",
                    ),
                );
                return;
            }

            onSuccess(response.access_token);
        },
        error_callback: () => {
            if (isSettled) return;
            isSettled = true;
            window.clearTimeout(timeoutId);
            onError?.(
                new DriveServiceError(
                    "Jendela login Google ditutup sebelum selesai.",
                    "AUTH_CANCELLED",
                ),
            );
        },
    });

    client.requestAccessToken();
};

export const fetchDriveFiles = async (
    token: string,
    folderName: string = "Books",
): Promise<{ files: BookMeta[] }> => {
    const safeFolderName = escapeDriveQueryValue(folderName.trim() || "Books");
    const folderQuery = `mimeType='application/vnd.google-apps.folder' and name='${safeFolderName}' and trashed=false`;

    const folderResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(folderQuery)}&fields=files(id,name)&pageSize=5`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(folderResponse, "Gagal mencari folder di Google Drive");

    const folderData = await folderResponse.json();
    if (!folderData.files || folderData.files.length === 0) {
        console.warn(`Folder "${folderName}" tidak ditemukan di Google Drive.`);
        return { files: [] };
    }

    const folderId = escapeDriveQueryValue(String(folderData.files[0].id));
    const fileQuery = `'${folderId}' in parents and (mimeType='application/epub+zip' or mimeType='application/pdf') and trashed=false`;

    const fileResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(fileQuery)}&fields=files(id,name,mimeType)&orderBy=name`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(fileResponse, "Gagal mengambil daftar buku");

    const fileData = await fileResponse.json();
    const sanitizedFiles: BookMeta[] = (fileData.files || [])
        .filter((f: any) => ALLOWED_MIME_TYPES.has(f.mimeType))
        .map((f: any) => ({
            id: String(f.id),
            name: String(f.name),
            mimeType: String(f.mimeType),
        }));

    return { files: sanitizedFiles };
};

export const downloadDriveFile = async (
    token: string,
    fileId: string,
): Promise<Blob> => {
    if (!/^[a-zA-Z0-9_-]+$/.test(fileId)) {
        throw new DriveServiceError(
            "Format ID file tidak valid.",
            "INVALID_FILE",
        );
    }

    // Validasi metadata ukuran & tipe file sebelum unduh konten penuh
    const metaResponse = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=size,mimeType`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(metaResponse, "Gagal memeriksa metadata file");

    const meta = await metaResponse.json();
    if (!ALLOWED_MIME_TYPES.has(meta.mimeType)) {
        throw new DriveServiceError(
            "Tipe file tidak didukung. Hanya EPUB dan PDF yang diizinkan.",
            "INVALID_FILE",
        );
    }

    const fileSize = Number(meta.size || 0);
    if (fileSize > MAX_FILE_SIZE_BYTES) {
        throw new DriveServiceError(
            "Ukuran file melebihi batas aman 150 MB.",
            "INVALID_FILE",
        );
    }

    const response = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
        { headers: { Authorization: `Bearer ${token}` } },
    );
    assertDriveResponse(response, "Gagal mengunduh file dari Google Drive");

    const rawBlob = await response.blob();
    return new Blob([rawBlob], { type: meta.mimeType });
};
