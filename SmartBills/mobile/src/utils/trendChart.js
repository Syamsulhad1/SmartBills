// Perhitungan geometri grafik arus kas dipisahkan dari komponen agar
// ukuran grafik mengikuti lebar kartu dan mudah diuji.

export const TREND_CHART_PADDING = {
    top: 22,
    right: 12,
    bottom: 26,
    left: 12
};

// Jarak kecil antara garis nol dan dasar grafik supaya deret yang bernilai
// nol tidak tampak menyatu dengan sumbu.
export const TREND_ZERO_INSET = 4;

const compactNumber = (value) => {
    const rounded = value >= 10
        ? Math.round(value)
        : Math.round(value * 10) / 10;

    return String(rounded).replace(".", ",");
};

export const formatCompactRupiah = (value) => {
    const amount = Number(value);

    if (!Number.isFinite(amount) || amount <= 0) {
        return "Rp 0";
    }

    if (amount >= 1000000) {
        return `Rp ${compactNumber(amount / 1000000)} jt`;
    }

    if (amount >= 1000) {
        return `Rp ${compactNumber(amount / 1000)} rb`;
    }

    return `Rp ${Math.round(amount)}`;
};

export const buildTrendChart = ({ trend = [], width = 0, height = 0 }) => {
    const padding = TREND_CHART_PADDING;
    const safeWidth = Math.max(0, width);
    const safeHeight = Math.max(0, height);
    const plotWidth = Math.max(0, safeWidth - padding.left - padding.right);
    const plotHeight = Math.max(
        0,
        safeHeight - padding.top - padding.bottom - TREND_ZERO_INSET
    );
    const maxAmount = Math.max(
        1,
        ...trend.flatMap((item) => [
            Number(item.income) || 0,
            Number(item.expense) || 0
        ])
    );

    const xAt = (index) => {
        if (trend.length <= 1) {
            return padding.left + plotWidth / 2;
        }

        return padding.left + (plotWidth * index) / (trend.length - 1);
    };

    const yAt = (value) => (
        padding.top
        + (1 - (Number(value) || 0) / maxAmount) * plotHeight
    );

    const toPoints = (field) => trend.map((item, index) => ({
        x: xAt(index),
        y: yAt(item[field]),
        value: Number(item[field]) || 0
    }));

    // Label tanggal dijarangkan supaya tidak bertumpuk, tetapi titik terakhir
    // selalu diberi label.
    const maxLabels = Math.max(2, Math.floor(plotWidth / 48));
    const step = Math.max(1, Math.ceil(trend.length / maxLabels));
    const labelIndices = [];

    for (let index = 0; index < trend.length; index += step) {
        labelIndices.push(index);
    }

    const lastIndex = trend.length - 1;

    if (lastIndex >= 0 && labelIndices[labelIndices.length - 1] !== lastIndex) {
        const spacing = trend.length > 1 ? plotWidth / (trend.length - 1) : 0;
        const gap = (lastIndex - labelIndices[labelIndices.length - 1]) * spacing;

        if (labelIndices.length > 1 && gap < 30) {
            labelIndices.pop();
        }

        labelIndices.push(lastIndex);
    }

    const labels = labelIndices.map((index) => ({
        x: Math.min(Math.max(xAt(index), 0), safeWidth),
        text: trend[index].bucket_start,
        anchor: trend.length === 1 || (index !== 0 && index !== lastIndex)
            ? "middle"
            : index === 0
                ? "start"
                : "end"
    }));

    return {
        width: safeWidth,
        height: safeHeight,
        padding,
        plotWidth,
        plotHeight,
        maxAmount,
        maxLabel: formatCompactRupiah(maxAmount),
        zeroY: yAt(0),
        baselineY: safeHeight - padding.bottom,
        gridLines: [0, 0.5, 1].map((fraction) => ({
            fraction,
            y: padding.top + fraction * plotHeight
        })),
        income: toPoints("income"),
        expense: toPoints("expense"),
        labels
    };
};
