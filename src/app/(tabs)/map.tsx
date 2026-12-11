import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { SafeAreaView } from 'react-native-safe-area-context';

import { listHits, listPotholes } from '../../lib/db';
import { useDriveState } from '../../lib/store';
import { colors, fonts } from '../../theme';

// Freeport, Grand Bahama. Used until the phone has a GPS fix.
const FREEPORT = { latitude: 26.533, longitude: -78.696 };

export default function MapScreen() {
  const state = useDriveState();

  // Reload from the database whenever hits or potholes change.
  const potholes = useMemo(() => listPotholes(), [state.dataVersion]);
  const felt = useMemo(() => listHits(500).filter((hit) => hit.kind === 'truth'), [state.dataVersion]);

  const center = state.location
    ? { latitude: state.location.lat, longitude: state.location.lng }
    : potholes[0]
      ? { latitude: potholes[0].lat, longitude: potholes[0].lng }
      : FREEPORT;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Text style={styles.title}>Potholes near you</Text>
      <View style={styles.mapWrap}>
        <MapView
          style={StyleSheet.absoluteFill}
          userInterfaceStyle="dark"
          showsUserLocation
          initialRegion={{ ...center, latitudeDelta: 0.03, longitudeDelta: 0.03 }}>
          {potholes.map((pothole) => (
            <Marker
              key={pothole.id}
              coordinate={{ latitude: pothole.lat, longitude: pothole.lng }}
              pinColor={pothole.severity === 2 ? colors.severe : colors.yellow}
              title={pothole.severity === 2 ? 'Severe pothole' : 'Pothole'}
              description={`${pothole.hitCount} ${pothole.hitCount === 1 ? 'hit' : 'hits'} recorded`}
            />
          ))}
          {felt.map((mark) => (
            <Marker
              key={mark.id}
              coordinate={{ latitude: mark.lat, longitude: mark.lng }}
              pinColor={colors.you}
              title="You felt one here"
            />
          ))}
        </MapView>
      </View>
      <View style={styles.legend}>
        <Legend color={colors.severe} label="Severe" />
        <Legend color={colors.yellow} label="Moderate" />
        <Legend color={colors.you} label="You felt one" />
      </View>
    </SafeAreaView>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendDot, { backgroundColor: color }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.ground },
  title: { color: colors.text, fontFamily: fonts.display, fontSize: 34, lineHeight: 38, paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12 },
  mapWrap: { flex: 1 },
  legend: { flexDirection: 'row', gap: 16, paddingHorizontal: 20, paddingVertical: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { color: colors.textSoft, fontFamily: fonts.medium, fontSize: 13 },
});
