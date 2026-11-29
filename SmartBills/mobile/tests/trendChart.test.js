import assert from "node:assert/strict";
import test from "node:test";
import {
    buildTrendChart,
    formatCompactRupiah,
    TREND_CHART_PADDING,
    TREND_ZERO_INSET
} from "../src/utils/trendChart.js";

const bucket = (index) => `2026-11-${String(index + 1).padStart(2, "0")}`;

const makeTrend = (length) => Array.from({ length }, (_, index) => ({
    bucket_start: bucket(index),
    income: index === length - 1 ? "250000" : "0",
    expense: index === length - 1 ? "10000" : "0"
}));

test("grafik mengikuti lebar kartu dan tidak melewati batas", () => {
    const chart = buildTrendChart({
        trend: makeTrend(12),
        width: 320,
        height: 205
    });

    assert.equal(chart.width, 320);
    assert.equal(chart.plotWidth, 320 - TREND_CHART_PADDING.left - TREND_CHART_PADDING.right);
    assert.equal(chart.income[0].x, TREND_CHART_PADDING.left);
    assert.equal(
        chart.income[chart.income.length - 1].x,
        320 - TREND_CHART_PADDING.right
    );
    assert.ok(chart.income.every((point) => point.x >= 0 && point.x <= 320));
});

test("garis bernilai nol tidak menempel pada dasar grafik", () => {
    const chart = buildTrendChart({
        trend: makeTrend(6),
        width: 320,
        height: 205
    });

    assert.equal(chart.income[0].y, chart.zeroY);
    assert.equal(
        chart.zeroY,
        chart.height - TREND_CHART_PADDING.bottom - TREND_ZERO_INSET
    );
    assert.ok(chart.zeroY < chart.baselineY);
    assert.ok(
        chart.expense[chart.expense.length - 1].y < chart.zeroY,
        "nilai pengeluaran harus lebih tinggi daripada garis nol"
    );
});

test("label tanggal dijarangkan dan label terakhir selalu tampil", () => {
    const trend = makeTrend(12);
    const chart = buildTrendChart({ trend, width: 328, height: 205 });

    assert.ok(chart.labels.length < trend.length);
    assert.equal(chart.labels[0].text, trend[0].bucket_start);
    assert.equal(chart.labels[0].anchor, "start");
    assert.equal(chart.labels[chart.labels.length - 1].text, trend[11].bucket_start);
    assert.equal(chart.labels[chart.labels.length - 1].anchor, "end");
    assert.ok(chart.labels.every((label) => label.x >= 0 && label.x <= 328));

    for (let index = 1; index < chart.labels.length; index += 1) {
        assert.ok(
            chart.labels[index].x - chart.labels[index - 1].x >= 24,
            "label tidak boleh bertumpuk"
        );
    }
});

test("satu titik data diletakkan di tengah dan labelnya di tengah", () => {
    const chart = buildTrendChart({
        trend: makeTrend(1),
        width: 300,
        height: 205
    });

    assert.equal(
        chart.income[0].x,
        TREND_CHART_PADDING.left
            + (300 - TREND_CHART_PADDING.left - TREND_CHART_PADDING.right) / 2
    );
    assert.equal(chart.labels[0].anchor, "middle");
});

test("grafik kosong tidak menghasilkan koordinat NaN", () => {
    const chart = buildTrendChart({ trend: [], width: 300, height: 205 });

    assert.deepEqual(chart.income, []);
    assert.deepEqual(chart.expense, []);
    assert.deepEqual(chart.labels, []);
    assert.equal(chart.maxAmount, 1);
    assert.ok(Number.isFinite(chart.zeroY));
});

test("nilai maksimum memakai format rupiah ringkas", () => {
    const chart = buildTrendChart({
        trend: makeTrend(3),
        width: 320,
        height: 205
    });

    assert.equal(chart.maxAmount, 250000);
    assert.equal(chart.maxLabel, "Rp 250 rb");
});

test("format rupiah ringkas menangani ribuan, jutaan, dan nol", () => {
    assert.equal(formatCompactRupiah(0), "Rp 0");
    assert.equal(formatCompactRupiah(900), "Rp 900");
    assert.equal(formatCompactRupiah(11000), "Rp 11 rb");
    assert.equal(formatCompactRupiah(181000), "Rp 181 rb");
    assert.equal(formatCompactRupiah(1000000), "Rp 1 jt");
    assert.equal(formatCompactRupiah(1500000), "Rp 1,5 jt");
    assert.equal(formatCompactRupiah("tidak valid"), "Rp 0");
});
