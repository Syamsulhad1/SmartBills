import { useCallback, useRef, useState } from "react";
import {
    ActivityIndicator,
    Image,
    Modal,
    Pressable,
    RefreshControl,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { api } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { Screen } from "../components/Screen";

const currency = (value) => `Rp ${Number(value || 0).toLocaleString("id-ID", {
    maximumFractionDigits: 0
})}`;

const transactionDate = (value) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "-"
        : date.toLocaleDateString("id-ID", { dateStyle: "medium" });
};

export const HistoryScreen = () => {
    const { session } = useAuth();
    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");
    const [selectedReceipt, setSelectedReceipt] = useState(null);
    const [receiptLoading, setReceiptLoading] = useState(false);
    const [receiptError, setReceiptError] = useState("");
    const [receiptImageUri, setReceiptImageUri] = useState(null);
    const [receiptAttempt, setReceiptAttempt] = useState(0);
    const [editedTransaction, setEditedTransaction] = useState(null);
    const [editValues, setEditValues] = useState(null);
    const [editCategories, setEditCategories] = useState([]);
    const [editLoading, setEditLoading] = useState(false);
    const [editSaving, setEditSaving] = useState(false);
    const [editError, setEditError] = useState("");
    const requestSequence = useRef(0);

    const loadTransactions = useCallback(async (isRefresh = false) => {
        const sequence = ++requestSequence.current;
        setError("");
        if (isRefresh) setRefreshing(true);
        else setLoading(true);
        try {
            const result = await api.transactions(session.token);
            if (sequence === requestSequence.current) {
                setTransactions(result || []);
            }
        } catch (loadError) {
            if (sequence === requestSequence.current) {
                setError(loadError.message || "Riwayat transaksi gagal dimuat.");
            }
        } finally {
            if (sequence === requestSequence.current) {
                setLoading(false);
                setRefreshing(false);
            }
        }
    }, [session.token]);

    const loadReceipt = async (transaction) => {
        setReceiptLoading(true);
        setReceiptError("");
        setReceiptImageUri(null);
        try {
            const imageUri = await api.receiptImageUri(
                session.token,
                transaction.transaction_id
            );
            setReceiptImageUri(imageUri);
        } catch (loadError) {
            setReceiptError(loadError.message || "Bukti transaksi gagal dimuat.");
        } finally {
            setReceiptLoading(false);
        }
    };

    const openReceipt = (transaction) => {
        setSelectedReceipt(transaction);
        setReceiptAttempt(0);
        loadReceipt(transaction);
    };

    const closeReceipt = () => {
        setSelectedReceipt(null);
        setReceiptLoading(false);
        setReceiptError("");
        setReceiptImageUri(null);
    };

    const retryReceipt = () => {
        setReceiptAttempt((attempt) => attempt + 1);
        if (selectedReceipt) loadReceipt(selectedReceipt);
    };

    const openEdit = async (transaction) => {
        setEditedTransaction(transaction);
        setEditValues(null);
        setEditCategories([]);
        setEditError("");
        setEditLoading(true);
        try {
            const details = await api.transactionDetails(
                session.token,
                transaction.transaction_id
            );
            setEditedTransaction({ ...details, items: details.items || [] });
            setEditValues({
                type: details.type,
                amount: String(details.amount),
                merchantName: details.merchant_name || "",
                notes: details.notes || "",
                transactionDate: String(details.transaction_date).slice(0, 10),
                categoryId: details.category_id
                    ? String(details.category_id)
                    : ""
            });
            const result = await api.categories(session.token, details.type);
            setEditCategories(result.categories || []);
        } catch (loadError) {
            setEditError(
                loadError.message || "Data transaksi gagal dimuat untuk dikoreksi."
            );
        } finally {
            setEditLoading(false);
        }
    };

    const closeEdit = () => {
        setEditedTransaction(null);
        setEditValues(null);
        setEditCategories([]);
        setEditError("");
        setEditLoading(false);
        setEditSaving(false);
    };

    const updateEditValue = (field, value) => {
        setEditValues((current) => ({ ...current, [field]: value }));
        setEditError("");
    };

    const saveEdit = async () => {
        if (!editValues || editSaving) return;
        const amount = editValues.amount.trim();

        if (!/^\d{1,13}(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
            setEditError("Nominal wajib lebih dari 0 dan maksimal 2 angka desimal.");
            return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(editValues.transactionDate)) {
            setEditError("Tanggal harus memakai format YYYY-MM-DD.");
            return;
        }

        setEditSaving(true);
        setEditError("");
        try {
            const updated = await api.updateTransaction(
                session.token,
                editedTransaction.transaction_id,
                {
                    type: editValues.type,
                    amount,
                    merchantName: editValues.merchantName.trim() || null,
                    notes: editValues.notes.trim() || null,
                    transactionDate: editValues.transactionDate,
                    categoryId: editValues.categoryId
                        ? Number(editValues.categoryId)
                        : null,
                    // Rincian barang dari struk dipertahankan saat koreksi.
                    items: editedTransaction.items || []
                }
            );
            setTransactions((current) => current.map((item) => (
                item.transaction_id === updated.transaction_id
                    ? { ...item, ...updated }
                    : item
            )));
            closeEdit();
        } catch (saveError) {
            setEditError(saveError.message || "Koreksi transaksi gagal disimpan.");
            setEditSaving(false);
        }
    };

    useFocusEffect(useCallback(() => {
        loadTransactions();
        return () => {
            requestSequence.current += 1;
        };
    }, [loadTransactions]));

    return (
        <Screen edges={["top", "left", "right"]} style={styles.screen}>
            <ScrollView
                contentContainerStyle={styles.content}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={() => loadTransactions(true)}
                        tintColor="#0D6B50"
                    />
                }
            >
                <View>
                    <Text style={styles.title}>Riwayat</Text>
                    <Text style={styles.subtitle}>Maksimal 50 transaksi terbaru.</Text>
                </View>
                {loading
                    ? (
                        <View style={styles.state}>
                            <ActivityIndicator size="large" color="#0D6B50" />
                            <Text style={styles.stateText}>Memuat transaksi...</Text>
                        </View>
                    )
                    : error
                        ? (
                            <View style={styles.messageCard}>
                                <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
                                <Pressable onPress={() => loadTransactions()} style={styles.retry}>
                                    <Text style={styles.retryText}>Coba lagi</Text>
                                </Pressable>
                            </View>
                        )
                        : transactions.length === 0
                            ? (
                                <View style={styles.messageCard}>
                                    <Text style={styles.emptyTitle}>Belum ada transaksi</Text>
                                    <Text style={styles.stateText}>Transaksi yang disimpan akan muncul di sini.</Text>
                                </View>
                            )
                            : transactions.map((item) => {
                                const isIncome = item.type === "INCOME";
                                return (
                                    <View key={item.transaction_id} style={styles.transactionCard}>
                                        <View style={styles.row}>
                                            <View style={styles.transactionDetails}>
                                                <Text numberOfLines={1} style={styles.merchant}>
                                                    {item.merchant_name || item.notes || "Transaksi"}
                                                </Text>
                                                <Text style={styles.meta}>
                                                    {transactionDate(item.transaction_date)} · {item.category_name || "Tanpa kategori"}
                                                </Text>
                                            </View>
                                            <Text style={[styles.amount, isIncome && styles.income]}>
                                                {isIncome ? "+" : "-"}{currency(item.amount)}
                                            </Text>
                                        </View>
                                        <View style={styles.cardFooter}>
                                            <Text style={styles.type}>
                                                {isIncome ? "Pemasukan" : "Pengeluaran"}
                                            </Text>
                                            <View style={styles.cardActions}>
                                                <Pressable
                                                    accessibilityRole="button"
                                                    accessibilityLabel="Koreksi transaksi"
                                                    onPress={() => openEdit(item)}
                                                    style={styles.editButton}
                                                >
                                                    <Text style={styles.editButtonText}>
                                                        Koreksi
                                                    </Text>
                                                </Pressable>
                                                {item.receipt_url && (
                                                    <Pressable
                                                        accessibilityRole="button"
                                                        accessibilityLabel="Lihat bukti transaksi"
                                                        onPress={() => openReceipt(item)}
                                                        style={styles.receiptButton}
                                                    >
                                                        <Text style={styles.receiptButtonText}>
                                                            Lihat bukti
                                                        </Text>
                                                    </Pressable>
                                                )}
                                            </View>
                                        </View>
                                    </View>
                                );
                            })}
            </ScrollView>
            <Modal
                visible={Boolean(selectedReceipt)}
                transparent
                animationType="fade"
                statusBarTranslucent
                onRequestClose={closeReceipt}
            >
                <View style={styles.receiptBackdrop}>
                    <View style={styles.receiptModal}>
                        <View style={styles.receiptHeader}>
                            <View style={styles.receiptHeading}>
                                <Text style={styles.receiptTitle}>Bukti transaksi</Text>
                                <Text numberOfLines={1} style={styles.receiptMerchant}>
                                    {selectedReceipt?.merchant_name
                                        || selectedReceipt?.notes
                                        || "Transaksi"}
                                </Text>
                            </View>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Tutup bukti transaksi"
                                onPress={closeReceipt}
                                style={styles.closeReceiptButton}
                            >
                                <Text style={styles.closeReceiptText}>Tutup</Text>
                            </Pressable>
                        </View>
                        <View style={styles.receiptImageContainer}>
                            {receiptLoading && (
                                <ActivityIndicator
                                    size="large"
                                    color="#0D6B50"
                                    style={styles.receiptLoader}
                                />
                            )}
                            {receiptError
                                ? (
                                    <View style={styles.receiptErrorContainer}>
                                        <Text accessibilityRole="alert" style={styles.error}>
                                            {receiptError}
                                        </Text>
                                        <Pressable
                                            accessibilityRole="button"
                                            onPress={retryReceipt}
                                            style={styles.retry}
                                        >
                                            <Text style={styles.retryText}>Coba lagi</Text>
                                        </Pressable>
                                    </View>
                                )
                                : selectedReceipt && receiptImageUri && (
                                    <Image
                                        key={`${selectedReceipt.transaction_id}-${receiptAttempt}`}
                                        source={{ uri: receiptImageUri }}
                                        resizeMode="contain"
                                        style={styles.receiptImage}
                                        onLoadStart={() => setReceiptLoading(true)}
                                        onLoadEnd={() => setReceiptLoading(false)}
                                        onError={() => {
                                            setReceiptLoading(false);
                                            setReceiptError(
                                                "File bukti diterima, tetapi gambar tidak dapat ditampilkan."
                                            );
                                        }}
                                    />
                                )}
                        </View>
                    </View>
                </View>
            </Modal>
            <Modal
                visible={Boolean(editedTransaction)}
                transparent
                animationType="slide"
                statusBarTranslucent
                onRequestClose={closeEdit}
            >
                <View style={styles.editBackdrop}>
                    <View style={styles.editModal}>
                        <View style={styles.editHeader}>
                            <View style={styles.editHeading}>
                                <Text style={styles.editTitle}>Koreksi transaksi</Text>
                                <Text style={styles.editSubtitle}>
                                    Perbaiki data yang salah, lalu simpan.
                                </Text>
                            </View>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel="Tutup koreksi transaksi"
                                onPress={closeEdit}
                                style={styles.closeReceiptButton}
                            >
                                <Text style={styles.closeReceiptText}>Tutup</Text>
                            </Pressable>
                        </View>
                        {editLoading
                            ? (
                                <View style={styles.state}>
                                    <ActivityIndicator size="large" color="#0D6B50" />
                                    <Text style={styles.stateText}>
                                        Memuat data transaksi...
                                    </Text>
                                </View>
                            )
                            : editValues && (
                                <ScrollView
                                    keyboardShouldPersistTaps="handled"
                                    contentContainerStyle={styles.editForm}
                                >
                                    <Text style={styles.editType}>
                                        Jenis: {editValues.type === "INCOME"
                                            ? "Pemasukan"
                                            : "Pengeluaran"}
                                    </Text>
                                    <Text style={styles.editLabel}>Nominal (Rupiah)</Text>
                                    <TextInput
                                        accessibilityLabel="Nominal transaksi"
                                        keyboardType="decimal-pad"
                                        onChangeText={(value) => updateEditValue("amount", value)}
                                        placeholderTextColor="#91A098"
                                        style={styles.editInput}
                                        value={editValues.amount}
                                    />
                                    <Text style={styles.editLabel}>
                                        {editValues.type === "INCOME"
                                            ? "Sumber pemasukan"
                                            : "Nama toko / merchant"}
                                    </Text>
                                    <TextInput
                                        accessibilityLabel="Nama toko atau sumber"
                                        maxLength={100}
                                        onChangeText={(value) => updateEditValue("merchantName", value)}
                                        placeholderTextColor="#91A098"
                                        style={styles.editInput}
                                        value={editValues.merchantName}
                                    />
                                    <Text style={styles.editLabel}>Keterangan</Text>
                                    <TextInput
                                        accessibilityLabel="Keterangan transaksi"
                                        maxLength={500}
                                        multiline
                                        onChangeText={(value) => updateEditValue("notes", value)}
                                        placeholderTextColor="#91A098"
                                        style={[styles.editInput, styles.editNotes]}
                                        textAlignVertical="top"
                                        value={editValues.notes}
                                    />
                                    <Text style={styles.editLabel}>
                                        Tanggal (YYYY-MM-DD)
                                    </Text>
                                    <TextInput
                                        accessibilityLabel="Tanggal transaksi"
                                        autoCapitalize="none"
                                        onChangeText={(value) => updateEditValue("transactionDate", value)}
                                        placeholderTextColor="#91A098"
                                        style={styles.editInput}
                                        value={editValues.transactionDate}
                                    />
                                    <Text style={styles.editLabel}>Kategori</Text>
                                    <View style={styles.editCategories}>
                                        <Pressable
                                            accessibilityRole="button"
                                            accessibilityState={{ selected: !editValues.categoryId }}
                                            onPress={() => updateEditValue("categoryId", "")}
                                            style={[
                                                styles.editCategory,
                                                !editValues.categoryId && styles.editCategorySelected
                                            ]}
                                        >
                                            <Text style={styles.editCategoryText}>
                                                Tanpa kategori
                                            </Text>
                                        </Pressable>
                                        {editCategories.map((category) => (
                                            <Pressable
                                                key={category.category_id}
                                                accessibilityRole="button"
                                                accessibilityState={{
                                                    selected: editValues.categoryId
                                                        === String(category.category_id)
                                                }}
                                                onPress={() => updateEditValue(
                                                    "categoryId",
                                                    String(category.category_id)
                                                )}
                                                style={[
                                                    styles.editCategory,
                                                    editValues.categoryId
                                                        === String(category.category_id)
                                                        && styles.editCategorySelected
                                                ]}
                                            >
                                                <Text style={styles.editCategoryText}>
                                                    {category.name}
                                                </Text>
                                            </Pressable>
                                        ))}
                                    </View>
                                    {!!editError && (
                                        <Text accessibilityRole="alert" style={styles.error}>
                                            {editError}
                                        </Text>
                                    )}
                                    <View style={styles.editActions}>
                                        <Pressable
                                            accessibilityRole="button"
                                            disabled={editSaving}
                                            onPress={closeEdit}
                                            style={[styles.editCancel, editSaving && styles.editDisabled]}
                                        >
                                            <Text style={styles.editCancelText}>Batal</Text>
                                        </Pressable>
                                        <Pressable
                                            accessibilityRole="button"
                                            disabled={editSaving}
                                            onPress={saveEdit}
                                            style={[styles.editSave, editSaving && styles.editDisabled]}
                                        >
                                            {editSaving
                                                ? (
                                                    <ActivityIndicator size="small" color="#FFFFFF" />
                                                )
                                                : <Text style={styles.editSaveText}>
                                                    Simpan koreksi
                                                </Text>}
                                        </Pressable>
                                    </View>
                                </ScrollView>
                            )}
                        {!editLoading && !editValues && !!editError && (
                            <View style={styles.receiptErrorContainer}>
                                <Text accessibilityRole="alert" style={styles.error}>
                                    {editError}
                                </Text>
                                <Pressable
                                    accessibilityRole="button"
                                    onPress={() => editedTransaction && openEdit(editedTransaction)}
                                    style={styles.retry}
                                >
                                    <Text style={styles.retryText}>Coba lagi</Text>
                                </Pressable>
                            </View>
                        )}
                    </View>
                </View>
            </Modal>
        </Screen>
    );
};

