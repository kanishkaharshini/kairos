import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { G, Line, Path, Text as SvgText } from "react-native-svg";

import type { Bucket } from "@/lib/budget";
import { money, moneyShort } from "@/lib/money";
import { fonts, useTheme } from "@/theme";

const PLOT_H = 150;
const AXIS_W = 44;
const LABEL_H = 22;
// Room above the plot so the top axis label isn't clipped.
const TOP = 8;

/** A clean top for the y axis: 1, 2, 2.5 or 5 × a power of ten, in three steps. */
function niceMax(max: number) {
  if (max <= 0) return 1000;
  const raw = max / 3;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? raw;
  return step * 3;
}

/** Column with a 4px rounded top, square at the baseline. */
function column(x: number, y: number, w: number, h: number) {
  const r = Math.min(4, h, w / 2);
  return `M ${x} ${y + h} V ${y + r} Q ${x} ${y} ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h} Z`;
}

/**
 * Spending per day (or month) as columns, one colour. Tap a column for its amount.
 */
export function SpendChart({ data, title }: { data: Bucket[]; title: string }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const top = niceMax(Math.max(...data.map((d) => d.amount)));
  const plotW = Math.max(0, width - AXIS_W);
  const slot = data.length ? plotW / data.length : 0;
  const barW = Math.max(3, Math.min(24, slot * 0.62));
  const y = (v: number) => PLOT_H - (v / top) * PLOT_H;
  // Label every day of a week; for a month, the 1st and every 5th.
  const showLabel = (i: number) =>
    data.length <= 12 || i === 0 || (i + 1) % 5 === 0;
  const sel = picked !== null ? data[picked] : null;
  const spent = data.reduce((s, d) => s + d.amount, 0);

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={`${title}. ${
        data
          .filter((d) => d.amount > 0)
          .map((d) => `${d.long}: ${money(d.amount)}`)
          .join("; ") || "No spending yet."
      }`}
    >
      <View style={styles.head}>
        <Text style={[styles.title, { color: theme.muted }]}>{title}</Text>
        <Text style={[styles.readout, { color: theme.text }]}>
          {sel
            ? `${sel.long} · ${money(sel.amount)}`
            : spent
              ? ""
              : ""}
        </Text>
      </View>

      {width > 0 ? (
        <View>
          <Svg width={width} height={TOP + PLOT_H + LABEL_H}>
            <G transform={`translate(0, ${TOP})`}>
              {/* Recessive grid: hairline, solid */}
              {[0, 1, 2, 3].map((i) => {
                const v = (top / 3) * i;
                return (
                  <Line
                    key={i}
                    x1={AXIS_W}
                    x2={width}
                    y1={y(v) + 0.5}
                    y2={y(v) + 0.5}
                    stroke={theme.border}
                    strokeWidth={1}
                  />
                );
              })}
              {[0, 1, 2, 3].map((i) => {
                const v = (top / 3) * i;
                return (
                  <SvgText
                    key={i}
                    x={AXIS_W - 8}
                    y={y(v) + 3.5}
                    fontSize={10}
                    fontFamily={fonts.regular}
                    fill={theme.faint}
                    textAnchor="end"
                  >
                    {moneyShort(v)}
                  </SvgText>
                );
              })}
              {data.map((d, i) => {
                if (d.amount <= 0) return null;
                const h = Math.max(2, PLOT_H - y(d.amount));
                const x = AXIS_W + slot * i + (slot - barW) / 2;
                return (
                  <Path
                    key={d.key}
                    d={column(x, PLOT_H - h, barW, h)}
                    fill={theme.chart}
                    opacity={picked === null || picked === i ? 1 : 0.35}
                  />
                );
              })}
              {data.map((d, i) =>
                showLabel(i) ? (
                  <SvgText
                    key={d.key}
                    x={AXIS_W + slot * i + slot / 2}
                    y={PLOT_H + 15}
                    fontSize={10}
                    fontFamily={d.isNow ? fonts.medium : fonts.regular}
                    fill={d.isNow ? theme.text : theme.faint}
                    textAnchor="middle"
                  >
                    {d.label}
                  </SvgText>
                ) : null,
              )}
            </G>
          </Svg>
          {/* Tap targets: the whole column slot, taller than the bar */}
          <View
            style={[
              styles.hits,
              { left: AXIS_W, top: TOP, height: PLOT_H + LABEL_H },
            ]}
          >
            {data.map((d, i) => (
              <Pressable
                key={d.key}
                onPress={() => setPicked(picked === i ? null : i)}
                accessibilityRole="button"
                accessibilityLabel={`${d.long}: ${money(d.amount)}`}
                style={{ width: slot, height: "100%" }}
              />
            ))}
          </View>
        </View>
      ) : (
        <View style={{ height: TOP + PLOT_H + LABEL_H }} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  head: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 12,
    gap: 12,
  },
  title: { fontFamily: fonts.regular, fontSize: 12, letterSpacing: 0.3 },
  readout: {
    fontFamily: fonts.regular,
    fontSize: 13,
    flexShrink: 1,
    textAlign: "right",
  },
  hits: { position: "absolute", top: 0, flexDirection: "row" },
});
