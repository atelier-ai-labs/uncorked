import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  Linking,
  ListRenderItemInfo,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Session } from '@supabase/supabase-js';
import brandMark from './assets/brand-mark.png';
import { supabase } from './src/lib/supabase';
import { getBottomInset, getTopInset } from './src/lib/safeArea';
import { getDrinkingWindowStatus } from './src/lib/drinkingWindow';
import {
  clearSignedPhotoUrlCache,
  resolveSignedBottlePhotoUrls,
} from './src/lib/wineVision';
import { WineLog, WineLogStatus, WineType } from './src/types/database';
import { AuthScreen } from './src/components/AuthScreen';
import { CorkyChatDrawer } from './src/components/CorkyChatDrawer';
import { PalateModal } from './src/components/PalateModal';
import { ScanBottleModal } from './src/components/ScanBottleModal';
import { ScanMenuModal } from './src/components/ScanMenuModal';
import { UncorkTastingModal } from './src/components/UncorkTastingModal';
import { WineDetailModal } from './src/components/WineDetailModal';

const FILTER_TABS: { key: 'all' | WineType; label: string }[] = [
  { key: 'all', label: 'All Bottles' },
  { key: 'red', label: '🍷 Red' },
  { key: 'white', label: '🥂 White' },
  { key: 'rose', label: '🌸 Rosé' },
  { key: 'sparkling', label: '🍾 Sparkling' },
  { key: 'orange', label: '🍊 Orange' },
  { key: 'dessert', label: '🍯 Dessert' },
];

const WINE_ACCENT_COLORS: Record<WineType, string> = {
  red: '#9E2A3A',
  white: '#D4AF37',
  rose: '#E07A9A',
  sparkling: '#E8C77B',
  orange: '#D97736',
  dessert: '#C98A3A',
  fortified: '#7B2D4E',
};

const MAX_CELLAR_LOGS = 500;
const MODAL_SWAP_DELAY_MS = 260;

type CollectionTab = 'cellar' | 'tasted' | 'wishlist' | 'all';
type SortOption = 'recent' | 'rating' | 'price';

interface IndexedWineLog {
  log: WineLog;
  effectiveStatus: WineLogStatus;
  searchText: string;
  createdAtMs: number;
}

interface BottleCardProps {
  item: WineLog;
  effectiveStatus: WineLogStatus;
  isUpdating: boolean;
  onSelect: (log: WineLog) => void;
  onUncork: (log: WineLog) => void;
  onMoveWishlist: (log: WineLog) => void;
}

function getEffectiveStatus(log: WineLog): WineLogStatus {
  if (log.status === 'wishlist') return 'wishlist';
  if ((log.bottles_on_hand ?? 0) > 0) return 'cellar';
  return 'tasted';
}

