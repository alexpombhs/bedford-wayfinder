import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import type { LngLat } from '../../services/inAppRouting';
import { wf } from '../WayfinderUI';

/**
 * Shared starting-point picker. Photon searches are bounded and filtered to
 * 20 miles from Bedford, MA.
 */
export type MassachusettsAddress = { label: string; coordinates: LngLat };

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string; housenumber?: string; street?: string;
    city?: string; state?: string; postcode?: string; country?: string;
  };
};

const endpoint = 'https://photon.komoot.io/api/';
const center = { lon: -71.276, lat: 42.4906 };
const radiusMiles = 20;
// A bounding box contains the circle; the distance check below removes its corners.
const bounds = [-71.68, 42.20, -70.87, 42.781] as const;
const streetAbbreviations: Record<string, string> = {
  rd: 'Road', st: 'Street', ave: 'Avenue', blvd: 'Boulevard',
  dr: 'Drive', ln: 'Lane', ct: 'Court', cir: 'Circle', pkwy: 'Parkway',
  pl: 'Place', hwy: 'Highway', ter: 'Terrace',
};
const expandStreetAbbreviations = (query: string) => query.replace(
  /\b(rd|st|ave|blvd|dr|ln|ct|cir|pkwy|pl|hwy|ter)\b\.?/gi,
  match => streetAbbreviations[match.replace(/\.$/, '').toLowerCase()],
);
const isNearby = (feature: PhotonFeature) => {
  const [lon, lat] = feature.geometry?.coordinates ?? [];
  if (typeof lon !== 'number' || typeof lat !== 'number' || !Number.isFinite(lon) || !Number.isFinite(lat)) return false;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const latDelta = radians(lat - center.lat);
  const lonDelta = radians(lon - center.lon);
  const a = Math.sin(latDelta / 2) ** 2 + Math.cos(radians(center.lat)) * Math.cos(radians(lat)) * Math.sin(lonDelta / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) <= radiusMiles;
};

function formatResult(feature: PhotonFeature) {
  const p = feature.properties ?? {};
  const street = [p.housenumber, p.street].filter(Boolean).join(' ').trim();
  const state = p.state === 'Massachusetts' ? 'MA' : p.state;
  const pieces = [p.name, street, p.city, state, p.postcode].filter(Boolean);
  return [...new Set(pieces)].join(', ');
}

export function MassachusettsAddressAutocomplete({
  value, onChangeText, onSelect, selected,
}: {
  value: string;
  onChangeText: (text: string) => void;
  onSelect: (choice: MassachusettsAddress) => void;
  selected: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [results, setResults] = useState<MassachusettsAddress[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const sequence = useRef(0);
  const inputRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (blurTimer.current) clearTimeout(blurTimer.current); }, []);

  useEffect(() => {
    const requestId = ++sequence.current;
    if (!focused || selected || value.trim().length < 3) {
      setResults([]);
      setMessage('');
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setResults([]);
    setMessage('');
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          q: expandStreetAbbreviations(value.trim()), lon: String(center.lon), lat: String(center.lat),
          bbox: bounds.join(','), countrycode: 'US', limit: '20', lang: 'en',
        });
        const response = await fetch(endpoint + '?' + params.toString(), { signal: controller.signal });
        if (!response.ok) throw new Error('Search temporarily unavailable');
        const data: { features?: PhotonFeature[] } = await response.json();
        if (requestId !== sequence.current) return;
        const filtered = (data.features ?? [])
          .filter(isNearby)
          .map(feature => ({ label: formatResult(feature), coordinates: feature.geometry!.coordinates! as LngLat }))
          .filter(item => !!item.label);
        const unique = filtered.filter((item, index, array) => array.findIndex(other => other.label === item.label) === index);
        setResults(unique.slice(0, 6));
        if (!unique.length) setMessage('No matches within 20 miles of Bedford. Try a street, town, or landmark name.');
      } catch {
        if (!controller.signal.aborted && requestId === sequence.current) {
          setResults([]);
          setMessage('Address suggestions are unavailable. Please try again.');
        }
      } finally {
        if (requestId === sequence.current) setLoading(false);
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [focused, selected, value]);

  return (
    <View style={styles.wrapper}>
      <View style={[styles.field, focused && styles.focusField]}>
        <Ionicons name="search-outline" color={wf.primary} size={20} />
        <TextInput
          ref={inputRef}
          style={styles.input}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => { if (blurTimer.current) clearTimeout(blurTimer.current); setFocused(true); }}
          onBlur={() => { blurTimer.current = setTimeout(() => setFocused(false), 220); }}
          placeholder="Enter your starting point"
          placeholderTextColor={wf.muted}
          autoCapitalize="words"
          autoCorrect={false}
          accessibilityLabel="Enter your starting point"
        />
        {!!value && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear starting address"
            hitSlop={10}
            onPress={() => {
              onChangeText('');
              if (blurTimer.current) clearTimeout(blurTimer.current);
              setFocused(true);
              inputRef.current?.focus();
            }}
          >
            <Ionicons name="close-circle" color={wf.muted} size={20} />
          </Pressable>
        )}
        {selected && <Ionicons name="checkmark-circle" color={wf.blue} size={20} />}
      </View>
      {focused && !selected && value.trim().length >= 3 && (
        <View style={styles.results}>
          {loading && (
            <View style={styles.status}>
              <ActivityIndicator size="small" color={wf.blue} />
              <Text style={styles.message}>Searching near Bedford…</Text>
            </View>
          )}
          {!loading && results.map((choice, index) => (
            <Pressable
              key={choice.label + index}
              accessibilityRole="button"
              accessibilityLabel={'Choose ' + choice.label}
              style={styles.result}
              onPress={() => {
                onSelect(choice);
                setResults([]);
                setFocused(false);
                inputRef.current?.blur();
              }}
            >
              <Ionicons name="location-outline" color={wf.blue} size={19} />
              <Text style={styles.resultText} numberOfLines={2}>{choice.label}</Text>
            </Pressable>
          ))}
          {!loading && !!message && <Text style={styles.message}>{message}</Text>}
        </View>
      )}
      <Text style={styles.help}>Select a starting point within 20 miles of Bedford.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6, zIndex: 10 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 48, borderRadius: 12, borderWidth: 1, borderColor: wf.border, backgroundColor: wf.surface, paddingHorizontal: 12 },
  focusField: { borderColor: wf.blue },
  input: { flex: 1, minWidth: 0, fontSize: 14, color: wf.ink, paddingVertical: 0 },
  results: { position: 'absolute', top: 52, left: 0, right: 0, zIndex: 11, elevation: 8, backgroundColor: wf.surface, borderWidth: 1, borderColor: wf.border, borderRadius: 12, overflow: 'hidden' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 },
  result: { minHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: wf.border, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  resultText: { flex: 1, color: wf.ink, fontSize: 13, lineHeight: 18 },
  message: { color: wf.muted, fontSize: 12, lineHeight: 18, padding: 8 },
  help: { color: wf.muted, fontSize: 11, lineHeight: 15 },
});
