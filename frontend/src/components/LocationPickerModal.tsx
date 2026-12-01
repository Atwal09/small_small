import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Location from 'expo-location';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export interface SelectedLocation {
  city: string;
  neighborhood?: string;
  latitude?: number;
  longitude?: number;
}

const WORLD_CITIES: SelectedLocation[] = [
  { city: 'Chandigarh', neighborhood: 'Sector 17', latitude: 30.7333, longitude: 76.7794 },
  { city: 'Mohali', neighborhood: 'Phase 7', latitude: 30.7046, longitude: 76.7179 },
  { city: 'Panchkula', neighborhood: 'Sector 5', latitude: 30.6942, longitude: 76.8606 },
  { city: 'New Delhi', neighborhood: 'Connaught Place', latitude: 28.6139, longitude: 77.209 },
  { city: 'Mumbai', neighborhood: 'Bandra', latitude: 19.076, longitude: 72.8777 },
  { city: 'Bengaluru', neighborhood: 'Indiranagar', latitude: 12.9716, longitude: 77.5946 },
  { city: 'Hyderabad', neighborhood: 'Banjara Hills', latitude: 17.385, longitude: 78.4867 },
  { city: 'Pune', neighborhood: 'Koregaon Park', latitude: 18.5204, longitude: 73.8567 },
  { city: 'Jaipur', latitude: 26.9124, longitude: 75.7873 },
  { city: 'London', latitude: 51.5072, longitude: -0.1276 },
  { city: 'New York', latitude: 40.7128, longitude: -74.006 },
  { city: 'Toronto', latitude: 43.6532, longitude: -79.3832 },
  { city: 'Dubai', latitude: 25.2048, longitude: 55.2708 },
  { city: 'Singapore', latitude: 1.3521, longitude: 103.8198 },
  { city: 'Tokyo', latitude: 35.6762, longitude: 139.6503 },
  { city: 'Sydney', latitude: -33.8688, longitude: 151.2093 },
];

interface LocationPickerModalProps {
  visible: boolean;
  currentCity?: string;
  onClose: () => void;
  onSelect: (loc: SelectedLocation) => void;
}

export function LocationPickerModal({
  visible,
  currentCity,
  onClose,
  onSelect,
}: LocationPickerModalProps) {
  const [query, setQuery] = useState('');
  const [detecting, setDetecting] = useState(false);
  const [searching, setSearching] = useState(false);
  const [remoteResults, setRemoteResults] = useState<SelectedLocation[]>([]);

  const filteredPresets = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return WORLD_CITIES;
    return WORLD_CITIES.filter(
      (c) =>
        c.city.toLowerCase().includes(q) ||
        (c.neighborhood?.toLowerCase().includes(q) ?? false),
    );
  }, [query]);

  const handleSearchWorld = async (text: string) => {
    const clean = text.slice(0, 60);
    setQuery(clean);
    if (clean.trim().length < 2) {
      setRemoteResults([]);
      return;
    }

    setSearching(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(clean.trim())}`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'AffordatingApp/1.0' },
      });
      if (!res.ok) return;
      const list = (await res.json()) as {
        display_name?: string;
        lat?: string;
        lon?: string;
        address?: {
          city?: string;
          town?: string;
          village?: string;
          state_district?: string;
          state?: string;
          country?: string;
        };
      }[];
      const mapped: SelectedLocation[] = list
        .map((item): SelectedLocation | null => {
          const cityName =
            item.address?.city ||
            item.address?.town ||
            item.address?.village ||
            item.address?.state_district ||
            item.display_name?.split(',')[0] ||
            '';
          if (!cityName) return null;
          return {
            city: cityName.trim().slice(0, 40),
            neighborhood: item.address?.country
              ? `${item.address.state ? `${item.address.state}, ` : ''}${item.address.country}`.slice(0, 40)
              : undefined,
            latitude: item.lat ? Number(item.lat) : undefined,
            longitude: item.lon ? Number(item.lon) : undefined,
          };
        })
        .filter((x): x is SelectedLocation => x !== null);
      setRemoteResults(mapped);
    } catch {
      // Ignore network hiccup and use preset/manual city
    } finally {
      setSearching(false);
    }
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Location Permission Needed',
          'Enable location permission or search your city manually below.',
        );
        return;
      }
      const pos =
        (await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }).catch(() => null)) || (await Location.getLastKnownPositionAsync());

      if (!pos) {
        Alert.alert(
          'GPS Unavailable',
          'Turn on GPS on your phone or search any city below.',
        );
        return;
      }

      const places = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const place = places[0];
      const detectedCity =
        place?.city || place?.subregion || place?.region || currentCity || 'Chandigarh';
      const area = place?.district || place?.street || place?.name || undefined;

      onSelect({
        city: detectedCity.slice(0, 40),
        neighborhood: area && area !== detectedCity ? area.slice(0, 40) : undefined,
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      onClose();
    } catch {
      Alert.alert('Location Error', 'Could not detect GPS right now.');
    } finally {
      setDetecting(false);
    }
  };

  const resultsToShow = remoteResults.length > 0 ? remoteResults : filteredPresets;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.header}>
            <Text style={styles.title}>Choose Location</Text>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={22} color={Colors.textPrimary} />
            </Pressable>
          </View>

          <Pressable
            onPress={handleAutoDetect}
            disabled={detecting}
            style={styles.gpsButton}
          >
            {detecting ? (
              <ActivityIndicator size="small" color={Colors.textOnPrimary} />
            ) : (
              <Ionicons name="locate" size={18} color={Colors.textOnPrimary} />
            )}
            <Text style={styles.gpsText}>
              {detecting ? 'Detecting GPS location...' : 'Auto-detect Current Location'}
            </Text>
          </Pressable>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={17} color={Colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={(t) => void handleSearchWorld(t)}
              placeholder="Search any city worldwide (e.g. Mohali, London)..."
              placeholderTextColor={Colors.textMuted}
              maxLength={60}
              style={styles.searchInput}
            />
            {searching ? <ActivityIndicator size="small" color={Colors.primary} /> : null}
          </View>

          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {query.trim().length >= 2 &&
            !resultsToShow.some(
              (r) => r.city.toLowerCase() === query.trim().toLowerCase(),
            ) ? (
              <Pressable
                onPress={() => {
                  onSelect({ city: query.trim().slice(0, 40) });
                  onClose();
                }}
                style={styles.rowItem}
              >
                <Ionicons name="add-circle-outline" size={18} color={Colors.primary} />
                <Text style={styles.rowTitle}>Use &quot;{query.trim()}&quot;</Text>
              </Pressable>
            ) : null}

            {resultsToShow.map((loc, idx) => (
              <Pressable
                key={`${loc.city}_${idx}`}
                onPress={() => {
                  onSelect(loc);
                  onClose();
                }}
                style={styles.rowItem}
              >
                <Ionicons name="location-outline" size={18} color={Colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{loc.city}</Text>
                  {loc.neighborhood ? (
                    <Text style={styles.rowSub}>{loc.neighborhood}</Text>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={16} color={Colors.textMuted} />
              </Pressable>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: Spacing.lg,
    maxHeight: '80%',
    ...Shadows.elevated,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  gpsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.primary,
    borderRadius: Radii.pill,
    paddingVertical: 13,
    marginBottom: Spacing.md,
  },
  gpsText: {
    ...Typography.label,
    color: Colors.textOnPrimary,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    minHeight: Layout.minTouchTarget,
    marginBottom: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  list: {
    maxHeight: 280,
  },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  rowTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  rowSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
});
