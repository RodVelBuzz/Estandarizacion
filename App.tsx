import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MapView, { Polygon, Polyline } from 'react-native-maps';
import { useRunTracker } from './src/hooks/useRunTracker';
import {
  ensureUserDoc,
  gridMeta,
  locationToZoneId,
  saveRunAndCaptureZones,
  seedZonesIfNeeded,
  subscribeLeaderboard,
  subscribeUser,
  subscribeZones,
  waitForUser,
  zoneToPolygon,
} from './src/services/firebase';
import { AppUser, Zone } from './src/types';

type Tab = 'run' | 'leaderboard' | 'profile';

const colorForOwner = (ownerId: string | null, myId: string | null) => {
  if (!ownerId) return 'rgba(200, 200, 200, 0.25)';
  if (ownerId === myId) return 'rgba(46, 204, 113, 0.5)';
  return 'rgba(231, 76, 60, 0.45)';
};

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('run');
  const [userId, setUserId] = useState<string | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [leaderboard, setLeaderboard] = useState<AppUser[]>([]);
  const [profile, setProfile] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string>('Ready to run.');

  const { isTracking, path, totalDistance, startRun, stopRun, error } = useRunTracker();

  useEffect(() => {
    let unsubscribeZones: (() => void) | undefined;
    let unsubscribeLeaderboard: (() => void) | undefined;
    let unsubscribeUser: (() => void) | undefined;

    const bootstrap = async () => {
      const user = await waitForUser();
      await ensureUserDoc(user.uid);
      await seedZonesIfNeeded();

      setUserId(user.uid);
      unsubscribeZones = subscribeZones(setZones);
      unsubscribeLeaderboard = subscribeLeaderboard(setLeaderboard);
      unsubscribeUser = subscribeUser(user.uid, setProfile);
      setLoading(false);
    };

    bootstrap().catch((e) => {
      setMessage(`Startup error: ${String(e)}`);
      setLoading(false);
    });

    return () => {
      unsubscribeZones?.();
      unsubscribeLeaderboard?.();
      unsubscribeUser?.();
    };
  }, []);

  useEffect(() => {
    if (error) setMessage(error);
  }, [error]);

  const myZones = useMemo(() => zones.filter((z) => z.ownerId === userId).length, [zones, userId]);

  const onToggleRun = async () => {
    if (!userId) return;

    if (!isTracking) {
      await startRun();
      setMessage('Run started. Move to capture territory.');
      return;
    }

    const runData = await stopRun();
    if (runData.path.length === 0) {
      setMessage('No GPS points captured.');
      return;
    }

    const capturedZoneIds = runData.path
      .map((p) => locationToZoneId(p.latitude, p.longitude))
      .filter((v): v is string => Boolean(v));

    await saveRunAndCaptureZones({
      userId,
      distanceMeters: runData.distanceMeters,
      durationSeconds: runData.durationSeconds,
      path: runData.path,
      capturedZoneIds,
      createdAt: Date.now(),
    });

    setMessage(`Run saved: ${Math.round(runData.distanceMeters)}m, ${capturedZoneIds.length} zone hits.`);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.centered}>
        <ActivityIndicator size="large" />
        <Text style={styles.subtle}>Connecting to Firebase...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Territory Runner</Text>
        <Text style={styles.subtle}>{message}</Text>
      </View>

      {activeTab === 'run' && (
        <View style={styles.screen}>
          <MapView
            style={styles.map}
            initialRegion={{
              latitude: gridMeta.origin.latitude + (gridMeta.rows * gridMeta.step) / 2,
              longitude: gridMeta.origin.longitude + (gridMeta.cols * gridMeta.step) / 2,
              latitudeDelta: gridMeta.rows * gridMeta.step,
              longitudeDelta: gridMeta.cols * gridMeta.step,
            }}
          >
            {zones.map((zone) => (
              <Polygon
                key={zone.id}
                coordinates={zoneToPolygon(zone)}
                strokeColor="rgba(90,90,90,0.5)"
                fillColor={colorForOwner(zone.ownerId, userId)}
              />
            ))}

            {path.length > 1 && (
              <Polyline coordinates={path.map((p) => ({ latitude: p.latitude, longitude: p.longitude }))} strokeWidth={4} strokeColor="#1e88e5" />
            )}
          </MapView>

          <View style={styles.metricsRow}>
            <View style={styles.metricBox}>
              <Text style={styles.metricValue}>{Math.round(totalDistance)} m</Text>
              <Text style={styles.metricLabel}>Current Run</Text>
            </View>
            <View style={styles.metricBox}>
              <Text style={styles.metricValue}>{myZones}</Text>
              <Text style={styles.metricLabel}>Owned Zones</Text>
            </View>
          </View>

          <TouchableOpacity style={[styles.mainButton, isTracking && styles.stopButton]} onPress={onToggleRun}>
            <Text style={styles.mainButtonText}>{isTracking ? 'Stop Run' : 'Start Run'}</Text>
          </TouchableOpacity>
        </View>
      )}

      {activeTab === 'leaderboard' && (
        <View style={styles.screen}>
          <FlatList
            data={leaderboard}
            keyExtractor={(item) => item.id}
            renderItem={({ item, index }) => (
              <View style={styles.listRow}>
                <Text style={styles.rank}>#{index + 1}</Text>
                <View>
                  <Text style={styles.userName}>{item.displayName}</Text>
                  <Text style={styles.subtle}>{Math.round(item.totalDistanceMeters / 1000)} km total</Text>
                </View>
                <Text style={styles.zoneCount}>{item.territoriesOwned} zones</Text>
              </View>
            )}
          />
        </View>
      )}

      {activeTab === 'profile' && (
        <View style={styles.screen}>
          {profile ? (
            <View style={styles.profileCard}>
              <Text style={styles.profileName}>{profile.displayName}</Text>
              <Text style={styles.profileLine}>Total Distance: {(profile.totalDistanceMeters / 1000).toFixed(2)} km</Text>
              <Text style={styles.profileLine}>Territories Owned: {profile.territoriesOwned}</Text>
              <Text style={styles.profileLine}>Runs Completed: {profile.runsCount}</Text>
              <Text style={styles.subtle}>User ID: {profile.id}</Text>
            </View>
          ) : (
            <Text>Profile loading...</Text>
          )}
        </View>
      )}

      <View style={styles.tabBar}>
        {(['run', 'leaderboard', 'profile'] as Tab[]).map((tab) => (
          <TouchableOpacity
            key={tab}
            onPress={() => setActiveTab(tab)}
            style={[styles.tabButton, activeTab === tab && styles.tabButtonActive]}
          >
            <Text style={styles.tabButtonText}>{tab.toUpperCase()}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f7f9fb' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  header: { paddingHorizontal: 16, paddingVertical: 10, backgroundColor: '#ffffff', borderBottomWidth: 1, borderColor: '#eee' },
  title: { fontWeight: '700', fontSize: 20 },
  subtle: { color: '#666', fontSize: 13 },
  screen: { flex: 1, padding: 12, gap: 12 },
  map: { flex: 1, borderRadius: 12 },
  metricsRow: { flexDirection: 'row', gap: 10 },
  metricBox: { flex: 1, backgroundColor: '#fff', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#eaeaea' },
  metricValue: { fontSize: 18, fontWeight: '700' },
  metricLabel: { color: '#666' },
  mainButton: { backgroundColor: '#2ecc71', padding: 14, borderRadius: 10, alignItems: 'center' },
  stopButton: { backgroundColor: '#e74c3c' },
  mainButtonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  listRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#fff', padding: 12, borderRadius: 10, marginBottom: 8 },
  rank: { width: 42, fontWeight: '700' },
  userName: { fontWeight: '700' },
  zoneCount: { fontWeight: '700', color: '#2f6fdd' },
  profileCard: { backgroundColor: '#fff', borderRadius: 12, padding: 14, gap: 8 },
  profileName: { fontSize: 22, fontWeight: '700' },
  profileLine: { fontSize: 16 },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, borderColor: '#eaeaea' },
  tabButton: { flex: 1, paddingVertical: 12, alignItems: 'center', backgroundColor: '#fff' },
  tabButtonActive: { backgroundColor: '#dde9ff' },
  tabButtonText: { fontWeight: '700', fontSize: 12 },
});
