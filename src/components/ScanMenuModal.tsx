import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { getBottomInset, getStatusBarInset } from '../lib/safeArea';
import { compressBottlePhoto, MenuPick, scanWineMenu } from '../lib/wineVision';

interface ScanMenuModalProps {
  visible: boolean;
  onClose: () => void;
}

export function ScanMenuModal({ visible, onClose }: ScanMenuModalProps) {
  const [meal, setMeal] = useState('');
  const [scanning, setScanning] = useState(false);
  const [picks, setPicks] = useState<MenuPick[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const close = () => {
    if (scanning) return;
    setPicks([]);
    setErrorMsg(null);
    setMeal('');
    onClose();
  };

  const handlePick = async (useCamera: boolean) => {
    setErrorMsg(null);
    setPicks([]);
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg(
          useCamera
            ? 'Camera permission is required to scan a wine list.'
            : 'Photo library permission is required to select a wine list photo.'
        );
        return;
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.85,
      };
      const result = useCamera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled || !result.assets?.[0]?.uri) return;

      setScanning(true);
      const compressed = await compressBottlePhoto(result.assets[0].uri);
      setPicks(await scanWineMenu(compressed, meal));
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to read the wine list right now.'
      );
    } finally {
      setScanning(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={close}
    >
      <SafeAreaView style={styles.safeArea}>
        <View style={[styles.header, { paddingTop: getStatusBarInset() + 8 }]}>
          <Text style={styles.title}>🍽️ Scan Wine List</Text>
          <Pressable onPress={close} disabled={scanning}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 16, paddingBottom: getBottomInset() + 24 }}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.label}>What are you eating? (optional)</Text>
          <TextInput
            style={styles.input}
            value={meal}
            onChangeText={setMeal}
            placeholder="e.g. grilled salmon, mushroom risotto"
            placeholderTextColor="#8a7f86"
            maxLength={300}
            editable={!scanning}
          />

          <View style={styles.row}>
            <Pressable
              style={[styles.button, scanning && styles.disabled]}
              onPress={() => handlePick(true)}
              disabled={scanning}
            >
              <Text style={styles.buttonText}>📷 Take Photo</Text>
            </Pressable>
            <Pressable
              style={[styles.button, styles.buttonAlt, scanning && styles.disabled]}
              onPress={() => handlePick(false)}
              disabled={scanning}
            >
              <Text style={styles.buttonText}>🖼️ Choose Photo</Text>
            </Pressable>
          </View>

          {scanning && (
            <View style={styles.center}>
              <ActivityIndicator color="#d4af37" />
              <Text style={styles.hint}>Corky is reading the list…</Text>
            </View>
          )}

          {errorMsg && <Text style={styles.error}>{errorMsg}</Text>}

          {picks.map((pick, i) => (
            <View key={`${pick.name}-${i}`} style={styles.card}>
              <Text style={styles.rank}>Pick {i + 1}</Text>
              <Text style={styles.pickName}>{pick.name}</Text>
              <Text style={styles.pickPrice}>{pick.price}</Text>
              <Text style={styles.pickWhy}>{pick.why}</Text>
            </View>
          ))}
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
  label: { color: '#f5ecd7', fontSize: 14, marginBottom: 6 },
  input: {
    backgroundColor: '#2a1a21',
    color: '#f5ecd7',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  row: { flexDirection: 'row', gap: 12 },
  button: {
    flex: 1,
    backgroundColor: '#722f37',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  buttonAlt: { backgroundColor: '#3b2a31' },
  disabled: { opacity: 0.5 },
  buttonText: { color: '#f5ecd7', fontWeight: '600' },
  center: { alignItems: 'center', marginTop: 24, gap: 8 },
  hint: { color: '#c9bcc3' },
  error: { color: '#ff8a8a', marginTop: 20, fontSize: 15, textAlign: 'center' },
  card: {
    backgroundColor: '#2a1a21',
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
    borderLeftWidth: 3,
    borderLeftColor: '#d4af37',
  },
  rank: { color: '#d4af37', fontSize: 12, fontWeight: '700', marginBottom: 4 },
  pickName: { color: '#f5ecd7', fontSize: 17, fontWeight: '700' },
  pickPrice: { color: '#d4af37', fontSize: 15, marginVertical: 4 },
  pickWhy: { color: '#e4d9de', fontSize: 14, lineHeight: 20 },
});
