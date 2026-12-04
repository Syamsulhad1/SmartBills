const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL
    || "http://localhost:5000/api").replace(/\/$/, "");

export const NOT_A_RECEIPT_MESSAGE = "Gambar yang diunggah bukan bukti transaksi yang valid. Silakan unggah foto struk atau bukti pembayaran.";

const ERROR_MESSAGES = {
    INSUFFICIENT_BALANCE: "Saldo tidak mencukupi untuk transaksi ini.",
    NOT_A_RECEIPT: NOT_A_RECEIPT_MESSAGE,
    AI_UNAVAILABLE: "Layanan AI sedang tidak tersedia. Silakan coba lagi beberapa saat.",
    AI_RATE_LIMITED: "Layanan AI sedang sibuk. Silakan coba lagi beberapa saat.",
    AI_TIMEOUT: "Layanan AI terlalu lama merespons. Silakan coba lagi.",
    AI_PROVIDER_REQUEST_FAILED: "Tidak dapat terhubung ke layanan AI. Silakan coba lagi."
};

// Backend versi lama masih mengirim pesan ini dalam bahasa Inggris.
const LEGACY_ERROR_MESSAGES = {
    "transaction would make current balance negative":
        ERROR_MESSAGES.INSUFFICIENT_BALANCE
};

const localizeMessage = (code, message) => {
    if (code && ERROR_MESSAGES[code]) {
        return ERROR_MESSAGES[code];
    }
    const legacy = LEGACY_ERROR_MESSAGES[String(message || "").trim().toLowerCase()];
    return legacy || message;
};

const NETWORK_ERROR_MESSAGE = "Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.";
const GENERIC_ERROR_MESSAGE = "Terjadi kesalahan. Silakan coba lagi.";

// Server bisa membalas halaman HTML (halaman error hosting atau fallback SPA),
// jadi isi respons dibaca sebagai teks dulu dan baru dicoba di-parse sebagai JSON.
const readResponseBody = async (response) => {
    if (response.status === 204) {
        return { payload: null, isJson: false, raw: "" };
    }
    const raw = await response.text().catch(() => "");
    if (!raw.trim()) {
        return { payload: null, isJson: false, raw };
    }
    try {
        return { payload: JSON.parse(raw), isJson: true, raw };
    } catch {
        return { payload: null, isJson: false, raw };
    }
};

const request = async (path, { token, ...options } = {}) => {
    const headers = new Headers(options.headers || {});
    if (token) {
        headers.set("Authorization", "Bearer " + token);
    }
    if (!(options.body instanceof FormData) && options.body !== undefined) {
        headers.set("Content-Type", "application/json");
    }

    let response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers
        });
    } catch {
        const error = new Error(NETWORK_ERROR_MESSAGE);
        error.code = "NETWORK_ERROR";
        throw error;
    }

    const { payload, isJson, raw } = await readResponseBody(response);
    const hasJsonBody = isJson && payload !== null;
    const failed = !response.ok
        || payload?.success === false
        || (response.status !== 204 && !hasJsonBody);

    if (failed) {
        if (!hasJsonBody) {
            console.warn("Respons server tidak dapat dibaca sebagai JSON.", {
                status: response.status,
                path,
                contentType: response.headers.get("content-type"),
                body: raw.slice(0, 200)
            });
        }

        const validation = payload?.errors;
        const validationMessage = Array.isArray(validation)
            ? validation
                .map((item) => (typeof item === "string" ? item : item?.message))
                .filter(Boolean)
                .join(", ")
            : null;
        const rawMessage = payload?.message
            || (hasJsonBody
                ? `Permintaan gagal (${response.status}).`
                : GENERIC_ERROR_MESSAGE);
        let message = localizeMessage(payload?.code, rawMessage);
        const diagnostics = message === rawMessage
            ? [
                payload?.code,
                payload?.providerStatus
                    ? `Gemini ${payload.providerStatus}${payload.providerCode ? ` ${payload.providerCode}` : ""}`
                    : null
            ].filter(Boolean)
            : [];
        if (diagnostics.length) {
            message += ` (${diagnostics.join("; ")})`;
        }
        const error = new Error(validationMessage || message);
        error.status = response.status;
        error.code = payload?.code;
        throw error;
    }

    return payload?.data;
};

export const api = {
    login: (credentials) => request("/auth/login", {
        method: "POST",
        body: JSON.stringify(credentials)
    }),
    register: (details) => request("/auth/register", {
        method: "POST",
        body: JSON.stringify(details)
    }),
    profile: (token) => request("/users/me", { token }),
    setInitialBalance: (token, amount) => request("/users/me/initial-balance", {
        token,
        method: "POST",
        body: JSON.stringify({ amount })
    }),
    categories: (token) => request("/categories", { token }),
    transactions: (token) => request("/transactions?limit=50&offset=0", {
        token
    }),
    transaction: (token, id) => request(`/transactions/${id}`, { token }),
    createIncomeTransaction: (token, formData) => request("/transactions/income", {
        token,
        method: "POST",
        body: formData
    }),
    createExpenseTransaction: (token, formData) => request("/transactions/expense", {
        token,
        method: "POST",
        body: formData
    }),
    updateIncomeTransaction: (token, id, transaction) => request(
        `/transactions/income/${id}`,
        {
            token,
            method: "PUT",
            body: transaction instanceof FormData
                ? transaction
                : JSON.stringify(transaction)
        }
    ),
    updateExpenseTransaction: (token, id, transaction) => request(
        `/transactions/expense/${id}`,
        {
            token,
            method: "PUT",
            body: transaction instanceof FormData
                ? transaction
                : JSON.stringify(transaction)
        }
    ),
    deleteTransaction: (token, id) => request(`/transactions/${id}`, {
        token,
        method: "DELETE"
    }),
    analytics: (token) => request("/analytics?period=monthly", { token }),
    news: (token) => request("/news", { token }),
    parseTransaction: (token, text) => request("/ai/parse-transaction", {
        token,
        method: "POST",
        body: JSON.stringify({ text })
    }),
    recognizeReceipt: (token, file) => {
        const formData = new FormData();
        formData.append("receipt", file);
        return request("/ai/ocr", {
            token,
            method: "POST",
            body: formData
        });
    },
    parseReceiptImage: (token, file) => {
        const formData = new FormData();
        formData.append("receipt", file);
        return request("/ai/parse-receipt", {
            token,
            method: "POST",
            body: formData
        });
    },
    receipt: async (token, id) => {
        const response = await fetch(
            `${API_BASE_URL}/transactions/${id}/receipt`,
            { headers: { Authorization: "Bearer " + token } }
        );
        if (!response.ok) {
            let message = `Bukti transaksi gagal dibuka (HTTP ${response.status}).`;
            try {
                const payload = await response.json();
                if (response.status === 404) {
                    message = "File bukti tidak ditemukan di server. Transaksi mungkin tersimpan tanpa lampiran.";
                } else if (response.status === 401) {
                    message = "Sesi login tidak valid. Silakan masuk kembali.";
                } else if (payload?.message) {
                    message = payload.message;
                }
            } catch {
                // Keep the HTTP status message if the server response is not JSON.
            }
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }
        return response.blob();
    }
};
