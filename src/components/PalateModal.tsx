import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getBottomInset, getStatusBarInset } from '../lib/safeArea';
import { computePalateStats, CountEntry, MIN_BOTTLES_FOR_PALATE } from '../lib/palate';
import { WineLog } from '../types/database';

interface PalateModalProps {
  visible: boolean;
  logs: WineLog[];
  onClose: () => void;
}

const RADAR_W = 300;
const RADAR_H = 240;
const RADIUS = 80;
const CENTER_X = RADAR_W / 2;
const CENTER_Y = RADAR_H / 2;

function Line({
  x1,
  y1,
  x2,
  y2,
  color,
  thickness = 1,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  thickness?: number;
}) {
  const length = Math.hypot(x2 - x1, y2 - y1);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (x1 + x2) / 2 - length / 2,
        top: (y1 + y2) / 2 - thickness / 2,
        width: length,
        height: thickness,
        backgroundColor: color,
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

function RadarChart({ data }: { data: CountEntry[] }) {
  const max = Math.max(...data.map((d) => d.bottles));
  const n = data.length;
  const point = (i: number, f: number) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n;
    return { x: CENTER_X + Math.cos(a) * RADIUS * f, y: CENTER_Y + Math.sin(a) * RADIUS * f };
  };
  const ring = (f: number) =>
    data.map((_, i) => {
      const p = point(i, f);
      const q = point((i + 1) % n, f);
      return (
        <Line key={`r${f}-${i}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} color="#3b2a31" />
      );
    });
  return (
    <View style={{ width: RADAR_W, height: RADAR_H, alignSelf: 'center' }}>
      {ring(0.5)}
      {ring(1)}
      {data.map((_, i) => {
        const p = point(i, 1);
        return (
          <Line key={`s${i}`} x1={CENTER_X} y1={CENTER_Y} x2={p.x} y2={p.y} color="#3b2a31" />
        );
      })}
      {data.map((d, i) => {
        const p = point(i, d.bottles / max);
        const q = point((i + 1) % n, data[(i + 1) % n].bottles / max);
        return (
          <Line
            key={`d${i}`}
            x1={p.x}
            y1={p.y}
            x2={q.x}
            y2={q.y}
            color="#d4af37"
            thickness={2}
          />
        );
      })}
      {data.map((d, i) => {
        const p = point(i, d.bottles / max);
        return <View key={`p${i}`} style={[styles.dot, { left: p.x - 4, top: p.y - 4 }]} />;
      })}
      {data.map((d, i) => {
        const p = point(i, 1.3);
        return (
          <Text
            key={`l${i}`}
            numberOfLines={2}
            style={[styles.axisLabel, { left: p.x - 45, top: p.y - 14 }]}
          >
            {d.label}
            {'\n'}
            {d.bottles} {d.bottles === 1 ? 'bottle' : 'bottles'}
          </Text>
        );
      })}
    </View>
  );
}

export function PalateModal({ visible, logs, onClose }: PalateModalProps) {
  const stats = useMemo(() => computePalateStats(logs), [logs]);
  const maxRegion = stats.topRegions[0]?.bottles ?? 1;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.header, { paddingTop: getStatusBarInset() + 8 }]}>
          <Text style={styles.title}>👅 My Palate</Text>
          <Pressable onPress={onClose}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: getBottomInset() + 24 }}
        >
          {!stats.hasEnoughData ? (
            <View style={styles.card}>
              <Text style={styles.emptyTitle}>Your palate is still taking shape 🍇</Text>
              <Text style={styles.hint}>
                Log at least {MIN_BOTTLES_FOR_PALATE} bottles to see your favourite regions,
                varietals and best-value finds. You have logged {stats.bottleCount} so far.
              </Text>
            </View>
          ) : (
            <>
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Top Regions</Text>
                {stats.topRegions.length === 0 ? (
                  <Text style={styles.hint}>No regions recorded on your bottles yet.</Text>
                ) : (
                  stats.topRegions.map((r) => (
                    <View key={r.label} style={styles.barRow}>
                      <View style={styles.barHeader}>
                        <Text style={styles.barLabel} numberOfLines={1}>
                          {r.label}
                        </Text>
                        <Text style={styles.hint}>{r.bottles}</Text>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[styles.barFill, { width: `${(r.bottles / maxRegion) * 100}%` }]}
                        />
                      </View>
                    </View>
                  ))
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Varietal Radar</Text>
                {stats.varietals.length < 3 ? (
                  <Text style={styles.hint}>
                    Log bottles with at least 3 different varietals to see your radar.
                  </Text>
                ) : (
                  <RadarChart data={stats.varietals} />
                )}
              </View>

              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Best Value for Money</Text>
                {stats.bestValue.length === 0 ? (
                  <Text style={styles.hint}>
                    Add a rating and price paid to your bottles to see your best bargains.
                  </Text>
                ) : (
                  stats.bestValue.map((v, i) => (
                    <View key={v.log.id} style={styles.valueRow}>
                      <Text style={styles.rank}>{i + 1}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.barLabel} numberOfLines={1}>
                          {v.log.wines.producer} {v.log.wines.name}
                        </Text>
                        <Text style={styles.hint}>
                          ★ {v.rating.toFixed(1)} · {v.log.currency} {v.price.toFixed(2)}
                        </Text>
                      </View>
                    </View>
                  ))
                )}
              </View>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#1a0f14' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: { color: '#f5ecd7', fontSize: 20, fontWeight: '700' },
  closeText: { color: '#d4af37', fontSize: 16 },
  card: {
    backgroundColor: '#2a1a21',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderLeftWidth: 3,
    borderLeftColor: '#d4af37',
  },
  emptyTitle: { color: '#f5ecd7', fontSize: 17, fontWeight: '700', marginBottom: 8 },
  sectionTitle: { color: '#f5ecd7', fontSize: 16, fontWeight: '700', marginBottom: 10 },
  hint: { color: '#c9bcc3', fontSize: 13 },
  barRow: { marginBottom: 10 },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  barLabel: { color: '#f5ecd7', fontSize: 14, flexShrink: 1 },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: '#3b2a31' },
  barFill: { height: 8, borderRadius: 4, backgroundColor: '#9E2A3A' },
  valueRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 10 },
  rank: { color: '#d4af37', fontSize: 18, fontWeight: '700', width: 20 },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4, backgroundColor: '#d4af37' },
  axisLabel: {
    position: 'absolute',
    width: 90,
    textAlign: 'center',
    color: '#c9bcc3',
    fontSize: 11,
  },
});