const BottleCard = memo(function BottleCard({
  item,
  effectiveStatus,
  isUpdating,
  onSelect,
  onUncork,
  onMoveWishlist,
}: BottleCardProps) {
  const w = item.wines;
  const accentColor = (w?.wine_type && WINE_ACCENT_COLORS[w.wine_type]) || '#9E2A3A';
  const bottleLabel = [w?.vintage, w?.producer, w?.name].filter(Boolean).join(' ');

  return (
    <Pressable
      style={[styles.bottleCard, { borderLeftColor: accentColor }]}
      onPress={() => onSelect(item)}
      accessibilityRole="button"
      accessibilityLabel={`Open bottle ${bottleLabel || 'details'}`}
    >
      {item.photo_url ? (
        <Image source={{ uri: item.photo_url }} style={styles.bottleThumb} />
      ) : (
        <View style={styles.bottlePlaceholder}>
          <Text style={styles.bottlePlaceholderEmoji}>🍾</Text>
        </View>
      )}

      <View style={styles.bottleCardBody}>
        <View style={styles.bottleTopLine}>
          <Text style={styles.bottleProducer} numberOfLines={1}>
            {w?.producer}
          </Text>
          <View style={styles.cardTopBadges}>
            {effectiveStatus === 'cellar' && (
              <View style={styles.stockBadge}>
                <Text style={styles.stockBadgeText}>
                  🍾 {item.bottles_on_hand} on hand
                </Text>
              </View>
            )}
            {effectiveStatus === 'wishlist' && (
              <View style={styles.wishlistBadge}>
                <Text style={styles.wishlistBadgeText}>🔖 Wishlist</Text>
              </View>
            )}
            {item.rating != null && (
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingBadgeText}>
                  ★ {Number(item.rating).toFixed(1)}
                </Text>
              </View>
            )}
          </View>
        </View>

        {effectiveStatus === 'cellar' &&
          (() => {
            const st = getDrinkingWindowStatus(w?.drinking_window);
            const label =
              st === 'in_window'
                ? '✅ Ready'
                : st === 'opening_soon'
                  ? '🔜 Soon'
                  : st === 'aging'
                    ? '⏳ Aging'
                    : null;
            return label ? (
              <View style={[styles.stockBadge, { alignSelf: 'flex-start', marginBottom: 2 }]}>
                <Text style={styles.stockBadgeText}>{label}</Text>
              </View>
            ) : null;
          })()}

        <Text style={styles.bottleName} numberOfLines={1}>
          {w?.vintage ? `${w.vintage} ` : ''}
          {w?.name}
        </Text>

        <Text style={styles.bottleMeta} numberOfLines={1}>
          {[w?.wine_type?.toUpperCase(), w?.region || w?.country, w?.varietals?.[0]]
            .filter(Boolean)
            .join(' • ')}
        </Text>

        <View style={styles.cardBottomRow}>
          <View style={{ flex: 1, marginRight: 8 }}>
            {item.flavor_tags && item.flavor_tags.length > 0 ? (
              <View style={styles.miniTagsRow}>
                {item.flavor_tags.slice(0, 3).map((tag, idx) => (
                  <View key={`${tag}-${idx}`} style={styles.userMiniTag}>
                    <Text style={styles.userMiniTagText}>{tag}</Text>
                  </View>
                ))}
              </View>
            ) : item.tasting_notes ? (
              <Text style={styles.bottleNotes} numberOfLines={2}>
                “{item.tasting_notes}”
              </Text>
            ) : w?.tasting_notes?.length ? (
              <View style={styles.miniTagsRow}>
                {w.tasting_notes.slice(0, 3).map((note, idx) => (
                  <View key={`${note}-${idx}`} style={styles.miniTag}>
                    <Text style={styles.miniTagText}>{note}</Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>

          {effectiveStatus === 'cellar' && (
            <Pressable
              style={styles.cardQuickUncorkBtn}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Uncork ${bottleLabel || 'bottle'}`}
              onPress={(e) => {
                e?.stopPropagation?.();
                onUncork(item);
              }}
            >
              <Text style={styles.cardQuickUncorkText}>🍾 Uncork</Text>
            </Pressable>
          )}

          {effectiveStatus === 'wishlist' && (
            <Pressable
              style={[
                styles.cardQuickBoughtBtn,
                isUpdating && { opacity: 0.5 },
              ]}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              disabled={isUpdating}
              accessibilityRole="button"
              accessibilityLabel={`Mark ${bottleLabel || 'bottle'} as bought`}
              accessibilityState={{ disabled: isUpdating, busy: isUpdating }}
              onPress={(e) => {
                e?.stopPropagation?.();
                onMoveWishlist(item);
              }}
            >
              <Text style={styles.cardQuickBoughtText}>
                {isUpdating ? '...' : '+ Bought'}
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
});

function parseAuthCallbackParams(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parseSegment = (segment: string) => {
    for (const pair of segment.split('&')) {
      if (!pair) continue;
      const eqIdx = pair.indexOf('=');
      if (eqIdx === -1) continue;
      const key = decodeURIComponent(pair.slice(0, eqIdx));
      const value = decodeURIComponent(pair.slice(eqIdx + 1).replace(/\+/g, ' '));
      params[key] = value;
    }
  };
  const hashIdx = url.indexOf('#');
  const queryIdx = url.indexOf('?');
  if (queryIdx !== -1) {
    const queryEnd = hashIdx !== -1 && hashIdx > queryIdx ? hashIdx : url.length;
    parseSegment(url.slice(queryIdx + 1, queryEnd));
  }
  if (hashIdx !== -1) {
    parseSegment(url.slice(hashIdx + 1));
  }
  return params;
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [passwordRecovery, setPasswordRecovery] = useState(false);

  const [logs, setLogs] = useState<WineLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [collectionTab, setCollectionTab] = useState<CollectionTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'all' | WineType>('all');
  const [sortBy, setSortBy] = useState<SortOption>('recent');

  const [scanModalOpen, setScanModalOpen] = useState(false);
  const [corkyDrawerOpen, setCorkyDrawerOpen] = useState(false);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [palateOpen, setPalateOpen] = useState(false);
  const [selectedLog, setSelectedLog] = useState<WineLog | null>(null);
  const [uncorkLog, setUncorkLog] = useState<WineLog | null>(null);
  const [quickUpdatingId, setQuickUpdatingId] = useState<number | null>(null);

  const fetchSeqRef = useRef(0);
  const prevUserIdRef = useRef<string | null>(null);
  const modalSwapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const appStateRef = useRef(AppState.currentState);

  const clearPendingModalSwap = useCallback(() => {
    if (modalSwapTimerRef.current) {
      clearTimeout(modalSwapTimerRef.current);
      modalSwapTimerRef.current = null;
    }
  }, []);

  const scheduleAfterModalClose = useCallback(
    (fn: () => void) => {
      clearPendingModalSwap();
      modalSwapTimerRef.current = setTimeout(() => {
        modalSwapTimerRef.current = null;
        fn();
      }, MODAL_SWAP_DELAY_MS);
    },
    [clearPendingModalSwap]
  );

  useEffect(() => {
    return () => {
      clearPendingModalSwap();
    };
  }, [clearPendingModalSwap]);

  useEffect(() => {
    let active = true;

    const loadSession = async () => {
      try {
        const {
          data: { session: currentSession },
        } = await supabase.auth.getSession();
        if (active) {
          setSession(currentSession);
        }
      } catch {
        if (active) {
          setSession(null);
        }
      } finally {
        if (active) {
          setAuthLoading(false);
        }
      }
    };

    const handleAuthUrl = async (url: string | null | undefined) => {
      if (!url) return;
      const params = parseAuthCallbackParams(url);
      const isRecoveryLink =
        params.type === 'recovery' || url.toLowerCase().includes('reset-password');

      try {
        if (params.access_token && params.refresh_token) {
          const { error } = await supabase.auth.setSession({
            access_token: params.access_token,
            refresh_token: params.refresh_token,
          });
          if (!error && active && isRecoveryLink) {
            setPasswordRecovery(true);
          }
        } else if (params.code) {
          const { error } = await supabase.auth.exchangeCodeForSession(params.code);
          if (!error && active && isRecoveryLink) {
            setPasswordRecovery(true);
          }
        }
      } catch {
        // Ignore malformed or expired callback links; AuthScreen remains usable.
      }
    };

    loadSession();
    Linking.getInitialURL().then(handleAuthUrl).catch(() => {});

    const urlSub = Linking.addEventListener('url', ({ url }) => {
      handleAuthUrl(url);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      setSession(nextSession);
      setAuthLoading(false);
      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
      } else if (event === 'SIGNED_OUT') {
        setPasswordRecovery(false);
      }
    });

    return () => {
      active = false;
      urlSub.remove();
      subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  const fetchCellarLogs = useCallback(
    async (forceRefreshPhotos = false) => {
      if (!userId) return;
      const reqSeq = ++fetchSeqRef.current;
      setLoadingLogs(true);
      setFetchError(null);
      try {
        const { data, error } = await supabase
          .from('wine_logs')
          .select('*, wines(*)')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(MAX_CELLAR_LOGS);

        if (reqSeq !== fetchSeqRef.current) return;

        if (error) {
          setFetchError(
            error.message || 'Unable to load your cellar right now.'
          );
          return;
        }

        const withSignedPhotos = await resolveSignedBottlePhotoUrls(
          data ?? [],
          { forceRefresh: forceRefreshPhotos }
        );

        if (reqSeq !== fetchSeqRef.current) return;
        setLogs(withSignedPhotos);
      } catch (err) {
        if (reqSeq !== fetchSeqRef.current) return;
        setFetchError(
          err instanceof Error
            ? err.message
            : 'Unable to load your cellar right now.'
        );
      } finally {
        if (reqSeq === fetchSeqRef.current) {
          setLoadingLogs(false);
        }
      }
    },
    [userId]
  );

  // Reset all user-scoped state on sign-out or account switch, and fetch on sign-in.
  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      fetchSeqRef.current += 1;
      clearPendingModalSwap();
      clearSignedPhotoUrlCache();
      setLogs([]);
      setLoadingLogs(false);
      setFetchError(null);
      setMutationError(null);
      setSelectedLog(null);
      setUncorkLog(null);
      setScanModalOpen(false);
      setCorkyDrawerOpen(false);
      setQuickUpdatingId(null);
      setCollectionTab('all');
      setSearchQuery('');
      setSelectedType('all');
      setSortBy('recent');
      prevUserIdRef.current = userId;
    }

    if (userId) {
      fetchCellarLogs();
    }
  }, [userId, fetchCellarLogs, clearPendingModalSwap]);

  // Keep open detail / uncork modal props synchronized with refreshed cellar rows.
  useEffect(() => {
    setSelectedLog((prev) =>
      prev ? logs.find((item) => item.id === prev.id) ?? null : null
    );
    setUncorkLog((prev) =>
      prev ? logs.find((item) => item.id === prev.id) ?? null : null
    );
  }, [logs]);

  // Re-sign expired bottle photo URLs seamlessly when returning from background.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground = appStateRef.current === 'background';
      appStateRef.current = nextState;
      if (wasBackground && nextState === 'active' && userId) {
        setLogs((prev) => {
          if (prev.length === 0) return prev;
          resolveSignedBottlePhotoUrls(prev)
            .then((refreshed) => {
              setLogs((current) => (current === prev ? refreshed : current));
            })
            .catch(() => {
              // ignore silent background refresh failures
            });
          return prev;
        });
      }
    });
    return () => sub.remove();
  }, [userId]);

  const handleMoveWishlistToCellar = useCallback(
    async (item: WineLog) => {
      if (!userId) return;
      setQuickUpdatingId(item.id);
      setMutationError(null);
      try {
        const { error } = await supabase
          .from('wine_logs')
          .update({
            status: 'cellar',
            bottles_on_hand: 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', item.id)
          .eq('user_id', userId);

        if (error) {
          setMutationError(
            error.message || 'Could not move bottle to your cellar.'
          );
          return;
        }

        await fetchCellarLogs();
      } catch (err) {
        setMutationError(
          err instanceof Error
            ? err.message
            : 'Could not move bottle to your cellar.'
        );
      } finally {
        setQuickUpdatingId(null);
      }
    },
    [userId, fetchCellarLogs]
  );

  const indexedLogs = useMemo<IndexedWineLog[]>(() => {
    return logs.map((log) => {
      const w = log.wines;
      const searchText = [
        w?.producer,
        w?.name,
        w?.region,
        w?.country,
        ...(w?.varietals || []),
        ...(log.flavor_tags || []),
        log.tasting_notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return {
        log,
        effectiveStatus: getEffectiveStatus(log),
        searchText,
        createdAtMs: new Date(log.created_at).getTime() || 0,
      };
    });
  }, [logs]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return indexedLogs
      .filter((entry) => {
        if (
          collectionTab !== 'all' &&
          entry.effectiveStatus !== collectionTab
        ) {
          return false;
        }
        if (
          selectedType !== 'all' &&
          entry.log.wines?.wine_type !== selectedType
        ) {
          return false;
        }
        if (q && !entry.searchText.includes(q)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'rating') {
          return (Number(b.log.rating) || 0) - (Number(a.log.rating) || 0);
        }
        if (sortBy === 'price') {
          return (
            (Number(b.log.price_paid) || 0) - (Number(a.log.price_paid) || 0)
          );
        }
        return b.createdAtMs - a.createdAtMs;
      });
  }, [indexedLogs, collectionTab, searchQuery, selectedType, sortBy]);

  const windowGroups = useMemo(() => {
    const ready: WineLog[] = [];
    const aging: WineLog[] = [];
    logs.forEach((l) => {
      if (getEffectiveStatus(l) !== 'cellar') return;
      const st = getDrinkingWindowStatus(l.wines?.drinking_window);
      if (st === 'in_window' || st === 'opening_soon') ready.push(l);
      else if (st === 'aging') aging.push(l);
    });
    return { ready, aging };
  }, [logs]);

  const renderWindowRow = (l: WineLog) => (
    <Pressable key={l.id} onPress={() => setSelectedLog(l)}>
      <Text style={styles.windowRow} numberOfLines={1}>
        {l.wines?.vintage ? `${l.wines.vintage} ` : ''}
        {l.wines?.producer} {l.wines?.name} · {l.wines?.drinking_window}
        {getDrinkingWindowStatus(l.wines?.drinking_window) === 'opening_soon'
          ? ' (opening soon)'
          : ''}
      </Text>
    </Pressable>
  );

  const stats = useMemo(() => {
    let cellarCount = 0;
    let tastedCount = 0;
    let wishlistCount = 0;
    let bottlesOnHandTotal = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    const topVarietalMap = new Map<string, number>();

    for (const entry of indexedLogs) {
      const s = entry.effectiveStatus;
      const l = entry.log;
      if (s === 'wishlist') {
        wishlistCount += 1;
        continue;
      }

      if (s === 'cellar') {
        cellarCount += 1;
      } else {
        tastedCount += 1;
      }
      bottlesOnHandTotal += l.bottles_on_hand ?? 0;

      if (l.rating != null) {
        ratingSum += Number(l.rating) || 0;
        ratingCount += 1;
      }

      const varietals = l.wines?.varietals;
      if (varietals) {
        for (const v of varietals) {
          topVarietalMap.set(v, (topVarietalMap.get(v) || 0) + 1);
        }
      }
    }

    let topVarietal = '—';
    let maxCount = 0;
    topVarietalMap.forEach((count, varietal) => {
      if (count > maxCount) {
        maxCount = count;
        topVarietal = varietal;
      }
    });

    return {
      total: indexedLogs.length,
      bottlesOnHandTotal,
      avgRating: ratingCount > 0 ? (ratingSum / ratingCount).toFixed(1) : '—',
      topVarietal,
      counts: {
        cellar: cellarCount,
        tasted: tastedCount,
        wishlist: wishlistCount,
        all: indexedLogs.length,
      },
    };
  }, [indexedLogs]);

  const handleSelectLog = useCallback((log: WineLog) => {
    setSelectedLog(log);
  }, []);

  const handleOpenUncork = useCallback((log: WineLog) => {
    setUncorkLog(log);
  }, []);

  const renderBottleItem = useCallback(
    ({ item }: ListRenderItemInfo<IndexedWineLog>) => (
      <BottleCard
        item={item.log}
        effectiveStatus={item.effectiveStatus}
        isUpdating={quickUpdatingId === item.log.id}
        onSelect={handleSelectLog}
        onUncork={handleOpenUncork}
        onMoveWishlist={handleMoveWishlistToCellar}
      />
    ),
    [
      quickUpdatingId,
      handleSelectLog,
      handleOpenUncork,
      handleMoveWishlistToCellar,
    ]
  );

  const keyExtractor = useCallback(
    (entry: IndexedWineLog) => String(entry.log.id),
    []
  );

  const handleRefresh = useCallback(() => {
    fetchCellarLogs(true);
  }, [fetchCellarLogs]);

  const handleSaved = useCallback(() => {
    fetchCellarLogs(false);
  }, [fetchCellarLogs]);

  const handleOpenBottleFromCorky = useCallback(
    (log: WineLog) => {
      setCorkyDrawerOpen(false);
      scheduleAfterModalClose(() => {
        setSelectedLog(log);
      });
    },
    [scheduleAfterModalClose]
  );

  const handleUncorkFromDetail = useCallback(
    (targetLog: WineLog) => {
      setSelectedLog(null);
      scheduleAfterModalClose(() => {
        setUncorkLog(targetLog);
      });
    },
    [scheduleAfterModalClose]
  );

  if (authLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator color="#E5A93C" size="large" />
      </View>
    );
  }

  if (!session || passwordRecovery) {
    return (
      <>
        <StatusBar barStyle="light-content" />
        <AuthScreen
          isRecoveryMode={passwordRecovery}
          onEnterRecoveryMode={() => setPasswordRecovery(true)}
          onRecoveryComplete={() => setPasswordRecovery(false)}
        />
      </>
    );
  }

  const activeError = mutationError || (logs.length > 0 ? fetchError : null);

  return (
    <SafeAreaView style={[styles.container, { paddingTop: getTopInset() }]}>
      <StatusBar barStyle="light-content" />

      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image source={brandMark} style={styles.brandLogo} />
          <View style={{ flexShrink: 1 }}>
            <Text style={styles.brandSubtitle} numberOfLines={1}>MY WINE JOURNAL</Text>
            <Text style={styles.brandTitle} numberOfLines={1}>Uncorked</Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            style={styles.signOutButton}
            onPress={() => setPalateOpen(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Open palate profile"
          >
            <Text style={styles.signOutText}>👅 Palate</Text>
          </Pressable>
          <Pressable
            style={styles.signOutButton}
            onPress={() => supabase.auth.signOut()}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Sign out"
          >
            <Text style={styles.signOutText}>Sign Out</Text>
          </Pressable>
        </View>
      </View>

      {/* Cellar Summary Stats */}
      <View style={styles.statsBar}>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>{stats.bottlesOnHandTotal}</Text>
          <Text style={styles.statLabel}>On Hand</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statNumber}>★ {stats.avgRating}</Text>
          <Text style={styles.statLabel}>Avg Score</Text>
        </View>
        <View style={[styles.statCard, { flex: 1.3 }]}>
          <Text style={styles.statVarietal} numberOfLines={1}>
            {stats.topVarietal}
          </Text>
          <Text style={styles.statLabel}>Top Varietal</Text>
        </View>
      </View>

      {/* Segmented Collection Bar (horizontally scrollable so tabs never truncate) */}
      <View style={styles.collectionBarWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.collectionBar}
        >
          {(
            [
              { key: 'cellar', label: `In Cellar (${stats.counts.cellar})` },
              { key: 'tasted', label: `Tasted (${stats.counts.tasted})` },
              { key: 'wishlist', label: `Wishlist (${stats.counts.wishlist})` },
              { key: 'all', label: `All (${stats.counts.all})` },
            ] as { key: CollectionTab; label: string }[]
          ).map((tab) => {
            const active = collectionTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[
                  styles.collectionTab,
                  active && styles.collectionTabActive,
                ]}
                onPress={() => setCollectionTab(tab.key)}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="tab"
                accessibilityLabel={tab.label}
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.collectionTabText,
                    active && styles.collectionTabTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Search & Filters */}
      <View style={styles.controlsSection}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search producer, grape, region, notes..."
          placeholderTextColor="#7A6268"
          value={searchQuery}
          onChangeText={setSearchQuery}
          accessibilityLabel="Search cellar bottles"
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterTabsRow}
        >
          {FILTER_TABS.map((tab) => {
            const active = selectedType === tab.key;
            return (
              <Pressable
                key={tab.key}
                style={[styles.filterChip, active && styles.filterChipActive]}
                onPress={() => setSelectedType(tab.key)}
                hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel={`Filter by ${tab.label}`}
                accessibilityState={{ selected: active }}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    active && styles.filterChipTextActive,
                  ]}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>
            Showing {filteredEntries.length} bottle
            {filteredEntries.length === 1 ? '' : 's'}
          </Text>
          <View style={styles.sortPills}>
            {(['recent', 'rating', 'price'] as SortOption[]).map((option) => {
              const label =
                option === 'recent'
                  ? 'Recent'
                  : option === 'rating'
                  ? 'Top Rated'
                  : 'Price';
              const active = sortBy === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setSortBy(option)}
                  style={[styles.sortPill, active && styles.sortPillActive]}
                  hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Sort by ${label}`}
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.sortPillText,
                      active && styles.sortPillTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {activeError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText} numberOfLines={2}>
            {activeError}
          </Text>
          <Pressable
            onPress={() => {
              if (mutationError) {
                setMutationError(null);
              } else {
                fetchCellarLogs();
              }
            }}
            style={styles.errorRetryBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={mutationError ? 'Dismiss error' : 'Retry loading cellar'}
          >
            <Text style={styles.errorRetryText}>
              {mutationError ? 'Dismiss' : 'Retry'}
            </Text>
          </Pressable>
        </View>
      )}

      {/* Cellar Bottle List */}
      <FlatList
        data={filteredEntries}
        keyExtractor={keyExtractor}
        renderItem={renderBottleItem}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={[
          styles.listContent,
          { paddingBottom: getBottomInset() + 100 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={loadingLogs}
            onRefresh={handleRefresh}
            tintColor="#E5A93C"
          />
        }
        ListHeaderComponent={
          collectionTab === 'cellar' &&
          (windowGroups.ready.length > 0 || windowGroups.aging.length > 0) ? (
            <View style={styles.windowPanel}>
              {windowGroups.ready.length > 0 && (
                <>
                  <Text style={styles.windowTitle}>
                    🍷 Ready to drink ({windowGroups.ready.length})
                  </Text>
                  {windowGroups.ready.map(renderWindowRow)}
                </>
              )}
              {windowGroups.aging.length > 0 && (
                <>
                  <Text style={[styles.windowTitle, { marginTop: 10 }]}>
                    ⏳ Long-term aging ({windowGroups.aging.length})
                  </Text>
                  {windowGroups.aging.map(renderWindowRow)}
                </>
              )}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          fetchError ? (
            <View style={styles.emptyState}>
              <Text style={styles.emptyEmoji}>⚠️</Text>
              <Text style={styles.emptyTitle}>Could not load cellar</Text>
              <Text style={styles.emptySubtitle}>{fetchError}</Text>
              <Pressable
                style={styles.emptyRetryButton}
                onPress={handleRefresh}
                accessibilityRole="button"
                accessibilityLabel="Retry loading cellar"
              >
                <Text style={styles.emptyRetryText}>Try Again</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyEmoji}>🍷</Text>
              <Text style={styles.emptyTitle}>Your cellar awaits</Text>
              <Text style={styles.emptySubtitle}>
                Tap “Scan Bottle” below to snap a photo of a wine label. Gemini
                Vision will extract the producer, vintage, grape varietals, and
                sommelier tasting profile automatically.
              </Text>
            </View>
          )
        }
      />

      {/* Floating Action Bar: Scan Bottle + Ask Corky */}
      <View style={[styles.fabRow, { bottom: getBottomInset() + 10 }]}>
        <Pressable
          style={styles.fab}
          onPress={() => setScanModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Scan bottle"
        >
          <Text style={styles.fabIcon}>📷</Text>
          <Text style={styles.fabText} numberOfLines={1}>Scan Bottle</Text>
        </Pressable>

        <Pressable
          style={styles.fab}
          onPress={() => setMenuModalOpen(true)}
        >
          <Text style={styles.fabIcon}>🍽️</Text>
          <Text style={styles.fabText} numberOfLines={1}>Wine List</Text>
        </Pressable>

        <Pressable
          style={styles.corkyFab}
          onPress={() => setCorkyDrawerOpen(true)}
          accessibilityRole="button"
          accessibilityLabel="Ask Corky sommelier"
        >
          <Text style={styles.fabIcon}>🍷</Text>
          <Text style={styles.corkyFabText} numberOfLines={1}>Ask Corky</Text>
        </Pressable>
      </View>

      <ScanBottleModal
        visible={scanModalOpen}
        userId={session.user.id}
        defaultStatus={
          collectionTab === 'wishlist'
            ? 'wishlist'
            : collectionTab === 'tasted'
            ? 'tasted'
            : 'cellar'
        }
        onClose={() => setScanModalOpen(false)}
        onSaved={handleSaved}
      />

      <PalateModal
        visible={palateOpen}
        logs={logs}
        onClose={() => setPalateOpen(false)}
      />

      <ScanMenuModal
        visible={menuModalOpen}
        onClose={() => setMenuModalOpen(false)}
      />

      <CorkyChatDrawer
        visible={corkyDrawerOpen}
        userId={session.user.id}
        logs={logs}
        onClose={() => setCorkyDrawerOpen(false)}
        onOpenBottle={handleOpenBottleFromCorky}
        onCellarChanged={handleSaved}
      />

      <WineDetailModal
        log={selectedLog}
        onClose={() => setSelectedLog(null)}
        onUpdated={handleSaved}
        onUncorkRequest={handleUncorkFromDetail}
      />

      <UncorkTastingModal
        log={uncorkLog}
        onClose={() => setUncorkLog(null)}
        onUncorked={handleSaved}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    backgroundColor: '#12090C',
    justifyContent: 'center',
    alignItems: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: '#12090C',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  brandRow: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  brandLogo: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#12090C',
    borderWidth: 1,
    borderColor: '#382028',
  },
  brandSubtitle: {
    color: '#D49B6A',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  brandTitle: {
    color: '#FAF3F0',
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  signOutButton: {
    backgroundColor: '#1E1116',
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#382028',
  },
  signOutText: {
    color: '#B89FA5',
    fontSize: 12,
    fontWeight: '600',
  },
  statsBar: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  collectionBarWrapper: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  collectionBar: {
    flexDirection: 'row',
    flexGrow: 1,
    backgroundColor: '#1A0E12',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: '#2E1820',
    gap: 4,
  },
  collectionTab: {
    flexGrow: 1,
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collectionTabActive: {
    backgroundColor: '#9E2A3A',
  },
  collectionTabText: {
    color: '#B89FA5',
    fontSize: 12,
    fontWeight: '600',
  },
  collectionTabTextActive: {
    color: '#FFF8F5',
    fontWeight: '800',
  },
  statCard: {
    flex: 1,
    backgroundColor: '#1A0E12',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#2E1820',
  },
  statNumber: {
    color: '#FAF3F0',
    fontSize: 19,
    fontWeight: '800',
  },
  statVarietal: {
    color: '#E5A93C',
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  statLabel: {
    color: '#8E727A',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },
  controlsSection: {
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  searchInput: {
    backgroundColor: '#1A0E12',
    borderWidth: 1,
    borderColor: '#321B22',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: '#FAF3F0',
    fontSize: 14,
    marginBottom: 10,
  },
  filterTabsRow: {
    gap: 8,
    paddingBottom: 10,
  },
  filterChip: {
    backgroundColor: '#1A0E12',
    paddingHorizontal: 13,
    paddingVertical: 9,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#321B22',
  },
  filterChipActive: {
    backgroundColor: '#9E2A3A',
    borderColor: '#C94A5B',
  },
  filterChipText: {
    color: '#B89FA5',
    fontSize: 13,
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#FFF8F5',
    fontWeight: '700',
  },
  sortRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  sortLabel: {
    color: '#8E727A',
    fontSize: 12,
    fontWeight: '600',
  },
  sortPills: {
    flexDirection: 'row',
    gap: 6,
  },
  sortPill: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#1A0E12',
  },
  sortPillActive: {
    backgroundColor: '#2D161F',
  },
  sortPillText: {
    color: '#8E727A',
    fontSize: 11,
    fontWeight: '600',
  },
  sortPillTextActive: {
    color: '#E5A93C',
    fontWeight: '700',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginHorizontal: 20,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(220, 62, 72, 0.16)',
    borderWidth: 1,
    borderColor: '#DC3E48',
  },
  errorBannerText: {
    flex: 1,
    color: '#FFD9DC',
    fontSize: 12,
    lineHeight: 16,
  },
  errorRetryBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#3A1820',
  },
  errorRetryText: {
    color: '#FFF8F5',
    fontSize: 12,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 110,
  },
  emptyState: {
    backgroundColor: '#1A0E12',
    borderRadius: 22,
    padding: 28,
    alignItems: 'center',
    marginTop: 24,
    borderWidth: 1,
    borderColor: '#2E1820',
  },
  emptyEmoji: {
    fontSize: 42,
    marginBottom: 10,
  },
  emptyTitle: {
    color: '#FAF3F0',
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 6,
  },
  emptySubtitle: {
    color: '#9C7E86',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  emptyRetryButton: {
    marginTop: 16,
    backgroundColor: '#9E2A3A',
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#D65A6B',
  },
  emptyRetryText: {
    color: '#FFF8F5',
    fontSize: 14,
    fontWeight: '700',
  },
  bottleCard: {
    flexDirection: 'row',
    backgroundColor: '#1A0E12',
    borderRadius: 18,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#2E1820',
    borderLeftWidth: 4,
    borderLeftColor: '#9E2A3A',
    gap: 12,
  },
  bottleThumb: {
    width: 72,
    height: 92,
    borderRadius: 12,
    backgroundColor: '#12090C',
  },
  bottlePlaceholder: {
    width: 72,
    height: 92,
    borderRadius: 12,
    backgroundColor: '#241219',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottlePlaceholderEmoji: {
    fontSize: 28,
  },
  bottleCardBody: {
    flex: 1,
    justifyContent: 'center',
  },
  bottleTopLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  bottleProducer: {
    color: '#D49B6A',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    flex: 1,
    marginRight: 8,
  },
  cardTopBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  windowPanel: {
    backgroundColor: '#25141A',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#4A2833',
    padding: 12,
    marginBottom: 12,
  },
  windowTitle: {
    color: '#E6C5AC',
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  windowRow: {
    color: '#D49B6A',
    fontSize: 12,
    paddingVertical: 3,
  },
  stockBadge: {
    backgroundColor: '#25141A',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#4A2833',
  },
  stockBadgeText: {
    color: '#E6C5AC',
    fontSize: 10,
    fontWeight: '700',
  },
  wishlistBadge: {
    backgroundColor: '#241B12',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#694F24',
  },
  wishlistBadgeText: {
    color: '#E5A93C',
    fontSize: 10,
    fontWeight: '700',
  },
  ratingBadge: {
    backgroundColor: '#29151D',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#522635',
  },
  ratingBadgeText: {
    color: '#E5A93C',
    fontSize: 12,
    fontWeight: '800',
  },
  bottleName: {
    color: '#FAF3F0',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 3,
  },
  bottleMeta: {
    color: '#9C7E86',
    fontSize: 12,
    marginBottom: 6,
  },
  cardBottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  bottleNotes: {
    color: '#D8C3C8',
    fontSize: 12,
    fontStyle: 'italic',
  },
  miniTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  miniTag: {
    backgroundColor: '#25131A',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  miniTagText: {
    color: '#E6C5AC',
    fontSize: 10,
    fontWeight: '600',
  },
  userMiniTag: {
    backgroundColor: '#241813',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#755331',
  },
  userMiniTagText: {
    color: '#F3D299',
    fontSize: 10,
    fontWeight: '700',
  },
  cardQuickUncorkBtn: {
    backgroundColor: '#9E2A3A',
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D65A6B',
  },
  cardQuickUncorkText: {
    color: '#FFF8F5',
    fontSize: 11,
    fontWeight: '800',
  },
  cardQuickBoughtBtn: {
    backgroundColor: '#241813',
    paddingHorizontal: 11,
    paddingVertical: 7,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5A93C',
  },
  cardQuickBoughtText: {
    color: '#E5A93C',
    fontSize: 11,
    fontWeight: '800',
  },
  fabRow: {
    position: 'absolute',
    bottom: 26,
    left: 8,
    right: 8,
    justifyContent: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fab: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#9E2A3A',
    paddingHorizontal: 12,
    paddingVertical: 13,
    minHeight: 48,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: '#D65A6B',
    elevation: 6,
  },
  corkyFab: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#24141B',
    paddingHorizontal: 12,
    paddingVertical: 13,
    minHeight: 48,
    borderRadius: 30,
    borderWidth: 1.5,
    borderColor: '#E5A93C',
    elevation: 6,
  },
  fabIcon: {
    fontSize: 16,
  },
  fabText: {
    color: '#FFF8F5',
    fontSize: 13,
    fontWeight: '800',
  },
  corkyFabText: {
    color: '#E5A93C',
    fontSize: 13,
    fontWeight: '800',
  },
});