const styles = StyleSheet.create({
    screen: { padding: 0 },
    content: { padding: 20, paddingBottom: 28, gap: 12 },
    title: { color: "#14251D", fontSize: 25, fontWeight: "800" },
    subtitle: { color: "#68776F", fontSize: 14, marginTop: 5, marginBottom: 5 },
    state: { alignItems: "center", paddingVertical: 36, gap: 10 },
    stateText: { color: "#68776F", fontSize: 13, lineHeight: 19 },
    messageCard: { backgroundColor: "#FFFFFF", padding: 18, borderRadius: 14, gap: 8 },
    emptyTitle: { color: "#14251D", fontWeight: "700", fontSize: 15 },
    error: { color: "#B42318", fontSize: 13, lineHeight: 19 },
    retry: {
        alignSelf: "flex-start",
        marginTop: 4,
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 9,
        backgroundColor: "#0D6B50"
    },
    retryText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
    transactionCard: { backgroundColor: "#FFFFFF", padding: 15, borderRadius: 13, gap: 9 },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
    transactionDetails: { flex: 1 },
    merchant: { color: "#14251D", fontSize: 14, fontWeight: "700" },
    meta: { color: "#68776F", fontSize: 11, marginTop: 5 },
    amount: { color: "#B42318", fontSize: 13, fontWeight: "800" },
    income: { color: "#0D6B50" },
    cardFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    type: { color: "#829087", fontSize: 11 },
    receiptButton: {
        backgroundColor: "#E5F3EC",
        borderRadius: 8,
        paddingHorizontal: 11,
        paddingVertical: 7
    },
    receiptButtonText: { color: "#0D6B50", fontSize: 12, fontWeight: "700" },
    receiptBackdrop: {
        flex: 1,
        justifyContent: "center",
        backgroundColor: "rgba(10, 20, 15, 0.72)",
        padding: 18
    },
    receiptModal: {
        width: "100%",
        height: "78%",
        maxWidth: 560,
        alignSelf: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        padding: 16
    },
    receiptHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        marginBottom: 14,
        gap: 12
    },
    receiptHeading: { flex: 1 },
    receiptTitle: { color: "#14251D", fontSize: 17, fontWeight: "800" },
    receiptMerchant: { color: "#68776F", fontSize: 12, marginTop: 4 },
    closeReceiptButton: {
        backgroundColor: "#EEF2EF",
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 8
    },
    closeReceiptText: { color: "#14251D", fontSize: 12, fontWeight: "700" },
    receiptImageContainer: {
        flex: 1,
        minHeight: 240,
        backgroundColor: "#F5F8F6",
        borderRadius: 12,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden"
    },
    receiptImage: { width: "100%", height: "100%" },
    receiptLoader: { position: "absolute", zIndex: 1 },
    receiptErrorContainer: { alignItems: "center", padding: 18 },
    cardActions: { flexDirection: "row", alignItems: "center", gap: 7 },
    editButton: {
        backgroundColor: "#EEF2EF",
        borderRadius: 8,
        paddingHorizontal: 11,
        paddingVertical: 7
    },
    editButtonText: { color: "#33443B", fontSize: 12, fontWeight: "700" },
    editBackdrop: {
        flex: 1,
        justifyContent: "center",
        backgroundColor: "rgba(10, 20, 15, 0.72)",
        padding: 18
    },
    editModal: {
        width: "100%",
        maxHeight: "88%",
        maxWidth: 560,
        alignSelf: "center",
        backgroundColor: "#FFFFFF",
        borderRadius: 16,
        padding: 16
    },
    editHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        marginBottom: 8
    },
    editHeading: { flex: 1 },
    editTitle: { color: "#14251D", fontSize: 17, fontWeight: "800" },
    editSubtitle: { color: "#68776F", fontSize: 12, marginTop: 4 },
    editForm: { paddingBottom: 8 },
    editType: { color: "#33443B", fontSize: 12, fontWeight: "700", marginTop: 8 },
    editLabel: {
        color: "#33443B",
        fontSize: 12,
        fontWeight: "600",
        marginTop: 12,
        marginBottom: 6
    },
    editInput: {
        minHeight: 44,
        borderColor: "#DCE6E0",
        borderWidth: 1,
        borderRadius: 9,
        paddingHorizontal: 12,
        color: "#14251D",
        fontSize: 14
    },
    editNotes: { minHeight: 78, paddingTop: 10 },
    editCategories: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
    editCategory: {
        borderRadius: 20,
        borderWidth: 1,
        borderColor: "#DCE6E0",
        paddingHorizontal: 11,
        paddingVertical: 8
    },
    editCategorySelected: { backgroundColor: "#E6F4ED", borderColor: "#0D6B50" },
    editCategoryText: { color: "#33443B", fontSize: 12 },
    editActions: { flexDirection: "row", gap: 9, marginTop: 16 },
    editCancel: {
        flex: 1,
        minHeight: 46,
        borderRadius: 10,
        backgroundColor: "#EEF2EF",
        alignItems: "center",
        justifyContent: "center"
    },
    editCancelText: { color: "#33443B", fontSize: 13, fontWeight: "700" },
    editSave: {
        flex: 1.4,
        minHeight: 46,
        borderRadius: 10,
        backgroundColor: "#0D6B50",
        alignItems: "center",
        justifyContent: "center"
    },
    editSaveText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700" },
    editDisabled: { opacity: 0.65 },
});
