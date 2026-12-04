const test = require("node:test");
const assert = require("node:assert/strict");
const { parseReceiptImage } = require("../src/services/aiService");

const categories = [
    { category_id: 1, name: "Gaji", type: "INCOME" },
    { category_id: 2, name: "Tagihan", type: "EXPENSE" },
    { category_id: 3, name: "Pendidikan", type: "EXPENSE" }
];

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0x00, 0x00]);

const response = (status, payload) => ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => payload
});

const gemini = (content) => response(200, {
    candidates: [{ content: { parts: [{ text: JSON.stringify(content) }] } }]
});

const handwrittenNote = {
    type: "EXPENSE",
    isReceipt: true,
    amount: "125000",
    merchantName: "Bengkel Jaya",
    transactionDate: "2026-12-04",
    categoryName: "Tagihan",
    confidence: { amount: 0.92, date: 0.85, merchant: 0.78 },
    items: []
};

const fakePreprocess = async () => ({
    buffer: Buffer.from("processed"),
    mimeType: "image/jpeg",
    preprocessed: true
});

test("reads a handwritten note photo directly with Gemini vision", async () => {
    let request;
    const draft = await parseReceiptImage(jpeg, "image/jpeg", categories, {
        apiKey: "test-api-key",
        model: "gemini-3.5-flash-lite",
        preprocess: fakePreprocess,
        fetchImpl: async (url, options) => {
            request = { url, options };
            return gemini(handwrittenNote);
        }
    });

    assert.equal(
        request.url,
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent"
    );

    const body = JSON.parse(request.options.body);
    const parts = body.contents[0].parts;
    const imagePart = parts.find((part) => part.inlineData);
    assert.equal(imagePart.inlineData.mimeType, "image/jpeg");
    assert.equal(imagePart.inlineData.data, Buffer.from("processed").toString("base64"));

    const prompt = parts.find((part) => part.text).text;
    assert.match(prompt, /tulisan tangan/);
    assert.match(prompt, /TOTAL|Total/);
    assert.match(prompt, /pemisah ribuan/);
    assert.match(prompt, /DD\/MM\/YYYY/);
    assert.equal(body.generationConfig.responseSchema.required.includes("confidence"), true);

    assert.equal(draft.status, "ready_for_review");
    assert.equal(draft.transaction.amount, "125000.00");
    assert.equal(draft.transaction.merchantName, "Bengkel Jaya");
    assert.equal(draft.transaction.transactionDate, "2026-12-04");
    assert.equal(draft.transaction.categoryId, 2);
    assert.deepEqual(draft.warnings, []);
});

test("keeps only the columns the model is confident about", async () => {
    const draft = await parseReceiptImage(jpeg, "image/jpeg", categories, {
        apiKey: "test-api-key",
        preprocess: fakePreprocess,
        fetchImpl: async () => gemini({
            ...handwrittenNote,
            amount: "125000",
            transactionDate: "2026-12-04",
            confidence: { amount: 0.88, date: 0.12, merchant: 0.71 }
        })
    });

    assert.equal(draft.status, "needs_review");
    assert.equal(draft.transaction.amount, "125000.00");
    assert.equal(draft.transaction.merchantName, "Bengkel Jaya");
    assert.equal(draft.transaction.transactionDate, null);
    assert.deepEqual(
        draft.warnings.map(({ code }) => code),
        ["DATE_LOW_CONFIDENCE"]
    );
});

test("rejects photos the model does not consider a receipt", async () => {
    await assert.rejects(
        parseReceiptImage(jpeg, "image/jpeg", categories, {
            apiKey: "test-api-key",
            preprocess: fakePreprocess,
            fetchImpl: async () => gemini({
                ...handwrittenNote,
                isReceipt: false,
                type: "UNKNOWN",
                amount: "",
                merchantName: "",
                transactionDate: "",
                categoryName: "",
                confidence: { amount: 0, date: 0, merchant: 0 },
                items: []
            })
        }),
        { statusCode: 422, code: "NOT_A_RECEIPT" }
    );
});

test("rejects photos without any readable transaction signal", async () => {
    await assert.rejects(
        parseReceiptImage(jpeg, "image/jpeg", categories, {
            apiKey: "test-api-key",
            preprocess: fakePreprocess,
            fetchImpl: async () => gemini({
                ...handwrittenNote,
                type: "UNKNOWN",
                amount: "",
                merchantName: "",
                transactionDate: "",
                categoryName: "",
                confidence: { amount: 0.1, date: 0.1, merchant: 0.1 },
                items: []
            })
        }),
        { statusCode: 422, code: "NOT_A_RECEIPT" }
    );
});

test("retries a vision request on the fallback model when the default model is unavailable", async () => {
    const urls = [];
    const draft = await parseReceiptImage(jpeg, "image/jpeg", categories, {
        apiKey: "test-api-key",
        model: "gemini-flash-lite-latest",
        preprocess: fakePreprocess,
        fetchImpl: async (url) => {
            urls.push(url);
            if (url.includes("gemini-flash-lite-latest")) {
                return response(503, {
                    error: { status: "UNAVAILABLE", message: "model overloaded" }
                });
            }
            return gemini(handwrittenNote);
        }
    });

    assert.deepEqual(urls.map((url) => url.split("/models/")[1].split(":")[0]), [
        "gemini-flash-lite-latest",
        "gemini-3.5-flash"
    ]);
    assert.equal(draft.transaction.amount, "125000.00");
    assert.equal(draft.transaction.merchantName, "Bengkel Jaya");
});

test("validates the uploaded image before calling the provider", async () => {
    let called = false;
    const fetchImpl = async () => {
        called = true;
        return gemini(handwrittenNote);
    };

    await assert.rejects(
        parseReceiptImage(Buffer.alloc(0), "image/jpeg", categories, {
            apiKey: "test-api-key",
            preprocess: fakePreprocess,
            fetchImpl
        }),
        { statusCode: 400 }
    );
    await assert.rejects(
        parseReceiptImage(jpeg, "image/png", categories, {
            apiKey: "test-api-key",
            preprocess: fakePreprocess,
            fetchImpl
        }),
        { statusCode: 400 }
    );
    assert.equal(called, false);
});
